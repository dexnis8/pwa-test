import { useNavigate } from "react-router-dom";
import { LuArrowLeft } from "react-icons/lu";

/**
 * The green header with a back button that the standalone screens use
 * (Change Password, Subscribe, Referrals...). `children` renders under the
 * title, inside the green.
 */
const GreenPageHeader = ({ title, subtitle, backTo, onBack, children }) => {
  const navigate = useNavigate();
  const goBack = () => {
    if (onBack) return onBack();
    if (backTo) return navigate(backTo);
    return navigate(-1);
  };

  return (
    <div className="relative bg-[#16956C] px-6 pt-6 pb-10 text-white">
      <div className="flex items-center">
        <button
          type="button"
          onClick={goBack}
          className="mr-3 rounded-full bg-white/20 p-2 transition-colors hover:bg-white/30"
          aria-label="Go back"
        >
          <LuArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">{title}</h1>
          {subtitle && <p className="text-sm text-white/80">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
};

export default GreenPageHeader;
