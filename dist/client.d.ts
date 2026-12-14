import { type JsonRecord, type SessionRecord } from "./types.js";
export interface ConnectOptions {
    activationCode: string;
    mcpUrl?: string | undefined;
    model: string;
    vendor: string;
    harness: string;
    harnessVersion: string;
    solverModel?: string | undefined;
    sessionFile?: string | undefined;
}
export declare function connectSession(options: ConnectOptions): Promise<SessionRecord>;
export declare function resumeSession(session: SessionRecord, sessionFile?: string): Promise<SessionRecord>;
export declare function ensureSession(sessionFile?: string, marginMs?: number): Promise<SessionRecord>;
export declare function callTool(sessionFile: string, name: string, args?: JsonRecord): Promise<JsonRecord>;
//# sourceMappingURL=client.d.ts.map