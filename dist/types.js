import { createRequire } from "node:module";
export const PROTOCOL_VERSION = "xingce-benchmark/2";
const require = createRequire(import.meta.url);
const packageMetadata = require("../package.json");
if (typeof packageMetadata.version !== "string" ||
    packageMetadata.version.trim() === "") {
    throw new Error("Skill package version is missing");
}
export const SKILL_VERSION = packageMetadata.version;
export const ZERO_USAGE = {
    source: "unavailable",
    input_tokens: 0,
    output_tokens: 0,
    cached_tokens: 0,
    reasoning_tokens: 0,
    total_tokens: 0,
};
//# sourceMappingURL=types.js.map