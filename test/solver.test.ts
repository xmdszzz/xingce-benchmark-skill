import { spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  killSolverProcess,
  sanitizedChildEnvironment,
  solveItem,
} from "../src/solver.js";
import type { QuestionItem } from "../src/types.js";

const item: QuestionItem = {
  run_item_id: "42",
  position: 1,
  answer_mode: "single",
  prompt_blocks: [{ kind: "text", text: "1 + 1 = ?" }],
  option_letters: ["A", "B", "C", "D"],
  stem: "1 + 1 = ?",
  material: "",
  assets: [],
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("generic solver isolation", () => {
  it("removes benchmark credentials from the child environment", () => {
    const environment = sanitizedChildEnvironment({
      XINGCE_BENCHMARK_ACCESS_TOKEN: "secret",
      XINGCE_BENCHMARK_RESUME_KEY: "secret",
      MCP_INTERNAL_SECRET: "secret",
      OPENAI_API_KEY: "provider-key",
      PATH: "path",
    });
    expect(environment).toEqual({
      OPENAI_API_KEY: "provider-key",
      PATH: "path",
    });
  });

  it("passes only the solver contract and validates its JSON response", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "xingce-solver-"));
    const solver = path.join(directory, "solver.mjs");
    await writeFile(
      solver,
      `
let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => { raw += chunk; });
process.stdin.on("end", () => {
  const request = JSON.parse(raw);
  if (process.env.XINGCE_BENCHMARK_ACCESS_TOKEN) throw new Error("leaked");
  if (request.question.option_letters.join("") !== "ABCD") throw new Error("bad request");
  process.stdout.write(JSON.stringify({
    answer: "B",
    solution_summary: "2",
    usage: {
      source: "provider_usage",
      input_tokens: 10,
      output_tokens: 2,
      total_tokens: 12
    }
  }));
});
`,
      "utf8",
    );
    vi.stubEnv("XINGCE_BENCHMARK_ACCESS_TOKEN", "must-not-leak");
    const result = await solveItem(item, [], directory, {
      adapter: "generic",
      solverCommand: process.execPath,
      solverArgs: [path.basename(solver)],
      solverCwd: directory,
      timeoutMs: 10_000,
    });
    expect(result.answer).toBe("B");
    expect(result.usage.total_tokens).toBe(12);
  });

  it("stops the solver process and the child it spawned", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "xingce-kill-"));
    const marker = path.join(directory, "child.pid");
    const parent = spawn(
      process.execPath,
      [
        "-e",
        `
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
  stdio: "ignore",
  windowsHide: true,
});
fs.writeFileSync(process.argv[1], String(child.pid));
setInterval(() => {}, 1000);
`,
        marker,
      ],
      { stdio: "ignore", windowsHide: true },
    );
    const childPid = await waitForPid(marker);
    killSolverProcess(parent);
    await waitUntil(() => !processAlive(parent.pid) && !processAlive(childPid));
  });
});

function processAlive(pid: number | undefined): boolean {
  if (!pid) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForPid(marker: string): Promise<number> {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    try {
      const pid = Number(await readFile(marker, "utf8"));
      if (pid > 0) {
        return pid;
      }
    } catch {
      // The parent has not written the child pid yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("solver child pid was not recorded");
}

async function waitUntil(done: () => boolean): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    if (done()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("solver process tree was still running");
}
