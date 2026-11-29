import { useNavigate } from "react-router-dom";
import { LuClock, LuCrown, LuTriangleAlert } from "react-icons/lu";
import PlanBadge from "./PlanBadge";
import { useSubscription } from "../../hooks/api/useSubscription";
import { formatDate, formatNaira } from "../../lib/money";

/** The Profile page's plan card: status, expiry or trial count, and the way to pay. */
const SubscriptionCard = () => {
  const navigate = useNavigate();
  const { data, isLoading } = useSubscription();
  const s = data?.subscription;
  const price = formatNaira(data?.plan?.priceKobo ?? 250000);
  const pending = data?.latestBankTransfer?.status === "pending" ? data.latestBankTransfer : null;
  const rejected = data?.latestBankTransfer?.status === "rejected" ? data.latestBankTransfer : null;

  if (isLoading) {
    return <div className="h-32 animate-pulse rounded-xl bg-gray-200" />;
  }
  if (!s) return null;

  return (
    <div className="rounded-xl bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-bold">Subscription</h3>
        <PlanBadge isPremium={s.isPremium} />
      </div>

      {s.isPremium ? (
        <div className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between border-b border-gray-100 py-2">
            <span className="text-gray-600">Plan</span>
            <span className="font-medium">Premium · 6 months</span>
          </div>
          {s.expiresAt ? (
            <>
              <div className="flex justify-between border-b border-gray-100 py-2">
                <span className="text-gray-600">Active until</span>
                <span className="font-medium">{formatDate(s.expiresAt)}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-gray-600">Days left</span>
                <span className={`font-medium ${s.daysLeft <= 14 ? "text-amber-600" : ""}`}>
                  {s.daysLeft}
                </span>
              </div>
            </>
          ) : (
            <p className="py-2 text-gray-500">Staff account — every feature is unlocked.</p>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between border-b border-gray-100 py-2">
            <span className="text-gray-600">Plan</span>
            <span className="font-medium">Free trial</span>
          </div>
          <div className="flex justify-between border-b border-gray-100 py-2">
            <span className="text-gray-600">Free practices left</span>
            <span className={`font-medium ${s.freePracticesRemaining === 0 ? "text-red-500" : ""}`}>
              {s.freePracticesRemaining} of {s.freePracticesLimit}
            </span>
          </div>
          {s.lastExpiredAt && (
            <div className="flex justify-between py-2">
              <span className="text-gray-600">Premium ended</span>
              <span className="font-medium">{formatDate(s.lastExpiredAt)}</span>
            </div>
          )}
          <p className="pt-1 text-xs text-gray-500">
            Free includes Practice mode with Random topics. Premium unlocks every topic,
            time-based mode, exam simulation and duels.
          </p>
        </div>
      )}

      {pending && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          <LuClock className="mt-0.5 h-4 w-4 shrink-0" />
          Your bank-transfer receipt is under review. We'll notify you once it's approved.
        </p>
      )}
      {rejected && !pending && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-700">
          <LuTriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          Your last receipt wasn't approved: {rejected.rejectionReason}
        </p>
      )}

      {!(s.isPremium && !s.expiresAt) && (
        <button
          type="button"
          onClick={() => navigate("/subscribe")}
          className={`mt-4 flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-bold transition-transform active:scale-95 ${
            s.isPremium
              ? "bg-[#E7F7F2] text-[#16956C]"
              : "bg-[#16956C] text-white hover:bg-[#138055]"
          }`}
        >
          <LuCrown className="h-4 w-4" />
          {s.isPremium ? "Renew early" : `Subscribe · ${price} for 6 months`}
        </button>
      )}
    </div>
  );
};

export default SubscriptionCard;
