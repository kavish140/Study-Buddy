import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { normalizeStudyMarkdown } from "../src/lib/study-markdown.ts";
import { parseStudyDiagram } from "../supabase/functions/_shared/study-diagram.ts";
import { validateGeneratedQuestions } from "../supabase/functions/_shared/quiz-validation.ts";

// Compile only local TSX; use the real React/Markdown/KaTeX packages in the tests.
const output = new URL("../node_modules/.cache/study-markdown-tests/", import.meta.url);
await mkdir(output, { recursive: true });
for (const name of ["StudyDiagram", "MarkdownContent"]) {
  let source = await readFile(new URL(`../src/components/${name}.tsx`, import.meta.url), "utf8");
  source = source
    .replace(/"@\/lib\/([^\"]+)"/g, (_match, path) =>
      JSON.stringify(new URL(`../src/lib/${path}.ts`, import.meta.url).href),
    )
    .replace('"./StudyDiagram"', '"./StudyDiagram.mjs"')
    .replace(
      '"../../supabase/functions/_shared/study-diagram"',
      JSON.stringify(
        new URL("../supabase/functions/_shared/study-diagram.ts", import.meta.url).href,
      ),
    );
  await writeFile(
    new URL(`${name}.mjs`, output),
    ts.transpileModule(source, {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
  );
}
const { MarkdownContent } = await import(new URL("MarkdownContent.mjs", output).href);
const render = (content, props = {}) =>
  renderToStaticMarkup(createElement(MarkdownContent, { content, ...props }));
const molecule = {
  type: "molecule",
  title: "Compound structure",
  nodes: [
    { id: "a", label: "CH3", x: 40, y: 80 },
    { id: "b", label: "CH2", x: 120, y: 40 },
    { id: "c", label: "OH", x: 200, y: 80 },
  ],
  edges: [
    { from: "a", to: "b", order: 1 },
    { from: "b", to: "c", order: 1 },
  ],
};
const fence = (value) => `\n\n\`\`\`diagram\n${JSON.stringify(value)}\n\`\`\``;

test("questions and tutor replies render nested emphasis, math, chemistry, tables and lists", () => {
  const html = render(String.raw`## Naming
**Use $x^2$ and $\ce{CH3CH2OH}$** with _emphasis_.

| Rule | Formula |
| --- | --- |
| Area | $\pi r^2$ |

1. Find the parent.
   - Include the group.

\[\frac{1}{2} = 0.5\]
`);
  for (const tag of [
    "<strong",
    "<em",
    "<table",
    "<ol",
    "<ul",
    'class="katex"',
    'class="katex-display"',
  ])
    assert.ok(html.includes(tag), tag);
  assert.doesNotMatch(html, /katex-error|color:#cc0000/);
});

test("math delimiters normalize without corrupting code, escaped symbols or diagrams", () => {
  const code = '```js\nconst formula = "\\\\[x\\\\]";\n```';
  const result = normalizeStudyMarkdown(`${code}\nUse \\(x^2\\) and **bold**.`);
  assert.ok(result.includes(code));
  assert.ok(result.includes("$x^2$"));
  assert.ok(render("`$x$` and \\*literal\\*").includes("$x$"));
  assert.match(render('```js\nconst x = "<script>";\n```'), /&lt;script&gt;/);
  assert.match(render("```latex\n\\frac{1}{2}\n```"), /class="katex-display"/);
});

test("molecules render accessible SVG with branches, bond orders and chemical subscripts", () => {
  const html = render(`Name the compound.${fence(molecule)}`);
  assert.match(html, /<svg role="img"/);
  assert.match(html, /Compound structure/);
  assert.match(html, /baseline-shift="sub"/);
  assert.equal((html.match(/<line /g) ?? []).length, 2);
  assert.doesNotMatch(html, /language-diagram|&quot;nodes&quot;/);
  const branched = {
    ...molecule,
    nodes: [...molecule.nodes, { id: "d", label: "O", x: 120, y: 120 }],
    edges: [...molecule.edges, { from: "b", to: "d", order: 2 }],
  };
  assert.equal((render(fence(branched)).match(/<line /g) ?? []).length, 4);
});

test("invalid and streaming diagram fragments stay readable without leaking JSON", () => {
  const partial = '```diagram\n{"type":"molecule","nodes":[';
  assert.match(render(partial, { isStreaming: true }), /Drawing diagram/);
  assert.doesNotMatch(render(partial), /&quot;nodes&quot;/);
  for (const invalid of [
    { ...molecule, nodes: [{ ...molecule.nodes[0], x: Infinity }] },
    { ...molecule, edges: [{ from: "a", to: "missing" }] },
    { ...molecule, nodes: [molecule.nodes[0], molecule.nodes[0]] },
    { ...molecule, edges: [{ from: "a", to: "b", order: 4 }] },
  ])
    assert.throws(() => parseStudyDiagram(invalid), /diagram/);
  const unsafe = render("<script>alert(1)</script>\n\n[bad](javascript:alert)");
  assert.doesNotMatch(unsafe, /<script|href="javascript:/);
});

test("diagram data survives generated quiz validation and rejects broken structures", () => {
  const question = {
    question: `Name this compound.${fence(molecule)}`,
    options: ["Ethanol", "Methanol", "Propanol", "Butanol"],
    answerIndex: 0,
    explanation: "The chain has two carbons and an alcohol group.",
  };
  assert.equal(
    validateGeneratedQuestions({ questions: [question] }, 1)[0].question,
    question.question,
  );
  assert.throws(
    () =>
      validateGeneratedQuestions(
        {
          questions: [
            {
              ...question,
              question: `Name this compound.${fence({ ...molecule, edges: [{ from: "a", to: "bad" }] })}`,
            },
          ],
        },
        1,
      ),
    /invalid diagram/,
  );
});
