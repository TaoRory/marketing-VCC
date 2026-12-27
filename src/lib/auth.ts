import { betterAuth } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { setSessionCookie } from "better-auth/cookies";
import { nextCookies } from "better-auth/next-js";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { env, isAdminEmail, isDevLoginEnabled, isGoogleLoginConfigured, normalizeEmail } from "./env";

/** Mã lỗi trên /login?error=... khi email không nằm trong danh sách thành viên. */
export const NOT_ALLOWED = "not_allowed";

export async function findActiveMember(email: string) {
  const [row] = await db
    .select()
    .from(schema.member)
    .where(and(eq(sql`lower(${schema.member.email})`, normalizeEmail(email)), eq(schema.member.active, true)))
    .limit(1);
  return row ?? null;
}

/**
 * Email này có được vào app không. ADMIN_EMAILS luôn được vào với quyền quản lý:
 * tạo dòng `member` nếu chưa có, hoặc nâng quyền và mở khoá nếu đã có.
 */
export async function admitEmail(email: string, name?: string | null): Promise<boolean> {
  const address = normalizeEmail(email);
  if (!address) return false;
  if (isAdminEmail(address)) {
    await db
      .insert(schema.member)
      .values({ email: address, name: name?.trim() || address, role: "admin", active: true })
      .onConflictDoUpdate({ target: schema.member.email, set: { role: "admin", active: true } });
    return true;
  }
  return (await findActiveMember(address)) !== null;
}

const devLoginPlugin = () => ({
  id: "dev-login" as const,
  endpoints: {
    devLogin: createAuthEndpoint(
      "/dev-login",
      { method: "POST", body: z.object({ email: z.string() }) },
      async (ctx) => {
        if (!isDevLoginEnabled()) throw new APIError("NOT_FOUND");
        const found = await findActiveMember(ctx.body.email);
        if (!found) throw new APIError("FORBIDDEN", { code: NOT_ALLOWED, message: NOT_ALLOWED });
        const { internalAdapter } = ctx.context;
        const existing = await internalAdapter.findUserByEmail(normalizeEmail(found.email));
        const user =
          existing?.user ??
          (await internalAdapter.createUser(
            { email: normalizeEmail(found.email), name: found.name, emailVerified: true },
            { method: "dev-login" },
          ));
        const session = await internalAdapter.createSession(user.id);
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ ok: true });
      },
    ),
  },
});

function createAuth() {
  const e = env("APP_URL", "BETTER_AUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET");
  return betterAuth({
    appName: "VietCham Marketing",
    baseURL: e.APP_URL,
    secret: e.BETTER_AUTH_SECRET,
    telemetry: { enabled: false },
    // Mặc định cookie này chỉ sống 5 phút, ngắn hơn bản ghi trong DB (10 phút): người nhập mật khẩu
    // hoặc mã xác minh Google lâu một chút là bị báo lỗi.
    advanced: { cookies: { state: { attributes: { maxAge: 600 } } } },
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    socialProviders: isGoogleLoginConfigured()
      ? {
          google: {
            clientId: e.GOOGLE_CLIENT_ID!,
            clientSecret: e.GOOGLE_CLIENT_SECRET!,
            // Phạm vi mặc định của thư viện đúng bằng openid + email + profile.
            includeGrantedScopes: false,
            prompt: "select_account",
            // Người dùng đổi email Google thì hồ sơ đổi theo, để quyền luôn xét trên email hiện tại.
            overrideUserInfoOnSignIn: true,
            // Chỉ dùng luồng chuyển hướng; đường nộp thẳng ID token không cập nhật email nên xét quyền trên email cũ.
            disableIdTokenSignIn: true,
          },
        }
      : {},
    account: {
      updateAccountOnSignIn: false,
      // Địa chỉ email cấp lại cho người khác: tài khoản Google mới không được nối vào user cũ.
      // Quản lý khoá rồi mở lại thành viên là user cũ bị xoá (xem updateMember), người mới vào được.
      accountLinking: { disableImplicitLinking: true },
    },
    user: {
      // Chạy trước khi tạo user, nối tài khoản hoặc đăng nhập lại; người lạ không để lại dòng nào trong DB.
      async validateUserInfo({ user, source }) {
        const viaGoogle = source.method === "oauth" && source.oauth?.providerId === "google";
        const viaDev = source.method === "dev-login" && isDevLoginEnabled();
        if (!viaGoogle && !viaDev) return { error: NOT_ALLOWED };
        if (!user.email || user.emailVerified !== true) return { error: NOT_ALLOWED };
        if (!(await admitEmail(user.email, user.name))) return { error: NOT_ALLOWED };
      },
    },
    databaseHooks: {
      account: {
        create: {
          // App không gọi API Google thay người dùng, nên không giữ token của họ.
          before: async (account) => ({
            data: { ...account, accessToken: null, refreshToken: null, idToken: null },
          }),
        },
      },
      session: {
        create: {
          // Lớp chặn thứ hai: mọi đường tạo phiên đều phải qua danh sách thành viên.
          before: async (session) => {
            const [owner] = await db
              .select({ email: schema.user.email })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId));
            if (!owner || !(await admitEmail(owner.email))) {
              throw new APIError("FORBIDDEN", { code: NOT_ALLOWED, message: NOT_ALLOWED });
            }
          },
        },
      },
    },
    // Không dùng tới: tự sửa hồ sơ, nối thêm tài khoản, lấy token Google.
    disabledPaths: [
      "/update-user",
      "/change-email",
      "/delete-user",
      "/link-social",
      "/unlink-account",
      "/get-access-token",
      "/refresh-token",
    ],
    onAPIError: { errorURL: `${e.APP_URL}/login` },
    plugins: [devLoginPlugin(), nextCookies()],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;
/** Tạo khi có request đầu tiên, để build không cần bí mật. */
export const getAuth = () => (instance ??= createAuth());
