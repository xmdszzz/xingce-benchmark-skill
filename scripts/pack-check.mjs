import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const directory = await mkdtemp(path.join(tmpdir(), "xingce-skill-pack-"));
const npmCli = process.env.npm_execpath;
const packageMetadata = JSON.parse(
  await readFile(path.join(root, "package.json"), "utf8"),
);
if (!npmCli) {
  throw new Error("npm_execpath is unavailable; run this check through npm");
}

function npm(args, options) {
  return execFileSync(process.execPath, [npmCli, ...args], options);
}

try {
  const packed = JSON.parse(
    npm(
      ["pack", "--json", "--pack-destination", directory],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    ),
  );
  const files = new Set(packed[0].files.map((entry) => entry.path));
  for (const forbidden of [
    ".runtime/session.json",
    "session.json",
    ".env",
    ".env.local",
  ]) {
    if (files.has(forbidden)) {
      throw new Error(`packed credential file: ${forbidden}`);
    }
  }
  if (!files.has("SKILL.md") || !files.has("dist/cli.js")) {
    throw new Error("package is missing the Skill or CLI entrypoint");
  }

  const packageDirectory = path.join(directory, "installed");
  npm(
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--prefix",
      packageDirectory,
      path.join(directory, packed[0].filename),
    ],
    { cwd: root, stdio: ["ignore", "pipe", "pipe"] },
  );
  const cli = path.join(
    packageDirectory,
    "node_modules",
    "xingce-benchmark-skill",
    "dist",
    "cli.js",
  );
  const version = execFileSync(process.execPath, [cli, "--version"], {
    encoding: "utf8",
  }).trim();
  if (version !== packageMetadata.version) {
    throw new Error(`unexpected packaged CLI version: ${version}`);
  }
  const installedSkillDirectory = path.join(directory, "installed-skill");
  execFileSync(
    process.execPath,
    [
      cli,
      "install-skill",
      "--harness",
      "codex",
      "--dest",
      installedSkillDirectory,
    ],
    { encoding: "utf8" },
  );
  const skill = await readFile(
    path.join(installedSkillDirectory, "SKILL.md"),
    "utf8",
  );
  if (!skill.includes("xingce-benchmark-skill")) {
    throw new Error("installed Skill metadata is incomplete");
  }
  console.log("package tarball install smoke passed");
} finally {
  await rm(directory, { recursive: true, force: true });
}
