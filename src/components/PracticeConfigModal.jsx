/* eslint-disable no-unused-vars */
import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { selectInterests } from "../redux/slices/profileSlice";
import { motion, AnimatePresence } from "framer-motion";
import ExamSubjectSelectionModal from "./ExamSubjectSelectionModal";
import { showToast } from "../lib/toast";
import { TOPICS_BY_SUBJECT, subjects } from "../constants/topics";
import { LuLock } from "react-icons/lu";
import { useSubscription } from "../hooks/api/useSubscription";
import { useUpgrade } from "../context/UpgradeProvider";
import { profileSubjectIds } from "../lib/profileSubjects";

/** Corner tag on a mode a Free learner can't use yet. */
const PremiumTag = () => (
  <div className="absolute -top-2 -right-2 flex items-center gap-0.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
    <LuLock className="h-2.5 w-2.5" /> Premium
  </div>
);

// Updated topics data with comprehensive list
const PracticeConfigModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const userInterests = useSelector(selectInterests);

  const [mode, setMode] = useState("practice");
  const [selectedSubjects, setSelectedSubjects] = useState([]);
  const [topic, setTopic] = useState("random");
  const [examType, setExamType] = useState("UTME");
  const [questionCount, setQuestionCount] = useState(10);
  const [timeLimit, setTimeLimit] = useState(5);
  const [showExamSubjectModal, setShowExamSubjectModal] = useState(false);

  // The Free plan: Practice mode, Random topic, a few sessions. The server
  // enforces all of it; this only keeps a Free learner from walking into a
  // refusal, and points them at Premium instead.
  const { data: plan } = useSubscription();
  const { requirePremium, openUpgrade } = useUpgrade();
  const isFree = plan?.subscription?.isPremium === false;
  const freeLeft = plan?.subscription?.freePracticesRemaining ?? 0;
  const freeLimit = plan?.subscription?.freePracticesLimit ?? 3;
  const trialUsedUp = isFree && freeLeft <= 0;

  // Modified to handle subject selection
  const handleSubjectToggle = (subjectId) => {
    // Don't allow deselecting the currently selected subject
    if (selectedSubjects.includes(subjectId) && selectedSubjects.length === 1) {
      return;
    }
    // Set only the clicked subject (ensure lowercase)
    setSelectedSubjects([subjectId.toLowerCase()]);
    // Reset topic when subject changes
    setTopic("random");
  };

  // Reset form when modal is opened
  useEffect(() => {
    if (isOpen) {
      setMode("practice");
      // Ensure lowercase subject ID
      setSelectedSubjects(
        userInterests.length > 0 ? [userInterests[0].toLowerCase()] : [],
      );
      setTopic("random");
      setExamType("UTME");
      setQuestionCount(10);
      setTimeLimit(5);
    }
  }, [isOpen, userInterests]);

  const handleQuestionCountChange = (e) => {
    const value = e.target.value;
    // Allow empty input for typing
    if (value === "") {
      setQuestionCount("");
      return;
    }

    const numValue = parseInt(value);
    if (!isNaN(numValue)) {
      setQuestionCount(numValue);
    }
  };

  const handleQuestionCountBlur = () => {
    const numValue = parseInt(questionCount);
    if (isNaN(numValue) || numValue < 10) {
      setQuestionCount(10);
    } else if (numValue > 50) {
      setQuestionCount(50);
    }
  };

  const handleTimeLimitChange = (e) => {
    const value = e.target.value;
    // Allow empty input for typing
    if (value === "") {
      setTimeLimit("");
      return;
    }

    const numValue = parseInt(value);
    if (!isNaN(numValue)) {
      setTimeLimit(numValue);
    }
  };

  const handleTimeLimitBlur = () => {
    const numValue = parseInt(timeLimit);
    if (isNaN(numValue) || numValue < 5) {
      setTimeLimit(5);
    } else if (numValue > 60) {
      setTimeLimit(60);
    }
  };

  const handleStartPractice = () => {
    if (trialUsedUp) {
      openUpgrade({ code: "TRIAL_EXHAUSTED" });
      return;
    }

    // Use the selected subject
    const subject = selectedSubjects[0] || "english";
    // Free practice is always Practice mode on a Random topic.
    const sessionMode = isFree ? "practice" : mode;
    const sessionTopic = isFree ? "random" : topic;

    // In a real app, you'd make an API call or set up Redux state
    // For now, we'll navigate with query params
    navigate(
      `/practice/session?mode=${sessionMode}&subject=${subject}&topic=${encodeURIComponent(sessionTopic)}&examType=${examType}&questionCount=${questionCount}&timeLimit=${timeLimit}`,
    );
    onClose();
  };

  const handleExamSimulation = () => {
    if (!requirePremium("Exam Simulation")) return;

    // Check if user is on mobile
    const isMobile = window.innerWidth < 1024; // lg breakpoint

    if (isMobile) {
      showToast.info(
        "Exam Simulation is only available on desktop devices. Please use a larger screen.",
      );
      return;
    }

    setShowExamSubjectModal(true);
  };

  const handleExamSubjectsConfirm = (subjects) => {
    setShowExamSubjectModal(false);
    onClose();
    // Navigate to exam confirmation with selected subjects
    const subjectParams = subjects
      .filter((s) => s !== "english")
      .map((s, i) => `subject${i + 1}=${s}`)
      .join("&");
    navigate(`/jamb/exam/simulation/confirm?${subjectParams}`);
  };

  const availableTopics = TOPICS_BY_SUBJECT[selectedSubjects[0]] || [];


  if (!isOpen) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex items-center justify-center min-h-screen p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50"
              onClick={onClose}
            />

            {/* Modal */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              // max-w-md matches ExamSubjectSelectionModal, which opens from
              // this one — at 360px the two sizes visibly jumped on the way in.
              className="bg-white rounded-2xl w-full max-w-md relative z-10 shadow-xl mx-auto"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between p-5 border-b">
                <h2 className="text-xl font-bold text-gray-800">
                  Practice Setup
                </h2>
                <button
                  onClick={onClose}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <svg
                    className="w-5 h-5"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path
                      fillRule="evenodd"
                      d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 space-y-6">
                {/* Practice Mode */}
                <div>
                  <label className="text-gray-700 font-medium mb-2 block">
                    Select Mode
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setMode("practice")}
                      className={`p-3 rounded-lg flex flex-col items-center justify-center border transition-all ${
                        mode === "practice"
                          ? "border-[#16956C] bg-[#E7F7F2] text-[#16956C]"
                          : "border-gray-200 text-gray-700"
                      }`}
                    >
                      <svg
                        className="w-6 h-6 mb-1"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M12 6V12L16 14"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                      </svg>
                      <span className="text-sm font-medium">Practice</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!requirePremium("Time-based mode")) return;
                        setMode("time-based");
                      }}
                      className={`p-3 rounded-lg flex flex-col items-center justify-center border transition-all relative ${
                        mode === "time-based"
                          ? "border-[#16956C] bg-[#E7F7F2] text-[#16956C]"
                          : "border-gray-200 text-gray-700"
                      }`}
                    >
                      {isFree && <PremiumTag />}
                      <svg
                        className="w-6 h-6 mb-1"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <rect
                          x="3"
                          y="6"
                          width="18"
                          height="15"
                          rx="2"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                        <path
                          d="M3 10H21"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                        <path
                          d="M8 3V7"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                        <path
                          d="M16 3V7"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span className="text-sm font-medium">Time-based</span>
                    </button>

                    {/* 1v1 is live now. This button was the "Soon" placeholder
                        and stays the discovery path learners already know. */}
                    <button
                      type="button"
                      onClick={() => {
                        if (!requirePremium("Duels")) return;
                        onClose();
                        navigate("/challenges");
                      }}
                      className="p-3 rounded-lg flex flex-col items-center justify-center border border-gray-200 text-gray-700 relative transition-all hover:border-[#16956C] hover:bg-[#E7F7F2] hover:text-[#16956C]"
                    >
                      {isFree ? (
                        <PremiumTag />
                      ) : (
                        <div className="absolute -top-2 -right-2 bg-[#16956C] text-white text-[10px] px-1.5 py-0.5 rounded-full">
                          New
                        </div>
                      )}
                      <svg
                        className="w-6 h-6 mb-1"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                        <path
                          d="M8 12L11 15L16 10"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="text-sm font-medium">1v1</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleExamSimulation}
                      className={`p-3 rounded-lg flex flex-col items-center justify-center border transition-all relative ${
                        mode === "exam-simulation"
                          ? "border-[#16956C] bg-[#E7F7F2] text-[#16956C]"
                          : "border-gray-200 text-gray-700"
                      }`}
                    >
                      {isFree && <PremiumTag />}
                      <svg
                        className="w-6 h-6 mb-1"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M12 8v4l3 3"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M3.05 11a9 9 0 1 1 .5 4"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="text-sm font-medium">
                        Exam Simulation
                      </span>
                    </button>
                  </div>
                </div>

                {/* Subject Selection */}
                <div>
                  <label className="text-gray-700 font-medium mb-2 block">
                    Select Subject
                  </label>
                  <div className="border border-gray-200 rounded-lg p-2">
                    {userInterests.length > 0 ? (
                      <div className="grid grid-cols-2 gap-2">
                        {userInterests.map((interestId) => {
                          const subjectInfo = subjects[
                            interestId.toLowerCase()
                          ] || {
                            name: interestId,
                            icon: "📚",
                          };
                          return (
                            <label
                              key={interestId}
                              className={`flex items-center p-2 cursor-pointer rounded-lg ${
                                selectedSubjects.includes(
                                  interestId.toLowerCase(),
                                )
                                  ? "bg-[#E7F7F2]"
                                  : "hover:bg-gray-50"
                              }`}
                            >
                              <input
                                type="radio"
                                name="subject"
                                checked={selectedSubjects.includes(
                                  interestId.toLowerCase(),
                                )}
                                onChange={() => handleSubjectToggle(interestId)}
                                className="h-4 w-4 border-gray-300 text-[#16956C] focus:ring-[#16956C]"
                              />
                              <span className="mx-2 flex-shrink-0">
                                {subjectInfo.icon}
                              </span>
                              <span className="font-medium text-sm truncate">
                                {subjectInfo.name}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-4 text-center text-gray-500">
                        <p>No subjects selected in your profile.</p>
                        <p className="text-sm mt-1">
                          Please add subjects in your profile first.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Topic Selection */}
                <div>
                  <label className="text-gray-700 font-medium mb-2 block">
                    Select Topic
                  </label>
                  <select
                    value={isFree ? "random" : topic}
                    onChange={(e) => setTopic(e.target.value)}
                    disabled={isFree}
                    className="w-full p-3 border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#16956C] focus:border-transparent disabled:bg-gray-50 disabled:text-gray-500"
                  >
                    {selectedSubjects[0] ? (
                      TOPICS_BY_SUBJECT[selectedSubjects[0].toLowerCase()]?.map(
                        (topicName, index) => (
                          <option
                            key={index}
                            value={index === 0 ? "random" : topicName}
                          >
                            {topicName}
                          </option>
                        ),
                      )
                    ) : (
                      <option value="random">
                        Please select a subject first
                      </option>
                    )}
                  </select>
                  {isFree && (
                    <button
                      type="button"
                      onClick={() => requirePremium("Choosing a topic")}
                      className="mt-1.5 flex items-center gap-1 text-xs font-medium text-amber-700"
                    >
                      <LuLock className="h-3 w-3" /> Free practice uses Random topics.
                      Pick any topic with Premium.
                    </button>
                  )}
                </div>

                {/* Time-based specific options */}
                {mode === "time-based" && (
                  <>
                    <div>
                      <label className="text-gray-700 font-medium mb-2 block">
                        Number of Questions
                      </label>
                      <div className="flex flex-col">
                        <input
                          type="number"
                          min="10"
                          max="50"
                          value={questionCount}
                          onChange={handleQuestionCountChange}
                          onBlur={handleQuestionCountBlur}
                          placeholder="Enter number of questions"
                          className="w-full p-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#16956C] focus:border-transparent"
                        />
                        <div className="text-gray-500 self-start">
                          <span className="text-xs">
                            Min: 10, Max: 50 questions
                          </span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="text-gray-700 font-medium mb-2 block">
                        Time Limit (minutes)
                      </label>
                      <div className="flex flex-col">
                        <input
                          type="number"
                          min="5"
                          max="60"
                          value={timeLimit}
                          onChange={handleTimeLimitChange}
                          onBlur={handleTimeLimitBlur}
                          placeholder="Enter time limit"
                          className="w-full p-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#16956C] focus:border-transparent"
                        />
                        <div className="text-gray-500 self-start">
                          <span className="text-xs">
                            Min: 5, Max: 60 minutes
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* Exam Type */}
                <div>
                  <label className="text-gray-700 font-medium mb-2 block">
                    Exam Type
                  </label>
                  <div className="flex space-x-3">
                    <button
                      type="button"
                      onClick={() => setExamType("UTME")}
                      className={`flex-1 py-3 px-4 rounded-lg border transition-colors ${
                        examType === "UTME"
                          ? "border-[#16956C] bg-[#E7F7F2] text-[#16956C]"
                          : "border-gray-200 text-gray-700"
                      }`}
                    >
                      UTME
                    </button>
                    {/* No WAEC questions in the bank yet, so it can't be
                        picked. Remove `disabled` and the badge once there
                        are; the server already accepts examtype=WAEC. */}
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      title="WAEC questions are coming soon"
                      className="relative flex-1 cursor-not-allowed rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-gray-400"
                    >
                      <span className="absolute -top-2 -right-2 whitespace-nowrap rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Coming soon
                      </span>
                      WAEC
                    </button>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-5 border-t">
                {isFree && (
                  <p
                    className={`mb-2 text-center text-xs font-medium ${
                      trialUsedUp ? "text-red-500" : "text-gray-500"
                    }`}
                  >
                    {trialUsedUp
                      ? "You've used all your free practices."
                      : `${freeLeft} of ${freeLimit} free practice${freeLimit === 1 ? "" : "s"} left`}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleStartPractice}
                  className={`w-full py-3 px-4 text-white rounded-full font-medium transition-colors ${
                    trialUsedUp
                      ? "bg-gradient-to-r from-amber-500 to-yellow-500"
                      : "bg-[#16956C] hover:bg-[#138055]"
                  }`}
                >
                  {trialUsedUp ? "Subscribe to keep practising" : "Start Practice"}
                </button>
              </div>
            </motion.div>
          </div>
        </div>
      )}

      {/* Exam Subject Selection Modal */}
      <ExamSubjectSelectionModal
        isOpen={showExamSubjectModal}
        onClose={() => setShowExamSubjectModal(false)}
        onConfirm={handleExamSubjectsConfirm}
        profileSubjects={profileSubjectIds(userInterests)}
      />
    </AnimatePresence>
  );
};

export default PracticeConfigModal;
