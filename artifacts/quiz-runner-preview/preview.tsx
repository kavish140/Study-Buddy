import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QuizRunner } from "../../src/components/QuizRunner";
import { enterQuizFullscreen, leaveQuizFullscreen } from "../../src/lib/quiz-fullscreen";
import "../../src/styles.css";
import "katex/dist/katex.min.css";

const structure = {
  type: "molecule",
  title: "Compound structure",
  nodes: [
    { id: "a", label: "CH3", x: 40, y: 100 },
    { id: "b", label: "CH", x: 130, y: 60 },
    { id: "c", label: "CH3", x: 220, y: 100 },
    { id: "d", label: "OH", x: 130, y: 160 },
  ],
  edges: [
    { from: "a", to: "b", order: 1 },
    { from: "b", to: "c", order: 1 },
    { from: "b", to: "d", order: 1 },
  ],
};
const quiz = {
  id: "preview",
  topic: "Chemistry and physics · screen fitting preview",
  createdAt: 0,
  questions: [
    {
      question:
        "A force of $12\\,\\mathrm{N}$ acts on a $3\\,\\mathrm{kg}$ object. What is its acceleration?",
      options: [
        "$4\\,\\mathrm{m/s^2}$",
        "$36\\,\\mathrm{m/s^2}$",
        "$9\\,\\mathrm{m/s^2}$",
        "$0.25\\,\\mathrm{m/s^2}$",
      ],
      answerIndex: 0,
      explanation:
        "Apply Newton's second law:\n\n$$a=\\frac{F}{m}=\\frac{12}{3}=4\\,\\mathrm{m/s^2}.$$",
    },
    {
      question: `Give the **IUPAC name** of the structure below.\n\n\`\`\`diagram\n${JSON.stringify(structure)}\n\`\`\``,
      options: ["Propan-1-ol", "Propan-2-ol", "Propanal", "Propanoic acid"],
      answerIndex: 1,
      explanation:
        "The longest chain has **three carbon atoms**, and the hydroxyl group is on carbon 2. Its name is **propan-2-ol**.\n\n$\\ce{CH3CH(OH)CH3}$",
    },
    {
      question: `Consider an ideal gas undergoing the following four stages. ${"Assume that the gas is in equilibrium throughout each stage, with no heat losses to the surroundings. ".repeat(12)}\n\n| Stage | Pressure | Volume |\n| --- | --- | --- |\n| A | $P_0$ | $V_0$ |\n| B | $2P_0$ | $V_0$ |\n| C | $2P_0$ | $2V_0$ |\n| D | $P_0$ | $2V_0$ |\n\nWhich formula gives the work in a constant-pressure stage?`,
      options: ["$W=P\\Delta V$", "$W=V\\Delta P$", "$W=\\Delta P\\Delta V$", "$W=0$"],
      answerIndex: 0,
      explanation:
        "At constant pressure, integrate pressure with respect to volume:\n\n$$W=\\int_{V_i}^{V_f}P\\,dV=P(V_f-V_i).$$\n\n" +
        "The area under the pressure-volume curve gives the work. ".repeat(25),
    },
  ].map((q) => ({ ...q, origin: "generated" as const })),
};

function Preview() {
  const [active, setActive] = useState(false);
  const [submissions, setSubmissions] = useState(0);
  const [score, setScore] = useState<number | null>(null);
  return (
    <>
      <main style={{ padding: 24 }}>
        <h1>Quiz screen preview</h1>
        <p>Synthetic questions only. No account, API calls, or saved data.</p>
        <button
          onClick={() => {
            void enterQuizFullscreen();
            setActive(true);
          }}
        >
          Start preview quiz
        </button>
        <p>
          Submissions: {submissions}. Last score: {score ?? "none"}.
        </p>
      </main>
      {active && (
        <QuizRunner
          quiz={quiz}
          onFinish={(value) => {
            setScore(value);
            setSubmissions((previous) => previous + 1);
          }}
          onClose={() => {
            void leaveQuizFullscreen();
            setActive(false);
          }}
        />
      )}
    </>
  );
}
const previewRoot = createRoot(document.getElementById("root")!);
previewRoot.render(<Preview />);
if (import.meta.hot) import.meta.hot.dispose(() => previewRoot.unmount());
