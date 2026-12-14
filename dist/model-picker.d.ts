import type { HarnessChoice } from "./harness-catalog.js";
export interface ModelSelection {
    harness: string;
    declaredModel: string;
    solverModel: string;
}
export declare function selectionFromSubmission(harnesses: HarnessChoice[], harnessId: string, modelId: string): ModelSelection | null;
export declare function renderPickerPage(harnesses: HarnessChoice[], selectedHarness: string, error: string | null): string;
export declare function serveModelPicker(harnesses: HarnessChoice[], open?: (url: string) => void): Promise<ModelSelection>;
//# sourceMappingURL=model-picker.d.ts.map