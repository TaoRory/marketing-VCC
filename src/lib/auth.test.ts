import { withTestDb } from "@/server/drive/test-db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";

const { requestHeaders } = vi.hoisted(() => ({ requestHeaders: { current: new Headers() } }));
vi.mock("next/headers", () => ({ headers: async () => requestHeaders.current }));

const APP = "http://localhost:3200";
withTestDb();

beforeEach(() => {
  vi.resetModules();
  requestHeaders.current = new Headers();
  for (const [k, v] of Object.entries({
    APP_URL: APP,
    BETTER_AUTH_SECRET: "x".repeat(40),
    GOOGLE_CLIENT_ID: "client-id",
    GOOGLE_CLIENT_SECRET: "client-secret",
    ADMIN_EMAILS: "Sep@Example.com",
    DEV_LOGIN: "1",
  }))
    vi.stubEnv(k, v);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const cookiesOf = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
const counts = async () => ({ users: await db.$count(schema.user), sessions: await db.$count(schema.session) });
const addMember = (email: string, active = true) => db.insert(schema.member).values({ email, name: "Nhân viên", active });

/** Đi hết luồng OAuth thật của better-auth, chỉ giả máy chủ token của Google. */
async function googleLogin(profile: { email: string; email_verified?: boolean; sub?: string }) {
  const { getAuth } = await import("./auth");
  const auth = getAuth();
  const start = await auth.handler(
    new Request(`${APP}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: APP },
      body: JSON.stringify({ provider: "google", callbackURL: "/", errorCallbackURL: "/login" }),
    }),
  );
  const consent = new URL((await start.json()).url);
  const claims = { sub: "g-1", name: "Tên Google", email_verified: true, iss: "https://accounts.google.com", aud: "client-id", ...profile };
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://oauth2.googleapis.com/token")) throw new Error(`Gọi ra ngoài: ${url}`);
    return Response.json({ access_token: "at", id_token: `${b64({ alg: "RS256" })}.${b64(claims)}.x`, token_type: "Bearer", expires_in: 3600, scope: "openid" });
  });
  const end = await auth.handler(
    new Request(`${APP}/api/auth/callback/google?code=abc&state=${consent.searchParams.get("state")}`, {
      headers: { cookie: cookiesOf(start) },
    }),
  );
  return { start, consent, end, location: new URL(end.headers.get("location")!, APP), cookies: cookiesOf(end) };
}

async function actorFor(cookie: string) {
  requestHeaders.current = new Headers({ cookie });
  const { getActor } = await import("@/server/session");
  return getActor();
}

describe("đăng nhập Google", () => {
  it("cho thành viên vào, chỉ xin quyền tối thiểu, không giữ token", async () => {
    await addMember("an@vietcham.vn");
    const r = await googleLogin({ email: "An@VietCham.vn" });
    expect(r.consent.searchParams.get("scope")!.split(" ").sort()).toEqual(["email", "openid", "profile"]);
    expect(r.location.pathname + r.location.search).toBe("/");
    expect(await actorFor(r.cookies)).toMatchObject({ email: "an@vietcham.vn", role: "editor" });
    const [account] = await db.select().from(schema.account);
    expect(account).toMatchObject({ accessToken: null, refreshToken: null, idToken: null });
  });

  it("cookie của lượt đăng nhập sống đủ 10 phút", async () => {
    await addMember("an@vietcham.vn");
    const { start } = await googleLogin({ email: "an@vietcham.vn" });
    expect(start.headers.getSetCookie().find((c) => c.includes(".state="))).toMatch(/max-age=600\b/i);
  });

  it.each([
    ["người lạ", { email: "la@example.com" }],
    ["thành viên đã khoá", { email: "nghi@vietcham.vn" }],
    ["email chưa xác minh", { email: "an@vietcham.vn", email_verified: false }],
    ["email quản lý chưa xác minh", { email: "sep@example.com", email_verified: false }],
  ])("từ chối %s, không để lại user hay phiên", async (_, profile) => {
    await addMember("an@vietcham.vn");
    await addMember("nghi@vietcham.vn", false);
    const r = await googleLogin(profile);
    expect(r.location.pathname).toBe("/login");
    expect(r.location.searchParams.get("error")).toBe("not_allowed");
    expect(await counts()).toEqual({ users: 0, sessions: 0 });
    expect(await db.$count(schema.member)).toBe(2);
    expect(await actorFor(r.cookies)).toBeNull();
  });

  it("ADMIN_EMAILS được tạo thành quản lý, hoặc nâng quyền và mở khoá", async () => {
    const first = await googleLogin({ email: "SEP@example.com" });
    expect(await actorFor(first.cookies)).toMatchObject({ email: "sep@example.com", role: "admin" });
    await db.update(schema.member).set({ role: "editor", active: false, name: "Sếp" });
    vi.unstubAllGlobals();
    const again = await googleLogin({ email: "sep@example.com" });
    expect(await actorFor(again.cookies)).toMatchObject({ role: "admin", name: "Sếp" });
  });

  it("khoá thành viên thì mất quyền ở request sau, và không đăng nhập lại được", async () => {
    await addMember("an@vietcham.vn");
    const r = await googleLogin({ email: "an@vietcham.vn" });
    expect(await actorFor(r.cookies)).not.toBeNull();
    await db.update(schema.member).set({ active: false }).where(eq(schema.member.email, "an@vietcham.vn"));
    expect(await actorFor(r.cookies)).toBeNull();
    vi.unstubAllGlobals();
    const again = await googleLogin({ email: "an@vietcham.vn" });
    expect(again.location.searchParams.get("error")).toBe("not_allowed");
    expect((await counts()).sessions).toBe(1);
  });

  it("email cấp lại cho người khác: không nối vào tài khoản cũ; khoá rồi mở lại thì phiên cũ vẫn chết", async () => {
    const { updateMember } = await import("@/server/admin");
    const [admin] = await db.insert(schema.member).values({ email: "sep@example.com", name: "Sếp", role: "admin" }).returning();
    const [an] = await addMember("an@vietcham.vn").returning();
    const old = await googleLogin({ email: "an@vietcham.vn", sub: "nguoi-cu" });
    expect(await actorFor(old.cookies)).not.toBeNull();

    vi.unstubAllGlobals();
    const early = await googleLogin({ email: "an@vietcham.vn", sub: "nguoi-moi" });
    expect(early.location.searchParams.get("error")).toBe("account_not_linked");
    expect(await db.$count(schema.account)).toBe(1);

    const setActive = (active: boolean) => updateMember(admin, an.id, { active }, { active: !active });
    expect((await setActive(false)).ok).toBe(true);
    expect([await counts(), await db.$count(schema.account)]).toEqual([{ users: 0, sessions: 0 }, 0]);
    expect((await setActive(true)).ok).toBe(true);
    expect(await actorFor(old.cookies)).toBeNull();
    vi.unstubAllGlobals();
    const fresh = await googleLogin({ email: "an@vietcham.vn", sub: "nguoi-moi" });
    expect(await actorFor(fresh.cookies)).toMatchObject({ id: an.id });
    expect(await db.select({ sub: schema.account.accountId }).from(schema.account)).toEqual([{ sub: "nguoi-moi" }]);
  });

  it("không nhận ID token nộp thẳng", async () => {
    await addMember("an@vietcham.vn");
    const { getAuth } = await import("./auth");
    const response = await getAuth().handler(
      new Request(`${APP}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: APP },
        body: JSON.stringify({ provider: "google", idToken: { token: "a.b.c" } }),
      }),
    );
    expect([response.status, (await response.json()).code]).toEqual([404, "ID_TOKEN_NOT_SUPPORTED"]);
    expect(await counts()).toEqual({ users: 0, sessions: 0 });
  });
});

describe("đăng nhập dev", () => {
  const post = async (email: string) => {
    const { getAuth } = await import("./auth");
    return getAuth().handler(
      new Request(`${APP}/api/auth/dev-login`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: APP },
        body: JSON.stringify({ email }),
      }),
    );
  };
  it("chỉ vào được bằng thành viên có sẵn", async () => {
    await addMember("an@vietcham.vn");
    const ok = await post("AN@vietcham.vn");
    expect(ok.status).toBe(200);
    expect(await actorFor(cookiesOf(ok))).toMatchObject({ email: "an@vietcham.vn" });
    expect((await post("la@example.com")).status).toBe(403);
  });
  it.each([
    ["production", "1"],
    ["development", ""],
  ])("tắt khi NODE_ENV=%s, DEV_LOGIN=%s", async (nodeEnv, flag) => {
    await addMember("an@vietcham.vn");
    vi.stubEnv("NODE_ENV", nodeEnv);
    vi.stubEnv("DEV_LOGIN", flag);
    expect((await post("an@vietcham.vn")).status).toBe(404);
    expect(await counts()).toEqual({ users: 0, sessions: 0 });
  });
});
