import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  verify: vi.fn(),
  signOut: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams("email=student%40cju.ac.kr"),
}));
vi.mock("@/components/AuthCaptcha", () => ({ AuthCaptcha: () => null }));
vi.mock("@/lib/supabase/browser", () => ({
  createClient: () => ({ auth: { verifyOtp: mocks.verify, signOut: mocks.signOut } }),
}));

import MagicLinkSent from "@/app/auth/sent/page";

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_EMAIL_CODE_LOGIN_ENABLED", "true");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", mocks.fetch);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  mocks.fetch.mockImplementation(async (url: string) => {
    return Response.json(url.endsWith("check-code-state") ? { matches: true } : { next: "/board" });
  });
  mocks.verify.mockResolvedValue({ data: { session: {}, user: { email: "student@cju.ac.kr" } }, error: null });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function enterCode(value: string) {
  const input = container.querySelector<HTMLInputElement>("#login-code")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function paste(value: string) {
  const clipboardData = new DataTransfer();
  clipboardData.setData("text/plain", value);
  container.querySelector("#login-code")!.dispatchEvent(new ClipboardEvent("paste", {
    clipboardData, bubbles: true, cancelable: true,
  }));
}

function submit() {
  container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}

describe("email code sign-in screen", () => {
  it("keeps the link instructions and hides the code form when codes are disabled", async () => {
    vi.stubEnv("NEXT_PUBLIC_EMAIL_CODE_LOGIN_ENABLED", "false");
    await act(async () => root.render(<MagicLinkSent />));
    expect(container.querySelector("#login-code")).toBeNull();
    expect(container.textContent).toContain("링크를 보냈어요");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("does not exchange a code in a browser that did not request it", async () => {
    mocks.fetch.mockResolvedValue(Response.json({ matches: false }));
    await act(async () => root.render(<MagicLinkSent />));
    await enterCode("012345");
    await act(async () => submit());
    expect(mocks.fetch.mock.calls.map(([url]) => url)).toEqual(["/api/auth/check-code-state"]);
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("이 브라우저");
  });

  it("preserves leading zeroes and verifies only once on rapid submit", async () => {
    await act(async () => root.render(<MagicLinkSent />));
    await enterCode("012 345");
    await act(async () => { submit(); submit(); });
    expect(mocks.verify).toHaveBeenCalledExactlyOnceWith({ email: "student@cju.ac.kr", token: "012345", type: "email" });
    expect(mocks.fetch.mock.calls.map(([url]) => url)).toEqual(["/api/auth/check-code-state", "/api/auth/finish-code"]);
    expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/board");
  });

  it("shows the clipboard button and fills a formatted code without auto-submitting", async () => {
    const readText = vi.spyOn(navigator.clipboard, "readText").mockResolvedValue("012-345\n");
    await act(async () => root.render(<MagicLinkSent />));
    const pasteButton = [...container.querySelectorAll("button")].find(button => button.textContent === "붙여넣기")!;
    await act(async () => pasteButton.click());
    expect(readText).toHaveBeenCalledOnce();
    expect(container.querySelector<HTMLInputElement>("#login-code")?.value).toBe("012345");
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("uses plain paste when clipboard access is denied and rejects the wrong digit count", async () => {
    vi.spyOn(navigator.clipboard, "readText").mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    await act(async () => root.render(<MagicLinkSent />));
    const pasteButton = [...container.querySelectorAll("button")].find(button => button.textContent === "붙여넣기")!;
    await act(async () => pasteButton.click());
    expect(container.querySelector("[role=alert]")?.textContent).toContain("Ctrl+V");
    await act(async () => paste("0123456"));
    expect(container.querySelector<HTMLInputElement>("#login-code")?.value).toBe("");
    await act(async () => paste("012 345"));
    expect(container.querySelector<HTMLInputElement>("#login-code")?.value).toBe("012345");
    expect(container.querySelector("[role=alert]")).toBeNull();
  });

  it("keeps the button disabled while routing after successful sign-in", async () => {
    await act(async () => root.render(<MagicLinkSent />));
    await enterCode("012345");
    await act(async () => submit());
    expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/board");
    const button = container.querySelector<HTMLButtonElement>("button[type=submit]");
    expect(button?.textContent).toBe("이동 중…");
    expect(button?.disabled).toBe(true);
    await act(async () => submit());
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("retries a temporary finish failure without consuming the code again", async () => {
    mocks.fetch
      .mockResolvedValueOnce(Response.json({ matches: true }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    await act(async () => root.render(<MagicLinkSent />));
    await enterCode("012345");
    await act(async () => submit());
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(container.querySelector("button[type=submit]")?.textContent).toBe("로그인 완료 다시 시도");
    await act(async () => submit());
    expect(mocks.verify).toHaveBeenCalledOnce();
    expect(mocks.fetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/auth/check-code-state", "/api/auth/finish-code", "/api/auth/finish-code",
    ]);
    expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/board");
  });
});
