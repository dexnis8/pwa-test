import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import BeatLoader from "react-spinners/BeatLoader";
import {
  LuCheck,
  LuChevronRight,
  LuClock,
  LuCreditCard,
  LuCrown,
  LuInfo,
  LuLandmark,
  LuTriangleAlert,
} from "react-icons/lu";
import GreenPageHeader from "../components/GreenPageHeader";
import { useSubscription, usePaystackInit } from "../hooks/api/useSubscription";
import { formatDate, formatNaira } from "../lib/money";
import { track } from "../lib/analytics";

const PERKS = [
  "Practise any topic, as often as you like",
  "Time-based practice with your own question count and timer",
  "Full JAMB exam simulation",
  "1v1 duels and Quick Match",
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Choose how to pay for Premium: Paystack (card, bank, USSD — activates
 * automatically) or a manual bank transfer with a receipt.
 */
const Subscribe = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data, isLoading, isError, refetch } = useSubscription();
  const paystack = usePaystackInit();
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");

  const subscription = data?.subscription;
  const plan = data?.plan;
  const pending = data?.latestBankTransfer?.status === "pending" ? data.latestBankTransfer : null;
  const rejected = data?.latestBankTransfer?.status === "rejected" ? data.latestBankTransfer : null;
  const needsEmail = data && !data.payer?.email;
  const price = formatNaira(plan?.priceKobo ?? 250000);
  const months = plan?.durationMonths ?? 6;
  const cancelled = searchParams.get("cancelled") === "1";

  const payWithPaystack = async () => {
    setEmailError("");
    const value = email.trim();
    if (needsEmail && !EMAIL_RE.test(value)) {
      setEmailError("Enter a valid email. Paystack sends your receipt there.");
      return;
    }
    try {
      track("checkout_started", { method: "paystack" });
      const checkout = await paystack.mutateAsync(needsEmail ? { email: value } : {});
      if (checkout?.authorizationUrl) {
        window.location.assign(checkout.authorizationUrl);
      }
    } catch (error) {
      if (error?.response?.data?.code === "EMAIL_REQUIRED") {
        setEmailError(error.response.data.message);
      }
      // Anything else is reported by the mutation's error handling.
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      <GreenPageHeader title="Go Premium" subtitle="Everything Pace App has, for one price" />

      <div className="-mt-6 flex flex-col gap-4 px-5 pb-10">
        {cancelled && (
          <div className="flex items-start gap-2 rounded-xl border border-gray-200 bg-white p-3 text-sm text-gray-700">
            <LuInfo className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
            Payment cancelled. You weren't charged — pick a way to pay whenever you're ready.
          </div>
        )}

        {/* Plan */}
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-yellow-500 px-2.5 py-1 text-[11px] font-bold text-white uppercase">
                <LuCrown className="h-3.5 w-3.5" /> Premium
              </span>
              <p className="mt-3 text-3xl font-bold text-[#14213D]">{price}</p>
              <p className="text-sm text-gray-500">for {months} months · one payment, no auto-renewal</p>
            </div>
          </div>
          <ul className="mt-4 space-y-2.5">
            {PERKS.map((perk) => (
              <li key={perk} className="flex items-start gap-2.5 text-sm text-gray-700">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E7F7F2] text-[#16956C]">
                  <LuCheck className="h-3.5 w-3.5" />
                </span>
                {perk}
              </li>
            ))}
          </ul>
        </section>

        {isLoading && (
          <div className="flex justify-center py-6">
            <BeatLoader color="#16956C" size={10} />
          </div>
        )}

        {isError && (
          <div className="rounded-xl bg-white p-4 text-center text-sm text-gray-600 shadow-sm">
            Couldn't load your plan.{" "}
            <button type="button" onClick={() => refetch()} className="font-bold text-[#16956C]">
              Try again
            </button>
          </div>
        )}

        {subscription?.isPremium && subscription.expiresAt && (
          <div className="flex items-start gap-2 rounded-xl border border-[#16956C]/30 bg-[#E7F7F2] p-3 text-sm text-[#14213D]">
            <LuCrown className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <p>
              You're Premium until <b>{formatDate(subscription.expiresAt)}</b>. Paying now
              adds another {months} months on top.
            </p>
          </div>
        )}

        {pending && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <LuClock className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Your bank-transfer receipt from {formatDate(pending.createdAt)} is being reviewed.
              We'll notify you as soon as it's approved.
            </p>
          </div>
        )}

        {rejected && !pending && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <LuTriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Your last receipt wasn't approved: <b>{rejected.rejectionReason}</b>
            </p>
          </div>
        )}

        {data && (
          <>
            {/* Paystack */}
            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E7F7F2] text-[#16956C]">
                  <LuCreditCard className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-bold text-[#14213D]">Pay online</p>
                  <p className="text-xs text-gray-500">
                    Card, bank transfer, USSD and more via Paystack · activates instantly
                  </p>
                </div>
              </div>

              {needsEmail && (
                <div className="mt-4">
                  <label htmlFor="email" className="mb-1 block text-sm text-gray-700">
                    Email for your receipt
                  </label>
                  <input
                    id="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-[#16956C] focus:ring-1 focus:ring-[#16956C]"
                  />
                  {emailError && <p className="mt-1 text-xs text-red-500">{emailError}</p>}
                  <p className="mt-1 text-xs text-gray-400">We'll save it to your profile.</p>
                </div>
              )}
              {!needsEmail && emailError && (
                <p className="mt-2 text-xs text-red-500">{emailError}</p>
              )}

              <button
                type="button"
                onClick={payWithPaystack}
                disabled={paystack.isPending}
                className="mt-4 w-full rounded-full bg-[#16956C] py-3 text-sm font-bold text-white transition-transform hover:bg-[#138055] active:scale-95 disabled:opacity-70"
              >
                {paystack.isPending ? <BeatLoader color="#fff" size={8} /> : `Pay ${price} with Paystack`}
              </button>
            </section>

            {/* Bank transfer */}
            <button
              type="button"
              onClick={() => navigate("/subscribe/bank-transfer")}
              className="flex items-center gap-3 rounded-2xl bg-white p-5 text-left shadow-sm transition-colors hover:bg-gray-50"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E7F7F2] text-[#16956C]">
                <LuLandmark className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-[#14213D]">Pay by bank transfer</p>
                <p className="text-xs text-gray-500">
                  Transfer {price} to our {plan?.bankTransfer?.bankName || "Opay"} account, then
                  send us the receipt · activated after a quick check
                </p>
              </div>
              <LuChevronRight className="h-5 w-5 shrink-0 text-gray-400" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default Subscribe;
