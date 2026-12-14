import { NextResponse } from "next/server";
import { isEmailCodeLoginEnabled } from "@/lib/auth-code";
import { readEmailCodeLogin } from "@/lib/auth-state";
import { requireAjaxRequest } from "@/lib/csrf";

export async function POST(req: Request) {
  const csrfError = requireAjaxRequest(req);
  if (csrfError) return csrfError;
  if (!isEmailCodeLoginEnabled()) return NextResponse.json({ matches: false }, { status: 404 });

  return NextResponse.json({ matches: (await readEmailCodeLogin(req)) !== null });
}
