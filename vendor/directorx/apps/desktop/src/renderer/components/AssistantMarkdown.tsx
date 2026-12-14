// Adapted from assistant-ui's official MarkdownText registry component (MIT).
// See apps/desktop/THIRD_PARTY_NOTICES.md for the pinned upstream source and license.
import "@assistant-ui/react-markdown/styles/dot.css";
import { MarkdownTextPrimitive, memoizeMarkdownComponents, useIsMarkdownCodeBlock, type CodeHeaderProps } from "@assistant-ui/react-markdown";
import { Check, Copy } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import remarkGfm from "remark-gfm";
import { t } from "../i18n";
import { Tip } from "./NodeInfo";

function CodeHeader({ language, code }: CodeHeaderProps) {
  const [copied, setCopied] = useState(false);
  const reset = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(reset.current), []);
  return (
    <div className="aui-code-header">
      <span>{language}</span>
      <Tip text={t("dir.copyCode")}>
        <button className="ib" aria-label={t("dir.copyCode")} type="button" onClick={async () => {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          clearTimeout(reset.current);
          reset.current = setTimeout(() => setCopied(false), 2000);
        }}>{copied ? <Check /> : <Copy />}</button>
      </Tip>
    </div>
  );
}

const components = memoizeMarkdownComponents({
  a: (props) => <a {...props} target="_blank" rel="noreferrer noopener" />,
  table: (props) => <div className="aui-md-table-wrapper"><table {...props} /></div>,
  code: function Code({ className, ...props }) {
    const block = useIsMarkdownCodeBlock();
    return <code className={block ? className : "aui-md-inline-code"} {...props} />;
  },
  CodeHeader,
});

const plugins = [remarkGfm];

/** Reads the text part directly from assistant-ui, including streaming and deferred parsing. */
export const AssistantMarkdown = memo(function AssistantMarkdown() {
  return <MarkdownTextPrimitive className="aui-md" remarkPlugins={plugins} components={components} smooth={false} defer />;
});
