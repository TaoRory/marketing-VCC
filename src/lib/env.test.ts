import { afterEach, describe, expect, it, vi } from "vitest";
import { env, isAdminEmail, isDevLoginEnabled } from "./env";

afterEach(() => vi.unstubAllEnvs());

describe("env", () => {
  it("nêu tên biến thiếu mà không lộ giá trị", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "ngan-qua");
    vi.stubEnv("APP_URL", "");
    expect(() => env("APP_URL", "BETTER_AUTH_SECRET")).toThrow(/APP_URL, BETTER_AUTH_SECRET/);
    expect(() => env("BETTER_AUTH_SECRET")).not.toThrow(/ngan-qua/);
  });
  it("coi biến trống là không có và bỏ dấu / cuối địa chỉ", () => {
    vi.stubEnv("CRON_SECRET", "  ");
    vi.stubEnv("APP_URL", "https://mkt.example.com/");
    expect(env("CRON_SECRET", "APP_URL")).toEqual({ CRON_SECRET: undefined, APP_URL: "https://mkt.example.com" });
  });
  it("so email quản lý không phân biệt hoa thường", () => {
    vi.stubEnv("ADMIN_EMAILS", "Sep@Example.com, a@b.vn");
    expect(isAdminEmail(" sep@example.COM ")).toBe(true);
    expect(isAdminEmail("sep@example.com.evil.vn")).toBe(false);
    vi.stubEnv("ADMIN_EMAILS", "");
    expect(isAdminEmail("")).toBe(false);
  });
  it("không cho đăng nhập dev ở production", () => {
    vi.stubEnv("DEV_LOGIN", "1");
    expect(isDevLoginEnabled()).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(isDevLoginEnabled()).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_LOGIN", "true");
    expect(isDevLoginEnabled()).toBe(false);
  });
});
