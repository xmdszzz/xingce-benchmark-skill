import { spawn } from "node:child_process";
import { parseCursorModelCatalog, } from "./run-guards.js";
import { listCursorModelCatalog } from "./solver.js";
const PHASE_ONE = [
    { id: "cursor", label: "Cursor", adapter: "cursor" },
    { id: "codex", label: "Codex", adapter: "codex" },
    { id: "claude-code", label: "Claude Code", adapter: "claude" },
];
export function parseCodexModelCatalog(stdout) {
    let parsed;
    try {
        parsed = JSON.parse(stdout);
    }
    catch {
        return [];
    }
    const models = parsed &&
        typeof parsed === "object" &&
        Array.isArray(parsed.models)
        ? parsed.models
        : [];
    const entries = [];
    for (const item of models) {
        if (!item || typeof item !== "object") {
            continue;
        }
        const record = item;
        if (typeof record.slug !== "string" || typeof record.display_name !== "string") {
            continue;
        }
        entries.push({ id: record.slug, displayName: record.display_name });
    }
    return entries;
}
export function claudeHelpListsModels(helpText) {
    return /^\s*models(?:\s|$)/m.test(helpText);
}
export function defaultCommandRunner(command, args) {
    return new Promise((resolve) => {
        const child = spawn(command, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
        let stdout = "";
        child.stdout?.setEncoding("utf8");
        child.stdout?.on("data", (chunk) => {
            stdout += chunk;
        });
        child.on("error", () => resolve({ stdout: "", code: 1 }));
        child.on("close", (code) => resolve({ stdout, code: code ?? 1 }));
    });
}
export async function availableHarnesses(run = defaultCommandRunner, loadCursor = listCursorModelCatalog) {
    const choices = [];
    for (const harness of PHASE_ONE) {
        const models = await modelsForHarness(harness.id, run, loadCursor);
        if (!models) {
            continue;
        }
        choices.push({ ...harness, models });
    }
    return choices;
}
export async function loadHarnessModels(id, run = defaultCommandRunner, loadCursor = listCursorModelCatalog) {
    return modelsForHarness(id, run, loadCursor);
}
async function modelsForHarness(id, run, loadCursor) {
    if (id === "cursor") {
        try {
            const models = await loadCursor();
            return models.length > 0 ? models : null;
        }
        catch {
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
//# sourceMappingURL=harness-catalog.js.map