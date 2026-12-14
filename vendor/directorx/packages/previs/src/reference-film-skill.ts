import english from "../skills/reference-film-staging/SKILL.md?raw";
import chinese from "../skills/reference-film-staging/SKILL.zh-CN.md?raw";

export const referenceFilmSkillName = "reference-film-staging";

/** All consumers read the same bundled workflow. Frontmatter is for skill discovery. */
export function referenceFilmSkill(language: "en" | "zh"): string {
  const markdown = language === "zh" ? chinese : english;
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "").trim();
}
