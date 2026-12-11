import { afterEach, describe, expect, it, vi } from "vitest";

import {
  healthUrlFor,
  normalizeMcpUrl,
  preflight,
} from "../src/contract.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("benchmark protocol contract", () => {
  it("normalizes the MCP endpoint and derives its health URL", () => {
    const mcpUrl = normalizeMcpUrl("http://127.0.0.1:8000/mcp/");
    expect(mcpUrl).toBe("http://127.0.0.1:8000/mcp");
    expect(healthUrlFor(mcpUrl).toString()).toBe(
      "http://127.0.0.1:8000/mcp/healthz",
    );
  });

  it("accepts only the declared 2.0 protocol", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: "ok",
            transport: "streamable-http",
            protocol_version: "xingce-benchmark/2",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(preflight("http://127.0.0.1:8000/mcp")).resolves.toMatchObject({
      protocol_version: "xingce-benchmark/2",
    });
  });

  it("fails before activation exchange when the server protocol differs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: "ok",
            transport: "streamable-http",
            protocol_version: "xingce-benchmark/3",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(preflight("http://127.0.0.1:8000/mcp")).rejects.toMatchObject({
      category: "protocol",
      code: "protocol_unsupported",
    });
  });
});
