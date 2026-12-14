import { createRequire } from "node:module";

export const PROTOCOL_VERSION = "xingce-benchmark/2" as const;

const require = createRequire(import.meta.url);
const packageMetadata = require("../package.json") as { version?: unknown };
if (
  typeof packageMetadata.version !== "string" ||
  packageMetadata.version.trim() === ""
) {
  throw new Error("Skill package version is missing");
}
export const SKILL_VERSION = packageMetadata.version;

export type JsonRecord = Record<string, unknown>;

export type ErrorCategory =
  | "auth"
  | "protocol"
  | "lease"
  | "validation"
  | "conflict"
  | "network"
  | "server"
  | "client";

export type UsageSource =
  | "provider_usage"
  | "harness_estimated"
  | "unavailable";

export interface Usage {
  source: UsageSource;
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  reasoning_tokens: number;
  total_tokens: number;
}

export interface SessionRecord {
  mcp_url: string;
  protocol_version: typeof PROTOCOL_VERSION;
  run_id: string;
  run_number: string;
  resume_key: string;
  access_token: string;
  access_expires_at: string;
  lease_expires_at: string;
  heartbeat_interval_seconds: number;
  max_claim_batch_size: number;
  status: string;
  created_at: string;
  harness?: string;
  declared_model?: string;
  solver_model?: string;
}

export interface SessionSummary {
  run_id: string;
  run_number: string;
  status: string;
  mcp_url: string;
  access_expires_at: string;
  lease_expires_at: string;
  session_file: string;
  harness?: string;
  declared_model?: string;
  solver_model?: string;
}

export interface PendingItem {
  run_item_id: string;
  position: number;
}

export interface RunProgress {
  total: number;
  claimed: number;
  submitted: number;
  remaining: number;
}

export interface RunState {
  run_id: string;
  status: string;
  run_deadline_at: string | null;
  lease_expires_at: string;
  progress: RunProgress;
  pending_items: PendingItem[];
}

export interface ClaimItem extends PendingItem {
  option_letters: string[];
}

export interface ClaimResult {
  claim_id: string;
  soft_limit_hit: boolean;
  items: ClaimItem[];
}

export interface QuestionAsset {
  asset_id: number;
  role: string;
  position: number;
  formula_token: string;
  sha256: string;
  mime_type: string;
  width: number | null;
  height: number | null;
  url: string;
}

export interface QuestionItem extends PendingItem {
  answer_mode: string;
  prompt_blocks: JsonRecord[];
  option_letters: string[];
  stem: string;
  material: string;
  assets: QuestionAsset[];
}

export interface SolverRequest {
  protocol_version: typeof PROTOCOL_VERSION;
  run_item_id: string;
  position: number;
  question: {
    prompt_blocks: JsonRecord[];
    option_letters: string[];
    stem: string;
    material: string;
  };
  images: Array<{
    path: string;
    mime_type: string;
  }>;
}

export interface SolverResult {
  answer: string;
  solution_summary: string;
  usage: Usage;
  elapsed_ms: number;
}

export interface DownloadedImage {
  path: string;
  mime_type: string;
}

export const ZERO_USAGE: Usage = {
  source: "unavailable",
  input_tokens: 0,
  output_tokens: 0,
  cached_tokens: 0,
  reasoning_tokens: 0,
  total_tokens: 0,
};
