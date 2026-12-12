import { cp } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type SupportedHarness = "codex" | "claude-code" | "cursor";

const SKILL_NAME = "xingce-benchmark-skill";
const SOURCE_ENTRIES = [
  "SKILL.md",
  "README.md",
  "LICENSE",
  "agents",
  "adapters",
];

export interface InstallSkillOptions {
  harness: SupportedHarness;
  destination?: string | undefined;
}

export interface InstalledSkill {
  harness: SupportedHarness;
  destination: string;
}

function defaultDestination(harness: SupportedHarness): string {
  if (harness === "codex") {
    return path.join(homedir(), ".codex", "skills", SKILL_NAME);
  }
  if (harness === "claude-code") {
    return path.join(homedir(), ".claude", "skills", SKILL_NAME);
  }
  return path.join(homedir(), ".cursor", "skills", SKILL_NAME);
}

export async function installSkill(
  options: InstallSkillOptions,
): Promise<InstalledSkill> {
  const destination = path.resolve(
    options.destination ?? defaultDestination(options.harness),
  );
  const packageRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
  );

  for (const entry of SOURCE_ENTRIES) {
    await cp(
      path.join(packageRoot, entry),
      path.join(destination, entry),
      { recursive: true, force: true },
    );
  }

  return {
    harness: options.harness,
    destination,
  };
}
