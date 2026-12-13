import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import BeatLoader from "react-spinners/BeatLoader";
import { LuCircleCheck, LuShieldCheck, LuTriangleAlert } from "react-icons/lu";
import GreenPageHeader from "../components/GreenPageHeader";
import {
  resolveBankAccount,
  useBanks,
  useReferralSummary,
  useSubmitWithdrawal,
  useWithdrawalOtp,
} from "../hooks/api/useReferrals";
import { errorMessage } from "../lib/apiError";
import { formatNaira } from "../lib/money";
import { track } from "../lib/analytics";

const MIN_WITHDRAWAL_FALLBACK_KOBO = 50000;

const inputCls =
  "w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-[#16956C] focus:ring-1 focus:ring-[#16956C]";

/**
 * Withdraw referral earnings: amount and bank account (the account name is
 * looked up, never typed), then a code texted to the learner's phone, then
 * the request goes to an admin, who pays it.
 */
const Withdraw = () => {
  const navigate = useNavigate();
  const summary = useReferralSummary();
  const banks = useBanks();
  const requestOtp = useWithdrawalOtp();
  const submit = useSubmitWithdrawal();

  const [step, setStep] = useState("details"); // details | code | done
  const [amount, setAmount] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [resolved, setResolved] = useState(null); // { accountName, bankName }
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState("");
  const [amountError, setAmountError] = useState("");
  const [otp, setOtp] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [done, setDone] = useState(null);
  const lookup = useRef(0);

  const available = summary.data?.balance?.availableKobo ?? 0;
  const pending = summary.data?.pendingWithdrawal;
  // The server's floor (₦500); the fallback only covers an older API.
  const minimum = summary.data?.minWithdrawalKobo ?? MIN_WITHDRAWAL_FALLBACK_KOBO;
  const belowMinimum = available > 0 && available < minimum;
  const amountKobo = Math.round(Number(amount || 0)) * 100;

  // Look up the account name once there are 10 digits and a bank.
  useEffect(() => {
    setResolved(null);
    setResolveError("");
    if (!bankCode || !/^\d{10}$/.test(accountNumber)) return undefined;

    const ticket = ++lookup.current;
    const id = setTimeout(async () => {
      setResolving(true);
      try {
        const result = await resolveBankAccount({ bankCode, accountNumber });
        if (ticket === lookup.current) setResolved(result);
      } catch (error) {
        if (ticket === lookup.current) {
          setResolveError(errorMessage(error, "We couldn't verify that account."));
        }
      } finally {
        if (ticket === lookup.current) setResolving(false);
      }
    }, 400);
    return () => clearTimeout(id);
  }, [bankCode, accountNumber]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const id = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const sortedBanks = useMemo(() => banks.data || [], [banks.data]);

  const validateAmount = () => {
    if (!/^\d+$/.test(String(amount).trim()) || amountKobo < 100) {
      setAmountError("Enter an amount in whole naira.");
      return false;
    }
    if (amountKobo < minimum) {
      setAmountError(`The minimum withdrawal is ${formatNaira(minimum)}.`);
      return false;
    }
    if (amountKobo > available) {
      setAmountError(`You can withdraw up to ${formatNaira(available)}.`);
      return false;
    }
    setAmountError("");
    return true;
  };

  const details = { amountKobo, bankCode, accountNumber };

  const sendCode = async () => {
    if (!validateAmount() || !resolved) return;
    try {
      const sent = await requestOtp.mutateAsync(details);
      setSentTo(sent?.sentTo || "your phone");
      setCooldown(sent?.resendInSeconds ?? 60);
      setOtp("");
      setStep("code");
    } catch {
      // Reported by the mutation's error handling.
    }
  };

  const confirm = async (event) => {
    event.preventDefault();
    if (otp.length !== 6) return;
    try {
      const withdrawal = await submit.mutateAsync({ ...details, otp });
      track("withdrawal_requested", { amountKobo });
      setDone(withdrawal);
      setStep("done");
    } catch {
      // Reported by the mutation's error handling.
    }
  };

  if (step === "done") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white px-8 text-center">
        <LuCircleCheck className="mb-4 h-16 w-16 text-[#16956C]" />
        <h1 className="text-xl font-bold text-[#14213D]">Withdrawal requested</h1>
        <p className="mt-2 text-sm text-gray-600">
          {formatNaira(done?.amountKobo)} to {done?.bank?.accountName} ({done?.bank?.bankName}).
          We'll notify you once it's paid.
        </p>
        {done?.reference && <p className="mt-1 text-xs text-gray-400">Reference: {done.reference}</p>}
        <button
          type="button"
          onClick={() => navigate("/referrals", { replace: true })}
          className="mt-8 w-full max-w-xs rounded-full bg-[#16956C] py-3 text-sm font-bold text-white hover:bg-[#138055]"
        >
          Back to referrals
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      <GreenPageHeader
        title="Withdraw earnings"
        subtitle={`Available: ${formatNaira(available)}`}
        onBack={step === "code" ? () => setStep("details") : undefined}
        backTo="/referrals"
      />

      <div className="-mt-6 flex flex-col gap-4 px-5 pb-10">
        {summary.isLoading && (
          <div className="flex justify-center rounded-2xl bg-white py-8 shadow-sm">
            <BeatLoader color="#16956C" size={10} />
          </div>
        )}

        {summary.data && pending && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <LuTriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            Your {formatNaira(pending.amountKobo)} withdrawal is still being processed. You can
            request another once it's done.
          </div>
        )}

        {summary.data && !pending && available <= 0 && (
          <div className="rounded-xl bg-white p-4 text-sm text-gray-600 shadow-sm">
            You have nothing to withdraw yet. You earn when friends you referred subscribe.
          </div>
        )}

        {summary.data && !pending && belowMinimum && (
          <div className="rounded-xl bg-white p-4 text-sm text-gray-600 shadow-sm">
            You can withdraw once you have {formatNaira(minimum)} available. You have{" "}
            {formatNaira(available)} so far.
          </div>
        )}

        {summary.data && !pending && available >= minimum && step === "details" && (
          <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
            <div>
              <label htmlFor="amount" className="mb-1 block text-sm text-gray-700">
                Amount (₦)
              </label>
              <input
                id="amount"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
                onBlur={() => amount && validateAmount()}
                placeholder={`${(minimum / 100).toLocaleString("en-NG")} – ${(available / 100).toLocaleString("en-NG")}`}
                className={inputCls}
              />
              <div className="mt-1 flex items-center justify-between">
                {amountError ? (
                  <p className="text-xs text-red-500">{amountError}</p>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAmount(String(Math.floor(available / 100)));
                    setAmountError("");
                  }}
                  className="text-xs font-bold text-[#16956C]"
                >
                  Withdraw all
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="bank" className="mb-1 block text-sm text-gray-700">
                Bank
              </label>
              <select
                id="bank"
                value={bankCode}
                onChange={(e) => setBankCode(e.target.value)}
                disabled={banks.isLoading}
                className={`${inputCls} bg-white`}
              >
                <option value="">{banks.isLoading ? "Loading banks…" : "Choose your bank"}</option>
                {sortedBanks.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </select>
              {banks.isError && (
                <button type="button" onClick={() => banks.refetch()} className="mt-1 text-xs font-bold text-[#16956C]">
                  Couldn't load banks — retry
                </button>
              )}
            </div>

            <div>
              <label htmlFor="account" className="mb-1 block text-sm text-gray-700">
                Account number
              </label>
              <input
                id="account"
                inputMode="numeric"
                maxLength={10}
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="10-digit account number"
                className={inputCls}
              />
              <div className="mt-1 min-h-5 text-xs">
                {resolving && <span className="text-gray-500">Checking account…</span>}
                {!resolving && resolved && (
                  <span className="flex items-center gap-1 font-bold text-[#16956C]">
                    <LuCircleCheck className="h-3.5 w-3.5" /> {resolved.accountName}
                  </span>
                )}
                {!resolving && resolveError && <span className="text-red-500">{resolveError}</span>}
              </div>
            </div>

            <button
              type="button"
              onClick={sendCode}
              disabled={!resolved || !amount || requestOtp.isPending}
              className="w-full rounded-full bg-[#16956C] py-3 text-sm font-bold text-white transition-transform hover:bg-[#138055] active:scale-95 disabled:bg-gray-300"
            >
              {requestOtp.isPending ? <BeatLoader color="#fff" size={8} /> : "Continue"}
            </button>
            <p className="flex items-start gap-2 text-xs text-gray-500">
              <LuShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16956C]" />
              To protect your money we'll text a code to your phone number before sending the
              request.
            </p>
          </section>
        )}

        {step === "code" && (
          <section className="rounded-2xl bg-white p-5 shadow-sm">
            <div className="rounded-xl bg-gray-50 p-4 text-sm">
              <div className="flex justify-between py-1">
                <span className="text-gray-500">Amount</span>
                <b className="text-[#14213D]">{formatNaira(amountKobo)}</b>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-gray-500">Bank</span>
                <b className="text-right text-[#14213D]">{resolved?.bankName}</b>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-gray-500">Account</span>
                <b className="text-right text-[#14213D]">
                  {resolved?.accountName}
                  <br />
                  <span className="font-normal text-gray-500">{accountNumber}</span>
                </b>
              </div>
            </div>

            <form onSubmit={confirm} className="mt-4 space-y-3">
              <label htmlFor="otp" className="block text-sm text-gray-700">
                Enter the 6-digit code we sent to {sentTo}
              </label>
              <input
                id="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="••••••"
                className={`${inputCls} text-center text-2xl tracking-[0.5em]`}
              />
              <button
                type="submit"
                disabled={otp.length !== 6 || submit.isPending}
                className="w-full rounded-full bg-[#16956C] py-3 text-sm font-bold text-white transition-transform hover:bg-[#138055] active:scale-95 disabled:bg-gray-300"
              >
                {submit.isPending ? <BeatLoader color="#fff" size={8} /> : "Confirm withdrawal"}
              </button>
              <div className="flex items-center justify-between text-sm">
                <button type="button" onClick={() => setStep("details")} className="text-gray-500">
                  Change details
                </button>
                <button
                  type="button"
                  onClick={sendCode}
                  disabled={cooldown > 0 || requestOtp.isPending}
                  className="font-bold text-[#16956C] disabled:text-gray-300"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </div>
  );
};

export default Withdraw;
