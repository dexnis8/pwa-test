import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axiosInstance from "../../lib/axios";

const unwrap = (data) => data?.data ?? null;

/**
 * The learner's plan, free-trial count, the price and payment details, and
 * their latest bank-transfer receipt.
 *
 * Shape: { subscription: { plan, isPremium, expiresAt, daysLeft,
 *   freePracticesUsed, freePracticesLimit, freePracticesRemaining, ... },
 *   plan: { priceKobo, durationMonths, bankTransfer, whatsappNumber, ... },
 *   latestBankTransfer, payments, payer }
 */
export const useSubscription = (options = {}) =>
  useQuery({
    queryKey: ["subscription"],
    queryFn: async () => {
      const { data } = await axiosInstance.get("/subscription/me");
      return unwrap(data);
    },
    staleTime: 60 * 1000,
    // Badges and banners fall back to nothing while this loads or fails; the
    // server still enforces every limit, so there is nothing to shout about.
    meta: { silentError: true },
    ...options,
  });

/** Convenience: true while Premium, false on Free, undefined while unknown. */
export const useIsPremium = () => {
  const { data } = useSubscription();
  return data?.subscription?.isPremium;
};

/** Opens Paystack checkout. Resolves with { authorizationUrl, reference }. */
export const usePaystackInit = () =>
  useMutation({
    mutationFn: async ({ email } = {}) => {
      const { data } = await axiosInstance.post("/subscription/paystack/initialize", {
        ...(email ? { email } : {}),
      });
      return unwrap(data);
    },
    meta: {
      errorMessage: "We couldn't start the payment. Please try again.",
      // The checkout screen asks for an email against the field itself.
      silentCodes: ["EMAIL_REQUIRED"],
    },
  });

/** Checks a Paystack payment after the redirect back from checkout. */
export const verifyPaystackPayment = async (reference) => {
  const { data } = await axiosInstance.get(
    `/subscription/paystack/verify/${encodeURIComponent(reference)}`,
  );
  return unwrap(data);
};

/** Uploads a bank-transfer receipt for admin review. */
export const useBankTransferSubmit = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ receipt, payerName, payerPhone }) => {
      const form = new FormData();
      form.append("receipt", receipt);
      form.append("payerName", payerName);
      form.append("payerPhone", payerPhone);
      const { data } = await axiosInstance.post("/subscription/bank-transfer", form, {
        headers: { "Content-Type": "multipart/form-data" },
        // Phone uploads on slow networks take a while.
        timeout: 60000,
      });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["subscription"] });
    },
    meta: { errorMessage: "We couldn't submit your receipt. Please try again." },
  });
};
