import { useEffect, useReducer, useRef } from "react";
import { LuX } from "react-icons/lu";
import {
  CALCULATOR_START,
  OPERATORS,
  calculatorKeyFromEvent,
  calculatorReducer,
  formatNumber,
} from "../../lib/calculator";

const KEYS = [
  ["C", "⌫", "√", "%"],
  ["7", "8", "9", "÷"],
  ["4", "5", "6", "×"],
  ["1", "2", "3", "−"],
  ["±", "0", ".", "+"],
];

const LABELS = {
  C: "Clear",
  "⌫": "Delete last digit",
  "√": "Square root",
  "%": "Percent",
  "÷": "Divide",
  "×": "Multiply",
  "−": "Subtract",
  "+": "Add",
  "±": "Change sign",
  ".": "Decimal point",
  "=": "Equals",
};

const keyClass = (key) => {
  if (key === "C") return "bg-red-50 text-red-600 hover:bg-red-100";
  if (OPERATORS.includes(key)) return "bg-[#E7F7F2] text-[#16956C] hover:bg-[#d3f0e6]";
  if (/^\d$/.test(key) || key === ".") return "bg-gray-50 text-gray-800 hover:bg-gray-100";
  return "bg-gray-100 text-gray-700 hover:bg-gray-200";
};

/**
 * The exam's calculator: a floating panel under the header, not a modal, so
 * the question stays readable beside it. It stays mounted while closed, which
 * keeps its value until the learner clears it. Keys typed while it has focus
 * go to it, never to the exam's shortcuts.
 */
const Calculator = ({ open, onClose }) => {
  const [state, press] = useReducer(calculatorReducer, CALCULATOR_START);
  const panelRef = useRef(null);

  useEffect(() => {
    if (open) panelRef.current?.focus();
  }, [open]);

  const onKeyDown = (event) => {
    // Nothing typed here reaches the exam's A–E / N / P / S shortcuts.
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    const key = calculatorKeyFromEvent(event);
    if (key) {
      // Also stops Enter from clicking whichever key button has focus.
      event.preventDefault();
      press(key);
    }
  };

  const expression =
    state.operator && state.stored !== null
      ? `${formatNumber(state.stored)} ${state.operator}`
      : "";

  return (
    <div
      ref={panelRef}
      data-calculator
      role="dialog"
      aria-label="Calculator"
      tabIndex={-1}
      hidden={!open}
      onKeyDown={onKeyDown}
      className="fixed right-6 top-40 z-30 w-72 rounded-xl border border-gray-200 bg-white p-3 shadow-2xl outline-none"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-bold text-gray-700">Calculator</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close calculator"
          className="rounded-full p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
        >
          <LuX className="h-4 w-4" />
        </button>
      </div>

      <div className="mb-3 rounded-lg bg-[#14213D] px-3 py-2 text-right text-white">
        <div className="h-4 text-xs text-white/60">{expression}</div>
        <div
          className={`font-mono font-semibold break-all ${
            state.display.length > 12 ? "text-lg" : "text-2xl"
          }`}
          aria-live="polite"
        >
          {state.display}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {KEYS.flat().map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => press(key)}
            aria-label={LABELS[key] || key}
            className={`h-11 rounded-lg text-base font-semibold transition-colors ${keyClass(key)}`}
          >
            {key}
          </button>
        ))}
        <button
          type="button"
          onClick={() => press("=")}
          aria-label={LABELS["="]}
          className="col-span-4 h-11 rounded-lg bg-[#16956C] text-base font-bold text-white transition-colors hover:bg-[#138055]"
        >
          =
        </button>
      </div>
      <p className="mt-2 text-center text-[11px] text-gray-400">
        Type with your keyboard · Esc to close
      </p>
    </div>
  );
};

export default Calculator;
