import { readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { SKILL_VERSION } from "../src/types.js";

describe("skill package version", () => {
  it("uses package.json as the single version source", async () => {
    const packageMetadata = JSON.parse(
      await readFile(path.resolve(import.meta.dirname, "../package.json"), "utf8"),
    ) as { version?: unknown };

    expect(SKILL_VERSION).toBe(packageMetadata.version);
  });
});
