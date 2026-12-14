import { type CursorModelEntry, type RunAdapter } from "./run-guards.js";
export interface HarnessChoice {
    id: string;
    label: string;
    adapter: RunAdapter;
    models: CursorModelEntry[];
}
export interface CommandResult {
    stdout: string;
    code: number;
}
export type CommandRunner = (command: string, args: string[]) => Promise<CommandResult>;
export declare function parseCodexModelCatalog(stdout: string): CursorModelEntry[];
export declare function claudeHelpListsModels(helpText: string): boolean;
export declare function defaultCommandRunner(command: string, args: string[]): Promise<CommandResult>;
export declare function availableHarnesses(run?: CommandRunner, loadCursor?: () => Promise<CursorModelEntry[]>): Promise<HarnessChoice[]>;
export declare function loadHarnessModels(id: string, run?: CommandRunner, loadCursor?: () => Promise<CursorModelEntry[]>): Promise<CursorModelEntry[] | null>;
//# sourceMappingURL=harness-catalog.d.ts.map