import { describe, expect, it } from "vitest";

import {
  parseCursorModelCatalog,
  resolveRunAdapter,
  unknownCursorModelMessage,
  wantsHelp,
} from "../src/run-guards.js";

const catalogText = `
Available models

auto - Auto (default)
grok-4.7-high - Grok 4.7 High
grok-4.7-high-fast - Grok 4.7 High Fast
composer-2.5 - Composer 2.5

Tip: use --model <id> to switch.
`;

describe("run guards", () => {
  it("treats help flags after a command as help", () => {
    expect(wantsHelp([])).toBe(true);
    expect(wantsHelp(["help"])).toBe(true);
    expect(wantsHelp(["--help"])).toBe(true);
    expect(wantsHelp(["run", "--help"])).toBe(true);
    expect(wantsHelp(["connect", "-h"])).toBe(true);
    expect(wantsHelp(["--version"])).toBe(false);
    expect(wantsHelp(["run", "--adapter", "cursor"])).toBe(false);
  });

  it("refuses the codex default for a cursor session", () => {
    expect(resolveRunAdapter(undefined, undefined)).toBe("codex");
    expect(resolveRunAdapter(undefined, "codex")).toBe("codex");
    expect(resolveRunAdapter("codex", "cursor")).toBe("codex");
    expect(resolveRunAdapter("cursor", "cursor")).toBe("cursor");
    expect(resolveRunAdapter(undefined, "cursor")).toBe("cursor");
    expect(resolveRunAdapter(undefined, "claude-code")).toBe("claude");
    expect(() => resolveRunAdapter("gpt", "cursor")).toThrow(
      /--adapter must be/,
    );
  });

  it("rejects display names and lists Grok 4.7 ids", () => {
    const catalog = parseCursorModelCatalog(catalogText);
    expect(catalog.map((entry) => entry.id)).toEqual([
      "auto",
      "grok-4.7-high",
      "grok-4.7-high-fast",
      "composer-2.5",
    ]);
    expect(
      unknownCursorModelMessage("grok-4.7-high-fast", catalog),
    ).toBeUndefined();
    expect(unknownCursorModelMessage("Grok 4.7 Fast", catalog)).toContain(
      "grok-4.7-high-fast",
    );
  });
});
