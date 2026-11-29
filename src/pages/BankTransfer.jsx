import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import BeatLoader from "react-spinners/BeatLoader";
import {
  LuCircleCheck,
  LuClock,
  LuCopy,
  LuCrown,
  LuImagePlus,
  LuMessageCircle,
  LuTriangleAlert,
  LuX,
} from "react-icons/lu";
import GreenPageHeader from "../components/GreenPageHeader";
import { useBankTransferSubmit, useSubscription } from "../hooks/api/useSubscription";
import { copyText, whatsappChatUrl } from "../lib/clipboard";
import { formatDate, formatNaira } from "../lib/money";
import { track } from "../lib/analytics";

const MAX_BYTES = 5 * 1024 * 1024;
const PHONE_RE = /^(\+?234|0)[789][01]\d{8}$/;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

const CopyRow = ({ label, value }) => (
  <div className="flex items-center justify-between gap-3 py-2.5">
    <div className="min-w-0">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="truncate font-bold text-[#14213D]">{value}</p>
    </div>
    <button
      type="button"
      onClick={() => copyText(value, `${label} copied`)}
      className="flex shrink-0 items-center gap-1 rounded-full bg-[#E7F7F2] px-3 py-1.5 text-xs font-bold text-[#16956C] active:scale-95"
    >
      <LuCopy className="h-3.5 w-3.5" /> Copy
    </button>
  </div>
);

/**
 * Pay by transfer to the Opay account, then tell us: either upload the
 * receipt here (an admin approves it from the Payments page), or send it on
 * WhatsApp (an admin activates the account from the Users page).
 */
const BankTransfer = () => {
  const navigate = useNavigate();
  const { data, isLoading } = useSubscription();
  const submit = useBankTransferSubmit();

  const [payerName, setPayerName] = useState("");
  const [payerPhone, setPayerPhone] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);

  // Prefill once the profile arrives; never overwrite what the learner typed.
  useEffect(() => {
    if (!data?.payer) return;
    setPayerName((v) => v || data.payer.fullName || "");
    setPayerPhone((v) => v || data.payer.phoneNumber || "");
  }, [data?.payer]);

  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!receipt) {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(receipt);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [receipt]);

  const plan = data?.plan;
  const bank = plan?.bankTransfer;
  const price = formatNaira(plan?.priceKobo ?? 250000);
  const username = data?.payer?.username;
  const pending = data?.latestBankTransfer?.status === "pending" ? data.latestBankTransfer : null;
  const rejected = data?.latestBankTransfer?.status === "rejected" ? data.latestBankTransfer : null;

  const whatsappMessage = `Hello Pace App, I've paid ${price} for a Premium subscription by bank transfer.\nUsername: @${username || ""}\nPhone: ${data?.payer?.phoneNumber || ""}\nMy receipt is attached.`;

  const pickReceipt = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type) && !file.type.startsWith("image/")) {
      setErrors((e) => ({ ...e, receipt: "Choose a photo or screenshot of the receipt." }));
      return;
    }
    if (file.size > MAX_BYTES) {
      setErrors((e) => ({ ...e, receipt: "The image must be 5 MB or smaller." }));
      return;
    }
    setErrors((e) => ({ ...e, receipt: undefined }));
    setReceipt(file);
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    const next = {};
    if (payerName.trim().length < 2) next.payerName = "Enter the name on the account you paid from.";
    if (!PHONE_RE.test(payerPhone.replace(/\s+/g, ""))) next.payerPhone = "Enter a valid Nigerian phone number.";
    if (!receipt) next.receipt = "Attach a photo or screenshot of your receipt.";
    setErrors(next);
    if (Object.keys(next).length) return;

    try {
      await submit.mutateAsync({
        receipt,
        payerName: payerName.trim(),
        payerPhone: payerPhone.replace(/\s+/g, ""),
      });
      track("receipt_submitted");
      setSubmitted(true);
      setReceipt(null);
    } catch {
      // Reported by the mutation's error handling.
    }
  };

  if (submitted) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white px-8 text-center">
        <LuCircleCheck className="mb-4 h-16 w-16 text-[#16956C]" />
        <h1 className="text-xl font-bold text-[#14213D]">Receipt received</h1>
        <p className="mt-2 text-sm text-gray-600">
          We'll check it and switch on your Premium as soon as it's confirmed. You'll get a
          notification either way.
        </p>
        <button
          type="button"
          onClick={() => navigate("/dashboard", { replace: true })}
          className="mt-8 w-full max-w-xs rounded-full bg-[#16956C] py-3 text-sm font-bold text-white hover:bg-[#138055]"
        >
          Back to dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      <GreenPageHeader title="Bank transfer" subtitle={`Pay ${price} for 6 months of Premium`} backTo="/subscribe" />

      <div className="-mt-6 flex flex-col gap-4 px-5 pb-10">
        {isLoading && (
          <div className="flex justify-center rounded-2xl bg-white py-8 shadow-sm">
            <BeatLoader color="#16956C" size={10} />
          </div>
        )}

        {data && (
          <>
            {data.subscription?.isPremium && data.subscription.expiresAt && (
              <div className="flex items-start gap-2 rounded-xl border border-[#16956C]/30 bg-[#E7F7F2] p-3 text-sm text-[#14213D]">
                <LuCrown className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                You're Premium until {formatDate(data.subscription.expiresAt)}. A new payment adds
                another 6 months.
              </div>
            )}

            {/* Step 1: account */}
            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <p className="text-xs font-bold tracking-wide text-[#16956C] uppercase">Step 1</p>
              <p className="mt-1 font-bold text-[#14213D]">Transfer exactly {price} to:</p>
              <div className="mt-2 divide-y divide-gray-100">
                <CopyRow label="Bank" value={bank?.bankName || "Opay"} />
                <CopyRow label="Account number" value={bank?.accountNumber || ""} />
                <CopyRow label="Account name" value={bank?.accountName || ""} />
                <CopyRow label="Amount" value={String((plan?.priceKobo ?? 250000) / 100)} />
              </div>
            </section>

            {/* Step 2: tell us */}
            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <p className="text-xs font-bold tracking-wide text-[#16956C] uppercase">Step 2</p>
              <p className="mt-1 font-bold text-[#14213D]">Send us your receipt</p>

              {pending ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  <LuClock className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Your receipt from {formatDate(pending.createdAt)} is being reviewed. We'll
                    notify you as soon as it's done — no need to send it again.
                  </p>
                </div>
              ) : (
                <>
                  {rejected && (
                    <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                      <LuTriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <p>
                        Your last receipt wasn't approved: <b>{rejected.rejectionReason}</b>. You
                        can send a new one below.
                      </p>
                    </div>
                  )}

                  <p className="mt-3 text-sm font-bold text-gray-700">Option 1 · Upload it here</p>
                  <form onSubmit={onSubmit} className="mt-2 space-y-4">
                    <div>
                      <label htmlFor="payerName" className="mb-1 block text-sm text-gray-700">
                        Name on the account you paid from
                      </label>
                      <input
                        id="payerName"
                        value={payerName}
                        onChange={(e) => setPayerName(e.target.value)}
                        className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-[#16956C] focus:ring-1 focus:ring-[#16956C]"
                        placeholder="e.g. Chinedu Okafor"
                      />
                      {errors.payerName && <p className="mt-1 text-xs text-red-500">{errors.payerName}</p>}
                    </div>

                    <div>
                      <label htmlFor="payerPhone" className="mb-1 block text-sm text-gray-700">
                        Phone number
                      </label>
                      <input
                        id="payerPhone"
                        type="tel"
                        inputMode="tel"
                        value={payerPhone}
                        onChange={(e) => setPayerPhone(e.target.value)}
                        className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-[#16956C] focus:ring-1 focus:ring-[#16956C]"
                        placeholder="08012345678"
                      />
                      {errors.payerPhone && <p className="mt-1 text-xs text-red-500">{errors.payerPhone}</p>}
                    </div>

                    <div>
                      <p className="mb-1 text-sm text-gray-700">Username</p>
                      <p className="rounded-lg bg-gray-100 px-4 py-3 text-gray-600">@{username}</p>
                    </div>

                    <div>
                      <p className="mb-1 text-sm text-gray-700">Receipt</p>
                      {preview ? (
                        <div className="relative overflow-hidden rounded-lg border border-gray-200">
                          <img src={preview} alt="Receipt preview" className="max-h-72 w-full object-contain bg-gray-50" />
                          <button
                            type="button"
                            onClick={() => setReceipt(null)}
                            aria-label="Remove receipt"
                            className="absolute top-2 right-2 rounded-full bg-black/60 p-1.5 text-white"
                          >
                            <LuX className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <label
                          htmlFor="receipt-upload"
                          className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-gray-300 px-4 py-6 text-center text-sm text-gray-500 hover:border-[#16956C]"
                        >
                          <LuImagePlus className="h-7 w-7 text-[#16956C]" />
                          Tap to add a photo or screenshot
                          <span className="text-xs text-gray-400">JPG, PNG, WEBP or HEIC · max 5 MB</span>
                        </label>
                      )}
                      <input
                        id="receipt-upload"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={pickReceipt}
                      />
                      {errors.receipt && <p className="mt-1 text-xs text-red-500">{errors.receipt}</p>}
                    </div>

                    <button
                      type="submit"
                      disabled={submit.isPending}
                      className="w-full rounded-full bg-[#16956C] py-3 text-sm font-bold text-white transition-transform hover:bg-[#138055] active:scale-95 disabled:opacity-70"
                    >
                      {submit.isPending ? <BeatLoader color="#fff" size={8} /> : "Submit receipt"}
                    </button>
                  </form>

                  <div className="my-5 flex items-center gap-3 text-xs text-gray-400">
                    <span className="h-px flex-1 bg-gray-200" /> or <span className="h-px flex-1 bg-gray-200" />
                  </div>

                  <p className="text-sm font-bold text-gray-700">Option 2 · Send it on WhatsApp</p>
                  <p className="mt-1 text-xs text-gray-500">
                    Opens a chat with your username and phone number filled in. Attach the receipt
                    and send — we'll activate your account.
                  </p>
                  <a
                    href={whatsappChatUrl(plan?.whatsappNumber || "2349065706757", whatsappMessage)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => track("receipt_whatsapp_opened")}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#25D366] py-3 text-sm font-bold text-white transition-transform active:scale-95"
                  >
                    <LuMessageCircle className="h-4 w-4" /> Chat on WhatsApp
                  </a>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};

export default BankTransfer;
