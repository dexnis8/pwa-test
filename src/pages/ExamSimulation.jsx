/* eslint-disable react-hooks/exhaustive-deps */
import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import { selectPersonalInfo } from "../redux/slices/profileSlice";
import { motion, AnimatePresence } from "framer-motion";
import { LuCalculator } from "react-icons/lu";
import axiosInstance from "../lib/axios";
import Calculator from "../components/exam/Calculator";
import { showToast } from "../lib/toast.jsx";
import { questionHtml } from "../lib/questionText";
import {
  EXAM_DURATION_SECONDS,
  clearActiveExamAttempt,
  getActiveExamAttempt,
  getRemainingExamSeconds,
  saveActiveExamAttempt,
  saveExamResult,
} from "../lib/examAttempt";
import {
  HEARTBEAT_MS,
  clearBreadcrumb,
  touchBreadcrumb,
} from "../lib/analyticsBreadcrumb";

const subjectNames = {
  english: "English",
  mathematics: "Mathematics",
  physics: "Physics",
  biology: "Biology",
  chemistry: "Chemistry",
  commerce: "Commerce",
  accounting: "Accounting",
  economics: "Economics",
  government: "Government",
  literature: "Literature",
  crk: "CRK",
  irk: "IRK",
  geography: "Geography",
  civileducation: "Civic Education",
};

const ExamSimulation = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const personalInfo = useSelector(selectPersonalInfo);

  const [attempt] = useState(() => {
    const saved = getActiveExamAttempt();
    const routeAttempt = location.state;
    if (routeAttempt?.examData && routeAttempt?.subjects) {
      // A refresh keeps the router's state, which is the attempt as it was
      // when the exam opened. The saved copy of the same attempt has every
      // answer since, so it wins; preferring the router's wiped them.
      return saved?.startedAt && saved.startedAt === routeAttempt.startedAt
        ? saved
        : routeAttempt;
    }
    return saved;
  });
  const { examData, subjects, endsAt } = attempt || {};

  // State management
  const [currentSubject, setCurrentSubject] = useState(
    attempt?.currentSubject || subjects?.[0] || "english",
  );
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(
    attempt?.currentQuestionIndex || 0,
  );
  // Answer state format: { subject: [{ questionId, selectedOption }] }
  const [answers, setAnswers] = useState(() => {
    return Object.fromEntries(
      (subjects || []).map((subject) => [
        subject,
        attempt?.answers?.[subject] || [],
      ]),
    );
  });
  const [timeLeft, setTimeLeft] = useState(() =>
    endsAt ? getRemainingExamSeconds(endsAt) : EXAM_DURATION_SECONDS,
  );
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const calculatorButtonRef = useRef(null);
  const answersRef = useRef(answers);
  const timeLeftRef = useRef(timeLeft);
  const submissionStartedRef = useRef(false);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  useEffect(() => {
    if (!attempt || !examData || !subjects) return;

    const saved = {
      ...attempt,
      answers,
      currentSubject,
      currentQuestionIndex,
    };
    // An attempt saved before Skip was removed still carries its skips.
    delete saved.skipped;
    saveActiveExamAttempt(saved);
  }, [
    attempt,
    answers,
    currentSubject,
    currentQuestionIndex,
    examData,
    subjects,
  ]);

  // Redirect if no exam data
  useEffect(() => {
    if (!examData || !subjects) {
      navigate("/dashboard");
    }
  }, [examData, subjects, navigate]);

  // Keeps the abandonment marker fresh while the exam is open. Runs on a
  // resumed attempt too; an attempt started before analytics existed has no
  // marker, and touching never creates one.
  useEffect(() => {
    if (!attempt?.startedAt) return undefined;
    const interval = setInterval(
      () => touchBreadcrumb("exam", attempt.startedAt),
      HEARTBEAT_MS,
    );
    return () => clearInterval(interval);
  }, [attempt?.startedAt]);

  // Timer countdown
  useEffect(() => {
    if (!endsAt) return undefined;

    const tick = () => {
      const remaining = getRemainingExamSeconds(endsAt);
      timeLeftRef.current = remaining;
      setTimeLeft(remaining);

      if (remaining === 0) {
        clearInterval(timer);
        handleAutoSubmit();
      }
    };

    const timer = setInterval(tick, 1000);
    tick();

    return () => clearInterval(timer);
  }, []);

  // Each question starts at its first line. Without this the page kept the
  // scroll of the screen before it, with the question's top under the header.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [currentSubject, currentQuestionIndex]);

  // Keyboard: A–E choose an option, N next, P previous, S opens the submit
  // confirmation (it never submits by itself).
  useEffect(() => {
    const handleKeyPress = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      // Typing in the calculator, or deciding whether to submit.
      if (e.target.closest?.("[data-calculator]") || showSubmitModal) return;

      const key = e.key.toLowerCase();
      if (key === "n") {
        handleNext();
      } else if (key === "p") {
        handlePrevious();
      } else if (key === "s") {
        handleSubmit();
      } else if (/^[a-e]$/.test(key)) {
        const index = key.charCodeAt(0) - 97;
        if (getCurrentQuestion()?.options?.[index]) {
          handleAnswerSelect(String.fromCharCode(65 + index));
        }
      }
    };

    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
  }, [currentSubject, currentQuestionIndex, showSubmitModal]);

  const getCurrentQuestions = () => {
    return examData?.[currentSubject] || [];
  };

  const getCurrentQuestion = () => {
    const questions = getCurrentQuestions();
    return questions[currentQuestionIndex];
  };

  const handleAnswerSelect = (optionLetter) => {
    const currentQuestion = getCurrentQuestion();
    const questionId = currentQuestion._id;

    setAnswers((prev) => {
      const subjectAnswers = [...(prev[currentSubject] || [])];
      const existingIndex = subjectAnswers.findIndex(
        (a) => a.questionId === questionId,
      );

      if (existingIndex >= 0) {
        // Update existing answer
        subjectAnswers[existingIndex] = {
          questionId,
          selectedOption: optionLetter,
        };
      } else {
        // Add new answer
        subjectAnswers.push({ questionId, selectedOption: optionLetter });
      }

      return {
        ...prev,
        [currentSubject]: subjectAnswers,
      };
    });
  };

  const handleNext = () => {
    const questions = getCurrentQuestions();
    if (currentQuestionIndex < questions.length - 1) {
      setCurrentQuestionIndex(currentQuestionIndex + 1);
    }
  };

  const handlePrevious = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex(currentQuestionIndex - 1);
    }
  };

  const handleQuestionJump = (index) => {
    setCurrentQuestionIndex(index);
  };

  const handleSubjectChange = (subject) => {
    setCurrentSubject(subject);
    setCurrentQuestionIndex(0);
  };

  const handleAutoSubmit = () => {
    // Auto submit when time runs out
    submitExam();
  };

  const handleSubmit = () => {
    setShowSubmitModal(true);
  };

  const closeCalculator = () => {
    setShowCalculator(false);
    calculatorButtonRef.current?.focus();
  };

  const submitExam = async () => {
    if (submissionStartedRef.current) return;

    submissionStartedRef.current = true;
    setIsSubmitting(true);
    try {
      const submittedAnswers = answersRef.current;
      const { data } = await axiosInstance.post("/exam/submit", {
        // Names the paper this learner was issued; the API marks only that.
        examSessionId: examData?.examSessionId,
        answers: submittedAnswers,
      });

      if (data.status === "success" || data.success === true) {
        const payload = data.data || {};
        const results = payload.results || payload.scores || payload;
        const totalScore =
          payload.totalScore ??
          payload.score ??
          subjects.reduce(
            (total, subject) => total + (results?.[subject]?.score || 0),
            0,
          );
        const totalQuestions =
          payload.totalQuestions ??
          subjects.reduce(
            (total, subject) =>
              total + (results?.[subject]?.total || examData[subject]?.length || 0),
            0,
          );
        const resultState = {
          results,
          totalScore,
          totalQuestions,
          subjects,
          timeSpent: EXAM_DURATION_SECONDS - timeLeftRef.current,
          answers: submittedAnswers,
        };

        saveExamResult(resultState);
        clearActiveExamAttempt();
        clearBreadcrumb("exam", attempt?.startedAt);
        navigate("/jamb/exam/simulation/result", {
          state: resultState,
        });
      } else {
        throw new Error(data.message || "Failed to submit exam");
      }
    } catch (error) {
      console.error("Exam submission error:", error);
      // A raw request: nothing else reports it. The answers are still here, so
      // the learner can submit again.
      showToast.apiError(error, "Couldn't submit your exam. Please try again.");
      setIsSubmitting(false);
      submissionStartedRef.current = false;
    }
  };

  const formatTime = (seconds) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hours.toString().padStart(2, "0")}:${minutes
      .toString()
      .padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const isAnswered = (subject, questionId) =>
    Boolean(answers[subject]?.some((a) => a.questionId === questionId));

  const getSubjectStats = (subject) => {
    const questions = examData?.[subject] || [];
    const answered = questions.filter((q) => isAnswered(subject, q._id)).length;
    return { answered, total: questions.length };
  };

  if (!examData || !subjects) {
    return null;
  }

  const currentQuestion = getCurrentQuestion();
  const currentQuestions = getCurrentQuestions();
  const currentQuestionId = currentQuestion?._id;
  const selectedAnswer = answers[currentSubject]?.find(
    (a) => a.questionId === currentQuestionId,
  );

  // Comprehension questions share a passage. The API issues a set together,
  // so its questions are one run of numbers — say which, because the exam
  // lets the learner jump around and a passage read once serves several.
  const passageRange = (() => {
    const groupId = currentQuestion?.passageGroupId;
    if (!groupId) return null;
    const numbers = currentQuestions
      .map((q, i) => (q.passageGroupId === groupId ? i + 1 : null))
      .filter(Boolean);
    return numbers.length > 1
      ? { first: numbers[0], last: numbers[numbers.length - 1] }
      : null;
  })();

  const answeredHere = getSubjectStats(currentSubject).answered;
  const lastOptionLetter = String.fromCharCode(
    64 + (currentQuestion?.options?.length || 4),
  );

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      {/* Header and subject tabs: one sticky block, so the tabs never need to
          know how tall the header is */}
      <div className="sticky top-0 z-20 shadow-lg">
        <div className="bg-[#16956C] text-white p-4">
          <div className="max-w-7xl mx-auto flex justify-between items-center gap-4">
            <div className="flex min-w-0 items-center space-x-3">
              <div className="w-10 h-10 shrink-0 bg-white/20 rounded-full flex items-center justify-center text-sm font-bold">
                {personalInfo.fullName?.charAt(0).toUpperCase() || "U"}
              </div>
              <span className="truncate font-medium">
                {personalInfo.fullName || "Student"}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                ref={calculatorButtonRef}
                type="button"
                onClick={() =>
                  showCalculator ? closeCalculator() : setShowCalculator(true)
                }
                aria-pressed={showCalculator}
                className={`flex items-center gap-2 rounded-lg px-4 py-2 font-medium transition-colors ${
                  showCalculator
                    ? "bg-white text-[#16956C]"
                    : "bg-white/15 text-white hover:bg-white/25"
                }`}
              >
                <LuCalculator className="h-5 w-5" />
                Calculator
              </button>
              <div
                className={`px-4 py-2 rounded-lg font-bold text-lg tabular-nums ${
                  timeLeft < 600 ? "bg-red-500 animate-pulse" : "bg-[#F39C12]"
                }`}
              >
                {formatTime(timeLeft)}
              </div>
              <button
                onClick={handleSubmit}
                className="bg-[#8B4513] hover:bg-[#6B3410] px-6 py-2 rounded-lg font-bold transition-colors"
              >
                Submit
              </button>
            </div>
          </div>
        </div>

        {/* Subject Tabs */}
        <div className="bg-white border-b border-gray-200">
          <div className="max-w-7xl mx-auto flex overflow-x-auto">
            {subjects.map((subject) => {
              const stats = getSubjectStats(subject);
              return (
                <button
                  key={subject}
                  onClick={() => handleSubjectChange(subject)}
                  className={`flex-1 min-w-[150px] px-6 py-4 font-medium transition-all border-b-4 ${
                    currentSubject === subject
                      ? "bg-[#16956C] text-white border-[#16956C]"
                      : "bg-white text-gray-700 border-transparent hover:bg-gray-50"
                  }`}
                >
                  <div className="text-sm font-bold">{subjectNames[subject]}</div>
                  <div className="text-xs mt-1">
                    {stats.answered}/{stats.total}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Question: the full width of the screen */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-6">
        <div className="bg-white rounded-lg shadow-md p-6">
          {/* Question Header */}
          <div className="flex items-center justify-between mb-4 pb-4 border-b">
            <div className="flex items-center space-x-2">
              <span className="text-gray-600 font-medium">
                {subjectNames[currentSubject]} · Question
              </span>
              <span className="font-bold text-[#16956C]">
                {currentQuestionIndex + 1} of {currentQuestions.length}
              </span>
            </div>
            <span
              className={`text-xs font-medium ${
                selectedAnswer ? "text-[#16956C]" : "text-gray-400"
              }`}
            >
              {selectedAnswer ? "Answered" : "Not answered"}
            </span>
          </div>

          {/* Reading passage. Outside the per-question animation and keyed
              by its set, so it holds still (scroll position included)
              while the learner works through that set's questions. */}
          {currentQuestion?.passage && (
            <div
              key={currentQuestion.passageGroupId || currentQuestionId}
              className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6"
            >
              <div className="flex justify-between items-start gap-3 mb-2">
                <h4 className="font-bold text-amber-900 text-sm uppercase tracking-wide">
                  {currentQuestion.passageTitle || "Passage"}
                </h4>
                {passageRange && (
                  <span className="text-xs text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full whitespace-nowrap">
                    Questions {passageRange.first}–{passageRange.last}
                  </span>
                )}
              </div>
              <div
                className="text-gray-800 leading-relaxed max-h-80 overflow-y-auto pr-1 katex-content"
                dangerouslySetInnerHTML={{
                  __html: questionHtml(currentQuestion.passage),
                }}
              />
            </div>
          )}

          {/* Question Text */}
          {currentQuestion && (
            <AnimatePresence mode="wait">
              <motion.div
                key={currentQuestionId}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
              >
                {currentQuestion.instruction && (
                  <p className="text-sm italic text-gray-600 mb-3">
                    Instruction: {currentQuestion.instruction}
                  </p>
                )}
                <div
                  className="text-gray-800 mb-6 leading-relaxed katex-content"
                  dangerouslySetInnerHTML={{
                    __html: questionHtml(currentQuestion.question),
                  }}
                />

                {/* Options */}
                <div className="space-y-3">
                  {currentQuestion.options?.map((option, index) => {
                    const optionLabel = String.fromCharCode(65 + index);
                    const isSelected =
                      selectedAnswer?.selectedOption === optionLabel;

                    return (
                      <button
                        key={index}
                        onClick={() => handleAnswerSelect(optionLabel)}
                        className={`w-full text-left p-4 rounded-lg border-2 transition-all ${
                          isSelected
                            ? "border-[#16956C] bg-[#E7F7F2]"
                            : "border-gray-200 hover:border-[#16956C]/50 hover:bg-gray-50"
                        }`}
                      >
                        <div className="flex items-start space-x-3">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center font-bold flex-shrink-0 ${
                              isSelected
                                ? "bg-[#16956C] text-white"
                                : "bg-gray-200 text-gray-700"
                            }`}
                          >
                            {optionLabel}
                          </div>
                          <div
                            className="flex-1 min-w-0 pt-1 katex-content"
                            dangerouslySetInnerHTML={{
                              __html: questionHtml(option.text),
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </main>

      {/* Question numbers, along the bottom as on the JAMB CBT screen */}
      <div className="sticky bottom-0 z-10 border-t border-gray-200 bg-white shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        <div className="max-w-7xl mx-auto px-6 py-3">
          <div className="mb-2 grid grid-cols-[1fr_auto_1fr] items-center gap-4 text-sm">
            <span className="font-bold text-gray-800">
              {subjectNames[currentSubject]}: answered {answeredHere} of{" "}
              {currentQuestions.length}
            </span>

            {/* Next to the numbers, as on the CBT screen: always visible,
                however long the question is. */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handlePrevious}
                disabled={currentQuestionIndex === 0}
                className="px-6 py-2 bg-blue-500 text-white rounded-lg font-medium hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={handleNext}
                disabled={currentQuestionIndex === currentQuestions.length - 1}
                className="px-6 py-2 bg-[#16956C] text-white rounded-lg font-medium hover:bg-[#138055] disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
              >
                Next
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-xs text-gray-600">
              <span className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded bg-[#16956C]" />
                Answered
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded bg-gray-200" />
                Not answered
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded bg-white ring-2 ring-[#F39C12]" />
                Current
              </span>
              <span className="text-gray-400">
                Keys: A–{lastOptionLetter} choose · N next · P previous · S
                submit
              </span>
            </div>
          </div>

          <nav
            aria-label="Questions"
            className="grid grid-cols-[repeat(20,minmax(0,1fr))] gap-1.5"
          >
            {currentQuestions.map((question, index) => {
              const answered = isAnswered(currentSubject, question._id);
              const current = index === currentQuestionIndex;
              return (
                <button
                  key={index}
                  type="button"
                  onClick={() => handleQuestionJump(index)}
                  aria-label={`Question ${index + 1}, ${
                    answered ? "answered" : "not answered"
                  }`}
                  aria-current={current ? "step" : undefined}
                  className={`h-8 rounded-md text-xs font-bold transition-colors ${
                    answered
                      ? "bg-[#16956C] text-white hover:bg-[#138055]"
                      : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                  } ${current ? "ring-2 ring-[#F39C12] ring-offset-1" : ""}`}
                >
                  {index + 1}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <Calculator open={showCalculator} onClose={closeCalculator} />

      {/* Submit Confirmation Modal */}
      <AnimatePresence>
        {showSubmitModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSubmitModal(false)}
              className="absolute inset-0 bg-black/50"
            />

            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative bg-white rounded-2xl shadow-xl max-w-md w-full p-6"
            >
              <h3 className="text-xl font-bold text-gray-800 mb-4">
                Submit Exam?
              </h3>

              <div className="space-y-3 mb-6">
                {subjects.map((subject) => {
                  const stats = getSubjectStats(subject);
                  return (
                    <div
                      key={subject}
                      className="flex justify-between items-center p-3 bg-gray-50 rounded-lg"
                    >
                      <span className="font-medium text-gray-700">
                        {subjectNames[subject]}
                      </span>
                      <span className="text-sm text-gray-600">
                        {stats.answered}/{stats.total} answered
                      </span>
                    </div>
                  );
                })}
              </div>

              <p className="text-gray-600 mb-6">
                Are you sure you want to submit your exam? You cannot change
                your answers after submission.
              </p>

              <div className="flex space-x-3">
                <button
                  onClick={() => setShowSubmitModal(false)}
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-3 bg-gray-200 text-gray-700 rounded-lg font-medium hover:bg-gray-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
                <button
                  onClick={submitExam}
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-3 bg-[#16956C] text-white rounded-lg font-medium hover:bg-[#138055] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                >
                  {isSubmitting ? (
                    <>
                      <svg
                        className="animate-spin h-5 w-5 mr-2"
                        viewBox="0 0 24 24"
                      >
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                          fill="none"
                        ></circle>
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                        ></path>
                      </svg>
                      Submitting...
                    </>
                  ) : (
                    "Submit Exam"
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default ExamSimulation;
