import { randomUUID } from "node:crypto";

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

import {
  normalizeMcpUrl,
  preflight,
} from "./contract.js";
import {
  BenchmarkError,
  classifyHttpStatus,
  classifyMcpError,
} from "./errors.js";
import {
  defaultSessionPath,
  loadSession,
  saveSession,
} from "./session-store.js";
import {
  PROTOCOL_VERSION,
  SKILL_VERSION,
  type JsonRecord,
  type SessionRecord,
} from "./types.js";

export interface ConnectOptions {
  activationCode: string;
  mcpUrl?: string | undefined;
  model: string;
  vendor: string;
  harness: string;
  harnessVersion: string;
  solverModel?: string | undefined;
  sessionFile?: string | undefined;
}

function endpointUrlFor(mcpUrl: string, endpoint: string): URL {
  const url = new URL(mcpUrl);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/${endpoint}`;
  url.search = "";
  url.hash = "";
  return url;
}

async function postJson<T>(
  url: URL,
  body: JsonRecord,
  bearer?: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new BenchmarkError(
      "network",
      "network_error",
      `Benchmark request failed: ${
        error instanceof Error ? error.message : String(error)
      }`,
      { cause: error },
    );
  }
  const payload = (await response.json().catch(() => ({}))) as JsonRecord;
  if (!response.ok) {
    const nested = payload.error as JsonRecord | undefined;
    throw classifyHttpStatus(
      response.status,
      String(nested?.code ?? `http_${response.status}`),
      String(nested?.message ?? `Benchmark request failed with HTTP ${response.status}`),
    );
  }
  return payload as T;
}

function sessionFromResume(
  base: Pick<
    SessionRecord,
    | "mcp_url"
    | "run_id"
    | "run_number"
    | "resume_key"
    | "heartbeat_interval_seconds"
    | "max_claim_batch_size"
    | "created_at"
  > &
    Partial<Pick<SessionRecord, "harness" | "declared_model" | "solver_model">>,
  resumed: JsonRecord,
): SessionRecord {
  return {
    ...base,
    protocol_version: PROTOCOL_VERSION,
    access_token: String(resumed.access_token ?? ""),
    access_expires_at: String(resumed.access_expires_at ?? ""),
    lease_expires_at: String(resumed.lease_expires_at ?? ""),
    status: String(resumed.status ?? ""),
  };
}

export async function connectSession(
  options: ConnectOptions,
): Promise<SessionRecord> {
  const mcpUrl = normalizeMcpUrl(options.mcpUrl ?? "http://127.0.0.1:8000/mcp");
  await preflight(mcpUrl);
  const bootstrap = await postJson<JsonRecord>(
    endpointUrlFor(mcpUrl, "bootstrap"),
    {
      activation_code: options.activationCode,
      connection_request_id: randomUUID(),
      model_name: options.model,
      model_vendor: options.vendor,
      harness_name: options.harness,
      harness_version: options.harnessVersion,
      skill_version: SKILL_VERSION,
      protocol_version: PROTOCOL_VERSION,
      execution_config: {
        transport: "mcp",
        skill: "xingce-benchmark-skill",
      },
    },
  );
  const resumeKey = String(bootstrap.resume_key ?? "");
  if (!resumeKey) {
    throw new BenchmarkError(
      "protocol",
      "invalid_bootstrap_response",
      "Bootstrap response did not include a resume key",
    );
  }
  const resumed = await postJson<JsonRecord>(
    endpointUrlFor(mcpUrl, "resume"),
    {},
    resumeKey,
  );
  const session = sessionFromResume(
    {
      mcp_url: mcpUrl,
      run_id: String(bootstrap.run_id ?? ""),
      run_number: String(bootstrap.run_number ?? ""),
      resume_key: resumeKey,
      heartbeat_interval_seconds: Number(
        resumed.heartbeat_interval_seconds ?? 30,
      ),
      max_claim_batch_size: Number(bootstrap.max_claim_batch_size ?? 10),
      created_at: new Date().toISOString(),
      harness: options.harness,
      declared_model: options.model,
      ...(options.solverModel ? { solver_model: options.solverModel } : {}),
    },
    resumed,
  );
  await saveSession(session, options.sessionFile);
  return session;
}

export async function resumeSession(
  session: SessionRecord,
  sessionFile = defaultSessionPath(),
): Promise<SessionRecord> {
  const resumed = await postJson<JsonRecord>(
    endpointUrlFor(session.mcp_url, "resume"),
    {},
    session.resume_key,
  );
  const next = sessionFromResume(session, resumed);
  await saveSession(next, sessionFile);
  return next;
}

function accessTokenUsable(session: SessionRecord, marginMs: number): boolean {
  const expiresAt = new Date(session.access_expires_at).getTime();
  return (
    Boolean(session.access_token) &&
    Number.isFinite(expiresAt) &&
    expiresAt > Date.now() + marginMs
  );
}

export async function ensureSession(
  sessionFile = defaultSessionPath(),
  marginMs = 30_000,
): Promise<SessionRecord> {
  const session = await loadSession(sessionFile);
  return accessTokenUsable(session, marginMs)
    ? session
    : resumeSession(session, sessionFile);
}

export async function callTool(
  sessionFile: string,
  name: string,
  args: JsonRecord = {},
): Promise<JsonRecord> {
  let session = await ensureSession(sessionFile);
  try {
    return await callToolWithSession(session, name, args);
  } catch (error) {
    const classified = classifyMcpError(error);
    if (classified.category !== "auth" && classified.category !== "lease") {
      throw classified;
    }
    session = await resumeSession(session, sessionFile);
    return callToolWithSession(session, name, args);
  }
}

async function callToolWithSession(
  session: SessionRecord,
  name: string,
  args: JsonRecord,
): Promise<JsonRecord> {
  const client = new Client({
    name: "xingce-benchmark-skill",
    version: SKILL_VERSION,
  });
  const transport = new StreamableHTTPClientTransport(new URL(session.mcp_url), {
    authProvider: {
      token: async () => session.access_token,
    },
  });
  try {
    await client.connect(transport);
    const response = await client.callTool({ name, arguments: args });
    if (response.isError) {
      const message = JSON.stringify(response.content);
      throw classifyMcpError(new Error(message));
    }
    const structured = response.structuredContent as JsonRecord | undefined;
    if (structured) {
      return structured;
    }
    const text = response.content.find((entry) => entry.type === "text");
    return text && "text" in text
      ? (JSON.parse(text.text) as JsonRecord)
      : { ok: true };
  } catch (error) {
    throw classifyMcpError(error);
  } finally {
    await client.close().catch(() => undefined);
  }
}
