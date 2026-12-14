import { createServer, type Server } from "node:http";
import { spawn } from "node:child_process";

import type { HarnessChoice } from "./harness-catalog.js";

export interface ModelSelection {
  harness: string;
  declaredModel: string;
  solverModel: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function selectionFromSubmission(
  harnesses: HarnessChoice[],
  harnessId: string,
  modelId: string,
): ModelSelection | null {
  const harness = harnesses.find((entry) => entry.id === harnessId);
  const model = harness?.models.find((entry) => entry.id === modelId);
  if (!harness || !model) {
    return null;
  }
  return {
    harness: harness.id,
    declaredModel: model.displayName,
    solverModel: model.id,
  };
}

export function renderPickerPage(
  harnesses: HarnessChoice[],
  selectedHarness: string,
  error: string | null,
): string {
  const current =
    harnesses.find((entry) => entry.id === selectedHarness) ?? harnesses[0];
  const harnessOptions = harnesses
    .map(
      (entry) =>
        `<option value="${escapeHtml(entry.id)}"${
          entry.id === current?.id ? " selected" : ""
        }>${escapeHtml(entry.label)}</option>`,
    )
    .join("");
  const modelOptions = (current?.models ?? [])
    .map(
      (entry) =>
        `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.displayName)} (${escapeHtml(entry.id)})</option>`,
    )
    .join("");
  const message = error ? `<p class="error">${escapeHtml(error)}</p>` : "";
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>选择 Harness 和模型</title>
  <style>
    body { font-family: sans-serif; margin: 2rem auto; max-width: 32rem; }
    label { display: block; margin-top: 1rem; }
    select, button { width: 100%; margin-top: 0.25rem; font: inherit; }
    .error { color: #9b1c1c; }
  </style>
</head>
<body>
  <h1>选择 Harness 和模型</h1>
  ${message}
  <form method="post" action="/">
    <label for="harness">Harness
      <select id="harness" name="harness" onchange="location.search='?harness='+encodeURIComponent(this.value)">
        ${harnessOptions}
      </select>
    </label>
    <label for="model">模型
      <select id="model" name="model">${modelOptions}</select>
    </label>
    <button type="submit">使用这个模型</button>
  </form>
</body>
</html>`;
}

function openBrowser(url: string): void {
  if (process.platform === "win32") {
    spawn("cmd", ["/c", "start", "", url], { windowsHide: true, detached: true, stdio: "ignore" }).unref();
    return;
  }
  const command = process.platform === "darwin" ? "open" : "xdg-open";
  spawn(command, [url], { detached: true, stdio: "ignore" }).unref();
}

function readBody(request: import("node:http").IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

export async function serveModelPicker(
  harnesses: HarnessChoice[],
  open: (url: string) => void = openBrowser,
): Promise<ModelSelection> {
  if (harnesses.length === 0) {
    throw new Error("No harness with a local model list is available.");
  }
  return new Promise((resolve, reject) => {
    const server: Server = createServer((request, response) => {
      void handle(request, response, server, harnesses, resolve);
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Picker did not bind a local port."));
        return;
      }
      const url = `http://127.0.0.1:${address.port}/`;
      process.stderr.write(`Open ${url} to choose a harness and model.\n`);
      open(url);
    });
  });
}

async function handle(
  request: import("node:http").IncomingMessage,
  response: import("node:http").ServerResponse,
  server: Server,
  harnesses: HarnessChoice[],
  resolve: (selection: ModelSelection) => void,
): Promise<void> {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (request.method === "POST") {
    const body = new URLSearchParams(await readBody(request));
    const selection = selectionFromSubmission(
      harnesses,
      body.get("harness") ?? "",
      body.get("model") ?? "",
    );
    if (!selection) {
      response.writeHead(303, { Location: `/?harness=${encodeURIComponent(body.get("harness") ?? "")}&error=1` });
      response.end();
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end("<p>已保存，可以回到终端。</p>");
    server.close();
    resolve(selection);
    return;
  }
  const selected = url.searchParams.get("harness") ?? harnesses[0]?.id ?? "";
  const error = url.searchParams.get("error")
    ? "请从当前 Harness 的模型列表中选择。"
    : null;
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(renderPickerPage(harnesses, selected, error));
}
