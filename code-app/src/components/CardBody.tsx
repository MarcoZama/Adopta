import type { ReactNode } from "react";
import { docFrom, type RichNode } from "../lib/cardContent";

function inline(node: RichNode, key: number): ReactNode {
  if (node.type === "hardBreak") return <br key={key} />;
  return (node.marks ?? []).reduce<ReactNode>(
    (content, mark) => {
      if (mark.type === "bold") return <strong key={key}>{content}</strong>;
      if (mark.type === "italic") return <em key={key}>{content}</em>;
      return <span key={key} className="preview-link">{content}</span>;
    },
    <span key={key}>{node.text}</span>,
  );
}

function block(node: RichNode, key: number): ReactNode {
  const children = node.content ?? [];
  switch (node.type) {
    case "heading":
      return <p key={key} className="preview-heading">{children.map(inline)}</p>;
    case "blockquote":
      return <div key={key} className="preview-highlight">{children.map(block)}</div>;
    case "bulletList":
      return <ul key={key}>{children.map(block)}</ul>;
    case "orderedList":
      return <ol key={key} start={Number(node.attrs?.start ?? 1)}>{children.map(block)}</ol>;
    case "listItem":
      return <li key={key}>{children.map(block)}</li>;
    default:
      return <p key={key}>{children.map(inline)}</p>;
  }
}

export function CardBody({ body, format }: { body: string; format: string }) {
  return <div className="preview-body preview-rich">{docFrom(body, format).content?.map(block)}</div>;
}
