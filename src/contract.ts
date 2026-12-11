import { BenchmarkError, classifyHttpStatus } from "./errors.js";
import { PROTOCOL_VERSION, type JsonRecord } from "./types.js";

export interface HealthResponse {
  status: string;
  transport: string;
  protocol_version: string;
}

export function normalizeMcpUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BenchmarkError(
      "validation",
      "invalid_mcp_url",
      "MCP URL must use http or https",
    );
  }
  url.pathname = url.pathname.replace(/\/+$/, "");
  if (!url.pathname.endsWith("/mcp")) {
    throw new BenchmarkError(
      "validation",
      "invalid_mcp_url",
      "MCP URL path must end with /mcp",
    );
  }
  url.hash = "";
  return url.toString();
}

export function healthUrlFor(mcpUrl: string): URL {
  const url = new URL(mcpUrl);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/healthz`;
  url.search = "";
  url.hash = "";
  return url;
}

async function readJson(response: Response): Promise<JsonRecord> {
  return (await response.json().catch(() => ({}))) as JsonRecord;
}

export async function preflight(
  mcpUrl: string,
  signal?: AbortSignal,
): Promise<HealthResponse> {
  let response: Response;
  try {
    response = await fetch(healthUrlFor(mcpUrl), {
      headers: { Accept: "application/json" },
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new BenchmarkError(
      "network",
      "preflight_failed",
      `Unable to reach benchmark MCP health endpoint: ${
        error instanceof Error ? error.message : String(error)
      }`,
      { cause: error },
    );
  }
  const payload = await readJson(response);
  if (!response.ok) {
    const nested = payload.error as JsonRecord | undefined;
    throw classifyHttpStatus(
      response.status,
      String(nested?.code ?? `http_${response.status}`),
      String(nested?.message ?? `Health check failed with HTTP ${response.status}`),
    );
  }
  const health = payload as unknown as HealthResponse;
  if (health.status !== "ok") {
    throw new BenchmarkError(
      "server",
      "unhealthy",
      "Benchmark MCP health check did not report ok",
    );
  }
  if (!health.protocol_version) {
    throw new BenchmarkError(
      "protocol",
      "protocol_unsupported",
      "Benchmark MCP did not declare a protocol version",
    );
  }
  if (health.protocol_version !== PROTOCOL_VERSION) {
    throw new BenchmarkError(
      "protocol",
      "protocol_unsupported",
      `Skill requires ${PROTOCOL_VERSION}, server reports ${health.protocol_version}`,
    );
  }
  return health;
}
