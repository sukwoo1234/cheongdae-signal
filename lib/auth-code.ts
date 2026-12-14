export function isEmailCodeLoginEnabled(): boolean {
  return process.env.NEXT_PUBLIC_EMAIL_CODE_LOGIN_ENABLED === "true";
}

export function isEmailLoginCode(value: string): boolean {
  return /^[0-9]{6}$/.test(value);
}
