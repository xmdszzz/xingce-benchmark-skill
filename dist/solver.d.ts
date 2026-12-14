import { type ChildProcess } from "node:child_process";
import { type CursorModelEntry } from "./run-guards.js";
import { type DownloadedImage, type QuestionItem, type SolverResult } from "./types.js";
export interface SolverOptions {
    adapter: "codex" | "cursor" | "claude" | "generic";
    model?: string | undefined;
    solverCommand?: string | undefined;
    solverArgs?: string[] | undefined;
    solverCwd?: string | undefined;
    timeoutMs: number;
    codexBin?: string | undefined;
}
export declare function sanitizedChildEnvironment(environment?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
export declare function parseCursorCliResult(raw: string, elapsedMs: number): SolverResult;
export declare function parseClaudeCliResult(raw: string, elapsedMs: number): SolverResult;
export declare function killSolverProcess(child: ChildProcess): void;
export declare function listCursorModelCatalog(): Promise<CursorModelEntry[]>;
export declare function solveItem(item: QuestionItem, images: DownloadedImage[], workspace: string, options: SolverOptions): Promise<SolverResult>;
//# sourceMappingURL=solver.d.ts.map