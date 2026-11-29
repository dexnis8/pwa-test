import { showToast } from "./toast.jsx";

/** Copies text and confirms with a toast. Falls back for older browsers. */
export const copyText = async (text, label = "Copied") => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    showToast.success(label);
    return true;
  } catch {
    showToast.warning("Couldn't copy. Press and hold to copy it instead.");
    return false;
  }
};

/**
 * Shares a message through the phone's share sheet where there is one, and
 * opens WhatsApp with the text otherwise.
 */
export const shareText = async ({ title, text, url }) => {
  const full = url ? `${text} ${url}` : text;
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(full)}`, "_blank", "noopener");
};

/** A WhatsApp chat with a specific number, message prefilled. */
export const whatsappChatUrl = (number, message) =>
  `https://wa.me/${String(number).replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
