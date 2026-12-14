"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BoardGrid } from "@/components/BoardGrid";
import { ConfirmModal } from "@/components/ConfirmModal";
import { RevealModal } from "@/components/RevealModal";
import { CountdownBanner } from "@/components/CountdownBanner";
import { SignalLoading } from "@/components/SignalLoading";
import { SignalBrand } from "@/components/SignalBrand";
import { HandwrittenHeart } from "@/components/HandwrittenHeart";
import { Gating } from "./_components/Gating";
import { SeasonBoundary } from "@/components/SeasonBoundary";
import type { BoardCard, Gender, SessionState, MyCard, MyMatch, SlotState } from "@/lib/types";
import { isContactType, type ContactType } from "@/lib/validation/contact";

const SYNC_NOTICE = "선택 결과를 아직 확인하지 못했어요. 연결을 확인한 뒤 ‘내 매칭’에서 먼저 확인해주세요.";
const RETRY_NOTICE = "선택 결과를 아직 확인하지 못했어요. ‘내 매칭’에서 확인하거나 같은 카드를 다시 선택해주세요.";
const RECOVERED_NOTICE = "선택이 완료됐어요. ‘내 매칭’에서 확인해주세요.";

function saveUnconfirmedCard(key: string | null, cardId: string | null) {
  if (!key) return;
  try {
    if (cardId) sessionStorage.setItem(key, cardId);
    else sessionStorage.removeItem(key);
  } catch {
    // The board also tracks the choice in memory when storage is unavailable.
  }
}

export default function BoardPage() {
  return <SeasonBoundary><BoardContent /></SeasonBoundary>;
}

function BoardContent() {
  const [sessionState, setSessionState] = useState<SessionState | null>(null);
  const [myCard, setMyCard] = useState<MyCard | null>(null);
  const [pending, setPending] = useState<BoardCard | null>(null);
  const [revealed, setRevealed] = useState<{ card: BoardCard; contactValue: string; contactType: ContactType } | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [slot, setSlot] = useState<SlotState | null>(null);
  const [hasUsedSlot, setHasUsedSlot] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [targetGender, setTargetGender] = useState<Gender | null>(null);
  const ledgerState = useRef<"initial" | "initial-unavailable" | "counted" | "recovering">("initial");
  const [revealUnconfirmed, setRevealUnconfirmed] = useState(false);
  const unconfirmedCardId = useRef<string | null>(null);
  const unconfirmedStorageKey = useRef<string | null>(null);
  const revealInFlight = useRef(false);
  const loadSeqRef = useRef(0);
  const router = useRouter();

  const loadSession = useCallback(async () => {
    const response = await fetch("/api/session");
    if (response.status === 401 || response.status === 403) {
      router.replace("/");
      return false;
    }
    if (!response.ok) {
      setLoadFailed(true);
      return false;
    }

    setSessionState((await response.json()) as SessionState);
    setLoadFailed(false);
    return true;
  }, [router]);

  const loadAll = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    const [sRes, mc, mm] = await Promise.all([
      fetch("/api/session"),
      fetch("/api/cards/me").then((r) => (r.ok ? r.json() : { card: null })),
      // A failed read is not an empty history. Keep the last known count.
      fetch("/api/matches/me").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (sRes.status === 401 || sRes.status === 403) {
      router.replace("/");
      return;
    }
    // A newer refresh or a completed choice supersedes both errors and data.
    if (seq !== loadSeqRef.current) return;
    if (!sRes.ok) {
      // 예전에는 에러 응답 객체를 그대로 state에 넣어서, 렌더 중
      // state.config.threshold_male 접근이 TypeError로 터졌다.
      setLoadFailed(true);
      return;
    }
    const s: SessionState = await sRes.json();
    if (seq !== loadSeqRef.current) return;
    setLoadFailed(false);
    setSessionState(s);
    setTargetGender((current) => current ?? (s.viewer_gender === "M" ? "F" : "M"));
    setMyCard(mc.card ?? null);

    // Keep the unresolved card when returning from My Matches in this tab.
    const storageKey = mc.card?.id && s.config.event_id ? JSON.stringify(["board-unconfirmed", s.config.event_id, mc.card.id]) : null;
    if (storageKey && storageKey !== unconfirmedStorageKey.current) {
      unconfirmedStorageKey.current = storageKey;
      try {
        unconfirmedCardId.current = sessionStorage.getItem(storageKey);
      } catch {
        // Storage can be blocked by the browser. Keep tracking the choice in memory.
      }
      setRevealUnconfirmed(unconfirmedCardId.current !== null);
    }

    const remaining = mm?.slot?.remaining;
    const ledgerSynced = Number.isInteger(remaining) && remaining >= 0;
    // Only use match history as a fallback before this board has reported a count.
    const beforeCount = ledgerState.current === "initial" || ledgerState.current === "initial-unavailable";
    const matches = Array.isArray(mm?.matches) ? (mm.matches as MyMatch[]) : null;
    const matchesOnly = beforeCount && mm?.slot == null && matches !== null;
    if (!ledgerSynced && !matchesOnly) {
      ledgerState.current = beforeCount ? "initial-unavailable" : "recovering";
      setHasUsedSlot(true);
      setError(SYNC_NOTICE);
      return;
    }
    const selected = unconfirmedCardId.current ? matches?.find((match) => match.card_id === unconfirmedCardId.current) : undefined;
    // History and remaining choices are read separately. Both must reflect the choice.
    if (selected && (matchesOnly || mm.slot.used >= selected.selection_number)) {
      unconfirmedCardId.current = null;
      saveUnconfirmedCard(unconfirmedStorageKey.current, null);
      setRevealUnconfirmed(false);
      setError((message) => message === RETRY_NOTICE ? RECOVERED_NOTICE : message);
    } else if (unconfirmedCardId.current) {
      setError(RETRY_NOTICE);
    }
    if (ledgerState.current === "recovering" || ledgerState.current === "initial-unavailable") {
      setError((message) => (message === SYNC_NOTICE ? null : message));
    }
    ledgerState.current = ledgerSynced ? "counted" : "initial";
    setSlot(mm.slot ?? null);
    setHasUsedSlot(ledgerSynced ? remaining <= 0 : (matches?.length ?? 0) > 0);
  }, [router]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // 세션 상태는 보드가 열린 뒤에도 계속 바뀐다. 임계점 충족뿐 아니라 종료 시각과
  // 관리자의 강제 잠금도 새로고침 없이 반영해야 한다. 카드·매칭까지 매번 읽으면
  // 참가자가 많을 때 요청량이 커지므로 주기적으로는 가벼운 /api/session만 읽고,
  // 화면으로 돌아올 때만 선택 기회를 포함한 전체 상태를 다시 맞춘다.
  useEffect(() => {
    const refreshSessionWhenVisible = () => {
      if (document.visibilityState === "visible") void loadSession();
    };
    const refreshAllWhenVisible = () => {
      if (document.visibilityState === "visible") {
        void loadAll();
        setReloadKey((key) => key + 1);
      }
    };
    const t = setInterval(refreshSessionWhenVisible, 5000);
    window.addEventListener("focus", refreshAllWhenVisible);
    document.addEventListener("visibilitychange", refreshAllWhenVisible);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", refreshAllWhenVisible);
      document.removeEventListener("visibilitychange", refreshAllWhenVisible);
    };
  }, [loadAll, loadSession]);

  useEffect(() => {
    if (sessionState?.in_postsession) router.replace("/end");
  }, [sessionState?.in_postsession, router]);

  useEffect(() => {
    if (!slot?.next_refill_at) return;
    const delay = new Date(slot.next_refill_at).getTime() - Date.now();
    if (delay < 0) { void loadAll(); return; }
    const timer = setTimeout(() => void loadAll(), delay + 1000);
    return () => clearTimeout(timer);
  }, [slot?.next_refill_at, loadAll]);

  async function confirmReveal() {
    // React may not have disabled the button before a second click arrives.
    if (!pending || hasUsedSlot || revealInFlight.current) return;
    if (ledgerState.current === "recovering" || ledgerState.current === "initial-unavailable") return;
    const retrying = unconfirmedCardId.current !== null;
    const storageKey = unconfirmedStorageKey.current;
    if (retrying && unconfirmedCardId.current !== pending.id) return;
    revealInFlight.current = true;
    setRevealing(true);
    setError(null);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch("/api/matches", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        body: JSON.stringify({ card_id: pending.id }),
        signal: controller.signal,
      });
      if (res.status >= 500) throw new Error("UNCONFIRMED_REVEAL");
      const data = await res.json();
      if (res.ok) {
        if (typeof data.instagram_id !== "string" || !isContactType(data.contact_type)) {
          throw new Error("INVALID_REVEAL_RESPONSE");
        }
        loadSeqRef.current += 1;
        setRevealed({ card: pending, contactValue: data.instagram_id, contactType: data.contact_type });
        setPending(null);
        if (retrying) {
          unconfirmedCardId.current = null;
          saveUnconfirmedCard(storageKey, null);
          setRevealUnconfirmed(false);
          setSlot(null);
          setHasUsedSlot(true);
          void loadAll().catch(() => setError(SYNC_NOTICE));
        } else if (slot) {
          const remaining = Math.max(0, slot.remaining - 1);
          const baseRemaining = Math.max(0, (slot.base_remaining ?? 0) - 1);
          const bonusRemaining = Math.max(0, (slot.bonus_remaining ?? 0) - ((slot.base_remaining ?? 0) > 0 ? 0 : 1));
          setSlot({ ...slot, used: slot.used + 1, remaining, base_remaining: baseRemaining, bonus_remaining: bonusRemaining });
          setHasUsedSlot(remaining <= 0);
        } else {
          setHasUsedSlot(true);
        }
      } else {
        const msgs: Record<string, string> = {
          SLOT_ALREADY_USED: "이미 슬롯을 사용했어요",
          CARD_ALREADY_VIEWED: "이미 선택한 카드예요. ‘내 매칭’에서 확인해주세요.",
          BOARD_CLOSED: "보드가 닫혀있어요",
          CARD_HIDDEN: "이 카드는 더 이상 볼 수 없어요",
          SAME_GENDER: "이 카드는 열 수 없어요",
          CANNOT_VIEW_OWN_CARD: "내 카드는 열 수 없어요",
          CARD_FULL: "이 카드는 마감됐어요. 다른 카드를 골라주세요",
          NO_CARD: "먼저 내 카드를 등록해야 슬롯이 생겨요",
          BANNED: "이용이 제한된 계정이에요",
          SEASON_CONSENT_REQUIRED: "운영 변경 안내에 동의한 뒤 이용해주세요. 새로고침하면 안내가 표시됩니다.",
        };
        if (retrying && (data.error === "CARD_ALREADY_VIEWED" || data.error === "SLOT_ALREADY_USED")) {
          setPending(null);
          void loadAll().catch(() => setError(SYNC_NOTICE));
        }
        setError(msgs[data.error] || "확인 실패");
      }
    } catch {
      // The server may already have spent a choice even if its response was lost.
      // A read before the server commits cannot unlock other cards. Retrying this
      // card is safe because the server allows only one match per viewer and card.
      unconfirmedCardId.current = pending.id;
      saveUnconfirmedCard(storageKey, pending.id);
      setRevealUnconfirmed(true);
      setPending(null);
      setHasUsedSlot(true);
      setError(RETRY_NOTICE);
      setReloadKey((key) => key + 1);
      void loadAll().catch(() => setError(SYNC_NOTICE));
    } finally {
      clearTimeout(timeout);
      revealInFlight.current = false;
      setRevealing(false);
    }
  }

  if (loadFailed) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-gray-700">지금은 정보를 불러올 수 없어요.</p>
        <button
          onClick={() => { setLoadFailed(false); loadAll(); }}
          className="text-xs font-semibold text-blue-600 underline"
        >
          다시 시도
        </button>
      </main>
    );
  }

  if (!sessionState) {
    return <SignalLoading message="보드의 새로운 카드들을 준비하고 있어요." />;
  }
  if (sessionState.in_postsession) return null;

  if (!sessionState.board_open) {
    return (
      <Gating
        state={sessionState}
        myCard={myCard ? { one_liner: myCard.one_liner, color: myCard.color } : null}
      />
    );
  }

  return (
    <main
      className="relative min-h-screen bg-[#edf5ff] bg-cover bg-center bg-fixed"
      style={{ backgroundImage: "url('/hero-campus.webp')" }}
    >
      <div className="pointer-events-none fixed inset-0 bg-[linear-gradient(180deg,rgba(237,246,255,.72),rgba(255,255,255,.88)_45%,rgba(255,247,249,.68))]" />
      <CountdownBanner endsAt={sessionState.config.ends_at} />
      <header className="sticky top-0 z-10 border-b border-white/80 bg-white/80 px-4 py-3 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/board" className="hidden sm:block"><SignalBrand compact /></Link>
            {revealUnconfirmed && <span className="shrink-0 text-xs text-[#526783]">선택 결과 확인 중</span>}
            {slot && !revealUnconfirmed && (
              <span
                aria-label={`선택 기회 ${slot.remaining}회 남음`}
                className={`inline-flex shrink-0 rounded-full border px-2 py-1 text-[10px] font-bold ${
                  slot.remaining > 0
                    ? "border-[#cfdcf0] bg-[#f3f7fd] text-[#45658e]"
                    : "border-[#e1e6ed] bg-[#f6f7f9] text-[#8a96a6]"
                }`}
              >
                <span className="hidden min-[520px]:inline">선택&nbsp;</span>기회 {slot.remaining}회<span className="hidden sm:inline">&nbsp;남음</span>
              </span>
            )}
          </div>
          <nav className="flex shrink-0 gap-1 text-xs font-semibold">
            <Link href="/my/matches" className="rounded-lg bg-[#071b33] px-3 py-2 text-white">내 매칭</Link>
            <Link href="/my/card" className="rounded-lg px-3 py-2 text-[#526176] hover:bg-[#eef2f6]">내 카드</Link>
          </nav>
        </div>
      </header>

      <div className="relative mx-auto max-w-6xl px-3 py-5 sm:px-5 sm:py-7">
        {sessionState.config.continuous_mode && (
          <div className="mb-4 rounded-2xl border border-white bg-white/85 px-4 py-3 text-center text-xs leading-5 text-[#526783]">
            <p><strong>매주 월요일 0시, 기본 선택권 2회 갱신</strong> · 두 보드 합산 · 미사용 기본 기회는 이월되지 않아요.</p>
            <p>카드는 계속 유지돼요. 내 카드에서 수정·숨김·다시 공개할 수 있어요.</p>
            {slot && !revealUnconfirmed && <p>이번 주 기본 {slot.base_remaining ?? 0}회 · 관리자 추가 {slot.bonus_remaining ?? 0}회 남음</p>}
            <p className="mt-1 text-[10px]">운영 종료: {new Date(sessionState.config.ends_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} (한국시간)</p>
          </div>
        )}
        {sessionState.config.board_mode === "selectable" && (
          <div className="mx-auto mb-3 flex w-fit rounded-2xl border border-white/90 bg-white/80 p-1 shadow-sm backdrop-blur">
            {(["M", "F"] as const).map((gender) => (
              <button
                key={gender}
                type="button"
                onClick={() => setTargetGender(gender)}
                aria-pressed={targetGender === gender}
                className={`rounded-xl px-5 py-2 text-sm font-bold transition ${
                  targetGender === gender
                    ? "bg-[#0b2b4c] text-white shadow-md"
                    : "text-[#71839d] hover:bg-white/80"
                }`}
              >
                {gender === "M" ? "남성" : "여성"}
              </button>
            ))}
          </div>
        )}
        <div className="mb-4 px-1 text-center sm:text-left">
          <p className="text-xs text-[#7186a3]">카드를 열면 선택 기회가 사용되고 상대가 등록한 정보가 공개됩니다.</p>
          <h1 className="signal-handwriting mt-7 text-[38px] font-normal leading-[1.12] tracking-normal text-[#4e6f9b] sm:text-[48px]">
            <span className="inline-block -translate-y-[.12em]">좋은 인연이</span>
            <br className="sm:hidden" />{" "}
            <span className="whitespace-nowrap">
              <span className="inline-block -translate-y-[.12em]">기다리고 있어요</span>{" "}
              <HandwrittenHeart className="inline-block h-[.92em] w-[1.12em] -translate-y-[.02em] align-baseline overflow-visible" />
            </span>
          </h1>
          <p className="mt-2 text-[9px] font-semibold tracking-[0.28em] text-[#7187a7]">CHEONGJU UNIVERSITY</p>
        </div>
        <BoardGrid
          reloadKey={reloadKey}
          targetGender={sessionState.config.board_mode === "selectable" ? (targetGender ?? undefined) : undefined}
          onCardClick={(c) => {
            if (ledgerState.current === "recovering" || ledgerState.current === "initial-unavailable") {
              setError(SYNC_NOTICE);
              return;
            }
            if (unconfirmedCardId.current && unconfirmedCardId.current !== c.id) {
              setError(RETRY_NOTICE);
              return;
            }
            if (hasUsedSlot) {
              setError(sessionState.config.continuous_mode ? "이번 주 선택 기회를 모두 사용했어요. 월요일 0시에 기본 2회가 갱신됩니다." : "슬롯을 이미 사용했어요. '내 매칭'에서 확인하세요.");
              return;
            }
            setPending(c);
          }}
        />
      </div>

      <ConfirmModal card={pending} onConfirm={confirmReveal} onCancel={() => setPending(null)} loading={revealing} />
      {revealed && (
        <RevealModal
          card={revealed.card}
          contactValue={revealed.contactValue}
          contactType={revealed.contactType}
          onClose={() => {
            setRevealed(null);
            setReloadKey((k) => k + 1);
            loadAll();
          }}
        />
      )}

      {error && (
        <div
          role="alert"
          className="fixed bottom-5 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 cursor-pointer rounded-xl bg-[#c93648] px-4 py-3 text-center text-xs font-semibold text-white shadow-xl"
          onClick={() => setError(null)}
        >
          {error}
        </div>
      )}
    </main>
  );
}
