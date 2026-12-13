import { createFileRoute } from "@tanstack/react-router";
import { todayIST } from "@/lib/date-utils";
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Loader2, Sparkles } from "lucide-react";
import { uid, XP_REWARDS, type SavedQuiz } from "@/lib/storage";
import { hasImportedQuestionBank, quizExamOptions } from "@/lib/question-bank";
import { getHybridQuizQuestions } from "@/lib/ai.functions";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTutorial } from "@/components/TutorialProvider";
import { QuizRunner } from "@/components/QuizRunner";
import { enterQuizFullscreen, leaveQuizFullscreen } from "@/lib/quiz-fullscreen";

export const Route = createFileRoute("/quiz")({
  head: () => ({
    meta: [
      { title: "Quizzes — Study Buddy" },
      {
        name: "description",
        content: "Practice quizzes from sourced question banks and review your attempts.",
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { topic?: string } => ({
    topic: typeof search.topic === "string" ? search.topic.slice(0, 200) : undefined,
  }),
  component: QuizPage,
});

function QuizPage() {
  const queryClient = useQueryClient();
  const { data: quizzes = [], isError: quizzesError } = useQuery({
    queryKey: ["quizzes"],
    queryFn: api.getQuizzes,
  });
  const {
    data: profile,
    isPending: profileLoading,
    isError: profileError,
  } = useQuery({ queryKey: ["userProfile"], queryFn: api.getUserProfile });
  const { triggerPageTour } = useTutorial();

  useEffect(() => {
    triggerPageTour("quiz");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const saveMutation = useMutation({
    mutationFn: api.saveQuiz,
    onError: (error) => toast.error(error.message || "Operation failed"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["quizzes"] }),
  });
  const { topic: tutorTopic } = Route.useSearch();
  const [topic, setTopic] = useState(tutorTopic ?? "");
  useEffect(() => {
    setTopic(tutorTopic ?? "");
  }, [tutorTopic]);
  const [count, setCount] = useState("5");
  const [bankExam, setBankExam] = useState("Mixed JEE");
  const examOptions = profileLoading || profileError ? [] : quizExamOptions(profile?.exam_id);
  const selectedExam = examOptions.includes(bankExam) ? bankExam : (examOptions[0] ?? "");
  useEffect(() => {
    setBankExam(quizExamOptions(profile?.exam_id)[0]);
  }, [profile?.exam_id]);
  const [difficulty, setDifficulty] = useState<"any" | "easy" | "medium" | "hard">("any");
  const [loading, setLoading] = useState(false);
  const requestInFlight = useRef(false);
  const [progress, setProgress] = useState("");
  const [quizError, setQuizError] = useState<string | null>(null);
  const [active, setActive] = useState<SavedQuiz | null>(null);
  const ownsFullscreen = useRef(false);
  const fullscreenWanted = useRef(false);
  const fullscreenMounted = useRef(true);
  const openFullscreen = () => {
    void enterQuizFullscreen().then((entered) => {
      if (!entered) return;
      if (!fullscreenMounted.current || !fullscreenWanted.current) void leaveQuizFullscreen();
      else ownsFullscreen.current = true;
    });
  };
  useEffect(() => {
    fullscreenMounted.current = true;
    return () => {
      fullscreenMounted.current = false;
      fullscreenWanted.current = false;
      if (ownsFullscreen.current) void leaveQuizFullscreen();
    };
  }, []);

  const handleGenerate = async (retryCount = 0) => {
    if (requestInFlight.current) return;
    if (!selectedExam) {
      setQuizError("Your exam profile could not load. Refresh the page and try again.");
      return;
    }
    requestInFlight.current = true;
    fullscreenWanted.current = true;
    openFullscreen();
    setLoading(true);
    setQuizError(null);
    try {
      const res = await getHybridQuizQuestions({
        onProgress: setProgress,
        data: {
          topic,
          count: Number(count),
          difficulty,
          examName: selectedExam,
        },
      });

      // A bank selection must contain usable questions.
      if (!Array.isArray(res.questions) || res.questions.length === 0) {
        throw new Error("No bank questions were selected — please try again.");
      }

      const questions = res.questions;
      if (
        questions.some(
          (q) =>
            !Number.isInteger(q.answerIndex) ||
            q.answerIndex < 0 ||
            q.answerIndex >= q.options.length,
        )
      )
        throw new Error("A question has an invalid answer key. Please try again.");

      const quiz: SavedQuiz = {
        id: uid(),
        topic: topic.trim() || "Mixed bank questions",
        createdAt: Date.now(),
        questions,
      };

      // Fire-and-forget save — don't block quiz activation if the initial DB write
      // fails (e.g. network blip). The score-save upsert in saveScore will
      // re-insert the quiz+score as a fallback if this silent save failed.
      saveMutation.mutate(quiz);
      setActive(quiz);
      setTopic("");
    } catch (e) {
      // Only catches quiz GENERATION errors (edge function failures), not save errors.
      // Save errors are surfaced via saveMutation’s top-level onError toast.
      const msg = e instanceof Error ? e.message : "Unable to select bank questions";
      setQuizError(msg);
      fullscreenWanted.current = false;
      if (ownsFullscreen.current) {
        ownsFullscreen.current = false;
        void leaveQuizFullscreen();
      }
      toast.error(msg, {
        action:
          retryCount < 2
            ? {
                label: "Retry",
                onClick: () => handleGenerate(retryCount + 1),
              }
            : undefined,
      });
    } finally {
      requestInFlight.current = false;
      setLoading(false);
    }
  };

  const saveScore = (quiz: SavedQuiz, score: number, answers: Record<number, number>) => {
    // Upsert the quiz with the final score. If the initial fire-and-forget save in
    // handleGenerate failed, this acts as a fallback INSERT of the quiz+score.
    saveMutation.mutate(
      { ...quiz, score },
      {
        onSuccess: () => toast.success(`Quiz saved! Score: ${score}/${quiz.questions.length}`),
        // No per-call onError here — the top-level saveMutation onError handles it
        // to avoid showing two error toasts for the same failure.
      },
    );

    // Award XP for correct answers (fire-and-forget; non-blocking).
    const isPerfect = score === quiz.questions.length;
    api.awardXP(score * XP_REWARDS.quiz_correct, { quizPerfect: isPerfect }).catch(() => {});
    const wrongCards = quiz.questions
      .filter((q, i) => answers[i] !== q.answerIndex)
      .map((q) => ({
        question: q.question,
        answer: q.options[q.answerIndex],
        explanation: q.explanation || undefined,
        subject: quiz.topic,
        source: "quiz" as const,
        ease_factor: 2.5,
        interval_days: 1,
        repetitions: 0,
        next_review: todayIST(),
      }));
    if (wrongCards.length) void api.saveReviewCards(wrongCards).catch(() => {});
  };

  if (active) {
    return (
      <QuizRunner
        quiz={active}
        onFinish={(score, answers) => saveScore(active, score, answers)}
        onClose={() => {
          fullscreenWanted.current = false;
          ownsFullscreen.current = false;
          void leaveQuizFullscreen();
          setActive(null);
        }}
      />
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-10 animate-fade-up">
      <h1 className="text-3xl font-bold tracking-tight font-heading">Practice Quiz</h1>
      <p className="text-muted-foreground mt-1">
        {profile?.exam_id === "neet"
          ? "Practice sourced NEET questions from the question bank."
          : "Practice sourced questions. Mixed JEE includes JEE Main and Advanced questions."}{" "}
        We search the bank first. AI finds related bank questions and creates additional practice
        only when needed.
      </p>

      {profile?.exam_id && !hasImportedQuestionBank(profile.exam_id) && (
        <p className="mt-4 text-sm text-muted-foreground">
          In-app quizzes currently cover JEE and NEET.{" "}
          <a className="text-primary underline" href={`/sources#${profile.exam_id}`}>
            Find study materials for your exam
          </a>
          .
        </p>
      )}

      <div className="p-5 rounded-2xl card-light mt-6" data-tour="tour-quiz-topic">
        <div className="flex items-center gap-2 text-sm font-medium mb-4">
          <Sparkles className="h-4 w-4 text-primary" /> New quiz
        </div>
        <select
          aria-label="Question source exam"
          disabled={loading || profileLoading || profileError}
          value={selectedExam}
          onChange={(e) => {
            setBankExam(e.target.value);
          }}
          className="mb-3 w-full rounded-lg border p-2 text-sm bg-background"
        >
          {examOptions.map((exam) => (
            <option key={exam}>{exam}</option>
          ))}
        </select>
        <div
          className="grid md:grid-cols-[1fr_120px_140px_auto] gap-2"
          data-tour="tour-quiz-settings"
        >
          <Input
            value={topic}
            maxLength={200}
            disabled={loading}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={"Optional topic or subject — leave blank for mixed practice"}
            onKeyDown={(e) => e.key === "Enter" && !loading && handleGenerate()}
          />
          <Select value={count} onValueChange={setCount} disabled={loading}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[3, 5, 8, 10, 15].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n} questions
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={difficulty}
            onValueChange={(v) => setDifficulty(v as typeof difficulty)}
            disabled={loading}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any">Any difficulty</SelectItem>
              <SelectItem value="easy">Easy</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="hard">Hard</SelectItem>
            </SelectContent>
          </Select>
          <Button
            onClick={() => handleGenerate()}
            disabled={loading || profileLoading || profileError}
            className="bg-gradient-primary"
            data-tour="tour-quiz-generate"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Start quiz"}
          </Button>
        </div>
        {loading && (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            {progress}
          </p>
        )}
        {quizError && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {quizError}
          </p>
        )}
      </div>

      <h2 className="text-sm font-medium text-muted-foreground mt-8 mb-3">Past quizzes</h2>
      {quizzesError ? (
        <div className="text-center py-12 text-muted-foreground border border-dashed border-destructive/30 rounded-xl">
          <p className="text-destructive text-sm font-medium mb-1">Failed to load past quizzes</p>
          <p className="text-xs">Check your connection and refresh the page.</p>
        </div>
      ) : quizzes.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground border border-dashed border-border rounded-xl">
          No quizzes yet. Generate one above to get started.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {quizzes.map((q) => (
            <div
              key={q.id}
              className="p-4 rounded-2xl card-light flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="font-medium truncate">{q.topic}</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {q.questions.length} questions
                  {q.score != null && ` · scored ${q.score}/${q.questions.length}`}
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={
                  !q.questions.every(
                    (question) => question.source || question.origin === "generated",
                  )
                }
                onClick={() => {
                  fullscreenWanted.current = true;
                  openFullscreen();
                  setActive(q);
                }}
              >
                {q.questions.every((question) => question.source || question.origin === "generated")
                  ? "Retake"
                  : "Legacy attempt"}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
