import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ replace: vi.fn(), fetch: vi.fn() }));
const router = { replace: mocks.replace };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/components/SeasonBoundary", () => ({ SeasonBoundary: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/CountdownBanner", () => ({ CountdownBanner: () => null }));
vi.mock("@/components/BoardGrid", () => ({ BoardGrid: ({ onCardClick }: { onCardClick: (card: object) => void }) =>
  <>
    <button onClick={() => onCardClick({ id: "target", one_liner: "카페 친구", color: "pink", gender: "F", is_new: true })}>카페 친구 선택</button>
    <button onClick={() => onCardClick({ id: "other", one_liner: "산책 친구", color: "pink", gender: "F", is_new: true })}>산책 친구 선택</button>
  </> }));
import BoardPage from "@/app/board/page";

let root: Root;
let container: HTMLDivElement;
let remaining: number;
let selected: boolean;
const targetMatch = { card_id: "target", selection_number: 1 };
const matchesPost = () => mocks.fetch.mock.calls.filter(([url, options]) => url === "/api/matches" && options?.method === "POST");
const button = (text: string) => [...container.querySelectorAll<HTMLButtonElement>("button")].find(node => node.textContent === text)!;

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", mocks.fetch);
  remaining = 1;
  selected = false;
  sessionStorage.clear();
  mocks.fetch.mockImplementation(async (url: string, options?: RequestInit) => {
    if (url === "/api/matches" && options?.method === "POST") {
      remaining = 0; // The server committed the selection before the response was lost.
      selected = true;
      throw new TypeError("Failed to fetch");
    }
    if (url === "/api/session") return Response.json({
      board_open: true, in_postsession: false, viewer_gender: "M",
      config: { event_id: "event", ends_at: "2027-01-30T14:59:00Z", board_mode: "selectable", continuous_mode: false },
    });
    if (url === "/api/cards/me") return Response.json({ card: null });
    if (url === "/api/matches/me") return Response.json({ matches: selected ? [targetMatch] : [], slot: { remaining, used: selected ? 1 : 0, base_remaining: remaining, bonus_remaining: 0 } });
    throw new Error(`Unexpected request: ${url}`);
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("card reveal network recovery", () => {
  it("blocks duplicate confirmation in the same render and ignores Escape until resynced", async () => {
    const original = mocks.fetch.getMockImplementation()!;
    const post = Promise.withResolvers<Response>();
    const check = Promise.withResolvers<Response>();
    mocks.fetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/matches" && options?.method === "POST") return post.promise;
      if (url === "/api/matches/me" && matchesPost().length) return check.promise;
      return original(url, options);
    });
    await act(async () => root.render(<BoardPage />));
    await act(async () => button("카페 친구 선택").click());
    await act(async () => {
      const ok = button("확인하기");
      ok.click();
      ok.click();
    });
    expect(matchesPost()).toHaveLength(1);
    const escape = () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); };
    await act(async () => escape());
    expect(button("확인 중...").disabled).toBe(true);
    await act(async () => { post.reject(new TypeError("Lost response")); });
    await act(async () => {
      escape();
      button("카페 친구 선택").click();
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => { check.resolve(Response.json({ matches: [targetMatch], slot: { remaining: 0, used: 1 } })); });
    await act(async () => button("카페 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[aria-label="선택 기회 0회 남음"]')).not.toBeNull();
    expect(matchesPost()).toHaveLength(1);
  });

  it("ignores a failed old refresh after a newer ledger is displayed", async () => {
    const original = mocks.fetch.getMockImplementation()!;
    const stale = Promise.withResolvers<Response>();
    await act(async () => root.render(<BoardPage />));
    let held = false;
    mocks.fetch.mockImplementation((url: string, options?: RequestInit) => {
      if (!held && url === "/api/session") {
        held = true;
        return stale.promise;
      }
      return original(url, options);
    });
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(held).toBe(true);
    await act(async () => button("카페 친구 선택").click());
    await act(async () => button("확인하기").click());
    await act(async () => { stale.resolve(new Response(null, { status: 503 })); });
    expect(container.querySelector('[aria-label="선택 기회 0회 남음"]')).not.toBeNull();
    expect(container.textContent).not.toContain("다시 시도");
  });

  it.each(["spent", "unavailable", "success"] as const)(
    "ignores a delayed pre-selection refresh when recovery is %s",
    async (recovery) => {
      const original = mocks.fetch.getMockImplementation()!;
      const delayed = Promise.withResolvers<Response>();
      await act(async () => root.render(<BoardPage />));
      let held = false;
      mocks.fetch.mockImplementation((url: string, options?: RequestInit) => {
        if (recovery === "success" && url === "/api/matches" && options?.method === "POST") {
          remaining = 0;
          return Promise.resolve(Response.json({ contact_type: "instagram", instagram_id: "sample" }));
        }
        if (url === "/api/matches/me") {
          if (!held) {
            held = true;
            return delayed.promise;
          }
          if (recovery === "unavailable") return Promise.resolve(new Response(null, { status: 503 }));
        }
        return original(url, options);
      });
      await act(async () => window.dispatchEvent(new Event("focus")));
      expect(held).toBe(true);
      await act(async () => button("카페 친구 선택").click());
      await act(async () => button("확인하기").click());
      expect(matchesPost()).toHaveLength(1);
      await act(async () => {
        delayed.resolve(Response.json({ matches: [], slot: { remaining: 1, used: 0 } }));
      });
      if (recovery === "success") {
        expect(container.querySelector('[aria-label="선택 기회 0회 남음"]')).not.toBeNull();
        await act(async () => button("보드로 돌아가기").click());
      }
      await act(async () => button("카페 친구 선택").click());
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      if (recovery !== "unavailable") {
        expect(container.querySelector('[aria-label="선택 기회 0회 남음"]')).not.toBeNull();
      } else {
        expect(container.querySelector('[role="alert"]')?.textContent).toContain("아직 확인하지 못했어요");
      }
      expect(matchesPost()).toHaveLength(1);
      // A genuinely later refresh can still restore a replenished choice.
      remaining = 1;
      mocks.fetch.mockImplementation(original);
      await act(async () => window.dispatchEvent(new Event("focus")));
      await act(async () => button("카페 친구 선택").click());
      expect(container.querySelector('[role="dialog"]')).not.toBeNull();
      expect(matchesPost()).toHaveLength(1);
    },
  );

  it("closes the dialog on a lost response and synchronizes the spent choice", async () => {
    await act(async () => root.render(<BoardPage />));
    await act(async () => button("카페 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    await act(async () => button("확인하기").click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("내 매칭");
    expect(container.textContent).not.toContain("확인 중...");
    expect(container.querySelector('[aria-label="선택 기회 0회 남음"]')).not.toBeNull();
    await act(async () => button("카페 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(matchesPost()).toHaveLength(1);
  });

  it("times out a stalled request and releases the busy dialog", async () => {
    const original = mocks.fetch.getMockImplementation()!;
    mocks.fetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/matches" && options?.method === "POST") {
        return new Promise((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
      }
      return original(url, options);
    });
    await act(async () => root.render(<BoardPage />));
    await act(async () => button("카페 친구 선택").click());
    await act(async () => button("확인하기").click());
    expect(button("확인 중...").disabled).toBe(true);
    await act(async () => vi.advanceTimersByTimeAsync(15_000));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("내 매칭");
    expect(matchesPost()).toHaveLength(1);
  });

  it("waits for the timed-out card and an up-to-date count before letting another selection through", async () => {
    vi.setSystemTime(new Date("2026-12-14T00:00:00Z"));
    const original = mocks.fetch.getMockImplementation()!;
    let used = 0;
    remaining = 2;
    mocks.fetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/matches" && options?.method === "POST") {
        return new Promise<Response>((_resolve, reject) => {
          options.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        });
      }
      if (url === "/api/cards/me") return Promise.resolve(Response.json({ card: { id: "my-card" } }));
      if (url === "/api/matches/me") return Promise.resolve(Response.json({ matches: selected ? [targetMatch] : [], slot: { remaining, used } }));
      return original(url, options);
    });
    await act(async () => root.render(<BoardPage />));
    await act(async () => button("카페 친구 선택").click());
    await act(async () => button("확인하기").click());
    await act(async () => vi.advanceTimersByTimeAsync(15_000));
    expect(matchesPost()).toHaveLength(1);
    expect(container.querySelector('[aria-label="선택 기회 2회 남음"]')).toBeNull();

    // Returning to the board in the same tab still blocks a different card.
    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => root.render(<BoardPage />));
    await act(async () => button("산책 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // History can see the late commit before the counts RPC sees it.
    selected = true;
    await act(async () => window.dispatchEvent(new Event("focus")));
    await act(async () => button("산책 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(matchesPost()).toHaveLength(1);
    remaining = 1;
    used = 1;
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(container.querySelector('[aria-label="선택 기회 1회 남음"]')).not.toBeNull();
    await act(async () => button("산책 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("lets the user retry the same card when the first request never reached the server", async () => {
    const original = mocks.fetch.getMockImplementation()!;
    mocks.fetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/matches" && options?.method === "POST") {
        if (matchesPost().length === 1) return Promise.reject(new TypeError("Offline"));
        selected = true;
        remaining = 0;
        return Promise.resolve(Response.json({ contact_type: "instagram", instagram_id: "sample" }));
      }
      return original(url, options);
    });
    await act(async () => root.render(<BoardPage />));
    await act(async () => button("카페 친구 선택").click());
    await act(async () => button("확인하기").click());
    await act(async () => button("산책 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => button("카페 친구 선택").click());
    await act(async () => button("확인하기").click());
    expect(matchesPost().map(([, options]) => JSON.parse(options.body).card_id)).toEqual(["target", "target"]);
    expect(container.querySelector('[aria-label="선택 기회 0회 남음"]')).not.toBeNull();
    expect(button("보드로 돌아가기")).toBeDefined();
  });

  it.each([200, 500])("recovers when a selection returns an incomplete or failed response (%i)", async (status) => {
    const original = mocks.fetch.getMockImplementation()!;
    mocks.fetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/matches" && options?.method === "POST") {
        remaining = 0;
        selected = true;
        return Promise.resolve(status === 200
          ? new Response('{"instagram_id":', { status })
          : Response.json({ error: "RPC_ERROR" }, { status }));
      }
      return original(url, options);
    });
    await act(async () => root.render(<BoardPage />));
    await act(async () => button("카페 친구 선택").click());
    await act(async () => button("확인하기").click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("내 매칭");
    expect(container.querySelector('[aria-label="선택 기회 0회 남음"]')).not.toBeNull();
  });

  it("keeps a spent choice blocked across failed refreshes and a zero-count recovery", async () => {
    const original = mocks.fetch.getMockImplementation()!;
    let unavailable = true;
    mocks.fetch.mockImplementation((url: string, options?: RequestInit) => {
      if (unavailable && url === "/api/matches/me" && matchesPost().length > 0) {
        return Promise.resolve(Response.json({ error: "DB_ERROR" }, { status: 500 }));
      }
      return original(url, options);
    });
    await act(async () => root.render(<BoardPage />));
    await act(async () => button("카페 친구 선택").click());
    await act(async () => button("확인하기").click());
    await act(async () => window.dispatchEvent(new Event("focus")));
    await act(async () => button("카페 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("아직 확인하지 못했어요");
    unavailable = false;
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(container.querySelector('[aria-label="선택 기회 0회 남음"]')).not.toBeNull();
    expect(container.querySelector('[role="alert"]')).toBeNull();
    unavailable = true;
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    await act(async () => button("카페 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(matchesPost()).toHaveLength(1);
  });

  it("keeps a failed or incomplete count read distinct from a valid empty history", async () => {
    const original = mocks.fetch.getMockImplementation()!;
    const reads = [
      () => Promise.reject(new TypeError("offline")),
      () => Promise.resolve(Response.json({})),
      () => Promise.resolve(Response.json({ matches: [], slot: null })),
    ];
    mocks.fetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/matches/me" && reads.length) return reads.shift()!();
      return original(url, options);
    });
    await act(async () => root.render(<BoardPage />));
    for (let step = 0; step < 2; step++) {
      await act(async () => button("카페 친구 선택").click());
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      await act(async () => { window.dispatchEvent(new Event("focus")); });
    }
    await act(async () => button("카페 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(matchesPost()).toHaveLength(0);
  });

  it("supports an initially count-free board but never replaces a known zero with missing data", async () => {
    const original = mocks.fetch.getMockImplementation()!;
    let counted = false;
    mocks.fetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/matches/me" && !counted) {
        return Promise.resolve(Response.json({ matches: [], slot: null }));
      }
      return original(url, options);
    });
    await act(async () => root.render(<BoardPage />));
    await act(async () => button("카페 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    await act(async () => button("취소").click());
    counted = true;
    remaining = 0;
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    counted = false;
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    await act(async () => button("카페 친구 선택").click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[aria-label="선택 기회 0회 남음"]')).not.toBeNull();
    expect(matchesPost()).toHaveLength(0);
  });
});
