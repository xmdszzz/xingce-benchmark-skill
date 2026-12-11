import type { ErrorCategory } from "./types.js";

export class BenchmarkError extends Error {
  constructor(
    readonly category: ErrorCategory,
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "BenchmarkError";
  }
}

export function classifyHttpStatus(
  status: number,
  code: string,
  message: string,
): BenchmarkError {
  if (code === "protocol_mismatch" || code === "protocol_unsupported") {
    return new BenchmarkError("protocol", code, message);
  }
  if (code === "lease_expired" || /lease expired/i.test(message)) {
    return new BenchmarkError("lease", code, message);
  }
  if (status === 401 || status === 403) {
    return new BenchmarkError("auth", code, message);
  }
  if (status === 409) {
    return new BenchmarkError("conflict", code, message);
  }
  if (status === 400 || status === 422) {
    return new BenchmarkError("validation", code, message);
  }
  if (status >= 500) {
    return new BenchmarkError("server", code, message);
  }
  return new BenchmarkError("client", code, message);
}

export function classifyMcpError(error: unknown): BenchmarkError {
  if (error instanceof BenchmarkError) {
    return error;
  }
  const rawMessage = error instanceof Error ? error.message : String(error);
  const message = rawMessage.replace(
    /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
    "Bearer [REDACTED]",
  );
  if (/protocol_mismatch|protocol unsupported/i.test(message)) {
    return new BenchmarkError("protocol", "protocol_unsupported", message);
  }
  if (
    /invalid_access_token|invalid_resume_key|access token expired|not authenticated|401/i.test(
      message,
    )
  ) {
    return new BenchmarkError("auth", "session_expired", message);
  }
  if (/lease expired|lease_expired/i.test(message)) {
    return new BenchmarkError("lease", "lease_expired", message);
  }
  if (/invalid|required|validation|422/i.test(message)) {
    return new BenchmarkError("validation", "validation_error", message);
  }
  if (/conflict|409|already|mismatch/i.test(message)) {
    return new BenchmarkError("conflict", "conflict", message);
  }
  if (
    /fetch failed|network|ECONN|ENOTFOUND|EAI_AGAIN|timed out|timeout/i.test(
      message,
    )
  ) {
    return new BenchmarkError("network", "network_error", message);
  }
  if (/5\d\d|backend is unavailable|server/i.test(message)) {
    return new BenchmarkError("server", "server_error", message);
  }
  return new BenchmarkError("client", "client_error", message);
}

export function formatError(error: unknown): string {
  const classified = classifyMcpError(error);
  return `${classified.category}/${classified.code}: ${classified.message}`;
}
