export type RunAdapter = "codex" | "cursor" | "claude" | "generic";
export interface CursorModelEntry {
    id: string;
    displayName: string;
}
export declare function wantsHelp(args: string[]): boolean;
export declare function resolveRunAdapter(explicit: string | undefined, harness: string | undefined): RunAdapter;
export declare function parseCursorModelCatalog(stdout: string): CursorModelEntry[];
export declare function unknownModelMessage(model: string, catalog: CursorModelEntry[]): string | undefined;
export declare function unknownCursorModelMessage(model: string, catalog: CursorModelEntry[]): string | undefined;
//# sourceMappingURL=run-guards.d.ts.map