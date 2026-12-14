import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { isAllowedCJUEmail } from "@/lib/validation/email";
import { isSecureCookieEnvironment } from "@/lib/supabase/cookie-options";

export const LOGIN_STATE_COOKIE = "cd_login_state";
export const LOGIN_EMAIL_PROOF_COOKIE = "cd_login_email";
export const LOGIN_STATE_TTL_SECONDS = 15 * 60;

export function createLoginState(): string {
  return randomBytes(32).toString("base64url");
}

export function loginStateCookieOptions(maxAge = LOGIN_STATE_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isSecureCookieEnvironment(),
    path: "/",
    maxAge,
  };
}

export function matchesLoginState(expected: string | undefined, provided: string | undefined): boolean {
  if (!expected || !provided) return false;

  const expectedBytes = Buffer.from(expected, "utf8");
  const providedBytes = Buffer.from(provided, "utf8");
  if (expectedBytes.length !== providedBytes.length) return false;

  return timingSafeEqual(expectedBytes, providedBytes);
}

function signLoginEmail(state: string, email: string, expiresAt: string): string {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update(JSON.stringify(["email-code", state, email, expiresAt]))
    .digest("hex");
}

export function createLoginEmailProof(state: string, email: string): string {
  const expiresAt = String(Date.now() + LOGIN_STATE_TTL_SECONDS * 1000);
  return expiresAt + "." + signLoginEmail(state, email, expiresAt);
}

export async function readEmailCodeLogin(request: Request) {
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!isAllowedCJUEmail(email)) return null;

  const cookieStore = await cookies();
  const state = cookieStore.get(LOGIN_STATE_COOKIE)?.value;
  const proof = cookieStore.get(LOGIN_EMAIL_PROOF_COOKIE)?.value;
  const parts = proof?.match(/^([0-9]{1,15})\.([a-f0-9]{64})$/);
  if (!state || !parts || Number(parts[1]) <= Date.now()) return null;

  const expected = signLoginEmail(state, email, parts[1]);
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(parts[2], "hex"))
    ? { state, email }
    : null;
}
