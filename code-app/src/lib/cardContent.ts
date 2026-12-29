/**
 * Formatted card body. The editor document becomes the plain text read by the agent (vm_body) and,
 * when formatted, the blocks that AdoptaScheduleCommunication turns into TextBlocks (vm_cardblocks).
 */
export interface RichMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface RichNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: RichMark[];
  content?: RichNode[];
}

export type BlockStyle = "normal" | "heading" | "highlight";

export interface CardBlock {
  style: BlockStyle;
  /** Teams Markdown subset: bold, italic, links and lists. */
  text: string;
  /** The writer left an empty line before this block. */
  gap: boolean;
}

const normalizeBreaks = (value: string) => value.replace(/\r\n?/g, "\n");

export function docFromText(text: string): RichNode {
  return {
    type: "doc",
    content: normalizeBreaks(text)
      .split("\n")
      .map((line) => (line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" })),
  };
}

const href = (node: RichNode) => node.marks?.find((mark) => mark.type === "link")?.attrs?.href as string | undefined;
const hasMark = (node: RichNode, type: string) => node.marks?.some((mark) => mark.type === type) ?? false;

/** Keeps spaces outside the markers: "**word **" is not bold in Markdown. */
function surround(value: string, before: string, after: string) {
  const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(value)!;
  return core ? `${lead}${before}${core}${after}${trail}` : value;
}

const MARKS = [
  { key: href, wrap: (value: string, url: string) => surround(value, "[", `](${url.replace(/\(/g, "%28").replace(/\)/g, "%29")})`) },
  { key: (node: RichNode) => (hasMark(node, "bold") ? "bold" : undefined), wrap: (value: string) => surround(value, "**", "**") },
  { key: (node: RichNode) => (hasMark(node, "italic") ? "italic" : undefined), wrap: (value: string) => surround(value, "_", "_") },
];

/** Groups adjacent runs sharing a mark, so one marker pair covers all of them. */
function markdown(nodes: RichNode[], level = 0): string {
  const mark = MARKS[level];
  if (!mark) return nodes.map((node) => (node.type === "hardBreak" ? "\n\n" : node.text ?? "")).join("");
  let result = "";
  for (let start = 0; start < nodes.length; ) {
    const key = mark.key(nodes[start]);
    let end = start + 1;
    while (end < nodes.length && mark.key(nodes[end]) === key) end++;
    const inner = markdown(nodes.slice(start, end), level + 1);
    result += key ? mark.wrap(inner, key) : inner;
    start = end;
  }
  return result;
}

function plain(nodes: RichNode[]): string {
  let result = "";
  for (let start = 0; start < nodes.length; ) {
    const url = href(nodes[start]);
    let end = start + 1;
    while (end < nodes.length && href(nodes[end]) === url) end++;
    const value = nodes
      .slice(start, end)
      .map((node) => (node.type === "hardBreak" ? "\n" : node.text ?? ""))
      .join("");
    result += url && url !== value ? `${value} (${url})` : value;
    start = end;
  }
  return result;
}

/** Teams has no nested lists: nested items join the parent list. */
function listLines(list: RichNode, inline: (nodes: RichNode[]) => string): string[] {
  const lines: string[] = [];
  let number = Number(list.attrs?.start ?? 1);
  for (const item of list.content ?? []) {
    for (const child of item.content ?? []) {
      if (child.type === "paragraph") {
        lines.push(`${list.type === "orderedList" ? `${number++}.` : "-"} ${inline(child.content ?? [])}`);
      } else {
        lines.push(...listLines(child, inline));
      }
    }
  }
  return lines;
}

interface Line {
  style: BlockStyle;
  text: string;
}

function render(nodes: RichNode[], inline: (nodes: RichNode[]) => string, style: BlockStyle = "normal"): Line[] {
  return nodes.flatMap((node): Line[] => {
    if (node.type === "blockquote") return render(node.content ?? [], inline, "highlight");
    if (node.type === "bulletList" || node.type === "orderedList") {
      return [{ style, text: listLines(node, inline).join("\r") }];
    }
    return [{ style: node.type === "heading" ? "heading" : style, text: inline(node.content ?? []) }];
  });
}

export function bodyFromDoc(doc: RichNode): string {
  return render(doc.content ?? [], plain)
    .map((line) => line.text.replace(/\r/g, "\n"))
    .join("\n");
}

export function blocksFromDoc(doc: RichNode): CardBlock[] {
  const blocks: CardBlock[] = [];
  let gap = false;
  for (const line of render(doc.content ?? [], markdown)) {
    if (!line.text.trim()) {
      gap = blocks.length > 0;
      continue;
    }
    blocks.push({ ...line, gap });
    gap = false;
  }
  return blocks;
}

function isFormatted(node: RichNode): boolean {
  if (node.marks?.length) return true;
  if (node.type && !["doc", "paragraph", "text"].includes(node.type)) return true;
  return node.content?.some(isFormatted) ?? false;
}

/** Value of vm_cardblocks; empty for unformatted text, which keeps the single TextBlock card. */
export function serializeFormat(doc: RichNode): string {
  return isFormatted(doc)
    ? JSON.stringify({ v: 1, text: bodyFromDoc(doc), blocks: blocksFromDoc(doc), doc })
    : "";
}

/** Editor document of a saved communication; formatting is dropped if vm_body changed elsewhere. */
export function docFrom(body: string, format: string): RichNode {
  if (format) {
    try {
      const saved = JSON.parse(format) as { text?: string; doc?: RichNode };
      if (saved.doc && normalizeBreaks(saved.text ?? "") === normalizeBreaks(body)) return saved.doc;
    } catch {
      // Unreadable formatting: fall back to the plain text.
    }
  }
  return docFromText(body);
}
