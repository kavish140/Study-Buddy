import {
  normalizeTopic,
  resolveTopic,
  structuredTopicMatches,
  validateQuizRequest,
} from "./quiz-search.ts";
import {
  validateGeneratedQuestions,
  validateSelectedIds,
  validateTopicDecision,
  INVALID_QUIZ_TOPIC,
} from "../../supabase/functions/_shared/quiz-validation.ts";
import type { BankQuestion } from "./question-bank.ts";
import type { QuizQuestion } from "./storage.ts";

type SelectionRequest = {
  topic: string;
  count: number;
  difficulty?: string;
  examName?: string;
  excludeQuestions?: string[];
};
type SelectionDependencies = {
  load: () => Promise<BankQuestion[]>;
  reserve: (questions: BankQuestion[], count: number) => Promise<BankQuestion[]>;
  convert: (question: BankQuestion) => QuizQuestion;
  select: (
    data: SelectionRequest & { candidates: BankQuestion[] },
  ) => Promise<{ valid: boolean; topic: string; ids: string[] }>;
  generate: (data: SelectionRequest) => Promise<unknown>;
  progress?: (message: string) => void;
};

/** Keep semantic selection within the edge/provider context and request limits. */
export function quizSelectionCandidates(bank: BankQuestion[], topic: string): BankQuestion[] {
  const resolved = resolveTopic(topic);
  const words = normalizeTopic(topic)
    .split(" ")
    .filter((word) => word.length > 2);
  const ranked = bank
    .filter((q) => !resolved || q.subject === resolved[1])
    .map((q) => {
      const metadata = normalizeTopic(`${q.topic} ${q.tags.join(" ")}`);
      const text = normalizeTopic(`${q.question} ${q.options.join(" ")}`);
      const score = words.reduce(
        (sum, word) => sum + (metadata.includes(word) ? 3 : 0) + (text.includes(word) ? 1 : 0),
        0,
      );
      return { q, score };
    })
    .filter(({ score }) => resolved || score > 0)
    .sort((a, b) => b.score - a.score);
  const selected: BankQuestion[] = [];
  let bytes = 2;
  for (const { q } of ranked) {
    const { id, subject, topic, tags, question, options } = q;
    const size =
      new TextEncoder().encode(JSON.stringify({ id, subject, topic, tags, question, options }))
        .length + 1;
    if (bytes + size > 28000) continue;
    selected.push(q);
    bytes += size;
    if (selected.length === 40) break;
  }
  return selected;
}

/** Fall back only for content shortages; transport, auth and malformed results remain errors. */
export async function selectQuiz(data: SelectionRequest, deps: SelectionDependencies) {
  validateQuizRequest(data.topic, data.count);
  deps.progress?.("Searching the question bank…");
  const bank = (await deps.load()).filter(
    (q) =>
      q.question_type === "mcq" &&
      (!data.difficulty || data.difficulty === "any" || q.difficulty === data.difficulty),
  );
  const matches = structuredTopicMatches(bank, data.topic);
  const chosen = matches.length ? await deps.reserve(matches, data.count) : [];
  const questions: QuizQuestion[] = chosen.map(deps.convert);
  if (questions.length === data.count) return { questions };
  // A blank topic is mixed bank practice; don't invent a topic to fill an exhausted bank.
  if (!data.topic.trim())
    throw new Error(
      `Only ${questions.length} unseen bank questions are available with these filters. Choose fewer questions, broaden the difficulty, or reset history in Question Bank.`,
    );
  deps.progress?.("Finding related bank questions with AI…");
  const candidates = quizSelectionCandidates(
    bank.filter((q) => !chosen.some((picked) => picked.id === q.id)),
    data.topic,
  );
  const knownTopic = resolveTopic(data.topic);
  const scope =
    data.examName === "NEET UG"
      ? ["Physics", "Chemistry", "Biology"]
      : ["Physics", "Chemistry", "Mathematics"];
  const selection =
    knownTopic && scope.includes(knownTopic[1]) && !matches.length
      ? { valid: true, topic: knownTopic[0], ids: [] }
      : await deps.select({ ...data, candidates });
  const decision = validateTopicDecision(selection);
  if (!decision.valid) throw new Error(INVALID_QUIZ_TOPIC);
  const ids = new Set(validateSelectedIds(selection, candidates));
  const related = candidates.filter((q) => ids.has(q.id));
  // A natural-language search may resolve to a locally indexed chapter.
  for (const q of structuredTopicMatches(bank, decision.topic)) {
    if (
      !chosen.some((picked) => picked.id === q.id) &&
      !related.some((picked) => picked.id === q.id)
    )
      related.push(q);
  }
  if (related.length)
    questions.push(
      ...(await deps.reserve(related, data.count - questions.length)).map(deps.convert),
    );
  if (questions.length < data.count) {
    deps.progress?.("Creating additional questions for this topic…");
    const missing = data.count - questions.length;
    const result = await deps.generate({
      ...data,
      topic: decision.topic,
      count: missing,
      excludeQuestions: questions.map((q) => q.question),
    });
    questions.push(...validateGeneratedQuestions(result, missing));
  }
  if (new Set(questions.map((q) => q.question.trim().toLowerCase())).size !== questions.length)
    throw new Error("The quiz contained duplicate questions. Please try again.");
  return { questions };
}
