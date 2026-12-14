import { spawn } from "node:child_process";

import {
  parseCursorModelCatalog,
  type CursorModelEntry,
  type RunAdapter,
} from "./run-guards.js";
import { listCursorModelCatalog } from "./solver.js";

export interface HarnessChoice {
  id: string;
  label: string;
  adapter: RunAdapter;
  models: CursorModelEntry[];
}

export interface CommandResult {
  stdout: string;
  code: number;
}

export type CommandRunner = (
  command: string,
  args: string[],
) => Promise<CommandResult>;

const PHASE_ONE = [
  { id: "cursor", label: "Cursor", adapter: "cursor" },
  { id: "codex", label: "Codex", adapter: "codex" },
  { id: "claude-code", label: "Claude Code", adapter: "claude" },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  adapter: RunAdapter;
}>;

export function parseCodexModelCatalog(stdout: string): CursorModelEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return [];
  }
  const models =
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { models?: unknown }).models)
      ? (parsed as { models: unknown[] }).models
      : [];
  const entries: CursorModelEntry[] = [];
  for (const item of models) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const record = item as { slug?: unknown; display_name?: unknown };
    if (typeof record.slug !== "string" || typeof record.display_name !== "string") {
      continue;
    }
    entries.push({ id: record.slug, displayName: record.display_name });
  }
  return entries;
}

export function claudeHelpListsModels(helpText: string): boolean {
  return /^\s*models(?:\s|$)/m.test(helpText);
}

export function defaultCommandRunner(
  command: string,
  args: string[],
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.on("error", () => resolve({ stdout: "", code: 1 }));
    child.on("close", (code) => resolve({ stdout, code: code ?? 1 }));
  });
}

export async function availableHarnesses(
  run: CommandRunner = defaultCommandRunner,
  loadCursor: () => Promise<CursorModelEntry[]> = listCursorModelCatalog,
): Promise<HarnessChoice[]> {
  const choices: HarnessChoice[] = [];
  for (const harness of PHASE_ONE) {
    const models = await modelsForHarness(harness.id, run, loadCursor);
    if (!models) {
      continue;
    }
    choices.push({ ...harness, models });
  }
  return choices;
}

export async function loadHarnessModels(
  id: string,
  run: CommandRunner = defaultCommandRunner,
  loadCursor: () => Promise<CursorModelEntry[]> = listCursorModelCatalog,
): Promise<CursorModelEntry[] | null> {
  return modelsForHarness(id, run, loadCursor);
}

async function modelsForHarness(
  id: string,
  run: CommandRunner,
  loadCursor: () => Promise<CursorModelEntry[]>,
): Promise<CursorModelEntry[] | null> {
  if (id === "cursor") {
    try {
      const models = await loadCursor();
      return models.length > 0 ? models : null;
    } catch {
      return null;
    }
  }
  if (id === "codex") {
    const result = await run("codex", ["debug", "models"]);
    if (result.code !== 0) {
      return null;
    }
    const models = parseCodexModelCatalog(result.stdout);
    return models.length > 0 ? models : null;
  }
  const help = await run("claude", ["--help"]);
  if (help.code !== 0 || !claudeHelpListsModels(help.stdout)) {
    return null;
  }
  const listed = await run("claude", ["models"]);
  if (listed.code !== 0) {
    return null;
  }
  const models = parseCursorModelCatalog(listed.stdout);
  return models.length > 0 ? models : null;
}
