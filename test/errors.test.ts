import { describe, expect, it } from "vitest";

import { classifyHttpStatus, classifyMcpError } from "../src/errors.js";

describe("benchmark error classification", () => {
  it("distinguishes protocol, auth, lease, validation and server failures", () => {
    expect(
      classifyHttpStatus(409, "protocol_mismatch", "unsupported").category,
    ).toBe("protocol");
    expect(classifyHttpStatus(401, "invalid", "expired").category).toBe("auth");
    expect(
      classifyHttpStatus(401, "invalid", "harness lease expired").category,
    ).toBe("lease");
    expect(classifyHttpStatus(422, "invalid", "bad answer").category).toBe(
      "validation",
    );
    expect(classifyHttpStatus(503, "unavailable", "down").category).toBe(
      "server",
    );
  });

  it("classifies MCP tool text without exposing bearer credentials", () => {
    const error = classifyMcpError(
      new Error("invalid_access_token: harness lease expired for Bearer secret"),
    );
    expect(error.category).toBe("auth");
    expect(error.message).not.toContain("secret");
    expect(error.message).toContain("[REDACTED]");
    expect(error.code).toBe("session_expired");
  });
});
