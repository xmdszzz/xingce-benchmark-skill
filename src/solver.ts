import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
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
  adapter: "codex" | "generic";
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
  try {
    payload = JSON.parse(raw.trim()) as JsonRecord;
  } catch (error) {
    throw new BenchmarkError(
      "client",
      "invalid_solver_output",
      `Solver did not return JSON: ${raw.slice(0, 500)}`,
      { cause: error },
    );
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
  return options.adapter === "generic"
    ? runGenericSolver(item, images, workspace, options)
    : runCodexSolver(item, images, workspace, options);
}
