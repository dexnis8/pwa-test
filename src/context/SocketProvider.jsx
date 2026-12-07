/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  connectSocket,
  disconnectSocket,
  getSocket,
  onSocket,
  emitSocket,
  refreshSocketAuth,
} from "../lib/socket";
import { SERVER_EVENTS } from "../lib/socketEvents";
import tokenManager, { AUTH_CHANGED_EVENT } from "../lib/tokenManager";
import { showToast } from "../lib/toast";
import { track } from "../lib/analytics";
import { endSession } from "../lib/sessionEnd";
import { isBusyPath, isDuelPath } from "../lib/duelScreens";

// Notifications that change what /subscription/me or /referrals/me return, so
// those screens are fresh the moment the learner opens them.
const SUBSCRIPTION_TYPES = new Set(["subscription_activated", "payment_rejected"]);
const REFERRAL_TYPES = new Set([
  "referral_reward",
  "withdrawal_paid",
  "withdrawal_rejected",
  "subscription_activated",
]);

/**
 * Whether the screen is already saying it. A toast on top of the invite pop-up,
 * the "join your match" bar or the result page only covers what it repeats.
 */
const DUEL_OUTCOME_TYPES = new Set(["duel_result", "mission_complete", "rank_up"]);
const isAlreadyOnScreen = ({ type, data }) => {
  const path = window.location.pathname;
  if (type === "challenge_invite") return !isBusyPath(path);
  if (type === "challenge_accepted") return data?.format === "live";
  return DUEL_OUTCOME_TYPES.has(type) && isDuelPath(path);
};

// Duels already reported by this page, so a repeated event cannot count twice.
const reportedDuels = new Set();

/**
 * The client's funnel marker for a finished duel. The authoritative record is
 * the server's own duel_completed, fired from resolveDuel; challengeId pairs
 * the two.
 *
 * Only an event carrying this player's `result` counts: it is the one that
 * knows how it went.
 */
const trackDuelCompleted = (payload) => {
  const result = payload?.result;
  if (!result?.challengeId || reportedDuels.has(result.challengeId)) return;
  reportedDuels.add(result.challengeId);

  track("duel_completed", {
    challengeId: result.challengeId,
    mode: result.terms?.format, // live | async
    ranked: result.terms?.ranked,
    outcome: result.isDraw ? "draw" : result.won ? "win" : "loss",
    resultReason: result.resultReason,
    ratingDelta: result.you?.ratingDelta,
    correctCount: result.you?.correctCount,
    totalQuestions: result.totalQuestions,
  });
};

const SocketContext = createContext({
  connected: false,
  socket: null,
  emit: () => false,
  subscribe: () => () => {},
});

export const useSocket = () => useContext(SocketContext);

/**
 * Owns the socket's lifecycle and the handful of events that matter no matter
 * which screen the learner is on.
 *
 * Components never subscribe to the socket for data. Events land here, patch
 * the React Query cache, and the UI re-renders from the cache — so a screen
 * that was opened over plain HTTP behaves identically to one that was updated
 * by a live event, and there is only ever one copy of the truth on the client.
 */
export const SocketProvider = ({ children }) => {
  const [connected, setConnected] = useState(false);
  // Whether there is a session to connect with. This has to be state that
  // follows sign-in and sign-out, not a token read once at mount: signing in
  // does not reload the page, so a learner who arrived signed out used to get
  // no live invites, notifications or lobby updates until they refreshed.
  const [hasSession, setHasSession] = useState(() =>
    Boolean(tokenManager.getAccessToken()),
  );
  const queryClient = useQueryClient();

  // Follow the session. Changes in this tab arrive as AUTH_CHANGED_EVENT from
  // tokenManager; changes in another tab as a `storage` event (key null means
  // storage was cleared outright).
  useEffect(() => {
    const sync = () => {
      const token = tokenManager.getAccessToken();
      setHasSession(Boolean(token));
      // A refreshed token must be what the next reconnect presents.
      refreshSocketAuth(token);
    };

    const onStorage = (event) => {
      if (event.key === null || event.key === "token") sync();
    };

    window.addEventListener(AUTH_CHANGED_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Connected while there is a session. Disconnected when it ends, so the
  // next account to sign in does not inherit a socket authenticated as the
  // previous one.
  useEffect(() => {
    if (!hasSession) {
      disconnectSocket();
      setConnected(false);
      return undefined;
    }

    const socket = connectSocket();
    if (!socket) return undefined;

    const onConnect = () => {
      setConnected(true);
      // Whatever was sent while we were away went unheard.
      queryClient.invalidateQueries({ queryKey: ["challenges"] });
    };
    const onDisconnect = () => setConnected(false);

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    setConnected(socket.connected);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, [hasSession, queryClient]);

  // Global cache invalidation. Kept here rather than in each screen so an
  // event that arrives while the relevant page is closed still leaves the
  // cache correct for when it opens.
  useEffect(() => {
    if (!connected) return undefined;

    const unsubs = [
      onSocket(SERVER_EVENTS.NOTIFICATION_NEW, (notification) => {
        queryClient.invalidateQueries({ queryKey: ["notifications"] });
        queryClient.invalidateQueries({ queryKey: ["notifications", "unread"] });
        if (SUBSCRIPTION_TYPES.has(notification?.type)) {
          queryClient.invalidateQueries({ queryKey: ["subscription"] });
          queryClient.invalidateQueries({ queryKey: ["profile"] });
        }
        if (REFERRAL_TYPES.has(notification?.type)) {
          queryClient.invalidateQueries({ queryKey: ["referrals"] });
        }
        if (notification?.title && !isAlreadyOnScreen(notification)) {
          // A refusal is not good news; don't paint it green.
          const negative =
            notification.type === "payment_rejected" ||
            notification.type === "withdrawal_rejected";
          if (negative) showToast.warning(notification.title);
          else showToast.success(notification.title);
        }
      }),

      // Signed in on another device, or ended by an admin / password reset.
      onSocket(SERVER_EVENTS.SESSION_REVOKED, (payload) => {
        endSession(
          payload?.reason === "signed_in_elsewhere" ? "other_device" : "signed_out",
        );
      }),

      onSocket(SERVER_EVENTS.CHALLENGE_CLAIMED, () => {
        queryClient.invalidateQueries({ queryKey: ["challenges"] });
      }),

      onSocket(SERVER_EVENTS.CHALLENGE_ACCEPTED, () => {
        queryClient.invalidateQueries({ queryKey: ["challenges"] });
      }),

      onSocket(SERVER_EVENTS.CHALLENGE_CANCELLED, () => {
        queryClient.invalidateQueries({ queryKey: ["challenges"] });
      }),

      onSocket(SERVER_EVENTS.DUEL_CANCELLED, () => {
        queryClient.invalidateQueries({ queryKey: ["challenges"] });
      }),

      onSocket(SERVER_EVENTS.CHALLENGE_EXPIRED, () => {
        queryClient.invalidateQueries({ queryKey: ["challenges"] });
      }),

      onSocket(SERVER_EVENTS.CHALLENGE_DECLINED, () => {
        queryClient.invalidateQueries({ queryKey: ["challenges"] });
      }),

      onSocket(SERVER_EVENTS.DUEL_COMPLETED, (payload) => {
        queryClient.invalidateQueries({ queryKey: ["challenges"] });
        queryClient.invalidateQueries({ queryKey: ["duel", "profile"] });
        queryClient.invalidateQueries({ queryKey: ["duel", "leaderboard"] });
        trackDuelCompleted(payload);
      }),

      onSocket(SERVER_EVENTS.LOBBY_UPDATED, () => {
        queryClient.invalidateQueries({ queryKey: ["challenges", "lobby"] });
      }),
    ];

    return () => unsubs.forEach((off) => off());
  }, [connected, queryClient]);

  const subscribe = useCallback((event, handler) => onSocket(event, handler), []);
  const emit = useCallback((event, payload, ack) => emitSocket(event, payload, ack), []);

  return (
    <SocketContext.Provider
      value={{ connected, socket: getSocket(), emit, subscribe }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export default SocketProvider;
