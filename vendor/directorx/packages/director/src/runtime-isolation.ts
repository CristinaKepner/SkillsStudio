import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { runtimeCommand } from "./launch";

export async function inDirectorDirectory<T>(run: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = await mkdtemp(join(tmpdir(), "directorx-turn-"));
  try { return await run(cwd); }
  finally { await rm(cwd, { recursive: true, force: true }); }
}

// Keep CLI login and OS process discovery. Exclude shell startup, Node injection, vendor keys,
// plugin/remote-control endpoints, and inherited agent/managed-session overrides.
export function agentEnv(base: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const names = [
    "HOME", "USER", "LOGNAME", "USERPROFILE", "SystemRoot", "SYSTEMROOT", "WINDIR", "APPDATA", "LOCALAPPDATA",
    "PATH", "Path", "PATHEXT", "TMPDIR", "TEMP", "TMP", "LANG", "LC_ALL", "CODEX_HOME",
    "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "no_proxy", "SSL_CERT_FILE", "NODE_EXTRA_CA_CERTS",
    "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "DX_FAKE_LOG", "DX_FAKE_MODE", "DX_FAKE_DELAY_MS",
  ];
  return Object.fromEntries(names.flatMap(name => base[name] === undefined ? [] : [[name, base[name]!]]));
}

type Model = Record<string, unknown> & { slug: string };
function modelsFrom(json: string): Model[] {
  const data = JSON.parse(json);
  if (!Array.isArray(data.models) || !data.models.length || data.models.some((m: Model) => !m || typeof m.slug !== "string"))
    throw new Error("Codex model catalogue is unavailable.");
  return data.models as Model[];
}
const execFileAsync = promisify(execFile);

export interface CodexModelChoice {
  id: string;
  name: string;
  reasoningEfforts: string[];
  defaultReasoningEffort: string | null;
}
export interface CodexModelCatalog {
  models: CodexModelChoice[];
  defaultModel: string | null;
  source: "cli" | "cache" | "bundled";
}
export interface CodexSelection { model: string | null; reasoningEffort: string | null }

const codexHome = () => process.env.CODEX_HOME || join(homedir(), ".codex");
const cachedModels = async () => modelsFrom(await readFile(join(codexHome(), "models_cache.json"), "utf8"));
async function cliModels(bin: string, cwd: string, bundled = false): Promise<Model[]> {
  const cmd = runtimeCommand(bin, ["debug", "models", ...(bundled ? ["--bundled"] : []), "-c", 'model_provider="openai"']);
  const { stdout } = await execFileAsync(cmd.executable, cmd.args, { cwd, env: { ...agentEnv(), ...cmd.env }, timeout: 12_000, maxBuffer: 12 << 20, windowsHide: true });
  return modelsFrom(stdout);
}

function choices(models: Model[], source: CodexModelCatalog["source"]): CodexModelCatalog {
  const listed = models.filter(m => m.visibility === "list" || m.visibility === undefined)
    .sort((a, b) => Number(a.priority ?? Infinity) - Number(b.priority ?? Infinity))
    .map(m => {
      const reasoningEfforts = Array.isArray(m.supported_reasoning_levels)
        ? m.supported_reasoning_levels.flatMap(l => typeof l?.effort === "string" && /^[a-z][a-z0-9_-]{0,32}$/.test(l.effort) ? [l.effort as string] : []) : [];
      return { id: m.slug, name: typeof m.display_name === "string" ? m.display_name : m.slug, reasoningEfforts,
        defaultReasoningEffort: typeof m.default_reasoning_level === "string" && reasoningEfforts.includes(m.default_reasoning_level) ? m.default_reasoning_level : null };
    });
  return { models: listed, defaultModel: listed[0]?.id ?? null, source };
}

async function loadOpenAIModels(bin: string, cwd: string): Promise<{ models: Model[]; source: CodexModelCatalog["source"] }> {
  try { return { models: await cliModels(bin, cwd), source: "cli" }; } catch { /* CLI is offline or does not support refresh */ }
  try { return { models: await cachedModels(), source: "cache" }; } catch { /* no local account catalog */ }
  return { models: await cliModels(bin, cwd, true), source: "bundled" };
}

/** Ask the installed OpenAI CLI for its current catalog. An offline installation can still expose cached or bundled choices. */
export function readCodexModels(bin: string): Promise<CodexModelCatalog> {
  return inDirectorDirectory(async cwd => {
    const { models, source } = await loadOpenAIModels(bin, cwd);
    return choices(models, source);
  });
}

export function validateCodexSelection(catalog: CodexModelCatalog, selection: CodexSelection): void {
  if (selection.model === null && selection.reasoningEffort === null) return;
  const choice = catalog.models.find(m => m.id === (selection.model ?? catalog.defaultModel));
  if (!choice) throw new Error("Codex model is unavailable: " + (selection.model ?? "default"));
  if (selection.reasoningEffort !== null && !choice.reasoningEfforts.includes(selection.reasoningEffort))
    throw new Error("Unsupported Codex reasoning effort for " + choice.id + ": " + selection.reasoningEffort);
}

/** Model metadata can independently enable code mode and subagents even when their feature switches are off. */
async function writeDirectorModels(bin: string, cwd: string, selection: CodexSelection): Promise<string> {
  const { models, source } = await loadOpenAIModels(bin, cwd);
  validateCodexSelection(choices(models, source), selection);
  // Only keep routing, protocol and context metadata. New catalogue fields must be reviewed
  // before they can affect this restricted process.
  const modelFields = [
    "slug", "display_name", "description", "visibility", "supported_in_api", "priority", "context_window", "max_context_window",
    "effective_context_window_percent", "default_reasoning_level", "supported_reasoning_levels", "default_reasoning_summary",
    "supports_reasoning_summaries", "support_verbosity", "default_verbosity", "truncation_policy", "input_modalities",
    "service_tiers", "additional_speed_tiers", "model_messages", "base_instructions", "supports_image_detail_original", "use_responses_lite",
  ];
  const catalog = models.map(model => ({
    ...Object.fromEntries(modelFields.filter(field => field in model).map(field => [field, model[field]])), shell_type: "disabled", apply_patch_tool_type: null, experimental_supported_tools: [],
    tool_mode: "direct", multi_agent_version: "disabled", node_repl_disabled: true, supports_search_tool: false,
    include_skills_usage_instructions: false, include_apps_usage_instructions: false, include_plugin_usage_instructions: false,
  }));
  const path = join(cwd, "director-models.json");
  await writeFile(path, JSON.stringify({ models: catalog }), { mode: 0o600 });
  return path;
}

async function disabledSkills(roots: string[]): Promise<string[]> {
  const paths = new Set<string>(), visited = new Set<string>();
  async function visit(dir: string): Promise<void> {
    const resolved = await realpath(dir).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!resolved || visited.has(resolved)) return;
    visited.add(resolved);
    const entries = await readdir(resolved, { withFileTypes: true });
    if (entries.some(e => e.name === "SKILL.md")) { paths.add(join(resolved, "SKILL.md")); return; }
    for (const entry of entries) {
      if (entry.isDirectory() || entry.isSymbolicLink()) {
        try { await visit(join(resolved, entry.name)); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOTDIR") throw error; }
      }
    }
  }
  for (const dir of roots) await visit(dir);
  return [...paths];
}

export async function codexDirectorConfig(bin: string, cwd: string, selected?: string | null, effort?: string | null): Promise<string[]> {
  const codexDir = codexHome();
  const catalog = await writeDirectorModels(bin, cwd, { model: selected ?? null, reasoningEffort: effort ?? null });
  const skills = await disabledSkills([join(codexDir, "skills"), join(homedir(), ".agents", "skills"), "/etc/codex/skills", "/etc/agents/skills"]);
  return [...(selected ? ["-m", selected] : []), ...(effort ? ["-c", `model_reasoning_effort=${JSON.stringify(effort)}`] : []), "-c", `model_catalog_json=${JSON.stringify(catalog)}`, "-c", "skills.bundled.enabled=false", "-c",
    `skills.config=[${skills.map(path => `{path=${JSON.stringify(path)},enabled=false}`).join(",")}]`];
}
