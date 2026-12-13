// A basic pocket calculator for the exam screen. Plain arithmetic on numbers,
// never eval: each key press is one step of the reducer below.

export const OPERATORS = ["+", "−", "×", "÷"];

export const CALCULATOR_START = {
  display: "0",
  stored: null, // the left-hand number once an operator is pressed
  operator: null,
  fresh: true, // the next digit starts a new number instead of extending this one
  operand: false, // a right-hand number has been entered since the operator
  error: false,
};

const MAX_DIGITS = 12;

/** A result as the display shows it: 10 significant digits, so 0.1 + 0.2 is 0.3. */
export const formatNumber = (n) => {
  if (!Number.isFinite(n)) return null;
  const rounded = Number.parseFloat(n.toPrecision(10));
  return Object.is(rounded, -0) ? "0" : String(rounded);
};

const apply = (a, operator, b) => {
  switch (operator) {
    case "+":
      return a + b;
    case "−":
      return a - b;
    case "×":
      return a * b;
    case "÷":
      return b === 0 ? Number.NaN : a / b;
    default:
      return b;
  }
};

const ERROR = { ...CALCULATOR_START, display: "Error", error: true };

const showResult = (state, n, extra = {}) => {
  const display = formatNumber(n);
  if (display === null) return ERROR;
  return { ...state, display, fresh: true, operand: true, ...extra };
};

export const calculatorReducer = (state, key) => {
  if (key === "C") return CALCULATOR_START;

  if (state.error) {
    // After "Error" only a new number (or C) does anything.
    return /^\d$/.test(key) || key === "."
      ? calculatorReducer(CALCULATOR_START, key)
      : state;
  }

  if (/^\d$/.test(key)) {
    if (state.fresh) return { ...state, display: key, fresh: false, operand: true };
    if (state.display.replace(/[-.]/g, "").length >= MAX_DIGITS) return state;
    const display = state.display === "0" ? key : state.display + key;
    return { ...state, display, operand: true };
  }

  if (key === ".") {
    if (state.fresh) return { ...state, display: "0.", fresh: false, operand: true };
    if (state.display.includes(".")) return state;
    return { ...state, display: `${state.display}.`, operand: true };
  }

  if (key === "⌫") {
    if (state.fresh) return state;
    const display = state.display.slice(0, -1);
    return { ...state, display: display === "" || display === "-" ? "0" : display };
  }

  if (key === "±") {
    if (Number(state.display) === 0) return state;
    const display = state.display.startsWith("-")
      ? state.display.slice(1)
      : `-${state.display}`;
    return { ...state, display, operand: true };
  }

  const value = Number(state.display);

  if (key === "√") {
    return value < 0 ? ERROR : showResult(state, Math.sqrt(value));
  }

  if (key === "%") {
    // As on a pocket calculator: 200 + 10% adds 20; 50 × 10% multiplies by 0.1.
    const addOrSubtract =
      (state.operator === "+" || state.operator === "−") && state.stored !== null;
    return showResult(state, addOrSubtract ? (state.stored * value) / 100 : value / 100);
  }

  if (OPERATORS.includes(key)) {
    if (state.operator && state.operand) {
      // 2 + 3 × works through left to right: 5 ×.
      const next = showResult(state, apply(state.stored, state.operator, value));
      if (next.error) return next;
      return { ...next, stored: Number(next.display), operator: key, operand: false };
    }
    return {
      ...state,
      stored: state.operator ? state.stored : value,
      operator: key,
      fresh: true,
      operand: false,
    };
  }

  if (key === "=") {
    if (!state.operator || state.stored === null) return { ...state, fresh: true };
    const next = showResult(state, apply(state.stored, state.operator, value), {
      stored: null,
      operator: null,
    });
    return next.error ? next : { ...next, operand: false };
  }

  return state;
};

/** The calculator key a keyboard event stands for, or null. */
export const calculatorKeyFromEvent = (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const { key } = event;
  if (/^\d$/.test(key)) return key;
  switch (key) {
    case ".":
    case ",":
      return ".";
    case "+":
      return "+";
    case "-":
      return "−";
    case "*":
    case "x":
    case "X":
      return "×";
    case "/":
      return "÷";
    case "Enter":
    case "=":
      return "=";
    case "Backspace":
      return "⌫";
    case "Delete":
    case "c":
    case "C":
      return "C";
    case "%":
      return "%";
    default:
      return null;
  }
};
