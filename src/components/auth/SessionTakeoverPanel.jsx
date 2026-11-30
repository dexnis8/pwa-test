import { useEffect, useState } from "react";
import BeatLoader from "react-spinners/BeatLoader";
import { LuShieldCheck, LuSmartphone } from "react-icons/lu";
import { useTakeoverOtp, useTakeoverSignIn } from "../../hooks/api/useAuth";
import { timeAgo } from "../../lib/money";

/**
 * Shown on sign-in when the account is already signed in on another device.
 *
 * Pace App allows one signed-in device per account. The owner can move the
 * session here by entering a code texted to the account's phone, which signs
 * the other device out — someone who only knows the password cannot.
 */
const SessionTakeoverPanel = ({ credentials, info, onSignedIn, onCancel }) => {
  const [step, setStep] = useState("prompt"); // prompt | code
  const [otp, setOtp] = useState("");
  const [sentTo, setSentTo] = useState(info?.maskedPhone || "your phone");
  const [cooldown, setCooldown] = useState(0);
  const sendOtp = useTakeoverOtp();
  const takeover = useTakeoverSignIn();

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const id = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const requestCode = async () => {
    try {
      const sent = await sendOtp.mutateAsync(credentials);
      if (sent?.sentTo) setSentTo(sent.sentTo);
      setCooldown(sent?.resendInSeconds ?? 60);
      setStep("code");
    } catch (error) {
      const wait = error?.response?.data?.resendInSeconds;
      if (wait) {
        setCooldown(wait);
        setStep("code");
      }
      // Everything else is reported by the mutation's own error handling.
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (otp.length !== 6) return;
    try {
      const result = await takeover.mutateAsync({ ...credentials, otp });
      onSignedIn(result);
    } catch {
      // Reported by the mutation's error handling.
    }
  };

  const lastActive = info?.lastActiveAt ? timeAgo(info.lastActiveAt) : null;

  return (
    <div className="rounded-2xl bg-white/10 p-5 text-white ring-1 ring-white/25">
      <div className="mb-3 flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15">
          <LuSmartphone className="h-5 w-5" />
        </div>
        <div>
          <p className="font-bold">Signed in on another device</p>
          <p className="text-xs text-white/75">
            {info?.deviceLabel || "Another device"}
            {lastActive ? ` · active ${lastActive}` : ""}
          </p>
        </div>
      </div>

      <p className="text-sm text-white/90">
        Pace App works on one device at a time.{" "}
        {step === "prompt"
          ? `To use it here instead, we'll text a code to ${sentTo}. Entering it signs the other device out.`
          : `Enter the 6-digit code we sent to ${sentTo}.`}
      </p>

      {step === "prompt" ? (
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={requestCode}
            disabled={sendOtp.isPending}
            className="rounded-full bg-white py-3 font-medium text-[#16956C] transition-colors hover:bg-gray-100 disabled:opacity-70"
          >
            {sendOtp.isPending ? <BeatLoader color="#16956C" size={8} /> : "Send code"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="py-2 text-sm text-white/80 hover:text-white"
          >
            Cancel
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="••••••"
            aria-label="6-digit code"
            className="w-full border-b border-white/50 bg-transparent py-2 text-center text-2xl tracking-[0.5em] text-white placeholder-white/40 outline-none focus:border-white"
          />
          <button
            type="submit"
            disabled={otp.length !== 6 || takeover.isPending}
            className="rounded-full bg-white py-3 font-medium text-[#16956C] transition-colors hover:bg-gray-100 disabled:opacity-70"
          >
            {takeover.isPending ? (
              <BeatLoader color="#16956C" size={8} />
            ) : (
              "Sign in here"
            )}
          </button>
          <div className="flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={onCancel}
              className="text-white/80 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={requestCode}
              disabled={cooldown > 0 || sendOtp.isPending}
              className="text-white/80 hover:text-white disabled:opacity-60"
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
            </button>
          </div>
        </form>
      )}

      <p className="mt-4 flex items-start gap-2 text-xs text-white/70">
        <LuShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        Not you on the other device? Someone may know your password. Change it
        once you&apos;re signed in.
      </p>
    </div>
  );
};

export default SessionTakeoverPanel;
