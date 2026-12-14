import claudeLogo from "../assets/brands/claude.png";
import openaiLogo from "../assets/brands/openai.png";

export function RuntimeLogo({ id, className = "" }: { id: string; className?: string }) {
  const src = id === "claude-code" ? claudeLogo : id === "codex" ? openaiLogo : null;
  return src ? <img className={`runtime-logo ${className}`} src={src} alt="" aria-hidden="true" /> : null;
}
