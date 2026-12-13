import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";

const subjects = {
  english: { name: "English", icon: "📝", required: true },
  mathematics: { name: "Mathematics", icon: "🔢" },
  physics: { name: "Physics", icon: "🔭" },
  biology: { name: "Biology", icon: "🧬" },
  chemistry: { name: "Chemistry", icon: "🧪" },
  commerce: { name: "Commerce", icon: "💼" },
  accounting: { name: "Accounting", icon: "📊" },
  economics: { name: "Economics", icon: "📈" },
  government: { name: "Government", icon: "🏛️" },
  literature: { name: "Literature", icon: "📚" },
  crk: { name: "CRK", icon: "✝️" },
  irk: { name: "IRK", icon: "☪️" },
  geography: { name: "Geography", icon: "🌍" },
  civileducation: { name: "Civic Education", icon: "🎓" },
};

const EXAM_OTHER_SUBJECTS = 3;

/**
 * Picks the four exam subjects: English (always) and three more, offered only
 * from the learner's profile subjects (`profileSubjects`, as exam ids).
 */
const ExamSubjectSelectionModal = ({
  isOpen,
  onClose,
  onConfirm,
  profileSubjects = [],
}) => {
  const navigate = useNavigate();
  const others = profileSubjects.filter(
    (id) => id !== "english" && subjects[id],
  );
  const othersKey = others.join(",");
  const tooFew = others.length < EXAM_OTHER_SUBJECTS;
  const offered = Object.entries(subjects).filter(
    ([id]) => id === "english" || others.includes(id),
  );

  const [selectedSubjects, setSelectedSubjects] = useState(["english"]);

  useEffect(() => {
    if (isOpen) {
      // Exactly three to choose from: nothing to choose, so preselect them.
      const list = othersKey ? othersKey.split(",") : [];
      setSelectedSubjects(
        list.length === EXAM_OTHER_SUBJECTS ? ["english", ...list] : ["english"],
      );
    }
  }, [isOpen, othersKey]);

  const updateSubjects = () => {
    onClose();
    navigate("/profile/edit");
  };

  const handleSubjectToggle = (subjectId) => {
    if (subjectId === "english") return; // English is required

    setSelectedSubjects((prev) => {
      if (prev.includes(subjectId)) {
        return prev.filter((id) => id !== subjectId);
      } else {
        if (prev.length >= 4) {
          return prev; // Max 4 subjects
        }
        return [...prev, subjectId];
      }
    });
  };

  const handleContinue = () => {
    if (selectedSubjects.length === 4) {
      onConfirm(selectedSubjects);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/50"
        />

        {/* Modal */}
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          className="relative bg-white rounded-2xl shadow-xl max-w-md w-full max-h-[90vh] overflow-hidden"
        >
          {/* Header */}
          <div className="bg-[#16956C] text-white p-5">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-bold">Select Exam Subjects</h2>
              <button
                onClick={onClose}
                className="text-white hover:bg-white/20 rounded-full p-1 transition-colors"
              >
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
            <p className="text-sm mt-2 text-white/90">
              {tooFew
                ? "English plus 3 subjects from your profile."
                : others.length === EXAM_OTHER_SUBJECTS
                  ? "English and your 3 profile subjects."
                  : `English is required. Pick 3 of your profile subjects (${selectedSubjects.length}/4)`}
            </p>
          </div>

          {/* Body */}
          <div className="p-5 overflow-y-auto max-h-[60vh]">
            {tooFew && (
              <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                The exam uses the subjects in your profile. Add{" "}
                {others.length === 0
                  ? "3 subjects"
                  : `${EXAM_OTHER_SUBJECTS - others.length} more subject${
                      EXAM_OTHER_SUBJECTS - others.length === 1 ? "" : "s"
                    }`}{" "}
                besides English to take it.
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              {offered.map(([id, subject]) => {
                const isSelected = selectedSubjects.includes(id);
                const isRequired = subject.required;
                const isDisabled = !isSelected && selectedSubjects.length >= 4;

                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSubjectToggle(id)}
                    disabled={isRequired || isDisabled}
                    className={`p-4 rounded-lg border-2 transition-all ${
                      isSelected
                        ? "border-[#16956C] bg-[#E7F7F2] text-[#16956C]"
                        : isDisabled
                        ? "border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed"
                        : "border-gray-200 text-gray-700 hover:border-[#16956C]/50"
                    } ${isRequired ? "cursor-not-allowed" : "cursor-pointer"}`}
                  >
                    <div className="text-2xl mb-1">{subject.icon}</div>
                    <div className="text-sm font-medium">{subject.name}</div>
                    {isRequired && (
                      <div className="text-xs text-[#16956C] mt-1">Required</div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer */}
          <div className="p-5 border-t border-gray-200">
            {tooFew ? (
              <button
                type="button"
                onClick={updateSubjects}
                className="w-full py-3 px-4 rounded-lg font-medium bg-[#16956C] text-white hover:bg-[#138055] transition-colors"
              >
                Update my subjects
              </button>
            ) : (
            <button
              onClick={handleContinue}
              disabled={selectedSubjects.length !== 4}
              className={`w-full py-3 px-4 rounded-lg font-medium transition-colors ${
                selectedSubjects.length === 4
                  ? "bg-[#16956C] text-white hover:bg-[#138055]"
                  : "bg-gray-200 text-gray-400 cursor-not-allowed"
              }`}
            >
              Continue to Exam
            </button>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default ExamSubjectSelectionModal;

