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
export declare function solveItem(item: QuestionItem, images: DownloadedImage[], workspace: string, options: SolverOptions): Promise<SolverResult>;
//# sourceMappingURL=solver.d.ts.map