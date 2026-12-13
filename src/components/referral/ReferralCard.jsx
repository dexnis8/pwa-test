import { useNavigate } from "react-router-dom";
import { LuChevronRight, LuCopy, LuGift, LuShare2 } from "react-icons/lu";
import { useReferralSummary } from "../../hooks/api/useReferrals";
import { copyText, shareText } from "../../lib/clipboard";
import { formatNaira } from "../../lib/money";
import { referralLink } from "../../lib/referral";

const Figure = ({ label, value, accent }) => (
  <div className="rounded-lg bg-gray-50 p-2.5 text-center">
    <p className={`text-base font-bold ${accent ? "text-[#16956C]" : "text-[#14213D]"}`}>{value}</p>
    <p className="text-[11px] text-gray-500">{label}</p>
  </div>
);

/** The Profile page's referrals card: code, counts, earnings, and the way in. */
const ReferralCard = () => {
  const navigate = useNavigate();
  const { data, isLoading } = useReferralSummary();

  if (isLoading) {
    return <div className="h-40 animate-pulse rounded-xl bg-gray-200" />;
  }
  if (!data) return null;

  const code = data.referralCode;
  const counts = data.counts || { total: 0, paid: 0, unpaid: 0 };
  const balance = data.balance || { earnedKobo: 0, availableKobo: 0 };
  const reward = formatNaira(data.rewardPerReferralKobo ?? 50000);
  const minimumKobo = data.minWithdrawalKobo ?? 50000;
  const belowMinimum = balance.availableKobo < minimumKobo;

  return (
    <div className="rounded-xl bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-bold">
          <LuGift className="h-5 w-5 text-[#16956C]" /> Referrals &amp; earnings
        </h3>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        Earn {reward} the first time each friend you refer subscribes.
      </p>

      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-dashed border-[#16956C]/40 bg-[#E7F7F2] px-4 py-3">
        <div>
          <p className="text-[11px] text-gray-500">Your code</p>
          <p className="text-xl font-bold tracking-[0.25em] text-[#14213D]">{code}</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => copyText(code, "Code copied")}
            aria-label="Copy referral code"
            className="rounded-full bg-white p-2 text-[#16956C] shadow-sm active:scale-95"
          >
            <LuCopy className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              shareText({
                title: "Join me on Pace App",
                text: `I'm preparing for JAMB on Pace App. Sign up with my code ${code}:`,
                url: referralLink(code),
              })
            }
            aria-label="Share referral link"
            className="rounded-full bg-[#16956C] p-2 text-white shadow-sm active:scale-95"
          >
            <LuShare2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Figure label="Referred" value={counts.total} />
        <Figure label="Paid" value={counts.paid} accent />
        <Figure label="Not paid yet" value={counts.unpaid} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Figure label="Total earned" value={formatNaira(balance.earnedKobo)} />
        <Figure label="Available" value={formatNaira(balance.availableKobo)} accent />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => navigate("/referrals")}
          className="flex items-center justify-center gap-1 rounded-full bg-[#E7F7F2] py-2.5 text-sm font-bold text-[#16956C] active:scale-95"
        >
          View referrals <LuChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={belowMinimum || Boolean(data.pendingWithdrawal)}
          onClick={() => navigate("/referrals/withdraw")}
          className="rounded-full bg-[#16956C] py-2.5 text-sm font-bold text-white active:scale-95 disabled:bg-gray-300"
        >
          Withdraw
        </button>
      </div>
      {belowMinimum && !data.pendingWithdrawal && (
        <p className="mt-2 text-center text-[11px] text-gray-500">
          You can withdraw from {formatNaira(minimumKobo)}.
        </p>
      )}
    </div>
  );
};

export default ReferralCard;
