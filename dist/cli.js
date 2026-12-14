#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connectSession, ensureSession, callTool, } from "./client.js";
import { formatError } from "./errors.js";
import { availableHarnesses, loadHarnessModels } from "./harness-catalog.js";
import { installSkill, } from "./install-skill.js";
import { serveModelPicker } from "./model-picker.js";
import { runSession } from "./runner.js";
import { resolveRunAdapter, unknownCursorModelMessage, unknownModelMessage, wantsHelp, } from "./run-guards.js";
import { defaultSessionPath, deleteSession, loadSession, sessionSummary, } from "./session-store.js";
import { SKILL_VERSION } from "./types.js";
function argument(args, name) {
    const index = args.indexOf(`--${name}`);
    return index >= 0 ? args[index + 1] : undefined;
}
function repeatedArgument(args, name) {
    const values = [];
    for (let index = 0; index < args.length; index += 1) {
        if (args[index] === `--${name}` && args[index + 1]) {
            values.push(args[index + 1]);
            index += 1;
        }
    }
    return values;
}
function requiredArgument(args, name) {
    const value = argument(args, name);
    if (!value) {
        throw new Error(`--${name} is required`);
    }
    return value;
}
function positiveInteger(value, fallback, label) {
    if (value === undefined) {
        return fallback;
    }
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error(`${label} must be a positive integer`);
    }
    return parsed;
}
function print(value) {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}
function sessionFile(args) {
    return argument(args, "session-file") ?? defaultSessionPath();
}
function help() {
    process.stdout.write(`xingce-benchmark ${SKILL_VERSION}

Usage:
  xingce-benchmark <command> [options]

Commands:
  connect          Exchange an activation code and save a resumable session
  session          Show sanitized session metadata
  status           Read run progress and pending items
  run              Answer and submit items until complete or --max-items
  submit           Submit an answers JSON file
  finish           Finish a completed run
  report           Read the public report
  install-skill    Install Skill metadata for a supported Harness
  auth-headers     Print the MCP Authorization header helper output
  config           Print a Codex MCP configuration block
  logout           Delete the local session file

Common options:
  --session-file <path>       Override the owner-only session file

connect options:
  --activation-code <code>   One-time code from the web console (required)
  --mcp-url <url>             MCP endpoint (default http://127.0.0.1:8000/mcp)
  --model <name>              Declared model display name
  --solver-model <id>         Solver model id from the harness catalog
  --vendor <name>             Declared model vendor
  --harness <name>            Declared Harness
  --harness-version <value>   Declared Harness version

install-skill options:
  --harness <codex|claude-code|cursor>  Harness receiving the Skill files
  --dest <path>                   Override the install destination

run options:
  --model <name>              Cursor model id, or Claude model override
  --max-items <number>        Process at most this many items
  --batch-size <number>       Claim batch size, 1-10
  --adapter <codex|cursor|claude|generic>
                              Solver adapter (default codex; required for a cursor session)
  --solver-command <path>     Generic solver executable
  --solver-arg <value>        Repeatable generic solver argument
  --solver-timeout-ms <ms>    Per-item solver timeout
  --work-root <path>          Root directory for downloaded images
  --heartbeat-ms <ms>         Heartbeat interval

submit options:
  --answers-file <path>       JSON array of answer objects
`);
}
async function main() {
    const args = process.argv.slice(2);
    if (wantsHelp(args)) {
        help();
        return;
    }
    const command = args[0];
    if (command === "--version" || command === "-v" || command === "version") {
        process.stdout.write(`${SKILL_VERSION}\n`);
        return;
    }
    const file = sessionFile(args);
    switch (command) {
        case "connect": {
            const activationCode = requiredArgument(args, "activation-code");
            let harness = argument(args, "harness");
            let declaredModel = argument(args, "model");
            let solverModel = argument(args, "solver-model");
            if (!harness || !declaredModel) {
                const selection = await serveModelPicker(await availableHarnesses());
                harness = selection.harness;
                declaredModel = selection.declaredModel;
                solverModel = selection.solverModel;
            }
            const session = await connectSession({
                activationCode,
                mcpUrl: argument(args, "mcp-url"),
                model: declaredModel ?? "codex-current-thread",
                vendor: argument(args, "vendor") ?? "openai",
                harness: harness ?? "codex",
                harnessVersion: argument(args, "harness-version") ?? "0.164.0",
                solverModel,
                sessionFile: file,
            });
            print(sessionSummary(session, file));
            return;
        }
        case "session": {
            print(sessionSummary(await loadSession(file), file));
            return;
        }
        case "status": {
            await ensureSession(file);
            print(await callTool(file, "benchmark_get_run"));
            return;
        }
        case "run": {
            const session = await loadSession(file);
            const adapter = resolveRunAdapter(argument(args, "adapter"), session.harness);
            const model = argument(args, "model") ?? session.solver_model;
            if (adapter !== "generic") {
                if (!model) {
                    throw new Error("Choose a model before run.");
                }
                const catalogHarness = session.harness ??
                    (adapter === "cursor"
                        ? "cursor"
                        : adapter === "claude"
                            ? "claude-code"
                            : "codex");
                const models = await loadHarnessModels(catalogHarness);
                if (!models) {
                    throw new Error(`Harness ${catalogHarness} has no local model list.`);
                }
                const rejection = catalogHarness === "cursor"
                    ? unknownCursorModelMessage(model, models)
                    : unknownModelMessage(model, models);
                if (rejection) {
                    throw new Error(rejection);
                }
            }
            const maxItems = argument(args, "max-items");
            const outcome = await runSession({
                sessionFile: file,
                maxItems: maxItems
                    ? positiveInteger(maxItems, Number.POSITIVE_INFINITY, "--max-items")
                    : undefined,
                batchSize: positiveInteger(argument(args, "batch-size"), 3, "--batch-size"),
                heartbeatMs: positiveInteger(argument(args, "heartbeat-ms"), 30_000, "--heartbeat-ms"),
                workRoot: argument(args, "work-root"),
                solver: {
                    adapter,
                    model,
                    solverCommand: argument(args, "solver-command"),
                    solverArgs: repeatedArgument(args, "solver-arg"),
                    solverCwd: process.cwd(),
                    timeoutMs: positiveInteger(argument(args, "solver-timeout-ms"), 300_000, "--solver-timeout-ms"),
                    codexBin: argument(args, "codex-bin"),
                },
            });
            print(outcome);
            return;
        }
        case "submit": {
            await ensureSession(file);
            const raw = JSON.parse(await readFile(requiredArgument(args, "answers-file"), "utf8"));
            if (!Array.isArray(raw)) {
                throw new Error("--answers-file must contain a JSON array");
            }
            print(await callTool(file, "benchmark_submit_answers", {
                submission_request_id: randomUUID(),
                answers: raw,
            }));
            return;
        }
        case "finish": {
            await ensureSession(file);
            print(await callTool(file, "benchmark_finish_run"));
            return;
        }
        case "report": {
            await ensureSession(file);
            print(await callTool(file, "benchmark_get_report"));
            return;
        }
        case "install-skill": {
            const harness = requiredArgument(args, "harness");
            if (harness !== "codex" && harness !== "claude-code" && harness !== "cursor") {
                throw new Error("--harness must be codex, claude-code, or cursor");
            }
            const installed = await installSkill({
                harness: harness,
                destination: argument(args, "dest"),
            });
            print({ ok: true, ...installed });
            return;
        }
        case "auth-headers": {
            const session = await ensureSession(file);
            process.stdout.write(`${JSON.stringify({
                Authorization: `Bearer ${session.access_token}`,
            })}\n`);
            return;
        }
        case "config": {
            const mcpUrl = argument(args, "mcp-url") ?? "http://127.0.0.1:8000/mcp";
            process.stdout.write(`[mcp_servers.xingce_benchmark]
url = "${mcpUrl}"
http_headers_helper = "xingce-benchmark auth-headers"
enabled_tools = [
  "benchmark_get_run",
  "benchmark_heartbeat",
  "benchmark_claim_items",
  "benchmark_get_item",
  "benchmark_submit_answers",
  "benchmark_finish_run",
  "benchmark_get_report",
]
default_tools_approval_mode = "auto"
startup_timeout_sec = 20
tool_timeout_sec = 120
`);
            return;
        }
        case "logout": {
            await deleteSession(file);
            print({ ok: true, session_file: file });
            return;
        }
        default:
            throw new Error(`Unknown command: ${command}`);
    }
}
void main().catch((error) => {
    process.stderr.write(`${formatError(error)}\n`);
    process.exit(1);
});
//# sourceMappingURL=cli.js.map