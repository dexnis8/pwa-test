import { useMutation } from "@tanstack/react-query";
import axiosInstance from "../../lib/axios";
import { showToast } from "../../lib/toast.jsx";
import tokenManager from "../../lib/tokenManager";
import { useDispatch } from "react-redux";
import { resetProfile } from "../../redux/slices/profileSlice.js";
import { identify, resetAnalytics, track } from "../../lib/analytics";
import { normalizeError } from "../../lib/apiError";
import { getDeviceId } from "../../lib/device";

/**
 * Resends during the verification currently in progress. Every resend is a
 * paid SMS through Termii, so this is the cost signal on phone_verified.
 *
 * Module-level rather than a ref because two hooks read it — the resend button
 * and the verify form are separate mutations on the same screen. It restarts
 * whenever a fresh code goes out from sign-up or sign-in, and on success.
 */
let otpResendCount = 0;

/** Stores a signed-in session from any sign-in response. */
const storeSignIn = (data) => {
  const { token, refreshToken, expiresIn = 3600 } = data.data;
  tokenManager.setTokens(token, refreshToken, expiresIn);
  identify(data.data._id, {
    isProfileComplete: data.data.isProfileComplete,
    role: data.data.role,
  });
};

export const useLogin = () => {
  return useMutation({
    mutationFn: async (credentials) => {
      // The device id lets the API tell this phone signing in again from a
      // second device (one signed-in device per account).
      const { data } = await axiosInstance.post("/auth/sign-in", {
        ...credentials,
        deviceId: getDeviceId(),
      });
      return data;
    },
    onSuccess: (data) => {
      // If the response requires phone verification, skip token storage
      // (no tokens are present in this response)
      if (data?.data?.requiresPhoneVerification) {
        // A new code just went out, so the resend count starts again.
        otpResendCount = 0;
        showToast.success(
          data.message || "An OTP has been sent to your phone number.",
        );
        return;
      }

      storeSignIn(data);
      track("signed_in");

      showToast.success("Successfully logged in!");
    },
    meta: {
      errorMessage: "Couldn't sign you in. Check your details.",
      // Answered by the sign-in screen's "signed in elsewhere" panel.
      silentCodes: ["ACTIVE_SESSION_ELSEWHERE"],
    },
  });
};

/**
 * The account is signed in on another device. Texts a code to the account's
 * phone; entering it (useTakeoverSignIn) signs the other device out.
 */
export const useTakeoverOtp = () =>
  useMutation({
    mutationFn: async ({ username, password }) => {
      const { data } = await axiosInstance.post("/auth/sign-in/takeover/send-otp", {
        username,
        password,
        deviceId: getDeviceId(),
      });
      return data?.data;
    },
    meta: { errorMessage: "Couldn't send the code. Try again shortly." },
  });

export const useTakeoverSignIn = () =>
  useMutation({
    mutationFn: async ({ username, password, otp }) => {
      const { data } = await axiosInstance.post("/auth/sign-in/takeover", {
        username,
        password,
        otp,
        deviceId: getDeviceId(),
      });
      return data;
    },
    onSuccess: (data) => {
      storeSignIn(data);
      track("signed_in", { takeover: true });
      showToast.success(data?.message || "Signed in. Your other device was signed out.");
    },
    meta: { errorMessage: "Couldn't verify that code." },
  });

export const useSignup = () => {
  const dispatch = useDispatch();
  return useMutation({
    mutationFn: async (userData) => {
      const response = await axiosInstance.post("/auth/sign-up", userData);
      return response.data;
    },
    // The sign-up form shows a bad referral code against the field itself.
    onSuccess: (data) => {
      // Identified here, before the phone is verified and before there is a
      // session: this is the moment the anonymous visitor from the landing page
      // becomes a known learner, and every step after it should hang off them.
      identify(data?.data?._id, { isProfileComplete: false });
      track("signup_completed");
      otpResendCount = 0;

      showToast.success("Account created successfully!");
      // resetProfile is an action creator — dispatching it uncalled sent a
      // function, not an action, so the profile was never actually cleared.
      dispatch(resetProfile());
    },
    meta: {
      errorMessage: "Couldn't create your account.",
      silentCodes: ["REFERRAL_CODE_INVALID"],
    },
  });
};

export const useLogout = () => {
  const dispatch = useDispatch();
  return useMutation({
    mutationFn: async () => {
      // Get the refresh token to include in the sign-out request
      const refreshToken = tokenManager.getRefreshToken();

      if (!refreshToken) {
        // If no refresh token, just clear local tokens
        return;
      }

      // Include the refreshToken in the payload
      await axiosInstance.post("/auth/sign-out", { refreshToken });
    },
    onSuccess: () => {
      // Clear all tokens
      tokenManager.clearTokens();
      // Before the redirect — it reloads the page, and nothing after it runs.
      resetAnalytics();
      window.location.href = "/auth/signin";
      dispatch(resetProfile());
    },
    onError: (error) => {
      console.error("Logout error:", error);
      // Even if the API call fails, clear tokens locally
      tokenManager.clearTokens();
      dispatch(resetProfile());
      resetAnalytics();

      window.location.href = "/auth/signin";
    },
    meta: { silentError: true },
  });
};

/**
 * Hook for changing user password
 */
export const useChangePassword = () => {
  return useMutation({
    mutationFn: async ({ currentPassword, newPassword }) => {
      // The endpoint lives under /student, not /auth, and the API names the
      // first field oldPassword. Both were wrong, so this never worked.
      const response = await axiosInstance.post("/student/change-password", {
        oldPassword: currentPassword,
        newPassword,
      });
      return response.data;
    },
    onSuccess: (data) => {
      // Changing the password ends every session opened with the old one,
      // including this one. The reply carries its replacement.
      const { token, refreshToken, expiresIn } = data?.data ?? {};
      if (token && refreshToken) {
        tokenManager.setTokens(token, refreshToken, expiresIn);
      }
      showToast.success("Password changed successfully!");
    },
    meta: { errorMessage: "Couldn't change your password." },
  });
};

/** Sends a password reset code to a username or phone number. */
export const useForgotPassword = () => {
  return useMutation({
    mutationFn: async ({ username }) => {
      const { data } = await axiosInstance.post("/auth/forget-password", {
        username,
      });
      return data;
    },
    meta: {
      errorMessage:
        "Couldn't send a password reset code. Check your details and try again.",
    },
  });
};

/** Resets a password using the code sent by the forgot-password request. */
export const useResetPassword = () => {
  return useMutation({
    mutationFn: async ({ username, newPassword, otp }) => {
      const { data } = await axiosInstance.post("/auth/reset-password", {
        username,
        newPassword,
        otp,
      });
      return data;
    },
    meta: {
      errorMessage:
        "Couldn't reset your password. Check the code and try again.",
    },
  });
};

/**
 * Hook for verifying phone number via OTP
 */
export const useVerifyPhone = () => {
  return useMutation({
    mutationFn: async ({ phoneNumber, otp }) => {
      const response = await axiosInstance.post("/auth/verify-phone", {
        phoneNumber,
        otp,
        // Verifying signs the learner in, which starts this device's session.
        deviceId: getDeviceId(),
      });
      return response.data;
    },
    onSuccess: (data) => {
      showToast.success("Phone number verified successfully!");

      // Tokens sit under the response envelope's `data` key, as they do for
      // sign-in. Reading them off the envelope itself stored undefined, so a
      // freshly verified user was left without a session.
      const { token, refreshToken, expiresIn = 3600 } = data?.data ?? {};

      if (token && refreshToken) {
        tokenManager.setTokens(token, refreshToken, expiresIn);
      }

      identify(data?.data?._id, {
        isProfileComplete: data?.data?.isProfileComplete,
      });
      track("phone_verified", { resend_count: otpResendCount });
      otpResendCount = 0;
    },
    // Analytics only. It must never toast: the MutationCache handler already
    // reports this failure to the learner, and a second onError that toasts is
    // exactly how one failure used to become three popups.
    onError: (error) => {
      const { kind, status } = normalizeError(error);
      track("phone_verification_failed", {
        resend_count: otpResendCount,
        kind,
        status,
      });
    },
    meta: { errorMessage: "Couldn't verify that code." },
  });
};

/**
 * Hook for resending OTP to phone number
 */
export const useResendOTP = () => {
  return useMutation({
    mutationFn: async ({ phoneNumber }) => {
      const response = await axiosInstance.post("/auth/resend-otp", {
        phoneNumber,
      });
      return response.data;
    },
    onSuccess: () => {
      otpResendCount += 1;
      track("otp_resent", { resend_count: otpResendCount });
      showToast.success("OTP resent successfully!");
    },
    meta: { errorMessage: "Couldn't resend the code. Try again shortly." },
  });
};
