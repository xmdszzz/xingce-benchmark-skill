import type { SessionRecord, SessionSummary } from "./types.js";
export declare function defaultSessionPath(environment?: NodeJS.ProcessEnv): string;
export declare function loadSession(filePath?: string): Promise<SessionRecord>;
export declare function saveSession(session: SessionRecord, filePath?: string): Promise<void>;
export declare function deleteSession(filePath?: string): Promise<void>;
export declare function sessionSummary(session: SessionRecord, filePath?: string): SessionSummary;
//# sourceMappingURL=session-store.d.ts.map