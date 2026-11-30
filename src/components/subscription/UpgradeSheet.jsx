import { AnimatePresence, motion } from "framer-motion";
import { LuCheck, LuCrown, LuX } from "react-icons/lu";
import { formatNaira } from "../../lib/money";

const PERKS = [
  "Practise any topic, as often as you like",
  "Time-based practice",
  "Full JAMB exam simulation",
  "1v1 duels and Quick Match",
];

/**
 * The upgrade prompt: a bottom sheet shown whenever a Free learner reaches a
 * Premium feature or runs out of free practices. Opened by UpgradeProvider.
 */
const UpgradeSheet = ({ open, detail, plan, onSubscribe, onClose }) => {
  const exhausted = detail?.code === "TRIAL_EXHAUSTED";
  const price = formatNaira(plan?.priceKobo ?? 250000);
  const months = plan?.durationMonths ?? 6;

  const title = exhausted
    ? "Your free practices are used up"
    : detail?.feature
      ? `${detail.feature} is a Premium feature`
      : "Unlock this with Premium";

  const body = exhausted
    ? "Subscribe to keep practising — and get everything else Pace App has."
    : detail?.message || "Subscribe to unlock it, and everything else Pace App has.";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upgrade-title"
            className="w-full max-w-md rounded-t-3xl bg-white px-6 pt-5 pb-8 shadow-xl"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", damping: 26, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <LuX className="h-5 w-5" />
              </button>
            </div>

            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-yellow-500 text-white shadow">
              <LuCrown className="h-7 w-7" />
            </div>

            <h2 id="upgrade-title" className="text-center text-lg font-bold text-[#14213D]">
              {title}
            </h2>
            <p className="mt-1 text-center text-sm text-gray-600">{body}</p>

            <ul className="mt-5 space-y-2.5">
              {PERKS.map((perk) => (
                <li key={perk} className="flex items-center gap-2.5 text-sm text-gray-700">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E7F7F2] text-[#16956C]">
                    <LuCheck className="h-3.5 w-3.5" />
                  </span>
                  {perk}
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={onSubscribe}
              className="mt-6 w-full rounded-full bg-[#16956C] py-3 text-sm font-bold text-white transition-transform hover:bg-[#138055] active:scale-95"
            >
              Subscribe · {price} for {months} months
            </button>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 w-full rounded-full py-2.5 text-sm font-medium text-gray-500 hover:text-gray-700"
            >
              Not now
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default UpgradeSheet;
