import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { allowed, authEnabled, COOKIE, makeToken, passwordOk, tokenOk } from "@/lib/auth";

const req = (cookie?: string) => new Request("http://x/api/state", { headers: cookie ? { cookie } : {} });

describe("optional shared-password auth", () => {
  const saved = { ...process.env };
  beforeEach(() => { delete process.env.APP_PASSWORD; delete process.env.SESSION_SECRET; });
  afterEach(() => { process.env = { ...saved }; });

  it("is open when APP_PASSWORD is unset", () => {
    expect(authEnabled()).toBe(false);
    expect(allowed(req())).toBe(true);
  });

  it("blocks requests without a valid cookie when enabled", () => {
    process.env.APP_PASSWORD = "hunter2";
    expect(allowed(req())).toBe(false);
    expect(allowed(req(`${COOKIE}=garbage`))).toBe(false);
    expect(allowed(req(`${COOKIE}=${makeToken()}`))).toBe(true);
  });

  it("checks the password without caring about length", () => {
    process.env.APP_PASSWORD = "hunter2";
    expect(passwordOk("hunter2")).toBe(true);
    expect(passwordOk("hunter")).toBe(false);
    expect(passwordOk("")).toBe(false);
    expect(passwordOk(undefined)).toBe(false);
  });

  it("rejects expired and tampered tokens", () => {
    process.env.APP_PASSWORD = "hunter2";
    const old = makeToken(Date.now() - 13 * 3600 * 1000);
    expect(tokenOk(old)).toBe(false);
    const [exp, sig] = makeToken().split(".");
    expect(tokenOk(`${Number(exp) + 99999}.${sig}`)).toBe(false);
  });

  it("a token signed under one secret fails under another", () => {
    process.env.APP_PASSWORD = "hunter2";
    const t = makeToken();
    process.env.SESSION_SECRET = "different";
    expect(tokenOk(t)).toBe(false);
  });
});
