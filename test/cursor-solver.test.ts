import { describe, expect, it } from "vitest";

import { parseCursorCliResult } from "../src/solver.js";

describe("Cursor solver output", () => {
  it("extracts answer and provider token usage from the JSON result event", () => {
    const result = parseCursorCliResult(
      JSON.stringify({
        type: "result",
        subtype: "success",
        is_error: false,
        result: JSON.stringify({
          answer: "A",
          solution_summary: "short reasoning",
        }),
        usage: {
          input_tokens: 120,
          output_tokens: 30,
          cache_read_tokens: 10,
          reasoning_tokens: 5,
        },
      }),
      1234,
    );

    expect(result.answer).toBe("A");
    expect(result.elapsed_ms).toBe(1234);
    expect(result.usage).toEqual({
      source: "provider_usage",
      input_tokens: 120,
      output_tokens: 30,
      cached_tokens: 10,
      reasoning_tokens: 5,
      total_tokens: 150,
    });
  });
});
