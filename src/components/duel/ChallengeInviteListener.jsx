import React, { useEffect, useRef, useState, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { useSocket } from "../../context/SocketProvider";
import { SERVER_EVENTS } from "../../lib/socketEvents";
import {
  useAcceptChallenge,
  useDeclineChallenge,
} from "../../hooks/api/useDuel";
import { showToast } from "../../lib/toast";
import { serverNow } from "../../lib/serverClock";
import { isBusyPath } from "../../lib/duelScreens";
import {
  Avatar,
  RankBadge,
  HeadToHead,
  useCountdown,
  SUBJECT_ICONS,
  titleCase,
} from "./DuelPrimitives";

/**
 * The live challenge prompt.
 *
 * Mounted once in App, above every route, because the requirement is that an
 * invited learner is prompted *wherever they are* — a modal that only appeared
 * on the dashboard pages missed every rematch asked for on a result page. The
 * exceptions are a match, a practice and an exam: there it waits until they are
 * done.
 *
 * If the prompt runs out nothing is lost: the invite stays in the Arena for the
 * rest of its hour, so this is a courtesy, never the only way to see it.
 */
const ChallengeInviteListener = () => {
  const { subscribe, connected } = useSocket();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const [invite, setInvite] = useState(null);
  // A live match of ours that has been accepted while we are busy elsewhere.
  const [waitingMatch, setWaitingMatch] = useState(null);

  const acceptMutation = useAcceptChallenge();
  const declineMutation = useDeclineChallenge();

  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const busy = isBusyPath(pathname);

  useEffect(() => {
    if (!connected) return undefined;

    const drop = (payload) => {
      const gone = (current) =>
        current?.challengeId === payload?.challengeId ? null : current;
      setInvite(gone);
      setWaitingMatch(gone);
    };

    const unsubs = [
      subscribe(SERVER_EVENTS.CHALLENGE_INVITED, (payload) => {
        setInvite(payload);
        queryClient.invalidateQueries({ queryKey: ["challenges"] });
      }),

      // The challenger cancelled or it timed out while the prompt was open —
      // close it rather than letting them accept something that is gone.
      subscribe(SERVER_EVENTS.CHALLENGE_CANCELLED, drop),
      subscribe(SERVER_EVENTS.CHALLENGE_EXPIRED, drop),
      subscribe(SERVER_EVENTS.DUEL_CANCELLED, drop),

      // Somebody took on our live challenge, and is in the lobby now.
      subscribe(SERVER_EVENTS.CHALLENGE_ACCEPTED, (payload) => {
        if (payload?.format !== "live") return;
        const path = `/duel/${payload.challengeId}`;
        if (pathRef.current === path) return;
        if (isBusyPath(pathRef.current)) setWaitingMatch(payload);
        else navigate(path);
      }),

      // Quick Match found someone: straight to the pre-match lobby. The queue
      // screen takes itself there.
      subscribe(SERVER_EVENTS.DUEL_MATCHED, (payload) => {
        if (!payload?.challengeId) return;
        if (pathRef.current === "/duel/queue") return;
        if (isBusyPath(pathRef.current)) return;
        navigate(`/duel/${payload.challengeId}`);
      }),
    ];

    return () => unsubs.forEach((off) => off());
  }, [connected, subscribe, navigate, queryClient]);

  // Arriving at the match by any route answers the prompt about it.
  useEffect(() => {
    setWaitingMatch((current) =>
      current && pathname.startsWith(`/duel/${current.challengeId}`) ? null : current,
    );
  }, [pathname]);

  const dismiss = useCallback(() => setInvite(null), []);

  const handleAccept = async () => {
    if (!invite) return;
    try {
      const result = await acceptMutation.mutateAsync(invite.challengeId);
      setInvite(null);
      navigate(`/duel/${invite.challengeId}`, { state: { format: result?.format } });
    } catch {
      setInvite(null);
    }
  };

  const handleDecline = async () => {
    if (!invite) return;
    try {
      await declineMutation.mutateAsync(invite.challengeId);
      showToast.success("Challenge declined.");
    } catch {
      // The mutation surfaced the reason.
    } finally {
      setInvite(null);
    }
  };

  return (
    <AnimatePresence>
      {invite && !busy && !waitingMatch && (
        <InvitePrompt
          key={invite.challengeId}
          invite={invite}
          onAccept={handleAccept}
          onDecline={handleDecline}
          onExpire={dismiss}
          busy={acceptMutation.isPending || declineMutation.isPending}
        />
      )}
      {waitingMatch && (
        <JoinPrompt
          key={`join-${waitingMatch.challengeId}`}
          match={waitingMatch}
          onJoin={() => navigate(`/duel/${waitingMatch.challengeId}`)}
          onDismiss={() => setWaitingMatch(null)}
        />
      )}
    </AnimatePresence>
  );
};

/** Across the top, so it can be ignored mid-question. */
const JoinPrompt = ({ match, onJoin, onDismiss }) => {
  const remaining = useCountdown(match.readyBy, { onExpire: onDismiss });

  return (
    <motion.div
      initial={{ opacity: 0, y: -24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -24 }}
      className="fixed inset-x-0 top-0 z-[60] mx-auto w-full max-w-md p-3"
    >
      <div className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-2xl ring-1 ring-gray-100">
        <Avatar user={match.opponent} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-gray-900">
            {match.opponent?.username || "Your opponent"} accepted
          </p>
          <p className="text-xs text-gray-500">
            {remaining > 0 ? `${remaining}s to join the match` : "Starting…"}
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="px-2 py-2 text-xs font-semibold text-gray-500"
        >
          Not now
        </button>
        <button
          type="button"
          onClick={onJoin}
          className="rounded-full bg-[#16956C] px-4 py-2 text-xs font-bold text-white"
        >
          Join
        </button>
      </div>
    </motion.div>
  );
};

const InvitePrompt = ({ invite, onAccept, onDecline, onExpire, busy }) => {
  const { challenger, challengerProfile, terms, headToHead } = invite;
  const promptSeconds = invite.promptSeconds || 60;

  // The prompt lasts a minute from when it appears. The invite itself lasts
  // longer, but nobody wants this in front of them for an hour.
  const [closesAt] = useState(
    () =>
      new Date(
        Math.min(
          serverNow() + promptSeconds * 1000,
          new Date(invite.expiresAt).getTime() || Infinity,
        ),
      ),
  );
  const remaining = useCountdown(closesAt, { onExpire });
  const fraction = Math.min(1, remaining / promptSeconds);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-4 sm:items-center">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/60"
      />

      <motion.div
        initial={{ opacity: 0, y: 40, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 40, scale: 0.95 }}
        transition={{ type: "spring", damping: 22, stiffness: 260 }}
        className="relative z-10 w-full max-w-[360px] overflow-hidden rounded-3xl bg-white shadow-2xl"
      >
        <div className="relative bg-gradient-to-br from-[#16956C] to-[#1B7A93] px-5 pb-6 pt-5 text-white">
          <p className="text-[11px] font-semibold uppercase tracking-widest opacity-80">
            Challenge incoming
          </p>

          <div className="mt-3 flex items-center gap-3">
            <Avatar user={challenger} size={52} ring="rgba(255,255,255,0.5)" />
            <div className="min-w-0">
              <p className="truncate text-lg font-extrabold">
                {challenger?.username || "A learner"}
              </p>
              {challengerProfile?.tier && (
                // On white: a tier's own colour disappears into this card's.
                <span className="inline-flex rounded-full bg-white">
                  <RankBadge
                    tier={challengerProfile.tier}
                    rating={challengerProfile.rating}
                  />
                </span>
              )}
            </div>
          </div>

          {headToHead?.played > 0 && (
            <div className="mt-3 rounded-lg bg-white px-3 py-1.5 text-xs font-medium">
              <HeadToHead record={headToHead} />
            </div>
          )}

          {/* The countdown bar — a decision with a visible deadline feels
              urgent in a way a static dialog never does. */}
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white transition-all duration-300"
              style={{ width: `${fraction * 100}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] opacity-80">
            {remaining > 0
              ? `${remaining}s to respond`
              : "Moving to your Arena…"}
          </p>
        </div>

        <div className="px-5 py-4">
          <div className="mb-4 flex flex-wrap gap-1.5">
            <Chip>
              {SUBJECT_ICONS[terms?.subject] || "📚"} {titleCase(terms?.subject)}
            </Chip>
            {terms?.topic && terms.topic.toLowerCase() !== "random" && (
              <Chip>{terms.topic}</Chip>
            )}
            {terms?.format && (
              <Chip>{terms.format === "live" ? "Live, together" : "Play any time"}</Chip>
            )}
            <Chip>{terms?.questionCount} questions</Chip>
            <Chip>{terms?.perQuestionSeconds}s each</Chip>
            <Chip>{terms?.examType}</Chip>
          </div>

          <p className="mb-4 text-[11px] text-gray-500">
            Direct challenges are friendlies — they don&apos;t affect your rank.
          </p>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onDecline}
              disabled={busy}
              className="flex-1 rounded-full border border-gray-200 py-3 text-sm font-semibold text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={onAccept}
              disabled={busy}
              className="flex-[1.4] rounded-full bg-[#16956C] py-3 text-sm font-bold text-white transition-colors hover:bg-[#138055] disabled:opacity-50"
            >
              {busy ? "Starting…" : "Accept"}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

const Chip = ({ children }) => (
  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-700">
    {children}
  </span>
);

export default ChallengeInviteListener;
