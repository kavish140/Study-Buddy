import { useId } from "react";
import type { StudyDiagram as DiagramData } from "../../supabase/functions/_shared/study-diagram";

export function StudyDiagram({ diagram }: { diagram: DiagramData }) {
  const id = useId().replace(/:/g, "");
  const xs = diagram.nodes.map((n) => n.x);
  const ys = diagram.nodes.map((n) => n.y);
  const left = Math.min(...xs) - 70;
  const top = Math.min(...ys) - 40;
  const width = Math.max(...xs) - left + 70;
  const height = Math.max(...ys) - top + 40;
  const nodes = new Map(diagram.nodes.map((n) => [n.id, n]));
  return (
    <figure className="my-3 rounded-xl border border-border bg-background p-3 overflow-x-auto">
      <svg
        role="img"
        aria-labelledby={`${id}-title`}
        viewBox={`${left} ${top} ${width} ${height}`}
        className="mx-auto block h-auto w-full max-w-lg text-foreground"
        style={{ minWidth: 200, maxHeight: 320 }}
      >
        <title id={`${id}-title`}>{diagram.title}</title>
        <defs>
          <marker
            id={`${id}-arrow`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
          </marker>
        </defs>
        {diagram.edges.map((edge, index) => {
          const a = nodes.get(edge.from)!;
          const b = nodes.get(edge.to)!;
          const length = Math.hypot(b.x - a.x, b.y - a.y);
          const dx = (b.x - a.x) / length;
          const dy = (b.y - a.y) / length;
          const gap = (label: string) => Math.min(length * 0.3, Math.max(14, label.length * 5 + 5));
          const x1 = a.x + dx * gap(a.label),
            y1 = a.y + dy * gap(a.label);
          const x2 = b.x - dx * gap(b.label),
            y2 = b.y - dy * gap(b.label);
          if (edge.style === "wedge")
            return (
              <polygon
                key={index}
                points={`${x1},${y1} ${x2 - dy * 6},${y2 + dx * 6} ${x2 + dy * 6},${y2 - dx * 6}`}
                fill="currentColor"
              />
            );
          return (
            <g key={index} stroke="currentColor" strokeWidth="2" fill="none">
              {Array.from({ length: edge.order }, (_, i) => {
                const offset = (i - (edge.order - 1) / 2) * 6;
                return (
                  <line
                    key={i}
                    x1={x1 - dy * offset}
                    y1={y1 + dx * offset}
                    x2={x2 - dy * offset}
                    y2={y2 + dx * offset}
                    strokeDasharray={edge.style === "dashed" ? "5 4" : undefined}
                    markerEnd={edge.style === "arrow" ? `url(#${id}-arrow)` : undefined}
                  />
                );
              })}
            </g>
          );
        })}
        {diagram.nodes.map((node) => (
          <text
            key={node.id}
            x={node.x}
            y={node.y}
            textAnchor="middle"
            dominantBaseline="central"
            fill="currentColor"
            fontSize="18"
            fontFamily="sans-serif"
          >
            {diagram.type === "molecule"
              ? node.label
                  .split(/(\d+)/)
                  .filter(Boolean)
                  .map((part, i) => (
                    <tspan
                      key={i}
                      baselineShift={/^\d+$/.test(part) ? "sub" : "baseline"}
                      fontSize={/^\d+$/.test(part) ? "12" : "18"}
                    >
                      {part}
                    </tspan>
                  ))
              : node.label}
          </text>
        ))}
      </svg>
      <figcaption className="mt-2 text-center text-xs text-muted-foreground">
        {diagram.title}
      </figcaption>
    </figure>
  );
}
