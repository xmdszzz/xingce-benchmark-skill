import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { callTool, ensureSession } from "./client.js";
import { BenchmarkError, classifyMcpError } from "./errors.js";
import {
  defaultSessionPath,
  loadSession,
  saveSession,
} from "./session-store.js";
import { solveItem, type SolverOptions } from "./solver.js";
import type {
  ClaimResult,
  DownloadedImage,
  JsonRecord,
  QuestionAsset,
  QuestionItem,
  RunProgress,
  RunState,
  SessionRecord,
} from "./types.js";

export interface RunOptions {
  sessionFile?: string | undefined;
  maxItems?: number | undefined;
  batchSize?: number | undefined;
  solver: SolverOptions;
  workRoot?: string | undefined;
  heartbeatMs?: number | undefined;
}

export interface RunOutcome {
  run_id: string;
  run_number: string;
  status: string;
  handled: number;
  progress: RunProgress;
  finished: boolean;
}

export function shouldFinishAfterLimit(run: RunState): boolean {
  return run.status === "running" && run.progress.submitted >= run.progress.total;
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function asRunState(payload: JsonRecord): RunState {
  return {
    run_id: String(payload.run_id ?? ""),
    status: String(payload.status ?? ""),
    run_deadline_at:
      payload.run_deadline_at === null
        ? null
        : String(payload.run_deadline_at ?? ""),
    lease_expires_at: String(payload.lease_expires_at ?? ""),
    progress: asRecord(payload.progress) as unknown as RunProgress,
    pending_items: Array.isArray(payload.pending_items)
      ? payload.pending_items.map((raw) => {
          const item = asRecord(raw);
          return {
            run_item_id: String(item.run_item_id ?? ""),
            position: Number(item.position ?? 0),
          };
        })
      : [],
  };
}

function asClaim(payload: JsonRecord): ClaimResult {
  return {
    claim_id: String(payload.claim_id ?? ""),
    soft_limit_hit: Boolean(payload.soft_limit_hit),
    items: Array.isArray(payload.items)
      ? payload.items.map((raw) => {
          const item = asRecord(raw);
          return {
            run_item_id: String(item.run_item_id ?? ""),
            position: Number(item.position ?? 0),
            option_letters: Array.isArray(item.option_letters)
              ? item.option_letters.map(String)
              : [],
          };
        })
      : [],
  };
}

function asQuestionItem(payload: JsonRecord): QuestionItem {
  return {
    run_item_id: String(payload.run_item_id ?? ""),
    position: Number(payload.position ?? 0),
    answer_mode: String(payload.answer_mode ?? ""),
    prompt_blocks: Array.isArray(payload.prompt_blocks)
      ? (payload.prompt_blocks as JsonRecord[])
      : [],
    option_letters: Array.isArray(payload.option_letters)
      ? payload.option_letters.map(String)
      : [],
    stem: String(payload.stem ?? ""),
    material: String(payload.material ?? ""),
    assets: Array.isArray(payload.assets)
      ? (payload.assets as QuestionAsset[])
      : [],
  };
}

function extensionForMime(mimeType: string): string {
  if (mimeType === "image/png") {
    return ".png";
  }
  if (mimeType === "image/jpeg") {
    return ".jpg";
  }
  if (mimeType === "image/webp") {
    return ".webp";
  }
  return ".bin";
}

async function downloadImages(
  item: QuestionItem,
  session: SessionRecord,
  directory: string,
): Promise<DownloadedImage[]> {
  await mkdir(directory, { recursive: true });
  const origin = new URL("/", session.mcp_url);
  const images: DownloadedImage[] = [];
  for (const asset of item.assets) {
    if (!asset.mime_type.startsWith("image/") || !asset.url) {
      continue;
    }
    let response: Response;
    try {
      response = await fetch(new URL(asset.url, origin), {
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      throw new BenchmarkError(
        "network",
        "asset_download_failed",
        `Image ${asset.asset_id} download failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        { cause: error },
      );
    }
    if (!response.ok) {
      throw new BenchmarkError(
        "network",
        "asset_download_failed",
        `Image ${asset.asset_id} download failed with HTTP ${response.status}`,
      );
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (asset.sha256) {
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (digest !== asset.sha256) {
        throw new BenchmarkError(
          "validation",
          "asset_checksum_mismatch",
          `Image ${asset.asset_id} failed SHA-256 verification`,
        );
      }
    }
    const target = path.join(
      directory,
      `${asset.asset_id}${extensionForMime(asset.mime_type)}`,
    );
    await writeFile(target, bytes);
    images.push({ path: target, mime_type: asset.mime_type });
  }
  return images;
}

function validateAnswer(answer: string, optionLetters: string[]): string {
  const normalized = answer.trim().toUpperCase();
  const valid = new Set(optionLetters.map((letter) => letter.toUpperCase()));
  if (
    !normalized ||
    [...normalized].some((letter) => !valid.has(letter)) ||
    new Set(normalized).size !== normalized.length
  ) {
    throw new BenchmarkError(
      "validation",
      "invalid_answer",
      `Answer ${normalized || "<empty>"} is not a valid subset of ${optionLetters.join("")}`,
    );
  }
  return normalized;
}

async function updateSessionLease(
  sessionFile: string,
  payload: JsonRecord,
): Promise<void> {
  const session = await loadSession(sessionFile);
  await saveSession(
    {
      ...session,
      status: String(payload.status ?? session.status),
      lease_expires_at: String(
        payload.lease_expires_at ?? session.lease_expires_at,
      ),
      access_expires_at: String(
        payload.access_expires_at ?? session.access_expires_at,
      ),
    },
    sessionFile,
  );
}

class Heartbeat {
  private timer: NodeJS.Timeout | null = null;
  private inFlight = false;
  private error: BenchmarkError | null = null;

  constructor(
    private readonly sessionFile: string,
    private readonly intervalMs: number,
  ) {}

  start(): void {
    this.timer = setInterval(() => {
      if (this.inFlight) {
        return;
      }
      this.inFlight = true;
      void callTool(this.sessionFile, "benchmark_heartbeat", {})
        .then((payload) => updateSessionLease(this.sessionFile, payload))
        .catch((error: unknown) => {
          this.error = classifyMcpError(error);
        })
        .finally(() => {
          this.inFlight = false;
        });
    }, this.intervalMs);
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    while (this.inFlight) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    if (this.error) {
      throw this.error;
    }
  }
}

async function runWorkspace(
  session: SessionRecord,
  configuredRoot: string | undefined,
): Promise<string> {
  const root =
    configuredRoot ??
    path.join(
      homedir(),
      ".cache",
      "xingce-benchmark",
      `${session.run_id}-${new Date().toISOString().replaceAll(":", "-")}`,
    );
  await mkdir(root, { recursive: true });
  return path.resolve(root);
}

export async function runSession(options: RunOptions): Promise<RunOutcome> {
  const sessionFile = options.sessionFile ?? defaultSessionPath();
  let session = await ensureSession(sessionFile);
  const maxItems = options.maxItems ?? Number.POSITIVE_INFINITY;
  const batchSize = Math.max(1, Math.min(10, options.batchSize ?? 3));
  const workspace = await runWorkspace(session, options.workRoot);
  const heartbeat = new Heartbeat(
    sessionFile,
    options.heartbeatMs ?? session.heartbeat_interval_seconds * 1_000,
  );
  let handled = 0;
  heartbeat.start();
  try {
    while (handled < maxItems) {
      session = await ensureSession(sessionFile);
      await callTool(sessionFile, "benchmark_heartbeat", {}).then((payload) =>
        updateSessionLease(sessionFile, payload),
      );
      const run = asRunState(await callTool(sessionFile, "benchmark_get_run"));
      await updateSessionLease(sessionFile, {
        status: run.status,
        lease_expires_at: run.lease_expires_at,
      });
      if (
        run.status === "completed" ||
        run.status === "cancelled" ||
        run.status === "expired" ||
        run.status === "failed"
      ) {
        return {
          run_id: session.run_id,
          run_number: session.run_number,
          status: run.status,
          handled,
          progress: run.progress,
          finished: run.status === "completed",
        };
      }
      if (run.progress.submitted >= run.progress.total) {
        const finished = await callTool(sessionFile, "benchmark_finish_run");
        return {
          run_id: session.run_id,
          run_number: session.run_number,
          status: String(finished.status ?? "scoring"),
          handled,
          progress: run.progress,
          finished: true,
        };
      }
      let pending = run.pending_items;
      if (pending.length === 0) {
        const remaining = Math.max(0, run.progress.total - run.progress.submitted);
        const claim = asClaim(
          await callTool(sessionFile, "benchmark_claim_items", {
            claim_request_id: randomUUID(),
            limit: Math.max(1, Math.min(batchSize, remaining)),
          }),
        );
        pending = claim.items.map((item) => ({
          run_item_id: item.run_item_id,
          position: item.position,
        }));
      }
      if (pending.length === 0) {
        return {
          run_id: session.run_id,
          run_number: session.run_number,
          status: run.status,
          handled,
          progress: run.progress,
          finished: false,
        };
      }
      for (const pendingItem of pending) {
        if (handled >= maxItems) {
          break;
        }
        const item = asQuestionItem(
          await callTool(sessionFile, "benchmark_get_item", {
            run_item_id: pendingItem.run_item_id,
          }),
        );
        const itemDirectory = path.join(
          workspace,
          `item-${item.position}-${item.run_item_id}`,
        );
        const images = await downloadImages(item, session, itemDirectory);
        const solved = await solveItem(item, images, itemDirectory, options.solver);
        const answer = validateAnswer(solved.answer, item.option_letters);
        const submission = await callTool(
          sessionFile,
          "benchmark_submit_answers",
          {
            submission_request_id: randomUUID(),
            answers: [
              {
                run_item_id: item.run_item_id,
                answer,
                solution_summary: solved.solution_summary,
                harness_elapsed_ms: solved.elapsed_ms,
                usage: solved.usage,
              },
            ],
          },
        );
        const results = Array.isArray(submission.results)
          ? (submission.results as JsonRecord[])
          : [];
        if (results[0]?.status !== "accepted") {
          throw new BenchmarkError(
            "validation",
            "submission_rejected",
            `Submission rejected for item ${item.position}: ${JSON.stringify(submission)}`,
          );
        }
        handled += 1;
      }
    }
    const finalRun = asRunState(await callTool(sessionFile, "benchmark_get_run"));
    if (shouldFinishAfterLimit(finalRun)) {
      const finished = await callTool(sessionFile, "benchmark_finish_run");
      return {
        run_id: session.run_id,
        run_number: session.run_number,
        status: String(finished.status ?? "scoring"),
        handled,
        progress: finalRun.progress,
        finished: true,
      };
    }
    return {
      run_id: session.run_id,
      run_number: session.run_number,
      status: finalRun.status,
      handled,
      progress: finalRun.progress,
      finished: finalRun.status === "completed",
    };
  } finally {
    await heartbeat.stop();
  }
}
