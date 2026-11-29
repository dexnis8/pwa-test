import { useNavigate } from "react-router-dom";
import { LuCrown, LuSparkles } from "react-icons/lu";
import { formatNaira } from "../../lib/money";

/**
 * The free-trial banner for Free learners: how many practices are left, and
 * the way to Premium. Shows "trial ended" once they are used up. Renders
 * nothing for Premium learners or while the plan is loading.
 */
const TrialBanner = ({ data, className = "" }) => {
  const navigate = useNavigate();
  const subscription = data?.subscription;
  if (!subscription || subscription.isPremium) return null;

  const remaining = subscription.freePracticesRemaining ?? 0;
  const limit = subscription.freePracticesLimit ?? 3;
  const price = formatNaira(data?.plan?.priceKobo ?? 250000);
  const months = data?.plan?.durationMonths ?? 6;
  const ended = remaining <= 0;

  return (
    <section
      className={`relative mb-6 overflow-hidden rounded-xl border p-4 ${
        ended
          ? "border-amber-200 bg-amber-50"
          : "border-[#16956C]/30 bg-[#E7F7F2]"
      } ${className}`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
            ended ? "bg-amber-100 text-amber-600" : "bg-white text-[#16956C]"
          }`}
        >
          {ended ? <LuCrown className="h-5 w-5" /> : <LuSparkles className="h-5 w-5" />}
        </div>

        <div className="min-w-0 flex-1">
          {ended ? (
            <>
              <p className="text-sm font-bold text-amber-800">Your free trial has ended</p>
              <p className="mt-0.5 text-xs text-amber-700">
                Subscribe to keep practising, and unlock topics, timed mode, exam
                simulation and duels.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-bold text-[#14213D]">
                Free trial: {remaining} of {limit} practice{limit === 1 ? "" : "s"} left
              </p>
              <p className="mt-0.5 text-xs text-gray-600">
                Random-topic practice only. Go Premium for every topic, timed mode,
                exam simulation and duels.
              </p>
            </>
          )}

          {!ended && (
            <div className="mt-2 flex gap-1" aria-hidden="true">
              {Array.from({ length: limit }).map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 flex-1 rounded-full ${
                    i < limit - remaining ? "bg-[#16956C]/30" : "bg-[#16956C]"
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => navigate("/subscribe")}
        className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-bold text-white transition-transform active:scale-95 ${
          ended
            ? "bg-gradient-to-r from-amber-500 to-yellow-500"
            : "bg-[#16956C] hover:bg-[#138055]"
        }`}
      >
        <LuCrown className="h-4 w-4" />
        Subscribe · {price} for {months} months
      </button>
    </section>
  );
};

export default TrialBanner;
