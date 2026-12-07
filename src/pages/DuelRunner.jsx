import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { motion, AnimatePresence } from "framer-motion";
import { useSocket } from "../context/SocketProvider";
import { SERVER_EVENTS, CLIENT_EVENTS } from "../lib/socketEvents";
import { duelApi, useDuelOptions } from "../hooks/api/useDuel";
import { questionHtml, explanationHtml } from "../lib/questionText";
import { showToast } from "../lib/toast";
import { normalizeError } from "../lib/apiError";
import { serverNow } from "../lib/serverClock";
import { selectPersonalInfo } from "../redux/slices/profileSlice";
import QuitConfirmationModal from "../components/QuitConfirmationModal";
import {
  Avatar,
  CountdownRing,
  Spinner,
  ErrorState,
  formatDuration,
  useCountdown,
  titleCase,
  SUBJECT_ICONS,
} from "../components/duel/DuelPrimitives";

// How long an async player reads the explanation before the next question. The
// server holds the next question's clock for the same time (asyncFeedbackMs).
const FEEDBACK_MS = 2600;

// A live round ends, waits 1.5s for answers in flight and shows its result for
// 3s. Still on the same round after this, and we have missed something.
const OVERDUE_MS = 7000;

// Matches the server, which drops anything sent sooner.
const EMOTE_COOLDOWN_MS = 5000;

/**
 * The duel itself.
 *
 * Everything on screen is derived from server state. The client never decides
 * which round it is on, how much time is left, or whether an answer was right —
 * it renders what the server says and sends what the learner tapped. That is
 * what lets a refresh, a dead socket, a logout or a server restart all resume
 * the same match without special handling for any of them.
 *
 * Live duels are driven by socket events with an HTTP poll as backstop; async
 * duels are pure request/response. The two share this component because to the
 * learner they are the same experience.
 */
const DuelRunner = () => {
  const { id: challengeId } = useParams();
  const navigate = useNavigate();
  const { subscribe, emit, connected } = useSocket();
  const { data: options } = useDuelOptions();
  const me = useSelector(selectPersonalInfo);

  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const [opponentAnswered, setOpponentAnswered] = useState(false);
  const [opponentState, setOpponentState] = useState("connected");
  const [showQuit, setShowQuit] = useState(false);
  const [emotes, setEmotes] = useState([]);
  const [emoteReady, setEmoteReady] = useState(true);
  const [loadError, setLoadError] = useState(null);
  // Over without a result: called off, expired, declined.
  const [ended, setEnded] = useState(null);

  const isLive = state?.format === "live";

  // What event handlers and timers read, so they see the present rather than
  // whatever was on screen when they were set up.
  const stateRef = useRef(null);
  const roundRef = useRef(0);
  const startsAtRef = useRef(null);
  const leavingRef = useRef(false);
  const readingRef = useRef(false);
  const timersRef = useRef(new Set());
  const emoteIdRef = useRef(0);
  stateRef.current = state;

  /** A timeout that is forgotten if the learner leaves this screen. */
  const later = useCallback((fn, ms) => {
    const timers = timersRef.current;
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);

  const goToResult = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    navigate(`/duel/${challengeId}/result`, { replace: true });
  }, [challengeId, navigate]);

  // ── Showing what the server says ───────────────────────────────────────────

  /** The only place duel state reaches the screen. */
  const show = useCallback(
    (next) => {
      if (!next) return;
      if (next.phase === "completed") {
        goToResult();
        return;
      }

      const round = next.round || 0;

      // An answer to a question asked before the round moved on.
      if (next.format === "live" && round < roundRef.current) return;

      // Or before the countdown began: it never un-begins.
      if (next.phase === "lobby") {
        next = { ...next, startsAt: next.startsAt || startsAtRef.current };
      }

      // Only a new round clears what the learner has done on this one.
      if (round !== roundRef.current) {
        roundRef.current = round;
        setSelected(null);
        setFeedback(null);
        setTimeUp(false);
        setOpponentAnswered(false);
      }
      if (next.yourPick?.round === round && next.yourPick.selectedOptionId != null) {
        setSelected(next.yourPick.selectedOptionId);
      }

      setState(next);
    },
    [goToResult],
  );

  /** Handles the failures that settle the matter. True when it was one. */
  const settle = useCallback(
    (error) => {
      const { status, message } = normalizeError(error, "Could not open that duel.");
      const code = error?.response?.data?.code;

      if (code === "INVITE_PENDING") {
        navigate(`/challenges/${challengeId}`, { replace: true });
        return true;
      }
      if (status === 410) {
        setEnded({ title: message });
        return true;
      }
      if (status === 403 || status === 404) {
        if (!error?.handledByUpgradeFlow) showToast.error(message);
        navigate("/challenges", { replace: true });
        return true;
      }
      return false;
    },
    [challengeId, navigate],
  );

  // ── Loading and resume ─────────────────────────────────────────────────────
  const load = useCallback(async () => {
    try {
      const next = await duelApi.start(challengeId);
      setLoadError(null);
      show(next);
    } catch (error) {
      // A duel that genuinely is not ours or no longer exists is settled — go
      // back to the Arena. Anything else (a dropped connection, a server
      // hiccup) is very likely temporary, and throwing the learner out of a
      // match they are mid-way through would lose them the match. Show the
      // failure in place with a Retry instead.
      if (settle(error)) return;

      const { message, kind } = normalizeError(error, "Could not open that duel.");
      setLoadError({
        message,
        body:
          kind === "network"
            ? "Your connection dropped. Your place in the duel is held on the server — reconnect and pick up where you left off."
            : "Your progress is saved on the server. Try again in a moment.",
      });
    } finally {
      setLoading(false);
    }
  }, [challengeId, settle, show]);

  useEffect(() => {
    load();
  }, [load]);

  /**
   * Brings this screen back into line with the server, quietly: a moment of
   * disagreement is ordinary duel timing, not something to tell anyone about.
   */
  const sync = useCallback(async () => {
    try {
      show(await duelApi.state(challengeId));
    } catch (error) {
      settle(error);
    }
  }, [challengeId, settle, show]);

  // Being on this screen is what tells the server we are here, and leaving it
  // is what starts the opponent's "reconnecting" window. A reconnect may have
  // missed rounds — or the end of the match — so it asks what happened.
  useEffect(() => {
    if (!connected || !challengeId) return undefined;
    emit(CLIENT_EVENTS.DUEL_SUBSCRIBE, { challengeId });
    if (stateRef.current?.format === "live") sync();
    return () => emit(CLIENT_EVENTS.DUEL_AWAY, { challengeId });
  }, [connected, challengeId, emit, sync]);

  // Coming back to the app after the phone slept, or the network returning.
  useEffect(() => {
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      if (stateRef.current?.format === "live") sync();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [sync]);

  // ── Live events ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!connected) return undefined;

    const on = (event, handler) =>
      subscribe(event, (payload) => {
        if (payload?.challengeId === challengeId) handler(payload);
      });

    const unsubs = [
      on(SERVER_EVENTS.DUEL_ROUND, (payload) =>
        show({
          ...(stateRef.current || {}),
          phase: "playing",
          format: "live",
          round: payload.round,
          totalRounds: payload.totalRounds,
          question: payload.question,
          yourPick: null,
          roundStartedAt: payload.roundStartedAt,
          roundEndsAt: payload.roundEndsAt,
        }),
      ),

      on(SERVER_EVENTS.DUEL_OPPONENT_ANSWERED, (payload) => {
        if (payload.round === roundRef.current) setOpponentAnswered(true);
      }),

      on(SERVER_EVENTS.DUEL_ROUND_RESULT, (payload) => {
        if (payload.round < roundRef.current) return;
        // Both answers reveal together — never before the round closes, or a
        // fast answerer could read their opponent's pick.
        if (payload.you?.selectedOptionId != null) {
          setSelected(payload.you.selectedOptionId);
        }
        setFeedback({
          correctOptionId: payload.correctOptionId,
          explanation: payload.explanation,
          you: payload.you,
          opponent: payload.opponent,
        });
        setState(
          (prev) =>
            prev && {
              ...prev,
              you: { ...prev.you, ...payload.standing?.you },
              opponent: prev.opponent && {
                ...prev.opponent,
                ...payload.standing?.opponent,
              },
            },
        );
      }),

      on(SERVER_EVENTS.DUEL_OPPONENT_STATE, (payload) => {
        setOpponentState(payload.state);
        if (payload.state === "reconnecting") {
          showToast.info("Your opponent dropped — waiting for them to come back.");
        }
      }),

      on(SERVER_EVENTS.DUEL_EMOTE, (payload) => floatEmote(payload.emoteId, false)),

      on(SERVER_EVENTS.DUEL_COUNTDOWN, (payload) => {
        startsAtRef.current = payload.startsAt;
        setState((prev) => prev && { ...prev, startsAt: payload.startsAt });
      }),

      on(SERVER_EVENTS.DUEL_COMPLETED, () => {
        // An async player still reading their last explanation goes on from
        // there by themselves.
        if (!readingRef.current) later(goToResult, 600);
      }),

      on(SERVER_EVENTS.DUEL_CANCELLED, (payload) => {
        if (leavingRef.current) return;
        setEnded(
          payload.reason === "left"
            ? { title: "Your opponent left before it started" }
            : payload.youWereReady
              ? { title: "Your opponent didn't show up" }
              : { title: "You didn't join in time" },
        );
      }),

      // Waiting on an invite: it was answered one way or the other.
      on(SERVER_EVENTS.CHALLENGE_ACCEPTED, sync),
      on(SERVER_EVENTS.CHALLENGE_DECLINED, sync),
      on(SERVER_EVENTS.CHALLENGE_EXPIRED, sync),
    ];

    return () => unsubs.forEach((off) => off());
    // floatEmote only touches refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, challengeId, subscribe, show, sync, later, goToResult]);

  /**
   * The backstop for live events that never arrived. Polls while there is no
   * socket, so a learner behind a proxy that blocks one gets a slower duel
   * rather than a broken one; while waiting in the lobby; and whenever a round
   * has gone on longer than a round can.
   */
  useEffect(() => {
    if (!state?.phase || ended) return undefined;

    let ticks = 0;
    let busy = false;

    const id = setInterval(async () => {
      const now = stateRef.current;
      if (busy || !now) return;
      ticks += 1;

      const overdue =
        now.phase === "playing" &&
        now.roundEndsAt &&
        serverNow() > new Date(now.roundEndsAt).getTime() + OVERDUE_MS;

      const due =
        now.format === "live"
          ? !connected ||
            now.phase === "lobby" ||
            overdue ||
            (now.phase !== "playing" && ticks % 4 === 0)
          : now.phase === "waiting_for_opponent" && !connected && ticks % 5 === 0;
      if (!due) return;

      busy = true;
      await sync();
      busy = false;
    }, 2000);

    return () => clearInterval(id);
  }, [state?.phase, ended, connected, sync]);

  // ── Answering ──────────────────────────────────────────────────────────────

  /**
   * Submits one answer, surviving a transient failure.
   *
   * The server's submit is idempotent — it keys off (participant, round) and
   * replays the original mark rather than scoring twice — which is what makes
   * a blind retry safe here. Without one, a single dropped packet or a moment
   * of write contention on the challenge document showed the learner a red
   * popup mid-duel for something that would have worked on the next attempt.
   */
  const submitWithRetry = useCallback(async (round, optionId, attempts = 2) => {
    let lastError = null;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        return await duelApi.answer(challengeId, {
          round,
          selectedOptionId: optionId,
        });
      } catch (error) {
        lastError = error;
        // A 4xx is a settled answer from the server: retrying cannot change
        // it. Only a timeout, a dropped connection or a 5xx is worth a second
        // attempt.
        if (!normalizeError(error).isRetryable) break;
        if (attempt < attempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }
    }

    throw lastError;
  }, [challengeId]);

  /** Shows how an async answer went, then moves on to whatever comes next. */
  const showMark = useCallback(
    ({ answer, next }) => {
      setFeedback({
        correctOptionId: answer.correctOptionId,
        explanation: answer.explanation,
        you: answer,
        opponent: null,
      });
      setState(
        (prev) =>
          prev && {
            ...prev,
            you: {
              ...prev.you,
              correctCount: answer.correctCount,
              matchPoints: answer.matchPoints,
            },
          },
      );

      readingRef.current = true;
      later(() => {
        readingRef.current = false;
        if (next) show({ ...stateRef.current, ...next, phase: "playing" });
        // The run is over: the server says whether that means a result or a
        // wait for the opponent.
        else load();
      }, FEEDBACK_MS);
    },
    [later, load, show],
  );

  /** An answer the server would not take. */
  const answerRefused = useCallback(
    async (error) => {
      if (settle(error)) return true;
      if (normalizeError(error).status !== 409) return false;

      // "That round has already moved on" / "You have already finished your
      // run": the server is ahead of us. Catch up silently — this is duel
      // timing, not a failure.
      if (stateRef.current?.format === "live") {
        await sync();
      } else {
        setSelected(null);
        await load();
      }
      return true;
    },
    [load, settle, sync],
  );

  const handleAnswer = async (optionId) => {
    if (selected != null || submitting || feedback || timeUp) return;
    if (!state?.round) return;

    setSelected(optionId);
    setSubmitting(true);

    try {
      const result = await submitWithRetry(state.round, optionId);
      // In a live duel the reveal waits for the round to close, so all we show
      // now is that the answer is locked in.
      if (!isLive) showMark(result);
    } catch (error) {
      if (await answerRefused(error)) return;

      // Let the learner tap the same option again. Re-submitting is safe: the
      // server replays an answer it already has rather than scoring it twice.
      setSelected(null);
      showToast.apiError(error, "That answer didn't register — tap it again.");
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * The per-question clock ran out with nothing locked in. In an async run,
   * submitting null is how a miss is recorded and the learner moved on; a live
   * round is closed by the server on its own clock.
   */
  const handleExpire = useCallback(() => setTimeUp(true), []);

  useEffect(() => {
    if (!timeUp || isLive || selected != null || submitting || feedback) return;
    if (state?.phase !== "playing" || !state.round || loadError) return;

    const miss = async () => {
      setSubmitting(true);
      try {
        showMark(await submitWithRetry(state.round, null));
      } catch (error) {
        if (!(await answerRefused(error))) {
          // Offline. Opening the run again records the miss and moves on.
          setLoadError({
            message: "Your connection dropped",
            body: "Your place in the duel is held on the server — reconnect and pick up where you left off.",
          });
        }
      } finally {
        setSubmitting(false);
      }
    };
    miss();
  }, [
    timeUp,
    isLive,
    selected,
    submitting,
    feedback,
    loadError,
    state?.phase,
    state?.round,
    answerRefused,
    showMark,
    submitWithRetry,
  ]);

  // ── Emotes and leaving ─────────────────────────────────────────────────────

  const floatEmote = (emoteId, mine) => {
    emoteIdRef.current += 1;
    const entry = { id: emoteIdRef.current, emoteId, mine };
    setEmotes((prev) => [...prev, entry]);
    later(() => setEmotes((prev) => prev.filter((e) => e.id !== entry.id)), 3000);
  };

  const sendEmote = (emoteId) => {
    if (!emoteReady || !connected) return;
    emit(CLIENT_EVENTS.DUEL_EMOTE, { challengeId, emoteId });
    floatEmote(emoteId, true);
    setEmoteReady(false);
    later(() => setEmoteReady(true), EMOTE_COOLDOWN_MS);
  };

  const handleQuit = async () => {
    setShowQuit(false);
    // The server announces the result as it answers; this screen already knows
    // where it is going.
    leavingRef.current = true;

    try {
      const outcome = await duelApi.forfeit(challengeId);
      navigate(
        outcome?.status === "completed"
          ? `/duel/${challengeId}/result`
          : "/challenges",
        { replace: true },
      );
    } catch (error) {
      leavingRef.current = false;
      if (await answerRefused(error)) return;
      showToast.apiError(error, "Couldn't quit just now. Try again.");
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  const toArena = { label: "Back to the Arena", onClick: () => navigate("/challenges") };

  if (ended) {
    const quick = state?.kind === "quick";
    return (
      <ErrorState
        icon="👋"
        title={ended.title}
        body={quick ? "This match doesn't count — no RP won or lost." : undefined}
        onRetry={
          quick ? () => navigate("/duel/queue", { replace: true }) : undefined
        }
        retryLabel="Find another opponent"
        secondary={toArena}
      />
    );
  }

  if (loading) return <Spinner label="Setting up your duel…" />;

  if (loadError) {
    return (
      <ErrorState
        title={loadError.message}
        body={loadError.body}
        onRetry={() => {
          setLoading(true);
          load();
        }}
        secondary={toArena}
      />
    );
  }

  if (!state) {
    return (
      <ErrorState
        title="This duel isn't available"
        body="It may have finished or been cancelled."
        secondary={toArena}
      />
    );
  }

  const quitModal = (
    <QuitConfirmationModal
      isOpen={showQuit}
      onClose={() => setShowQuit(false)}
      onConfirm={handleQuit}
      title={
        state.phase === "playing" ? "Quit this duel?" : "Leave before it starts?"
      }
      body={quitWarning(state)}
      confirmLabel={state.phase === "playing" ? "Quit duel" : "Leave"}
      cancelLabel="Stay"
    />
  );

  if (state.phase === "waiting_for_opponent") {
    return <WaitingScreen state={state} />;
  }

  if (state.phase === "invite_pending") {
    return <InvitePendingScreen state={state} onCancel={handleQuit} />;
  }

  if (isLive && state.phase === "lobby") {
    return (
      <>
        <LobbyScreen state={state} me={me} onLeave={() => setShowQuit(true)} />
        {quitModal}
      </>
    );
  }

  const question = state.question;
  const emoteCatalogue = options?.emotes || [];

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      <DuelHeader
        state={state}
        me={me}
        opponentAnswered={opponentAnswered}
        opponentState={opponentState}
        onQuit={() => setShowQuit(true)}
        onTimeout={handleExpire}
      />

      <div className="flex-1 overflow-y-auto px-4 pb-28 pt-4">
        {!question && <Spinner label="Loading the question…" />}

        {question?.passage && (
          <div className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
            {question.passageTitle && (
              <p className="mb-1 text-sm font-bold text-gray-900">
                {question.passageTitle}
              </p>
            )}
            <div
              className="prose-sm max-h-52 overflow-y-auto text-sm leading-relaxed text-gray-700"
              dangerouslySetInnerHTML={{ __html: questionHtml(question.passage) }}
            />
          </div>
        )}

        {question && (
          <AnimatePresence mode="wait">
            <motion.div
              key={state.round}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
            >
              <div className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-gray-400">
                  Question {state.round} of {state.totalRounds}
                </p>
                {/* Some questions mean nothing without it: "choose the word
                    opposite in meaning…". */}
                {question.instruction && (
                  <p className="mb-2 text-sm italic text-gray-600">
                    {question.instruction}
                  </p>
                )}
                <div
                  className="text-base font-medium leading-relaxed text-gray-900"
                  dangerouslySetInnerHTML={{
                    __html: questionHtml(question.question),
                  }}
                />
                {question.images?.map((src) => (
                  <img
                    key={src}
                    src={src}
                    alt=""
                    className="mt-3 max-h-56 rounded-lg object-contain"
                  />
                ))}
              </div>

              <div className="space-y-2">
                {question.options?.map((option, index) => (
                  <OptionButton
                    key={`${question._id}-${index}`}
                    option={option}
                    index={index}
                    selected={selected === option.id}
                    feedback={feedback}
                    disabled={
                      selected != null || Boolean(feedback) || submitting || timeUp
                    }
                    onClick={() => handleAnswer(option.id)}
                  />
                ))}
              </div>
            </motion.div>
          </AnimatePresence>
        )}

        {/* Waiting for the other player, in a live duel. Their choice is never
            revealed here — only that they have committed to one. */}
        {isLive && !feedback && (selected != null || timeUp) && (
          <div className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm text-gray-500 shadow-sm">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#16956C]" />
            {timeUp
              ? "Time's up — revealing…"
              : opponentAnswered
                ? "Both in — revealing…"
                : "Locked in. Waiting for your opponent…"}
          </div>
        )}

        <AnimatePresence>
          {feedback && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`mt-4 rounded-2xl p-4 shadow-sm ${
                feedback.you?.isCorrect ? "bg-[#E7F7F2]" : "bg-red-50"
              }`}
            >
              <div className="mb-2 flex items-center justify-between">
                <p
                  className={`text-sm font-bold ${
                    feedback.you?.isCorrect ? "text-[#0F6E50]" : "text-red-600"
                  }`}
                >
                  {feedback.you?.isCorrect
                    ? `Correct · +${feedback.you.pointsAwarded} pts`
                    : feedback.you?.selectedOptionId == null
                      ? "Time's up"
                      : "Not quite"}
                </p>
                {feedback.opponent && (
                  <p className="text-xs text-gray-600">
                    Opponent:{" "}
                    {feedback.opponent.isCorrect ? "✅ correct" : "❌ wrong"}
                  </p>
                )}
              </div>

              {/* The explanation shows after every single round. The duel is
                  the hook; this is the reason it belongs in a study app. */}
              {feedback.explanation && (
                <div
                  className="text-sm leading-relaxed text-gray-700"
                  dangerouslySetInnerHTML={{
                    __html: explanationHtml(feedback.explanation),
                  }}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {isLive && (
        <EmoteBar
          onSend={sendEmote}
          ready={emoteReady && connected}
          floating={emotes}
          catalogue={emoteCatalogue}
        />
      )}

      {quitModal}
    </div>
  );
};

/** What quitting will actually cost, which depends on what is being quit. */
const quitWarning = (state) => {
  if (state.phase !== "playing") {
    return state.kind === "quick"
      ? "The match is called off. Leaving Quick Matches often means a wait before your next one."
      : "The match is called off.";
  }
  if (["open", "pending_direct"].includes(state.status)) {
    return "Your challenge is taken down.";
  }
  return state.terms?.ranked
    ? "Your opponent wins, and you lose rank points."
    : "Your opponent wins.";
};

// ── Header ───────────────────────────────────────────────────────────────────

const DuelHeader = ({
  state,
  me,
  opponentAnswered,
  opponentState,
  onQuit,
  onTimeout,
}) => {
  const you = state.you || {};
  const opponent = state.opponent;

  const status = !opponent
    ? null
    : opponentState === "reconnecting" || opponent.status === "disconnected"
      ? "Reconnecting…"
      : state.format === "live"
        ? opponentAnswered
          ? "Answered ✓"
          : "Thinking…"
        : opponent.status === "finished"
          ? "Finished"
          : null;

  return (
    <div className="sticky top-0 z-20 bg-white px-4 py-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={onQuit}
          className="text-xs font-semibold text-gray-400"
        >
          Quit
        </button>
        <p className="text-[11px] font-medium text-gray-500">
          {SUBJECT_ICONS[state.terms?.subject]} {titleCase(state.terms?.subject)}
          {state.format === "live" ? " · Live" : ""}
        </p>
        <span className="text-xs font-semibold text-gray-400">
          {state.round}/{state.totalRounds}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Avatar user={myAvatar(me)} size={36} />
          <div className="min-w-0">
            <p className="text-xs font-bold text-gray-900">You</p>
            <p className="text-sm font-extrabold text-[#16956C]">
              {you.correctCount ?? 0}
              <span className="text-[10px] font-medium text-gray-400">
                {" "}
                · {you.matchPoints ?? 0} pts
              </span>
            </p>
          </div>
        </div>

        <CountdownRing
          endsAt={state.roundEndsAt}
          totalSeconds={state.terms?.perQuestionSeconds || 15}
          onExpire={onTimeout}
        />

        <div className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-gray-900">
              {opponent?.username || "Opponent"}
            </p>
            {opponent?.scoreVisible && (
              <p className="text-sm font-extrabold text-gray-700">
                {opponent.matchPoints != null && (
                  <span className="text-[10px] font-medium text-gray-400">
                    {opponent.matchPoints} pts ·{" "}
                  </span>
                )}
                {opponent.correctCount ?? 0}
              </p>
            )}
            {status && (
              <p className="text-[10px] font-medium text-gray-400">{status}</p>
            )}
          </div>
          <Avatar user={opponent} size={36} />
        </div>
      </div>
    </div>
  );
};

const myAvatar = (me) => ({
  username: me?.fullName || "You",
  image: me?.avatarUrl,
});

// ── Option ───────────────────────────────────────────────────────────────────

const OptionButton = ({ option, index, selected, feedback, disabled, onClick }) => {
  const letters = ["A", "B", "C", "D", "E"];

  const isCorrect = feedback && option.id === feedback.correctOptionId;
  const isWrongPick =
    feedback && selected && option.id !== feedback.correctOptionId;

  let className = "border-gray-200 bg-white";
  if (isCorrect) className = "border-[#16956C] bg-[#E7F7F2]";
  else if (isWrongPick) className = "border-red-300 bg-red-50";
  else if (selected) className = "border-[#16956C] bg-[#E7F7F2]";

  return (
    <motion.button
      type="button"
      whileTap={disabled ? {} : { scale: 0.985 }}
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${className} ${
        disabled ? "cursor-default" : "hover:border-[#16956C]/50"
      }`}
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
          isCorrect
            ? "bg-[#16956C] text-white"
            : isWrongPick
              ? "bg-red-400 text-white"
              : selected
                ? "bg-[#16956C] text-white"
                : "bg-gray-100 text-gray-600"
        }`}
      >
        {letters[index]}
      </span>
      <span
        className="flex-1 pt-0.5 text-sm text-gray-800"
        dangerouslySetInnerHTML={{ __html: questionHtml(option.text) }}
      />
      {isCorrect && <span className="text-[#16956C]">✓</span>}
      {isWrongPick && <span className="text-red-400">✗</span>}
    </motion.button>
  );
};

// ── Supporting screens ───────────────────────────────────────────────────────

/** Both players arriving, then five seconds of seeing who you are up against. */
const LobbyScreen = ({ state, me, onLeave }) => {
  const toStart = useCountdown(state.startsAt);
  const toJoin = useCountdown(state.readyBy);
  const opponentName = state.opponent?.username || "your opponent";

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-[#16956C] to-[#1B7A93] px-6 text-center text-white">
      <p className="mb-8 text-sm uppercase tracking-widest opacity-80">
        {titleCase(state.terms?.subject)} · {state.terms?.questionCount} questions
      </p>

      <div className="mb-8 flex items-center gap-6">
        <LobbyPlayer user={myAvatar(me)} label="You" here />
        <span className="text-2xl font-extrabold opacity-50">vs</span>
        <LobbyPlayer
          user={state.opponent}
          label={opponentName}
          here={Boolean(state.startsAt || state.opponent?.ready)}
        />
      </div>

      {state.startsAt ? (
        <>
          <motion.p
            key={toStart}
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="text-8xl font-extrabold"
          >
            {toStart > 0 ? toStart : "Go"}
          </motion.p>
          <p className="mt-4 text-sm opacity-80">Get ready…</p>
        </>
      ) : (
        <>
          <p className="text-lg font-bold">Waiting for {opponentName}…</p>
          <p className="mt-1 text-sm opacity-80">
            {toJoin > 0 ? `${toJoin}s to join` : "One moment…"}
          </p>
        </>
      )}

      <button
        type="button"
        onClick={onLeave}
        className="mt-10 text-sm font-semibold opacity-80"
      >
        Leave
      </button>
    </div>
  );
};

const LobbyPlayer = ({ user, label, here }) => (
  <div className={`flex w-24 flex-col items-center ${here ? "" : "opacity-50"}`}>
    <Avatar user={user} size={72} ring={here ? "#FFFFFF" : undefined} />
    <p className="mt-2 w-full truncate text-sm font-bold">{label}</p>
    <p className="text-[11px] opacity-80">{here ? "Ready" : "Joining…"}</p>
  </div>
);

/** A live challenge nobody has accepted yet. */
const InvitePendingScreen = ({ state, onCancel }) => {
  const navigate = useNavigate();
  const remaining = useCountdown(state.expiresAt);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-6 text-center">
      <div className="mb-4 text-5xl">⏳</div>
      <h1 className="mb-2 text-xl font-extrabold text-gray-900">
        Waiting for {state.opponent?.username || "someone"} to accept
      </h1>
      <p className="mb-6 max-w-xs text-sm text-gray-500">
        You&apos;ll play this one live. You can leave this screen — we&apos;ll
        bring you in when it starts.
      </p>
      {remaining > 0 && (
        <p className="mb-6 rounded-full bg-gray-100 px-3 py-1.5 text-xs text-gray-600">
          Expires in {formatDuration(remaining)}
        </p>
      )}
      <div className="flex w-full max-w-xs flex-col gap-2">
        <button
          type="button"
          onClick={() => navigate("/challenges")}
          className="rounded-full bg-[#16956C] py-3 text-sm font-bold text-white"
        >
          Back to the Arena
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="py-2 text-sm font-semibold text-gray-500"
        >
          Cancel this challenge
        </button>
      </div>
    </div>
  );
};

const WaitingScreen = ({ state }) => {
  const navigate = useNavigate();
  const remaining = useCountdown(state.playByDeadline);
  const opponentName = state.opponent?.username || "your opponent";

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-6 text-center">
      <div className="mb-4 text-5xl">⏳</div>
      <h1 className="mb-2 text-xl font-extrabold text-gray-900">
        Your run is banked
      </h1>
      <p className="mb-1 text-sm text-gray-600">
        You scored{" "}
        <span className="font-bold text-[#16956C]">
          {state.you?.correctCount}/{state.totalRounds}
        </span>
        .
      </p>
      <p className="mb-6 max-w-xs text-sm text-gray-500">
        {!state.opponent
          ? "Your challenge is in the lobby. If nobody takes it on within the hour, it expires."
          : state.status === "pending_direct"
            ? `Waiting for ${opponentName} to accept. We'll notify you when they've played.`
            : `Waiting for ${opponentName} to play their run. We'll notify you the moment they finish.`}
      </p>

      {state.playByDeadline && remaining > 0 && (
        <p className="mb-6 rounded-full bg-gray-100 px-3 py-1.5 text-xs text-gray-600">
          They have {formatDuration(remaining)} left
        </p>
      )}

      <button
        type="button"
        onClick={() => navigate("/challenges")}
        className="w-full max-w-xs rounded-full bg-[#16956C] py-3 text-sm font-bold text-white"
      >
        Back to the Arena
      </button>
    </div>
  );
};

/** Preset lines only — no free text between learners, by design. */
const EmoteBar = ({ catalogue, onSend, floating, ready }) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <AnimatePresence>
        {floating.map((entry, index) => {
          const emote = catalogue.find((e) => e.id === entry.emoteId);
          if (!emote) return null;
          return (
            <motion.div
              key={entry.id}
              initial={{ opacity: 0, y: 20, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20 }}
              className={`fixed z-30 rounded-full bg-white px-3 py-1.5 text-xs font-semibold shadow-lg ${
                entry.mine ? "left-4" : "right-4"
              }`}
              style={{ bottom: 90 + index * 40 }}
            >
              {emote.emoji} {emote.text}
            </motion.div>
          );
        })}
      </AnimatePresence>

      <div className="fixed bottom-0 left-1/2 w-full max-w-md -translate-x-1/2 border-t border-gray-100 bg-white p-3">
        {open && (
          <div className="mb-2 grid grid-cols-3 gap-1.5">
            {catalogue.map((emote) => (
              <button
                key={emote.id}
                type="button"
                onClick={() => {
                  onSend(emote.id);
                  setOpen(false);
                }}
                className="rounded-lg bg-gray-50 px-2 py-2 text-[11px] font-medium text-gray-700"
              >
                {emote.emoji} {emote.text}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          disabled={!ready && !open}
          className="w-full rounded-full bg-gray-100 py-2 text-xs font-semibold text-gray-600 disabled:opacity-50"
        >
          {open ? "Close" : "💬 Quick chat"}
        </button>
      </div>
    </>
  );
};

export default DuelRunner;
