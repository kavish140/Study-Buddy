/** Normalize common provider delimiters while preserving code and inline code verbatim. */
export function normalizeStudyMarkdown(content: string): string {
  return content
    .replace(/\r\n?/g, "\n")
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]+`)/g)
    .map((part) => {
      if (part.startsWith("```")) return part.replace(/^```(?:latex|tex)(?=\s|$)/i, "```math");
      if (part.startsWith("`")) return part;
      return part
        .replace(/<\|(?:im_start|im_end|endoftext|eot_id|start_header_id|end_header_id)\|>/g, "")
        .replace(/\\\[([\s\S]*?)\\\]/g, (_match, math: string) => `\n\n$$\n${math.trim()}\n$$\n\n`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_match, math: string) => `$${math.trim()}$`)
        .replace(/\$\$([\s\S]*?)\$\$/g, (_match, math: string) => `\n\n$$\n${math.trim()}\n$$\n\n`);
    })
    .join("");
}
