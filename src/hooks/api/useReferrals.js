import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axiosInstance from "../../lib/axios";

const unwrap = (data) => data?.data ?? null;

/**
 * { referralCode, rewardPerReferralKobo, counts: { total, paid, unpaid },
 *   balance: { earnedKobo, withdrawnKobo, pendingKobo, availableKobo },
 *   pendingWithdrawal }
 */
export const useReferralSummary = () =>
  useQuery({
    queryKey: ["referrals", "summary"],
    queryFn: async () => {
      const { data } = await axiosInstance.get("/referrals/me");
      return unwrap(data);
    },
    staleTime: 60 * 1000,
    meta: { errorMessage: "Couldn't load your referrals." },
  });

/** People this learner referred; status "paid" | "unpaid" | undefined (all). */
export const useReferees = ({ status, page = 1 } = {}) =>
  useQuery({
    queryKey: ["referrals", "referees", status || "all", page],
    queryFn: async () => {
      const { data } = await axiosInstance.get("/referrals/me/referees", {
        params: { status, page, limit: 20 },
      });
      return unwrap(data);
    },
    staleTime: 60 * 1000,
    placeholderData: (previous) => previous,
    meta: { silentError: true },
  });

export const useWithdrawals = ({ page = 1 } = {}) =>
  useQuery({
    queryKey: ["referrals", "withdrawals", page],
    queryFn: async () => {
      const { data } = await axiosInstance.get("/referrals/me/withdrawals", {
        params: { page, limit: 20 },
      });
      return unwrap(data);
    },
    staleTime: 60 * 1000,
    meta: { silentError: true },
  });

export const useBanks = () =>
  useQuery({
    queryKey: ["referrals", "banks"],
    queryFn: async () => {
      const { data } = await axiosInstance.get("/referrals/banks");
      return unwrap(data) || [];
    },
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    meta: { errorMessage: "Couldn't load the bank list." },
  });

/** Name enquiry; resolves with { bankCode, bankName, accountNumber, accountName }. */
export const resolveBankAccount = async ({ bankCode, accountNumber }) => {
  const { data } = await axiosInstance.get("/referrals/banks/resolve", {
    params: { bankCode, accountNumber },
  });
  return unwrap(data);
};

/** Step 1 of a withdrawal: checks the details and texts a code. */
export const useWithdrawalOtp = () =>
  useMutation({
    mutationFn: async ({ amountKobo, bankCode, accountNumber }) => {
      const { data } = await axiosInstance.post("/referrals/withdrawals/otp", {
        amountKobo,
        bankCode,
        accountNumber,
      });
      return unwrap(data);
    },
    meta: { errorMessage: "We couldn't send the code. Please try again." },
  });

/** Step 2: the code, with the exact same details. */
export const useSubmitWithdrawal = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ amountKobo, bankCode, accountNumber, otp }) => {
      const { data } = await axiosInstance.post("/referrals/withdrawals", {
        amountKobo,
        bankCode,
        accountNumber,
        otp,
      });
      return unwrap(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["referrals"] });
    },
    meta: { errorMessage: "We couldn't submit your withdrawal. Please try again." },
  });
};
