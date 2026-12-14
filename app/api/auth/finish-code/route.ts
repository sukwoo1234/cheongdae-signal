import { NextResponse } from "next/server";
import { isEmailCodeLoginEnabled } from "@/lib/auth-code";
import { finishSignIn } from "@/lib/auth-flow";
import { readEmailCodeLogin } from "@/lib/auth-state";
import { requireAjaxRequest } from "@/lib/csrf";

export async function POST(req: Request) {
  const csrfError = requireAjaxRequest(req);
  if (csrfError) return csrfError;
  if (!isEmailCodeLoginEnabled()) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const login = await readEmailCodeLogin(req);
  if (!login) return NextResponse.json({ error: "LOGIN_EXPIRED" }, { status: 400 });

  return NextResponse.json({ next: await finishSignIn(login.state, login.email) });
}
