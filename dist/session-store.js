import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import path from "node:path";
function stateDirectory(environment) {
    const currentPlatform = platform();
    if (currentPlatform === "win32") {
        return path.join(environment.APPDATA ?? path.join(homedir(), "AppData", "Roaming"), "xingce-benchmark");
    }
    if (currentPlatform === "darwin") {
        return path.join(homedir(), "Library", "Application Support", "xingce-benchmark");
    }
    return path.join(environment.XDG_STATE_HOME ?? path.join(homedir(), ".local", "state"), "xingce-benchmark");
}
export function defaultSessionPath(environment = process.env) {
    return (environment.XINGCE_BENCHMARK_SESSION_FILE ??
        path.join(stateDirectory(environment), "session.json"));
}
export async function loadSession(filePath = defaultSessionPath()) {
    const raw = await readFile(filePath, "utf8");
    return JSON.parse(raw);
}
export async function saveSession(session, filePath = defaultSessionPath()) {
    await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
    const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, `${JSON.stringify(session, null, 2)}\n`, {
        encoding: "utf8",
        mode: 0o600,
    });
    await rename(temporary, filePath);
    await chmod(filePath, 0o600).catch(() => undefined);
}
export async function deleteSession(filePath = defaultSessionPath()) {
    await rm(filePath, { force: true });
}
export function sessionSummary(session, filePath = defaultSessionPath()) {
    return {
        run_id: session.run_id,
        run_number: session.run_number,
        status: session.status,
        mcp_url: session.mcp_url,
        access_expires_at: session.access_expires_at,
        lease_expires_at: session.lease_expires_at,
        session_file: filePath,
        ...(session.harness ? { harness: session.harness } : {}),
        ...(session.declared_model
            ? { declared_model: session.declared_model }
            : {}),
        ...(session.solver_model ? { solver_model: session.solver_model } : {}),
    };
}
//# sourceMappingURL=session-store.js.map