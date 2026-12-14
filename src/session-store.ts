import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import path from "node:path";

import type { SessionRecord, SessionSummary } from "./types.js";

function stateDirectory(environment: NodeJS.ProcessEnv): string {
  const currentPlatform = platform();
  if (currentPlatform === "win32") {
    return path.join(
      environment.APPDATA ?? path.join(homedir(), "AppData", "Roaming"),
      "xingce-benchmark",
    );
  }
  if (currentPlatform === "darwin") {
    return path.join(
      homedir(),
      "Library",
      "Application Support",
      "xingce-benchmark",
    );
  }
  return path.join(
    environment.XDG_STATE_HOME ?? path.join(homedir(), ".local", "state"),
    "xingce-benchmark",
  );
}

export function defaultSessionPath(
  environment: NodeJS.ProcessEnv = process.env,
): string {
  return (
    environment.XINGCE_BENCHMARK_SESSION_FILE ??
    path.join(stateDirectory(environment), "session.json")
  );
}

export async function loadSession(filePath = defaultSessionPath()): Promise<SessionRecord> {
  const raw = await readFile(filePath, "utf8");
  return JSON.parse(raw) as SessionRecord;
}

export async function saveSession(
  session: SessionRecord,
  filePath = defaultSessionPath(),
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(session, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  await rename(temporary, filePath);
  await chmod(filePath, 0o600).catch(() => undefined);
}

export async function deleteSession(filePath = defaultSessionPath()): Promise<void> {
  await rm(filePath, { force: true });
}

export function sessionSummary(
  session: SessionRecord,
  filePath = defaultSessionPath(),
): SessionSummary {
  return {
    run_id: session.run_id,
    run_number: session.run_number,
    status: session.status,
    mcp_url: session.mcp_url,
    access_expires_at: session.access_expires_at,
    lease_expires_at: session.lease_expires_at,
    session_file: filePath,
    ...(session.harness ? { harness: session.harness } : {}),
    ...(session.declared_model
      ? { declared_model: session.declared_model }
      : {}),
    ...(session.solver_model ? { solver_model: session.solver_model } : {}),
  };
}
