import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ensureSession } from "../src/client.js";
import {
  loadSession,
  saveSession,
  sessionSummary,
} from "../src/session-store.js";
import type { SessionRecord } from "../src/types.js";

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    mcp_url: "http://127.0.0.1:8000/mcp",
    protocol_version: "xingce-benchmark/2",
    run_id: "run-id",
    run_number: "RUN-1",
    resume_key: "resume-secret",
    access_token: "access-secret",
    access_expires_at: new Date(Date.now() + 60_000).toISOString(),
    lease_expires_at: new Date(Date.now() + 60_000).toISOString(),
    heartbeat_interval_seconds: 30,
    max_claim_batch_size: 10,
    status: "running",
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("session storage", () => {
  it("persists owner-only session data and sanitizes summaries", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "xingce-session-"));
    const file = path.join(directory, "session.json");
    await saveSession(session(), file);

    const raw = await readFile(file, "utf8");
    expect(raw).toContain("resume-secret");
    expect((await loadSession(file)).run_number).toBe("RUN-1");
    const summary = JSON.stringify(sessionSummary(session(), file));
    expect(summary).not.toContain("resume-secret");
    expect(summary).not.toContain("access-secret");
  });

  it("resumes an expired access token from the stored resume key", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "xingce-session-"));
    const file = path.join(directory, "session.json");
    await saveSession(
      session({
        access_token: "expired",
        access_expires_at: new Date(Date.now() - 1_000).toISOString(),
      }),
      file,
    );
    const fetchMock = vi.fn(async (_url: URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer resume-secret",
      );
      return new Response(
        JSON.stringify({
          access_token: "fresh-access",
          access_expires_at: new Date(Date.now() + 120_000).toISOString(),
          lease_expires_at: new Date(Date.now() + 120_000).toISOString(),
          heartbeat_interval_seconds: 30,
          status: "running",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const resumed = await ensureSession(file, 30_000);
    expect(resumed.access_token).toBe("fresh-access");
    expect((await loadSession(file)).access_token).toBe("fresh-access");
  });
});
