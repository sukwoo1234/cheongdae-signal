import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmModal } from "@/components/ConfirmModal";

const card = { id: "fixture", one_liner: "카페 친구", color: "pink" } as const;
let el: HTMLDivElement;
let root: Root;
const cancel = vi.fn();
const confirm = vi.fn();

function show(open = true, loading = false, onCancel = cancel) {
  act(() => root.render(
    <React.StrictMode>
      <ConfirmModal card={open ? card : null} loading={loading} onCancel={onCancel} onConfirm={confirm} />
    </React.StrictMode>,
  ));
}

function key(key = "Escape", init: KeyboardEventInit = {}, handled = false) {
  const ev = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  if (handled) ev.preventDefault();
  act(() => { document.body.dispatchEvent(ev); });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
});

afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

describe("카드 확인창 키보드 동작", () => {
  it("아직 전환 중인 다음 화면의 취소 함수를 현재 대화상자에서 부르지 않는다", async () => {
    const future = vi.fn();
    const wait = new Promise<never>(() => {});
    const pause = vi.fn();
    function PendingView(): never {
      pause();
      throw wait;
    }
    function scene(next: boolean) {
      return (
        <React.Suspense fallback={<div>대기</div>}>
          <ConfirmModal card={card} loading={false} onCancel={next ? future : cancel} onConfirm={confirm} />
          {next ? <PendingView /> : null}
        </React.Suspense>
      );
    }
    await act(async () => { root.render(scene(false)); });
    await act(async () => { React.startTransition(() => root.render(scene(true))); });
    expect(pause).toHaveBeenCalled();
    expect(el.querySelector('[role="dialog"]')).not.toBeNull();
    key();
    expect(future).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
  it("다른 곳에 포커스가 있어도 Esc 한 번에 취소 한 번만 호출한다", () => {
    show();
    key();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });
  it("닫힌 상태에서는 무시하고 다시 열린 뒤 동작한다", () => {
    show(false);
    key();
    show();
    key();
    show(false);
    key();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
  it("요청 중 취소를 막고 요청이 끝나면 다시 허용한다", () => {
    show();
    show(true, true);
    key();
    expect(cancel).not.toHaveBeenCalled();
    show();
    key();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
  it("연속 키 입력, 한글 조합, 처리된 입력, 다른 키를 무시한다", () => {
    show();
    key("Escape", { repeat: true });
    key("Escape", { isComposing: true });
    key("Escape", {}, true);
    key("Enter");
    expect(cancel).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
  it("새 취소 함수를 사용하고 컴포넌트를 제거한 뒤에는 호출하지 않는다", () => {
    const next = vi.fn();
    show();
    show(true, false, next);
    key();
    act(() => root.render(null));
    key();
    expect(cancel).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });
  it("기존 닫기·취소·확인·바깥 클릭 동작을 유지한다", () => {
    show();
    const click = (text: string) => Array.from(el.querySelectorAll("button")).find(b => b.textContent === text)!.click();
    act(() => {
      el.querySelector<HTMLButtonElement>('button[aria-label="닫기"]')!.click();
      click("취소");
      click("확인하기");
      el.querySelector('[role="dialog"]')!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(cancel).toHaveBeenCalledTimes(3);
    expect(confirm).toHaveBeenCalledTimes(1);
    show(true, true);
    act(() => {
      el.querySelector<HTMLButtonElement>('button[aria-label="닫기"]')!.click();
      click("취소");
      click("확인 중...");
      el.querySelector('[role="dialog"]')!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(cancel).toHaveBeenCalledTimes(3);
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});
