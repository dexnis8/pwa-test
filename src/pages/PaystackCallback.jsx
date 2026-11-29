import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import BeatLoader from "react-spinners/BeatLoader";
import { LuCircleCheck, LuClock, LuCrown, LuTriangleAlert } from "react-icons/lu";
import { verifyPaystackPayment } from "../hooks/api/useSubscription";
import { formatDate } from "../lib/money";
import { errorMessage } from "../lib/apiError";
import { track } from "../lib/analytics";

const POLL_MS = 2500;
const MAX_POLLS = 8;

/**
 * Where Paystack returns the learner after checkout. Asks the API to confirm
 * the payment (which also activates it if the webhook hasn't yet), polling
 * briefly while the payment settles.
 */
const PaystackCallback = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const reference = searchParams.get("reference") || searchParams.get("trxref");
  const cancelled = searchParams.get("cancelled") === "1";

  // checking | success | failed | waiting | error
  const [state, setState] = useState(cancelled ? "cancelled" : "checking");
  const [expiresAt, setExpiresAt] = useState(null);
  const [problem, setProblem] = useState("");
  const polls = useRef(0);
  const timer = useRef(null);

  const check = useCallback(async () => {
    if (!reference) {
      setState("error");
      setProblem("We couldn't tell which payment this was.");
      return;
    }
    try {
      const result = await verifyPaystackPayment(reference);
      const status = result?.payment?.status;
      if (status === "successful") {
        setExpiresAt(result?.subscription?.expiresAt || null);
        setState("success");
        queryClient.invalidateQueries({ queryKey: ["subscription"] });
        queryClient.invalidateQueries({ queryKey: ["profile"] });
        track("subscription_paid", { method: "paystack" });
        return;
      }
      if (status === "failed") {
        setState("failed");
        return;
      }
      polls.current += 1;
      if (polls.current >= MAX_POLLS) {
        setState("waiting");
        return;
      }
      timer.current = setTimeout(check, POLL_MS);
    } catch (error) {
      setProblem(errorMessage(error, "We couldn't check the payment."));
      setState("error");
    }
  }, [queryClient, reference]);

  useEffect(() => {
    if (cancelled) return undefined;
    check();
    return () => clearTimeout(timer.current);
  }, [cancelled, check]);

  const retry = () => {
    polls.current = 0;
    setState("checking");
    check();
  };

  const body = {
    checking: {
      icon: <BeatLoader color="#16956C" size={12} />,
      title: "Confirming your payment…",
      text: "This only takes a moment. Please don't close the app.",
    },
    success: {
      icon: (
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-yellow-500 text-white shadow">
          <LuCrown className="h-8 w-8" />
        </div>
      ),
      title: "You're now Premium!",
      text: expiresAt
        ? `Every feature is unlocked until ${formatDate(expiresAt)}.`
        : "Every feature is unlocked.",
    },
    failed: {
      icon: <LuTriangleAlert className="h-14 w-14 text-red-500" />,
      title: "The payment didn't go through",
      text: "You weren't charged. You can try again, or pay by bank transfer.",
    },
    cancelled: {
      icon: <LuTriangleAlert className="h-14 w-14 text-gray-400" />,
      title: "Payment cancelled",
      text: "You weren't charged. Pick a way to pay whenever you're ready.",
    },
    waiting: {
      icon: <LuClock className="h-14 w-14 text-amber-500" />,
      title: "Still waiting for confirmation",
      text: "If you were charged, Premium will switch on by itself within a few minutes and we'll notify you. You can also check again.",
    },
    error: {
      icon: <LuTriangleAlert className="h-14 w-14 text-amber-500" />,
      title: "We couldn't confirm the payment",
      text: `${problem} If you were charged, Premium will switch on by itself shortly.`,
    },
  }[state];

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-white px-8 text-center">
      <div className="mb-6 flex h-16 items-center justify-center">{body.icon}</div>
      <h1 className="text-xl font-bold text-[#14213D]">{body.title}</h1>
      <p className="mt-2 text-sm text-gray-600">{body.text}</p>

      <div className="mt-8 flex w-full max-w-xs flex-col gap-2">
        {state === "success" && (
          <button
            type="button"
            onClick={() => navigate("/dashboard", { replace: true })}
            className="flex items-center justify-center gap-2 rounded-full bg-[#16956C] py-3 text-sm font-bold text-white hover:bg-[#138055]"
          >
            <LuCircleCheck className="h-4 w-4" /> Start practising
          </button>
        )}
        {(state === "waiting" || state === "error") && (
          <button
            type="button"
            onClick={retry}
            className="rounded-full bg-[#16956C] py-3 text-sm font-bold text-white hover:bg-[#138055]"
          >
            Check again
          </button>
        )}
        {(state === "failed" || state === "cancelled") && (
          <button
            type="button"
            onClick={() => navigate("/subscribe", { replace: true })}
            className="rounded-full bg-[#16956C] py-3 text-sm font-bold text-white hover:bg-[#138055]"
          >
            Choose how to pay
          </button>
        )}
        {state !== "checking" && state !== "success" && (
          <button
            type="button"
            onClick={() => navigate("/dashboard", { replace: true })}
            className="py-2 text-sm font-medium text-gray-500 hover:text-gray-700"
          >
            Back to dashboard
          </button>
        )}
      </div>
    </div>
  );
};

export default PaystackCallback;
