import { LuCrown } from "react-icons/lu";

/**
 * "Premium" (gold, with a crown) or "Free" (grey). Renders nothing while the
 * plan is still unknown, so the badge never flashes the wrong answer.
 */
const PlanBadge = ({ isPremium, className = "", onClick }) => {
  if (isPremium === undefined || isPremium === null) return null;

  const Tag = onClick ? "button" : "span";

  if (isPremium) {
    return (
      <Tag
        type={onClick ? "button" : undefined}
        onClick={onClick}
        className={`inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-yellow-500 px-2.5 py-1 text-[11px] font-bold tracking-wide text-white uppercase shadow-sm ${className}`}
      >
        <LuCrown className="h-3.5 w-3.5" aria-hidden="true" />
        Premium
      </Tag>
    );
  }

  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold tracking-wide text-gray-600 uppercase ring-1 ring-gray-200 ${className}`}
    >
      Free
    </Tag>
  );
};

export default PlanBadge;
