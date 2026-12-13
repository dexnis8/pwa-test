import { useState } from "react";
import { useNavigate } from "react-router-dom";
import BeatLoader from "react-spinners/BeatLoader";
import { LuCopy, LuGift, LuShare2, LuWallet } from "react-icons/lu";
import GreenPageHeader from "../components/GreenPageHeader";
import {
  useReferees,
  useReferralSummary,
  useWithdrawals,
} from "../hooks/api/useReferrals";
import { copyText, shareText } from "../lib/clipboard";
import { formatDate, formatNaira } from "../lib/money";
import { referralLink } from "../lib/referral";
import { track } from "../lib/analytics";

const STATUS_STYLES = {
  pending: "bg-amber-50 text-amber-700 ring-amber-100",
  paid: "bg-[#E7F7F2] text-[#16956C] ring-[#16956C]/20",
  rejected: "bg-red-50 text-red-600 ring-red-100",
};
const STATUS_LABELS = { pending: "Pending", paid: "Paid", rejected: "Rejected" };

const Stat = ({ label, value, accent = false }) => (
  <div className="rounded-xl bg-gray-50 p-3 text-center">
    <p className={`text-lg font-bold ${accent ? "text-[#16956C]" : "text-[#14213D]"}`}>{value}</p>
    <p className="text-[11px] text-gray-500">{label}</p>
  </div>
);

const RefereeList = ({ status }) => {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useReferees({ status, page });
  const rows = data?.referees || [];
  const totalPages = data?.pagination?.totalPages || 1;

  if (isLoading) {
    return (
      <div className="flex justify-center py-6">
        <BeatLoader color="#16956C" size={8} />
      </div>
    );
  }
  if (isError) {
    return (
      <p className="py-6 text-center text-sm text-gray-500">
        Couldn't load this list.{" "}
        <button type="button" onClick={() => refetch()} className="font-bold text-[#16956C]">
          Retry
        </button>
      </p>
    );
  }
  if (!rows.length) {
    return (
      <p className="py-6 text-center text-sm text-gray-500">
        {status === "paid"
          ? "Nobody you referred has subscribed yet."
          : "Everyone you referred has subscribed. Nice!"}
      </p>
    );
  }

  return (
    <div>
      <ul className="divide-y divide-gray-100">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 py-3">
            {r.image ? (
              <img src={r.image} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E7F7F2] text-sm font-bold text-[#16956C]">
                {(r.username || "?").charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-[#14213D]">@{r.username}</p>
              <p className="truncate text-xs text-gray-500">
                {r.name ? `${r.name} · ` : ""}joined {formatDate(r.joinedAt)}
              </p>
            </div>
            {r.status === "paid" ? (
              <div className="text-right">
                <p className="text-sm font-bold text-[#16956C]">+{formatNaira(r.earnedKobo)}</p>
                <p className="text-[11px] text-gray-400">{formatDate(r.paidAt)}</p>
              </div>
            ) : (
              <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold text-gray-500">
                Not paid yet
              </span>
            )}
          </li>
        ))}
      </ul>
      {totalPages > 1 && (
        <div className="mt-2 flex items-center justify-between text-sm">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="font-bold text-[#16956C] disabled:text-gray-300"
          >
            Previous
          </button>
          <span className="text-xs text-gray-500">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="font-bold text-[#16956C] disabled:text-gray-300"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
};

/**
 * Refer & earn: the learner's code and link, who they referred (paid and not
 * yet), what they've earned, and their withdrawals.
 */
const Referrals = () => {
  const navigate = useNavigate();
  const [tab, setTab] = useState("paid");
  const { data, isLoading, isError, refetch } = useReferralSummary();
  const withdrawals = useWithdrawals();

  const code = data?.referralCode;
  const link = code ? referralLink(code) : "";
  const reward = formatNaira(data?.rewardPerReferralKobo ?? 50000);
  const counts = data?.counts || { total: 0, paid: 0, unpaid: 0 };
  const balance = data?.balance || { earnedKobo: 0, availableKobo: 0, withdrawnKobo: 0, pendingKobo: 0 };
  const minimumKobo = data?.minWithdrawalKobo ?? 50000;
  const canWithdraw = balance.availableKobo >= minimumKobo && !data?.pendingWithdrawal;

  const share = () => {
    track("referral_shared");
    shareText({
      title: "Join me on Pace App",
      text: `I'm preparing for JAMB on Pace App. Sign up with my code ${code}:`,
      url: link,
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      <GreenPageHeader title="Refer & earn" subtitle={`Earn ${reward} for every friend who subscribes`} backTo="/profile" />

      <div className="-mt-6 flex flex-col gap-4 px-5 pb-10">
        {isLoading && (
          <div className="flex justify-center rounded-2xl bg-white py-8 shadow-sm">
            <BeatLoader color="#16956C" size={10} />
          </div>
        )}
        {isError && (
          <div className="rounded-2xl bg-white p-5 text-center text-sm text-gray-600 shadow-sm">
            Couldn't load your referrals.{" "}
            <button type="button" onClick={() => refetch()} className="font-bold text-[#16956C]">
              Try again
            </button>
          </div>
        )}

        {data && (
          <>
            {/* Code */}
            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <LuGift className="h-4 w-4 text-[#16956C]" /> Your referral code
              </div>
              <p className="mt-2 text-3xl font-bold tracking-[0.3em] text-[#14213D]">{code}</p>
              <p className="mt-1 text-xs text-gray-500">
                Friends enter it when they sign up (or use your link). You earn {reward} the first
                time each of them subscribes.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => copyText(code, "Code copied")}
                  className="flex items-center justify-center gap-1.5 rounded-full bg-[#E7F7F2] py-2.5 text-sm font-bold text-[#16956C] active:scale-95"
                >
                  <LuCopy className="h-4 w-4" /> Copy code
                </button>
                <button
                  type="button"
                  onClick={share}
                  className="flex items-center justify-center gap-1.5 rounded-full bg-[#16956C] py-2.5 text-sm font-bold text-white active:scale-95"
                >
                  <LuShare2 className="h-4 w-4" /> Share link
                </button>
              </div>
            </section>

            {/* Earnings */}
            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-gray-600">Available to withdraw</p>
                  <p className="text-3xl font-bold text-[#16956C]">{formatNaira(balance.availableKobo)}</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E7F7F2] text-[#16956C]">
                  <LuWallet className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Stat label="Total earned" value={formatNaira(balance.earnedKobo)} />
                <Stat label="Withdrawn" value={formatNaira(balance.withdrawnKobo)} />
                <Stat label="Pending" value={formatNaira(balance.pendingKobo)} />
              </div>
              <button
                type="button"
                disabled={!canWithdraw}
                onClick={() => navigate("/referrals/withdraw")}
                className="mt-4 w-full rounded-full bg-[#16956C] py-3 text-sm font-bold text-white transition-transform hover:bg-[#138055] active:scale-95 disabled:bg-gray-300"
              >
                Withdraw
              </button>
              {!data.pendingWithdrawal && balance.availableKobo < minimumKobo && (
                <p className="mt-2 text-center text-xs text-gray-500">
                  You can withdraw from {formatNaira(minimumKobo)}.
                </p>
              )}
              {data.pendingWithdrawal && (
                <p className="mt-2 text-center text-xs text-amber-700">
                  Your {formatNaira(data.pendingWithdrawal.amountKobo)} withdrawal is being
                  processed. You can request another once it's done.
                </p>
              )}
            </section>

            {/* Referrals */}
            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <div className="grid grid-cols-3 gap-2">
                <Stat label="Referred" value={counts.total} />
                <Stat label="Paid" value={counts.paid} accent />
                <Stat label="Not paid yet" value={counts.unpaid} />
              </div>

              <div className="mt-4 flex rounded-full bg-gray-100 p-1 text-sm font-bold">
                {[
                  ["paid", `Paid (${counts.paid})`],
                  ["unpaid", `Not paid yet (${counts.unpaid})`],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTab(key)}
                    className={`flex-1 rounded-full py-2 transition-colors ${
                      tab === key ? "bg-white text-[#16956C] shadow-sm" : "text-gray-500"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="mt-2">
                {counts.total === 0 ? (
                  <p className="py-6 text-center text-sm text-gray-500">
                    No referrals yet. Share your code to start earning.
                  </p>
                ) : (
                  <RefereeList key={tab} status={tab} />
                )}
              </div>
            </section>

            {/* Withdrawals */}
            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <p className="font-bold text-[#14213D]">Withdrawals</p>
              {withdrawals.isLoading ? (
                <div className="flex justify-center py-6">
                  <BeatLoader color="#16956C" size={8} />
                </div>
              ) : !withdrawals.data?.withdrawals?.length ? (
                <p className="py-4 text-sm text-gray-500">No withdrawals yet.</p>
              ) : (
                <ul className="mt-2 divide-y divide-gray-100">
                  {withdrawals.data.withdrawals.map((w) => (
                    <li key={w.id} className="py-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#14213D]">{formatNaira(w.amountKobo)}</p>
                          <p className="truncate text-xs text-gray-500">
                            {w.bank?.bankName} ••••{String(w.bank?.accountNumber || "").slice(-4)} ·{" "}
                            {formatDate(w.requestedAt)}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${STATUS_STYLES[w.status] || ""}`}
                        >
                          {STATUS_LABELS[w.status] || w.status}
                        </span>
                      </div>
                      {w.status === "paid" && w.transferReference && (
                        <p className="mt-1 text-xs text-gray-500">Ref: {w.transferReference}</p>
                      )}
                      {w.status === "rejected" && w.rejectionReason && (
                        <p className="mt-1 text-xs text-red-600">{w.rejectionReason}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};

export default Referrals;
