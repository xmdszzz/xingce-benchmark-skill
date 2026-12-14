import { describe, expect, it } from "vitest";

import {
  availableHarnesses,
  claudeHelpListsModels,
  parseCodexModelCatalog,
  type CommandRunner,
} from "../src/harness-catalog.js";
import {
  renderPickerPage,
  selectionFromSubmission,
  serveModelPicker,
} from "../src/model-picker.js";
import type { CursorModelEntry } from "../src/run-guards.js";

const cursorModels: CursorModelEntry[] = [
  { id: "grok-4.7-high-fast", displayName: "Grok 4.7 High Fast" },
];

function runner(helpListsModels: boolean): CommandRunner {
  return async (command, args) => {
    if (command === "codex") {
      return {
        code: 0,
        stdout: JSON.stringify({
          models: [{ slug: "gpt-5", display_name: "GPT-5" }],
        }),
      };
    }
    if (command === "claude" && args[0] === "--help") {
      return {
        code: 0,
        stdout: helpListsModels ? "Commands:\n  models   List models\n" : "Commands:\n  auth\n",
      };
    }
    if (command === "claude") {
      return { code: 0, stdout: "sonnet - Claude Sonnet\n" };
    }
    return { code: 1, stdout: "" };
  };
}

describe("harness catalogs", () => {
  it("parses the Codex model catalog", () => {
    expect(
      parseCodexModelCatalog(
        JSON.stringify({ models: [{ slug: "gpt-5", display_name: "GPT-5" }] }),
      ),
    ).toEqual([{ id: "gpt-5", displayName: "GPT-5" }]);
  });

  it("lists only harnesses whose CLI returns a model catalog", async () => {
    expect(claudeHelpListsModels("  models   List models")).toBe(true);
    expect(claudeHelpListsModels("  --model <model>")).toBe(false);
    const listed = await availableHarnesses(runner(true), async () => cursorModels);
    expect(listed.map((entry) => entry.id)).toEqual([
      "cursor",
      "codex",
      "claude-code",
    ]);
    const withoutClaude = await availableHarnesses(
      runner(false),
      async () => cursorModels,
    );
    expect(withoutClaude.map((entry) => entry.id)).toEqual(["cursor", "codex"]);
  });
});

describe("model picker", () => {
  const harnesses = [
    {
      id: "cursor",
      label: "Cursor",
      adapter: "cursor" as const,
      models: cursorModels,
    },
    {
      id: "codex",
      label: "Codex",
      adapter: "codex" as const,
      models: [{ id: "gpt-5", displayName: "GPT-5" }],
    },
  ];

  it("renders both dropdowns and accepts only a listed model", () => {
    const page = renderPickerPage(harnesses, "codex", null);
    expect(page).toContain("Cursor");
    expect(page).toContain("GPT-5");
    expect(selectionFromSubmission(harnesses, "cursor", "missing")).toBeNull();
    expect(selectionFromSubmission(harnesses, "cursor", "grok-4.7-high-fast")).toEqual({
      harness: "cursor",
      declaredModel: "Grok 4.7 High Fast",
      solverModel: "grok-4.7-high-fast",
    });
  });

  it("keeps an invalid submission on the page and saves a valid one", async () => {
    let url = "";
    const pending = serveModelPicker(harnesses, (value) => {
      url = value;
    });
    await new Promise<void>((resolve) => {
      const timer = setInterval(() => {
        if (url) {
          clearInterval(timer);
          resolve();
        }
      }, 10);
    });
    const rejected = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "harness=cursor&model=not-a-model",
      redirect: "manual",
    });
    expect(rejected.status).toBe(303);
    const accepted = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "harness=codex&model=gpt-5",
    });
    expect(accepted.status).toBe(200);
    await expect(pending).resolves.toEqual({
      harness: "codex",
      declaredModel: "GPT-5",
      solverModel: "gpt-5",
    });
  });
});
