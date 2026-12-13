export type StudyDiagram = {
  type: "molecule" | "diagram";
  title: string;
  nodes: { id: string; label: string; x: number; y: number }[];
  edges: {
    from: string;
    to: string;
    order: 1 | 2 | 3;
    style: "solid" | "dashed" | "wedge" | "arrow";
  }[];
};

/** Declarative data only: never accept model-authored HTML, SVG or executable code. */
export function parseStudyDiagram(value: unknown): StudyDiagram {
  const d = value as Record<string, unknown> | null;
  if (
    !d ||
    !["molecule", "diagram"].includes(d.type as string) ||
    typeof d.title !== "string" ||
    !d.title.trim() ||
    d.title.length > 120 ||
    !Array.isArray(d.nodes) ||
    !d.nodes.length ||
    d.nodes.length > 60 ||
    !Array.isArray(d.edges) ||
    d.edges.length > 100
  )
    throw new Error("Invalid diagram.");
  const ids = new Set<string>();
  const positions = new Set<string>();
  const nodes = d.nodes.map((value: unknown) => {
    const n = value as Record<string, unknown> | null;
    if (
      !n ||
      typeof n.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,24}$/.test(n.id) ||
      ids.has(n.id) ||
      typeof n.label !== "string" ||
      !n.label.trim() ||
      n.label.length > 24 ||
      typeof n.x !== "number" ||
      !Number.isFinite(n.x) ||
      n.x < 0 ||
      n.x > 1000 ||
      typeof n.y !== "number" ||
      !Number.isFinite(n.y) ||
      n.y < 0 ||
      n.y > 1000 ||
      positions.has(`${n.x},${n.y}`)
    )
      throw new Error("Invalid diagram node.");
    ids.add(n.id);
    positions.add(`${n.x},${n.y}`);
    return { id: n.id, label: n.label.trim(), x: n.x, y: n.y };
  });
  const pairs = new Set<string>();
  const edges = d.edges.map((value: unknown) => {
    const e = value as Record<string, unknown> | null;
    if (
      !e ||
      typeof e.from !== "string" ||
      typeof e.to !== "string" ||
      !ids.has(e.from) ||
      !ids.has(e.to) ||
      e.from === e.to ||
      ![1, 2, 3, undefined].includes(e.order as number | undefined) ||
      !["solid", "dashed", "wedge", "arrow", undefined].includes(e.style as string | undefined)
    )
      throw new Error("Invalid diagram edge.");
    const pair = [e.from, e.to].sort().join(":");
    if (pairs.has(pair)) throw new Error("Duplicate diagram edge.");
    pairs.add(pair);
    return {
      from: e.from,
      to: e.to,
      order: (e.order ?? 1) as 1 | 2 | 3,
      style: (e.style ?? "solid") as StudyDiagram["edges"][number]["style"],
    };
  });
  return { type: d.type as StudyDiagram["type"], title: d.title.trim(), nodes, edges };
}

export const STUDY_DIAGRAM_PROMPT = `When a visual helps, embed a fenced code block with language diagram inside the relevant markdown text. Its content must be JSON with this schema: {"type":"molecule" or "diagram","title":"short neutral visual description","nodes":[{"id":"a","label":"CH3","x":40,"y":80},{"id":"b","label":"OH","x":140,"y":80}],"edges":[{"from":"a","to":"b","order":1,"style":"solid"}]}. Coordinates are numbers from 0 to 1000, with roughly 80 units between bonded atoms. Use distinct positions and IDs. For molecules show all atoms or unambiguous condensed groups, include branches and rings, use order 1/2/3 for single/double/triple bonds and solid/dashed/wedge styles as needed. Use type diagram for labeled geometry or physics sketches, with optional arrow edges. Keep labels short, use plain chemical labels (CH3, OH), no LaTeX inside labels. Never output raw SVG, HTML, external image URLs, SMILES or chemfig as a substitute for a visible diagram. Diagrams must include all information needed to answer the question, with no answer revealed in their title.`;
