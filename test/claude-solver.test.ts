import { describe, expect, it } from "vitest";

import { parseClaudeCliResult } from "../src/solver.js";

describe("Claude solver output", () => {
  it("extracts answer and Anthropic token usage from the JSON result event", () => {
    const result = parseClaudeCliResult(
      JSON.stringify({
        type: "result",
        subtype: "success",
        is_error: false,
        result: JSON.stringify({
          answer: "B",
          solution_summary: "short reasoning",
        }),
        usage: {
          input_tokens: 80,
          output_tokens: 20,
          cache_read_input_tokens: 15,
          cache_creation_input_tokens: 5,
        },
      }),
      987,
    );

    expect(result.answer).toBe("B");
    expect(result.elapsed_ms).toBe(987);
    expect(result.usage).toEqual({
      source: "provider_usage",
      input_tokens: 100,
      output_tokens: 20,
      cached_tokens: 15,
      reasoning_tokens: 0,
      total_tokens: 120,
    });
  });
});
