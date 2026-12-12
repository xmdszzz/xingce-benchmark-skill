import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { installSkill } from "../src/install-skill.js";

describe("Skill installation", () => {
  it("installs the Skill metadata for Codex", async () => {
    const destination = await mkdtemp(
      path.join(tmpdir(), "xingce-skill-install-"),
    );

    const installed = await installSkill({
      harness: "codex",
      destination,
    });

    expect(installed.destination).toBe(path.resolve(destination));
    expect(
      await readFile(path.join(destination, "SKILL.md"), "utf8"),
    ).toContain("xingce-benchmark-skill");
    expect(
      await readFile(path.join(destination, "agents", "openai.yaml"), "utf8"),
    ).toContain("Xingce Benchmark Harness");
  });

  it("accepts Cursor as a first-class Harness", async () => {
    const destination = await mkdtemp(
      path.join(tmpdir(), "xingce-skill-cursor-"),
    );

    const installed = await installSkill({
      harness: "cursor",
      destination,
    });

    expect(installed.harness).toBe("cursor");
    expect(
      await readFile(path.join(destination, "SKILL.md"), "utf8"),
    ).toContain("xingce-benchmark-skill");
  });
});
