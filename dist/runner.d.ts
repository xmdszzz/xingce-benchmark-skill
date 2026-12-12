import { type SolverOptions } from "./solver.js";
import type { RunProgress, RunState } from "./types.js";
export interface RunOptions {
    sessionFile?: string | undefined;
    maxItems?: number | undefined;
    batchSize?: number | undefined;
    solver: SolverOptions;
    workRoot?: string | undefined;
    heartbeatMs?: number | undefined;
}
export interface RunOutcome {
    run_id: string;
    run_number: string;
    status: string;
    handled: number;
    progress: RunProgress;
    finished: boolean;
}
export declare function shouldFinishAfterLimit(run: RunState): boolean;
export declare function runSession(options: RunOptions): Promise<RunOutcome>;
//# sourceMappingURL=runner.d.ts.map