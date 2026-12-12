import { spawn } from "node:child_process";
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { BenchmarkError } from "./errors.js";
import { promptForItem } from "./prompt.js";
import {
  PROTOCOL_VERSION,
  ZERO_USAGE,
  type DownloadedImage,
  type JsonRecord,
  type QuestionItem,
  type SolverRequest,
  type SolverResult,
  type Usage,
} from "./types.js";

export interface SolverOptions {
  adapter: "codex" | "cursor" | "claude" | "generic";
  model?: string | undefined;
  solverCommand?: string | undefined;
  solverArgs?: string[] | undefined;
  solverCwd?: string | undefined;
  timeoutMs: number;
  codexBin?: string | undefined;
}

interface ChildResult {
  stdout: string;
  stderr: string;
  elapsedMs: number;
}

const BLOCKED_CHILD_ENV =
  /^(?:XINGCE_BENCHMARK_(?:SESSION_FILE|ACCESS_TOKEN|RESUME_KEY)|MCP_(?:ACCESS_TOKEN|RESUME_KEY|INTERNAL_SECRET)|BENCHMARK_(?:ACCESS_TOKEN|RESUME_KEY))$/i;

export function sanitizedChildEnvironment(
  environment: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(environment).filter(([key]) => !BLOCKED_CHILD_ENV.test(key)),
  );
}

function parseUsage(raw: unknown): Usage {
  if (!raw || typeof raw !== "object") {
    return { ...ZERO_USAGE };
  }
  const value = raw as JsonRecord;
  const integer = (key: string): number =>
    Math.max(0, Math.trunc(Number(value[key] ?? 0)));
  const source =
    value.source === "provider_usage" || value.source === "harness_estimated"
      ? value.source
      : "unavailable";
  return {
    source,
    input_tokens: integer("input_tokens"),
    output_tokens: integer("output_tokens"),
    cached_tokens: integer("cached_tokens"),
    reasoning_tokens: integer("reasoning_tokens"),
    total_tokens: integer("total_tokens"),
  };
}

function parseSolverResult(
  raw: string,
  elapsedMs: number,
): Omit<SolverResult, "elapsed_ms"> & { elapsed_ms: number } {
  let payload: JsonRecord;
  const trimmed = raw.trim();
  try {
    payload = JSON.parse(trimmed) as JsonRecord;
  } catch (error) {
    const start = trimmed.lastIndexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start < 0 || end <= start) {
      throw new BenchmarkError(
        "client",
        "invalid_solver_output",
        `Solver did not return JSON: ${raw.slice(0, 500)}`,
        { cause: error },
      );
    }
    try {
      payload = JSON.parse(trimmed.slice(start, end + 1)) as JsonRecord;
    } catch {
      throw new BenchmarkError(
        "client",
        "invalid_solver_output",
        `Solver did not return JSON: ${raw.slice(0, 500)}`,
        { cause: error },
      );
    }
  }
  const answer = String(payload.answer ?? "")
    .trim()
    .toUpperCase();
  if (!/^[A-Z]+$/.test(answer)) {
    throw new BenchmarkError(
      "validation",
      "invalid_answer",
      `Solver returned an invalid option letter: ${answer || "<empty>"}`,
    );
  }
  return {
    answer,
    solution_summary: String(payload.solution_summary ?? "").slice(0, 4_000),
    usage: parseUsage(payload.usage),
    elapsed_ms: elapsedMs,
  };
}

async function findOnPath(command: string): Promise<string | undefined> {
  const pathEntries = (process.env.PATH ?? "").split(path.delimiter);
  for (const entry of pathEntries) {
    if (!entry) {
      continue;
    }
    const candidate = path.join(entry, command);
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Keep searching.
    }
  }
  return undefined;
}

async function cursorAgentLauncher(
  configuredBin?: string,
): Promise<{ command: string; argsPrefix: string[] }> {
  let command = configuredBin;
  if (!command || !path.isAbsolute(command)) {
    command =
      (await findOnPath(process.platform === "win32" ? "cursor-agent.cmd" : "cursor-agent")) ??
      configuredBin ??
      (process.platform === "win32" ? "cursor-agent.cmd" : "cursor-agent");
  }
  if (
    process.platform === "win32" &&
    command.toLowerCase().endsWith(".cmd")
  ) {
    const powershell =
      process.env.SystemRoot
        ? path.join(
            process.env.SystemRoot,
            "System32",
            "WindowsPowerShell",
            "v1.0",
            "powershell.exe",
          )
        : "powershell.exe";
    return {
      command: powershell,
      argsPrefix: [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        command.replace(/\.cmd$/i, ".ps1"),
      ],
    };
  }
  return { command, argsPrefix: [] };
}

function runChild(
  command: string,
  args: string[],
  options: {
    cwd?: string;
    stdin?: string;
    timeoutMs: number;
  },
): Promise<ChildResult> {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: sanitizedChildEnvironment(),
      windowsHide: true,
      stdio: [options.stdin === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (operation: () => void): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      operation();
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(() =>
        reject(
          new BenchmarkError(
            "client",
            "solver_timeout",
            `Solver exceeded ${options.timeoutMs} ms`,
          ),
        ),
      );
    }, options.timeoutMs);
    child.stdout!.setEncoding("utf8");
    child.stderr!.setEncoding("utf8");
    child.stdout!.on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > 2_000_000) {
        child.kill("SIGKILL");
        finish(() =>
          reject(
            new BenchmarkError(
              "client",
              "solver_output_too_large",
              "Solver stdout exceeded 2 MB",
            ),
          ),
        );
      }
    });
    child.stderr!.on("data", (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-20_000);
    });
    child.on("error", (error) => {
      finish(() =>
        reject(
          new BenchmarkError(
            "client",
            "solver_start_failed",
            `Unable to start solver: ${error.message}`,
            { cause: error },
          ),
        ),
      );
    });
    child.on("close", (code) => {
      finish(() => {
        if (code !== 0) {
          reject(
            new BenchmarkError(
              "client",
              "solver_failed",
              `Solver exited with ${code}: ${stderr.slice(-2_000)}`,
            ),
          );
          return;
        }
        resolve({
          stdout,
          stderr,
          elapsedMs: Date.now() - startedAt,
        });
      });
    });
    if (options.stdin !== undefined) {
      child.stdin?.end(options.stdin);
    }
  });
}

async function runGenericSolver(
  item: QuestionItem,
  images: DownloadedImage[],
  workspace: string,
  options: SolverOptions,
): Promise<SolverResult> {
  if (!options.solverCommand) {
    throw new BenchmarkError(
      "validation",
      "solver_command_required",
      "Generic adapter requires --solver-command",
    );
  }
  const request: SolverRequest = {
    protocol_version: PROTOCOL_VERSION,
    run_item_id: item.run_item_id,
    position: item.position,
    question: {
      prompt_blocks: item.prompt_blocks,
      option_letters: item.option_letters,
      stem: item.stem,
      material: item.material,
    },
    images: images.map((image) => ({
      path: image.path,
      mime_type: image.mime_type,
    })),
  };
  const child = await runChild(
    options.solverCommand,
    options.solverArgs ?? [],
    {
      cwd: options.solverCwd ?? workspace,
      stdin: JSON.stringify(request),
      timeoutMs: options.timeoutMs,
    },
  );
  return parseSolverResult(child.stdout, child.elapsedMs);
}

async function runCursorSolver(
  item: QuestionItem,
  images: DownloadedImage[],
  workspace: string,
  options: SolverOptions,
): Promise<SolverResult> {
  const questionPath = path.join(workspace, "benchmark-question.txt");
  await writeFile(questionPath, promptForItem(item, images), "utf8");
  const launcher = await cursorAgentLauncher();
  const modelArgs = options.model ? ["--model", options.model] : [];
  const child = await runChild(
    launcher.command,
    [
      ...launcher.argsPrefix,
      "-p",
      "--mode",
      "ask",
      "--trust",
      "--workspace",
      workspace,
      ...modelArgs,
      "Read benchmark-question.txt in the current workspace and answer it exactly as instructed. Return only the requested JSON object.",
    ],
    {
      cwd: workspace,
      timeoutMs: options.timeoutMs,
    },
  );
  return parseSolverResult(child.stdout, child.elapsedMs);
}

async function runClaudeSolver(
  item: QuestionItem,
  images: DownloadedImage[],
  workspace: string,
  options: SolverOptions,
): Promise<SolverResult> {
  const questionPath = path.join(workspace, "benchmark-question.txt");
  await writeFile(questionPath, promptForItem(item, images), "utf8");
  const modelArgs = options.model ? ["--model", options.model] : [];
  const child = await runChild(
    "claude",
    [
      "-p",
      "--permission-mode",
      "plan",
      "--no-session-persistence",
      "--output-format",
      "text",
      ...modelArgs,
      "Read benchmark-question.txt in the current workspace and answer it exactly as instructed. Return only the requested JSON object.",
    ],
    {
      cwd: workspace,
      timeoutMs: options.timeoutMs,
    },
  );
  return parseSolverResult(child.stdout, child.elapsedMs);
}

function usageFromCodexEvents(stdout: string): Usage {
  let usage = { ...ZERO_USAGE };
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) {
      continue;
    }
    try {
      const event = JSON.parse(line) as JsonRecord;
      if (event.type !== "turn.completed" || !event.usage) {
        continue;
      }
      usage = parseUsage({
        ...(event.usage as JsonRecord),
        source: "provider_usage",
      });
      if (
        usage.total_tokens === 0 &&
        (usage.input_tokens > 0 || usage.output_tokens > 0)
      ) {
        usage.total_tokens = usage.input_tokens + usage.output_tokens;
      }
    } catch {
      // codex exec also emits non-JSON status lines.
    }
  }
  return usage;
}

async function runCodexSolver(
  item: QuestionItem,
  images: DownloadedImage[],
  workspace: string,
  options: SolverOptions,
): Promise<SolverResult> {
  const schemaPath = path.join(workspace, "answer-schema.json");
  const outputPath = path.join(workspace, "answer.json");
  await writeFile(
    schemaPath,
    JSON.stringify({
      type: "object",
      additionalProperties: false,
      required: ["answer", "solution_summary"],
      properties: {
        answer: { type: "string", minLength: 1, maxLength: 16 },
        solution_summary: { type: "string", maxLength: 4_000 },
      },
    }),
    "utf8",
  );
  const args = [
    "exec",
    "--json",
    "--ephemeral",
    "--skip-git-repo-check",
    "-s",
    "read-only",
    "-C",
    workspace,
    "--output-schema",
    schemaPath,
    "-o",
    outputPath,
  ];
  for (const image of images) {
    args.push("-i", image.path);
  }
  args.push("--", promptForItem(item, images));
  const child = await runChild(options.codexBin ?? "codex", args, {
    cwd: workspace,
    timeoutMs: options.timeoutMs,
  });
  const raw = (await readFile(outputPath, "utf8")).trim();
  const parsed = parseSolverResult(raw, child.elapsedMs);
  return {
    ...parsed,
    usage: usageFromCodexEvents(child.stdout),
  };
}

export async function solveItem(
  item: QuestionItem,
  images: DownloadedImage[],
  workspace: string,
  options: SolverOptions,
): Promise<SolverResult> {
  if (options.adapter === "generic") {
    return runGenericSolver(item, images, workspace, options);
  }
  if (options.adapter === "cursor") {
    return runCursorSolver(item, images, workspace, options);
  }
  if (options.adapter === "claude") {
    return runClaudeSolver(item, images, workspace, options);
  }
  return runCodexSolver(item, images, workspace, options);
}
