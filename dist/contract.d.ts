export interface HealthResponse {
    status: string;
    transport: string;
    protocol_version: string;
}
export declare function normalizeMcpUrl(value: string): string;
export declare function healthUrlFor(mcpUrl: string): URL;
export declare function preflight(mcpUrl: string, signal?: AbortSignal): Promise<HealthResponse>;
//# sourceMappingURL=contract.d.ts.map