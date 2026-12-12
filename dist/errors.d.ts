import type { ErrorCategory } from "./types.js";
export declare class BenchmarkError extends Error {
    readonly category: ErrorCategory;
    readonly code: string;
    constructor(category: ErrorCategory, code: string, message: string, options?: ErrorOptions);
}
export declare function classifyHttpStatus(status: number, code: string, message: string): BenchmarkError;
export declare function classifyMcpError(error: unknown): BenchmarkError;
export declare function formatError(error: unknown): string;
//# sourceMappingURL=errors.d.ts.map