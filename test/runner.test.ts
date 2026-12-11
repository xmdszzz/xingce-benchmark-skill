import { describe, expect, it } from "vitest";

import { shouldFinishAfterLimit } from "../src/runner.js";
import type { RunState } from "../src/types.js";

function run(overrides: Partial<RunState> = {}): RunState {
  return {
    run_id: "run",
    status: "running",
    run_deadline_at: null,
    lease_expires_at: new Date(Date.now() + 60_000).toISOString(),
    progress: {
      total: 32,
      claimed: 32,
      submitted: 32,
      remaining: 0,
    },
    pending_items: [],
    ...overrides,
  };
}

describe("runner completion", () => {
  it("finishes when max-items reaches the full submitted count", () => {
    expect(shouldFinishAfterLimit(run())).toBe(true);
  });

  it("does not finish partial or terminal runs", () => {
    expect(
      shouldFinishAfterLimit(
        run({
          progress: { total: 32, claimed: 8, submitted: 8, remaining: 24 },
        }),
      ),
    ).toBe(false);
    expect(shouldFinishAfterLimit(run({ status: "completed" }))).toBe(false);
  });
});
