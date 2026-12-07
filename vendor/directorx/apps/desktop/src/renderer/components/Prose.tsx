import type { ReactNode } from "react";

/**
 * The Director writes plain text with a little Markdown. Only paragraphs, "- " or "1." lists, **bold** and
 * `code` are understood, built as React elements (never as HTML), so nothing it writes can run or style the app.
 */
export function Prose({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (!list.length) return;
    out.push(
      <ul key={out.length}>
        {list.map((l, i) => (
          <li key={i}>{inline(l)}</li>
        ))}
      </ul>,
    );
    list = [];
  };
  for (const line of text.split(/\r?\n/)) {
    const item = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (item) {
      list.push(item[1]!);
      continue;
    }
    flush();
    if (line.trim()) out.push(<p key={out.length}>{inline(line.replace(/^#{1,6}\s+/, ""))}</p>);
  }
  flush();
  return <div className="prose">{out}</div>;
}

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    return part;
  });
}
