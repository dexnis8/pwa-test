/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import UpgradeSheet from "../components/subscription/UpgradeSheet";
import { PREMIUM_REQUIRED_EVENT } from "../lib/premium";
import { track } from "../lib/analytics";

const UpgradeContext = createContext({
  requirePremium: () => true,
  openUpgrade: () => {},
});

export const useUpgrade = () => useContext(UpgradeContext);

/**
 * Owns the upgrade sheet.
 *
 * Two ways in:
 *  - `requirePremium(feature)` — a button a Free learner pressed. Answers from
 *    the cached /subscription/me: true for Premium (go ahead), false after
 *    opening the sheet. While the plan is unknown it answers true and lets the
 *    server decide, which then comes back through the second way.
 *  - The `pace:premium-required` event, which the axios layer fires on a 403
 *    PREMIUM_REQUIRED / TRIAL_EXHAUSTED from any request.
 *
 * It deliberately does not fetch the subscription itself: it is mounted above
 * the sign-in screens, where there is no session to fetch with.
 */
export const UpgradeProvider = ({ children }) => {
  const [detail, setDetail] = useState(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const openUpgrade = useCallback(
    (next = {}) => {
      setDetail(next);
      track("upgrade_prompt_shown", {
        code: next.code || "PREMIUM_REQUIRED",
        feature: next.feature || null,
      });
    },
    [],
  );

  useEffect(() => {
    const onRequired = (event) => {
      openUpgrade(event.detail || {});
      // The server just said no, so whatever the app believes about the plan
      // or the trial count is stale.
      queryClient.invalidateQueries({ queryKey: ["subscription"] });
    };
    window.addEventListener(PREMIUM_REQUIRED_EVENT, onRequired);
    return () => window.removeEventListener(PREMIUM_REQUIRED_EVENT, onRequired);
  }, [openUpgrade, queryClient]);

  const requirePremium = useCallback(
    (feature) => {
      const data = queryClient.getQueryData(["subscription"]);
      const isPremium = data?.subscription?.isPremium;
      if (isPremium === false) {
        openUpgrade({ code: "PREMIUM_REQUIRED", feature });
        return false;
      }
      return true;
    },
    [openUpgrade, queryClient],
  );

  const plan = queryClient.getQueryData(["subscription"])?.plan;

  return (
    <UpgradeContext.Provider value={{ requirePremium, openUpgrade }}>
      {children}
      <UpgradeSheet
        open={Boolean(detail)}
        detail={detail}
        plan={plan}
        onClose={() => setDetail(null)}
        onSubscribe={() => {
          setDetail(null);
          navigate("/subscribe");
        }}
      />
    </UpgradeContext.Provider>
  );
};

export default UpgradeProvider;
