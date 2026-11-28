import DOMPurify from "dompurify";
import katex from "katex";
import "katex/dist/katex.min.css";

/**
 * Rendering question text safely.
 *
 * Extracted from PracticeSession so duel mode renders questions, options and
 * explanations exactly the way practice already does. Two screens quietly
 * disagreeing about how to draw a fraction would be worse than either being
 * wrong on its own.
 */

// DOMPurify config that allows the markup KaTeX produces (spans w/ style & class,
// and svg/path used for things like square roots) while still sanitizing everything else.
export const KATEX_SANITIZE_CONFIG = {
  ADD_TAGS: [
    "svg",
    "path",
    "annotation",
    "semantics",
    "mrow",
    "mo",
    "mn",
    "mi",
  ],
  ADD_ATTR: [
    "class",
    "style",
    "viewBox",
    "preserveAspectRatio",
    "d",
    "width",
    "height",
    "xmlns",
    "aria-hidden",
    "focusable",
  ],
};

/**
 * Repairs LaTeX commands that lost their backslash to a JSON escape.
 *
 * In a JSON source file, "\frac" written without doubling the backslash parses
 * as a form feed followed by "rac", "\times" as a tab followed by "imes", and
 * so on. The question bank has around a hundred of these. Each is restored
 * only when the control character is followed by a known command name, so a
 * real tab or line break in the text is left alone. ("\n" is not repaired: a
 * newline followed by "eq" is far more likely to be prose than "\neq".)
 */
const repairBrokenEscapes = (text) =>
  text
    .replace(/\t(ext|imes|heta|an|au|riangle|ilde)(?![a-z])/g, "\\t$1")
    .replace(/\f(rac)(?![a-z])/g, "\\f$1")
    .replace(/\r(ight(?:arrow|harpoons?)?|ho)(?![a-z])/g, "\\r$1")
    // A backspace character is exactly what is being matched here: "\b" in a JSON string.
    // eslint-disable-next-line no-control-regex
    .replace(/\x08(eta|ar|egin)(?![a-z])/g, "\\b$1");

// One script argument: {...}, a signed number or letter, or a lone charge sign.
const SCRIPT_ARG = String.raw`(?:\{[^{}]*\}|-?\d+|-?[A-Za-z]|[+\-])`;

/**
 * KaTeX rejects a third script on one base — `O_7^{2-}_{(aq)}`, common in
 * chemistry — and two of the same kind (`x^a^b`). The standard fix is an
 * empty group `{}` to carry the extra script; this inserts one where needed.
 */
const separateStackedScripts = (math) =>
  math
    .replace(new RegExp(String.raw`([_^]${SCRIPT_ARG}[_^]${SCRIPT_ARG})(?=[_^])`, "g"), "$1{}")
    .replace(new RegExp(String.raw`(\^${SCRIPT_ARG})(?=\^)|(_${SCRIPT_ARG})(?=_)`, "g"), "$1$2{}");

const katexOrNull = (math, displayMode) => {
  try {
    return katex.renderToString(math, { displayMode, throwOnError: true, strict: "ignore" });
  } catch {
    return null;
  }
};

const renderKatex = (math, displayMode) => {
  const source = math.trim();
  const rendered =
    katexOrNull(source, displayMode) ??
    katexOrNull(separateStackedScripts(source), displayMode);
  if (rendered) return rendered;

  try {
    // Unparseable either way: KaTeX's own error rendering, as before.
    return katex.renderToString(source, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    // If KaTeX genuinely throws (shouldn't, given throwOnError: false), fall back to raw text
    return math;
  }
};

/** KaTeX for undelimited math: null when it does not parse, so the caller can fall back. */
const tryKatex = (math) => {
  const source = math
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
  return katexOrNull(source, false) ?? katexOrNull(separateStackedScripts(source), false);
};

// A LaTeX command such as \frac, \circ or \pi.
const COMMAND = /\\[A-Za-z]+/;
// A superscript or subscript attached to something: x^2, ML^{-1}, H^+, V_2,
// S_{n-1}, 20^\circ. The base character is required, so cloze blanks like
// "_[1]_" and "____" never match.
const SCRIPT =
  /[A-Za-z0-9)\]}](?:\^(?:\{|[+-]|-?[A-Za-z0-9]|\\[A-Za-z])|_(?:\{|[A-Za-z0-9]|\\[A-Za-z]))/;
const SCRIPT_RUN = new RegExp(
  String.raw`([A-Za-z0-9)\]}])((?:[\^_]${SCRIPT_ARG})+)`,
  "g",
);
const MINUS = "−";

const stripTags = (html) => html.replace(/<[^>]*>/g, "");

/**
 * x^2, ML^{-1}, V_2O_5, Cr_2O_7^{2-} and H^+ as plain HTML superscripts and
 * subscripts. Used for notation with no LaTeX command in it, so it keeps the
 * app's own typeface — dimensions (M, L, T) and chemical formulas read as
 * upright text, which is how they are printed, rather than as italic maths
 * variables. A run of scripts on one base is converted together.
 */
const toSupSub = (text) =>
  text.replace(SCRIPT_RUN, (_, base, run) =>
    base +
    run.replace(
      new RegExp(String.raw`([\^_])(?:\{([^{}]*)\}|(-?\d+|-?[A-Za-z]|[+\-]))`, "g"),
      (__, mark, braced, bare) => {
        const content = braced ?? bare;
        return mark === "^"
          ? `<sup>${content.replace(/^-/, MINUS)}</sup>`
          : `<sub>${content}</sub>`;
      },
    ),
  );

/**
 * Splits text on whitespace, except inside {...}, so "\text{ cm}^2" stays one
 * piece. Whitespace runs are kept as their own tokens, so joining the tokens
 * gives back the original text exactly.
 */
const tokenize = (text) => {
  const tokens = [];
  let current = "";
  let currentIsSpace = null;
  let depth = 0;

  for (const ch of text) {
    const isSpace = depth === 0 && /\s/.test(ch);
    if (currentIsSpace !== null && isSpace !== currentIsSpace) {
      tokens.push(current);
      current = "";
    }
    current += ch;
    currentIsSpace = isSpace;
    if (ch === "{") depth += 1;
    else if (ch === "}" && depth > 0) depth -= 1;
  }

  if (current) tokens.push(current);
  return tokens;
};

/** One whitespace-free run of text, rendered if it is maths and left alone if not. */
const renderToken = (token) => {
  if (!COMMAND.test(token) && !SCRIPT.test(token)) return token;
  if (/:\/\/|www\./i.test(token)) return token; // a URL, not maths

  // Sentence punctuation stays outside the formula: "60^\circ." -> 60° then "."
  const [, core, trailing] = token.match(/^([\s\S]*?)([.,;:!?]*)$/);

  if (COMMAND.test(core)) {
    const html = tryKatex(core);
    if (html) return html + trailing;
  }

  const scripted = toSupSub(core);
  if (!SCRIPT.test(stripTags(scripted)) && !COMMAND.test(scripted)) {
    return scripted + trailing;
  }

  // Something toSupSub could not finish (nested braces, say): try KaTeX whole.
  const html = tryKatex(core);
  if (html) return html + trailing;

  // An unbalanced brace can pull several words into one token. Treat them
  // one at a time rather than giving up on all of them.
  if (/\s/.test(core)) {
    return (
      core
        .split(/(\s+)/)
        .map((part) => (/^\s+$/.test(part) ? part : renderToken(part)))
        .join("") + trailing
    );
  }

  return scripted + trailing;
};

/**
 * Maths written without $...$ delimiters — `ML^{-1}T^{-2}`, `20^\circ`,
 * `\frac{2}{3}\pi` — which is how roughly 900 places in the question bank are
 * written. Those used to reach the learner as raw markup.
 *
 * Only text between HTML tags is touched: attributes, image URLs and the like
 * pass through unchanged.
 */
const renderUndelimitedMath = (html) =>
  html
    .split(/(<[^>]*>)/)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : tokenize(part)
            .map((token) => (/^\s+$/.test(token) ? token : renderToken(token)))
            .join(""),
    )
    .join("");

// $$...$$ and \[...\] are display maths; \(...\) and $...$ are inline.
const DELIMITED_MATH =
  /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g;

/**
 * Renders any LaTeX math found in a string using KaTeX and returns HTML.
 * Supports:
 *   $$...$$  and  \[...\]   -> display (block) math
 *   $...$    and  \(...\)   -> inline math
 *   undelimited notation    -> see renderUndelimitedMath
 * Anything that fails to parse is left as-is (so we never blow up on malformed input).
 */
export const renderMathInText = (text) => {
  if (!text) return "";

  let result = "";
  let last = 0;

  for (const match of text.matchAll(DELIMITED_MATH)) {
    const [whole, displayDollar, displayBracket, inlineParen, inlineDollar] = match;
    result += renderUndelimitedMath(text.slice(last, match.index));
    result +=
      displayDollar != null
        ? renderKatex(displayDollar, true)
        : displayBracket != null
          ? renderKatex(displayBracket, true)
          : renderKatex(inlineParen ?? inlineDollar, false);
    last = match.index + whole.length;
  }

  return result + renderUndelimitedMath(text.slice(last));
};

/**
 * A shortened explanation for the collapsed view.
 *
 * Cuts at a space or sentence end near `limit`, but never inside $...$,
 * \(...\), \[...\] or a {...} group: a formula cut in half has no closing
 * delimiter, and the learner would see raw LaTeX in place of the maths.
 * Returns the text unchanged when there is no safe place to cut.
 */
export const truncateExplanationSource = (text, limit) => {
  const plain = stripTags(text || "");
  if (plain.length <= limit) return plain;

  let inMath = null;
  let depth = 0;
  let lastSpace = -1;
  let lastSentence = -1;

  for (let i = 0; i < limit; i += 1) {
    const ch = plain[i];
    const next = plain[i + 1];

    if (inMath) {
      if (inMath === "$$" && ch === "$" && next === "$") { inMath = null; i += 1; }
      else if (inMath === "$" && ch === "$") inMath = null;
      else if (inMath === "\\(" && ch === "\\" && next === ")") { inMath = null; i += 1; }
      else if (inMath === "\\[" && ch === "\\" && next === "]") { inMath = null; i += 1; }
      continue;
    }

    if (ch === "$") {
      inMath = next === "$" ? "$$" : "$";
      if (next === "$") i += 1;
      continue;
    }
    if (ch === "\\" && (next === "(" || next === "[")) {
      inMath = `\\${next}`;
      i += 1;
      continue;
    }

    if (ch === "{") depth += 1;
    else if (ch === "}" && depth > 0) depth -= 1;

    if (depth === 0 && /\s/.test(ch)) {
      lastSpace = i;
      if (/[.!?]/.test(plain[i - 1])) lastSentence = i;
    }
  }

  const cut = lastSentence > limit - 50 ? lastSentence : lastSpace;
  if (cut <= 0) return plain;
  return `${plain.slice(0, cut).trimEnd()}...`;
};

/** Full formatter for explanation text: math, markdown-ish styling, lists. */
export const formatExplanation = (explanation) => {
  if (!explanation) return "";

  let formatted = repairBrokenEscapes(explanation);

  // Fix common encoding issues that show up in the raw source data
  formatted = formatted.replace(/\bimes\b/g, "×");
  formatted = formatted.replace(/\bext\{([^}]*)\}/g, "$1");

  // Render real LaTeX math (fractions, roots, sums, matrices, sub/superscripts, etc.)
  // Do this BEFORE the markdown-style replacements below so we don't mangle KaTeX's output.
  formatted = renderMathInText(formatted);

  // Handle Markdown-style formatting
  formatted = formatted.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  formatted = formatted.replace(/\*([^*:]+):\*\*/g, "<strong>$1:</strong>");
  formatted = formatted.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<em>$1</em>");

  // Convert asterisk bullet points to proper HTML lists
  if (formatted.match(/^\s*\*[^*]/m)) {
    const lines = formatted.split("\n");
    let inList = false;
    const processedLines = [];

    for (const line of lines) {
      const trimmedLine = line.trim();

      if (trimmedLine.match(/^\*[^*]/)) {
        if (!inList) {
          processedLines.push(
            '<ul class="list-disc list-inside mt-2 mb-2 space-y-1">',
          );
          inList = true;
        }
        const content = trimmedLine.replace(/^\*\s*/, "").trim();
        processedLines.push(`<li class="ml-2">${content}</li>`);
      } else {
        if (inList && trimmedLine === "") continue;
        if (inList) {
          processedLines.push("</ul>");
          inList = false;
        }
        if (trimmedLine !== "") {
          processedLines.push(`<p class="mb-2">${trimmedLine}</p>`);
        }
      }
    }

    if (inList) processedLines.push("</ul>");
    formatted = processedLines.join("\n");
  } else {
    formatted = formatted.replace(/\n\s*\n/g, '</p><p class="mb-2">');
    formatted = `<p class="mb-2">${formatted}</p>`;
  }

  // Collapse whitespace but leave KaTeX's internal markup untouched —
  // KaTeX doesn't rely on repeated spaces for layout.
  formatted = formatted.replace(/[ \t]+/g, " ");
  formatted = formatted.replace(/\s+([.,!?;:])/g, "$1");

  return formatted;
};

/**
 * Lighter-weight formatter for question stems and answer options: fixes
 * encoding issues, renders real LaTeX, and supports basic bold/italic, without
 * the paragraph/bullet-list wrapping used for longer explanation text.
 */
export const formatQuestionContent = (text) => {
  if (!text) return "";

  let formatted = repairBrokenEscapes(text);
  formatted = formatted.replace(/\bimes\b/g, "×");
  formatted = formatted.replace(/\bext\{([^}]*)\}/g, "$1");
  formatted = renderMathInText(formatted);
  formatted = formatted.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  formatted = formatted.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<em>$1</em>");

  return formatted;
};

/** Sanitised HTML ready for dangerouslySetInnerHTML. */
export const safeHtml = (html) =>
  DOMPurify.sanitize(html || "", KATEX_SANITIZE_CONFIG);

/** Convenience: format + sanitise in one call, for the two common shapes. */
export const questionHtml = (text) => safeHtml(formatQuestionContent(text));
export const explanationHtml = (text) => safeHtml(formatExplanation(text));
