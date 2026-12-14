export type RunAdapter = "codex" | "cursor" | "claude" | "generic";

export interface CursorModelEntry {
  id: string;
  displayName: string;
}

const RUN_ADAPTERS = new Set<RunAdapter>([
  "codex",
  "cursor",
  "claude",
  "generic",
]);

export function wantsHelp(args: string[]): boolean {
  return (
    args.length === 0 ||
    args[0] === "help" ||
    args.includes("--help") ||
    args.includes("-h")
  );
}

export function resolveRunAdapter(
  explicit: string | undefined,
  harness: string | undefined,
): RunAdapter {
  if (explicit === undefined) {
    if (harness === "cursor") {
      return "cursor";
    }
    if (harness === "claude-code") {
      return "claude";
    }
    return "codex";
  }
  if (!RUN_ADAPTERS.has(explicit as RunAdapter)) {
    throw new Error("--adapter must be codex, cursor, claude, or generic");
  }
  return explicit as RunAdapter;
}

export function parseCursorModelCatalog(stdout: string): CursorModelEntry[] {
  const models: CursorModelEntry[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const match = /^(\S+)\s+-\s+(.+?)\s*$/.exec(line);
    if (!match) {
      continue;
    }
    const id = match[1];
    const displayName = match[2];
    if (!id || !displayName || id === "Tip:") {
      continue;
    }
    models.push({ id, displayName });
  }
  return models;
}

export function unknownModelMessage(
  model: string,
  catalog: CursorModelEntry[],
): string | undefined {
  if (catalog.some((entry) => entry.id === model)) {
    return undefined;
  }
  const ids = catalog.map((entry) => entry.id).slice(0, 12).join(", ");
  const hint = ids ? ` Model ids: ${ids}.` : "";
  return `Cannot use this model: ${model}.${hint}`;
}

export function unknownCursorModelMessage(
  model: string,
  catalog: CursorModelEntry[],
): string | undefined {
  if (catalog.some((entry) => entry.id === model)) {
    return undefined;
  }
  const related = catalog
    .filter(
      (entry) =>
        entry.displayName.includes("Grok 4.7") ||
        entry.id.includes("grok-4.7"),
    )
    .map((entry) => entry.id);
  const hint =
    related.length > 0 ? ` Grok 4.7 model ids: ${related.join(", ")}.` : "";
  return `Cannot use this model: ${model}.${hint} Pass a model id from \`cursor-agent models\`.`;
}
