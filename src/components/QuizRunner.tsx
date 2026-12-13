import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Check, Maximize, Minimize, X } from "lucide-react";
import type { SavedQuiz } from "@/lib/storage";
import { withoutInlineCredit } from "@/lib/legal";
import { enterQuizFullscreen, leaveQuizFullscreen } from "@/lib/quiz-fullscreen";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { MarkdownContent } from "./MarkdownContent";
import "./quiz-runner.css";

/** Fit complete rich content, including wide equations and diagrams, inside the available space. */
function FitQuizContent({ children }: { children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const pageRef = useRef(0);
  useLayoutEffect(() => {
    const box = viewport.current!;
    const body = content.current!;
    let frame = 0;
    let disposed = false;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (disposed) return;
        const width = box.getBoundingClientRect().width;
        const height = box.clientHeight;
        body.classList.remove("quiz-content-paginated");
        body.style.height = "auto";
        body.style.columnWidth = "auto";
        body.style.transform = "none";
        body.style.setProperty("--quiz-diagram-height", `${Math.max(16, height - 64)}px`);
        for (const block of body.querySelectorAll<HTMLElement>("table, .katex-display, pre")) {
          block.style.removeProperty("zoom");
          if (block.scrollWidth > width)
            block.style.setProperty("zoom", String(width / block.scrollWidth));
        }
        const contentWidth = Math.max(width, body.scrollWidth);
        const contentHeight = body.scrollHeight;
        const scale = Math.min(
          1,
          width / Math.max(contentWidth, 1),
          height / Math.max(contentHeight, 1),
        );
        if (scale >= 0.8) {
          body.style.transform = `scale(${scale})`;
          body.style.left = `${Math.max(0, (width - contentWidth * scale) / 2)}px`;
          setPages(1);
          setPage(0);
          pageRef.current = 0;
        } else {
          // Flow long text into discrete readable pages instead of shrinking it to tiny type.
          body.classList.add("quiz-content-paginated");
          body.style.height = `${height}px`;
          body.style.columnWidth = `${width}px`;
          body.style.left = "0px";
          const total = Math.max(1, Math.ceil((body.scrollWidth + 23) / (width + 24)));
          const current = Math.min(pageRef.current, total - 1);
          pageRef.current = current;
          setPage(current);
          setPages(total);
          body.style.transform = `translateX(${-current * (width + 24)}px)`;
        }
        box.dataset.fitted = "true";
      });
    };
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    void document.fonts.ready.then(() => {
      if (!disposed) fit();
    });
    fit();
    return () => {
      disposed = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [children]);
  const move = (next: number) => {
    pageRef.current = next;
    setPage(next);
    content.current!.style.transform = `translateX(${-next * (viewport.current!.getBoundingClientRect().width + 24)}px)`;
  };
  return (
    <div className="quiz-content-pages">
      <div
        className="quiz-fit-viewport"
        ref={viewport}
        onFocusCapture={(event) => {
          if (pages <= 1 || !(event.target instanceof HTMLElement)) return;
          const box = viewport.current!;
          box.scrollLeft = 0;
          box.scrollTop = 0;
          const offset =
            event.target.getBoundingClientRect().left - box.getBoundingClientRect().left;
          const next = Math.max(
            0,
            Math.min(
              pages - 1,
              pageRef.current + Math.floor((offset + 1) / (box.getBoundingClientRect().width + 24)),
            ),
          );
          if (next !== pageRef.current) move(next);
        }}
      >
        <div className="quiz-fit-content" ref={content}>
          {children}
        </div>
      </div>
      {pages > 1 && (
        <nav aria-label="Question content pages" className="quiz-content-pagination">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => move(page - 1)}
            aria-label="Previous content page"
          >
            <ArrowLeft className="h-4 w-4" />
            Earlier
          </button>
          <span aria-live="polite">
            Page {page + 1} of {pages}
          </span>
          <button
            type="button"
            disabled={page === pages - 1}
            onClick={() => move(page + 1)}
            aria-label="Next content page"
          >
            Continue
            <ArrowRight className="h-4 w-4" />
          </button>
        </nav>
      )}
    </div>
  );
}

export function QuizRunner({
  quiz,
  onFinish,
  onClose,
}: {
  quiz: SavedQuiz;
  onFinish: (score: number, answers: Record<number, number>) => void;
  onClose: () => void;
}) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<"attempt" | "result" | "review">("attempt");
  const [explanation, setExplanation] = useState(false);
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const submitted = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const q = quiz.questions[index];
  const count = quiz.questions.length;
  const answered = Object.keys(answers).length;
  const score = quiz.questions.reduce(
    (sum, question, i) => sum + (answers[i] === question.answerIndex ? 1 : 0),
    0,
  );

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const htmlOverflow = document.documentElement.style.overflow;
    const bodyOverflow = document.body.style.overflow;
    const previousBody = {
      position: document.body.style.position,
      top: document.body.style.top,
      left: document.body.style.left,
      width: document.body.style.width,
      height: document.body.style.height,
    };
    const scrollPosition = { left: window.scrollX, top: window.scrollY };
    const siblings = Array.from(document.body.children).filter(
      (element): element is HTMLElement =>
        element instanceof HTMLElement && element !== root.current,
    );
    const inert = siblings.map((element) => element.inert);
    siblings.forEach((element) => {
      element.inert = true;
    });
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    Object.assign(document.body.style, {
      position: "fixed",
      top: `${-scrollPosition.top}px`,
      left: `${-scrollPosition.left}px`,
      width: "100%",
      height: "100dvh",
    });
    const sync = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    sync();
    return () => {
      if (document.fullscreenElement === document.documentElement) void leaveQuizFullscreen();
      document.documentElement.style.overflow = htmlOverflow;
      document.body.style.overflow = bodyOverflow;
      Object.assign(document.body.style, previousBody);
      window.scrollTo(scrollPosition);
      siblings.forEach((element, i) => {
        element.inert = inert[i];
      });
      document.removeEventListener("fullscreenchange", sync);
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [index, phase, explanation]);
  const move = (next: number) => {
    setIndex(next);
    setExplanation(false);
  };
  const submit = () => {
    if (submitted.current || answered !== count) return;
    submitted.current = true;
    setPhase("result");
    onFinish(score, answers);
  };
  const choose = (option: number) => {
    if (phase === "attempt") setAnswers((previous) => ({ ...previous, [index]: option }));
  };

  return createPortal(
    <div
      ref={root}
      className="quiz-stage"
      role="dialog"
      aria-modal="true"
      aria-label={`${quiz.topic} quiz`}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = Array.from(
          root.current!.querySelectorAll<HTMLElement>(
            'button:not(:disabled), [tabindex="0"], a[href]',
          ),
        );
        const first = controls[0],
          last = controls.at(-1);
        if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === heading.current)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <header className="quiz-stage-header">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">
            {phase === "attempt" ? "Practice quiz" : "Quiz results"}
          </p>
          <p className="truncate text-sm font-semibold sm:text-base" title={quiz.topic}>
            {quiz.topic}
          </p>
        </div>
        <Button
          size="icon"
          variant="ghost"
          aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          onClick={() => {
            void (fullscreen ? leaveQuizFullscreen() : enterQuizFullscreen());
          }}
        >
          {fullscreen ? <Minimize /> : <Maximize />}
        </Button>
        <Button size="icon" variant="ghost" aria-label="Close quiz" onClick={onClose}>
          <X />
        </Button>
      </header>

      {phase === "result" ? (
        <main className="quiz-stage-result">
          <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
            Quiz complete
          </h1>
          <p className="my-4 text-5xl font-bold text-primary">
            {score}
            <span className="text-2xl text-muted-foreground"> / {count}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            {score === count
              ? "All answers correct."
              : `${count - score} ${count - score === 1 ? "question" : "questions"} to revisit.`}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                move(0);
                setPhase("review");
              }}
            >
              Review answers
            </Button>
            <Button onClick={onClose}>Done</Button>
          </div>
        </main>
      ) : (
        <>
          <div className="quiz-stage-progress">
            <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
              <h1
                ref={heading}
                tabIndex={-1}
                className="font-semibold outline-none"
                aria-live="polite"
              >
                Question {index + 1} of {count}
              </h1>
              <span className="shrink-0 text-muted-foreground">
                {phase === "review" ? `Score: ${score}/${count}` : `${answered}/${count} answered`}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Quiz progress"
              aria-valuemin={0}
              aria-valuemax={count}
              aria-valuenow={index + 1}
              className="mt-2 h-1 rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width]"
                style={{ width: `${((index + 1) / count) * 100}%` }}
              />
            </div>
          </div>
          <main className="quiz-stage-main">
            <div className="quiz-stage-card">
              <div className="quiz-stage-card-label">
                <p
                  className="min-w-0 truncate text-xs text-muted-foreground"
                  title={q.source?.name}
                >
                  {explanation
                    ? "Explanation"
                    : q.origin === "generated"
                      ? "AI-generated practice"
                      : `Question bank${q.source?.name ? ` · ${q.source.name}` : ""}`}
                </p>
                {phase === "review" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setExplanation((previous) => !previous)}
                  >
                    {explanation ? "Show question" : "Explanation"}
                  </Button>
                )}
              </div>
              <FitQuizContent key={`${index}-${explanation}`}>
                {explanation ? (
                  <MarkdownContent
                    content={withoutInlineCredit(
                      q.explanation || "No explanation is available for this question.",
                    )}
                  />
                ) : (
                  <>
                    <div className="quiz-stage-question">
                      <MarkdownContent content={q.question} />
                    </div>
                    <div
                      role="radiogroup"
                      aria-label={`Answers for question ${index + 1}`}
                      className="quiz-stage-options"
                    >
                      {q.options.map((option, oi) => {
                        const chosen = answers[index] === oi;
                        const correct = phase === "review" && q.answerIndex === oi;
                        const wrong = phase === "review" && chosen && !correct;
                        return (
                          <div
                            key={oi}
                            role="radio"
                            aria-checked={chosen}
                            aria-disabled={phase === "review"}
                            tabIndex={
                              phase === "review"
                                ? -1
                                : chosen || (answers[index] === undefined && oi === 0)
                                  ? 0
                                  : -1
                            }
                            onClick={() => choose(oi)}
                            onKeyDown={(event) => {
                              if (phase !== "attempt") return;
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                choose(oi);
                              }
                              if (
                                ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(
                                  event.key,
                                )
                              ) {
                                event.preventDefault();
                                const next =
                                  (oi +
                                    (["ArrowUp", "ArrowLeft"].includes(event.key) ? -1 : 1) +
                                    q.options.length) %
                                  q.options.length;
                                choose(next);
                                (
                                  event.currentTarget.parentElement!.children[next] as HTMLElement
                                ).focus({ preventScroll: true });
                              }
                            }}
                            className={cn(
                              "quiz-stage-option",
                              chosen && phase === "attempt" && "quiz-stage-option-selected",
                              correct && "quiz-stage-option-correct",
                              wrong && "quiz-stage-option-wrong",
                            )}
                          >
                            <span className="quiz-stage-option-letter">
                              {correct ? (
                                <Check aria-label="Correct answer" className="h-4 w-4" />
                              ) : wrong ? (
                                <X aria-label="Incorrect answer" className="h-4 w-4" />
                              ) : (
                                String.fromCharCode(65 + oi)
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <MarkdownContent content={option} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </FitQuizContent>
            </div>
          </main>
          <footer className="quiz-stage-footer">
            <Button variant="secondary" disabled={index === 0} onClick={() => move(index - 1)}>
              <ArrowLeft />
              <span>Previous</span>
            </Button>
            <span className="quiz-stage-footer-hint text-center text-xs text-muted-foreground">
              {phase === "review"
                ? "Review at your pace"
                : answered !== count && index === count - 1
                  ? `${count - answered} unanswered`
                  : "Choose one answer"}
            </span>
            {index < count - 1 ? (
              <Button onClick={() => move(index + 1)}>
                Next
                <ArrowRight />
              </Button>
            ) : phase === "review" ? (
              <Button onClick={onClose}>
                Done
                <Check />
              </Button>
            ) : (
              <Button onClick={submit} disabled={answered !== count}>
                Submit
                <Check />
              </Button>
            )}
          </footer>
        </>
      )}
    </div>,
    document.body,
  );
}
