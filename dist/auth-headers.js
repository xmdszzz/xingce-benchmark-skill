#!/usr/bin/env node
import { ensureSession } from "./client.js";
import { formatError } from "./errors.js";
import { defaultSessionPath } from "./session-store.js";
try {
    const session = await ensureSession(defaultSessionPath(), 0);
    const expiresAt = new Date(session.access_expires_at).getTime();
    if (!session.access_token || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        process.stdout.write("{}\n");
    }
    else {
        process.stdout.write(`${JSON.stringify({
            Authorization: `Bearer ${session.access_token}`,
        })}\n`);
    }
}
catch (error) {
    process.stderr.write(`Unable to produce benchmark MCP headers: ${formatError(error)}\n`);
    process.stdout.write("{}\n");
}
//# sourceMappingURL=auth-headers.js.map