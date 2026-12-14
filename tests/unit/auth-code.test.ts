import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ cookies: vi.fn(), finish: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("@/lib/auth-flow", () => ({ finishSignIn: mocks.finish }));

import { POST as check } from "@/app/api/auth/check-code-state/route";
import { POST as finish } from "@/app/api/auth/finish-code/route";
import { createLoginEmailProof, LOGIN_EMAIL_PROOF_COOKIE, LOGIN_STATE_COOKIE, LOGIN_STATE_TTL_SECONDS } from "@/lib/auth-state";

const student = "student@cju.ac.kr";
const state = "a".repeat(43);
let cookieValues: Record<string, string>;

function request(email = student, ajax = true) {
  return new Request("https://test.invalid/auth", {
    method: "POST",
    headers: ajax ? { "X-Requested-With": "XMLHttpRequest", "Content-Type": "application/json" } : {},
    body: JSON.stringify({ email }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-25T12:00:00Z"));
  vi.stubEnv("NEXT_PUBLIC_EMAIL_CODE_LOGIN_ENABLED", "true");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "local-test-signing-key");
  cookieValues = {
    [LOGIN_STATE_COOKIE]: state,
    [LOGIN_EMAIL_PROOF_COOKIE]: createLoginEmailProof(state, student),
  };
  mocks.cookies.mockResolvedValue({
    get: (name: string) => ({ value: cookieValues[name] }),
  });
  mocks.finish.mockResolvedValue("/onboarding");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("email code browser binding", () => {
  it("checks the requesting browser and forwards only the bound email to common sign-in", async () => {
    expect(await (await check(request(" STUDENT@CJU.AC.KR "))).json()).toEqual({ matches: true });
    const response = await finish(request());
    expect(await response.json()).toEqual({ next: "/onboarding" });
    expect(mocks.finish).toHaveBeenCalledExactlyOnceWith(state, student);
  });

  it.each(["no cookie", "new request state", "other school address", "outside school", "expired proof", "edited deadline"] as const)("rejects %s", async (scenario) => {
    let email = student;
    if (scenario === "no cookie") cookieValues = {};
    if (scenario === "new request state") cookieValues[LOGIN_STATE_COOKIE] = "b".repeat(43);
    if (scenario === "other school address") email = "other@cju.ac.kr";
    if (scenario === "outside school") email = "other@example.com";
    if (scenario === "expired proof") vi.setSystemTime(Date.now() + LOGIN_STATE_TTL_SECONDS * 1000);
    if (scenario === "edited deadline") {
      const [, signature] = cookieValues[LOGIN_EMAIL_PROOF_COOKIE].split(".");
      cookieValues[LOGIN_EMAIL_PROOF_COOKIE] = String(Date.now() + 900_000) + "0." + signature;
    }
    expect(await (await check(request(email))).json()).toEqual({ matches: false });
    expect((await finish(request(email))).status).toBe(400);
    expect(mocks.finish).not.toHaveBeenCalled();
  });

  it("requires a same-origin AJAX request before checking cookies", async () => {
    expect((await check(request(student, false))).status).toBe(403);
    expect((await finish(request(student, false))).status).toBe(403);
    expect(mocks.cookies).not.toHaveBeenCalled();
  });

  it("keeps both code endpoints unavailable when the feature is off", async () => {
    vi.stubEnv("NEXT_PUBLIC_EMAIL_CODE_LOGIN_ENABLED", "false");
    expect((await check(request())).status).toBe(404);
    expect((await finish(request())).status).toBe(404);
    expect(mocks.finish).not.toHaveBeenCalled();
  });
});
