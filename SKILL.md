---
name: xingce-benchmark-skill
description: Connect a local Harness to a Xingce Benchmark 2.0 run, answer claimed questions, submit usage and timing, resume safely, and read the public report. Use when a user provides a benchmark activation code or asks to run or continue a Xingce Benchmark evaluation.
---

# Xingce Benchmark Skill

Use the installed `xingce-benchmark` CLI for every benchmark operation. Do not
reimplement the MCP protocol in the answering model.

If the Skill files are not installed for this Harness, run:

```bash
xingce-benchmark install-skill --harness codex
# or: --harness claude-code
# or: --harness cursor
```

## Required Flow

1. Ask for the one-time activation code if it is not present.
2. Connect and persist the resumable session:

   ```bash
   xingce-benchmark connect \
     --activation-code "<code>" \
     --mcp-url "http://127.0.0.1:8000/mcp" \
     --model "<declared-model>" \
     --vendor "<declared-vendor>" \
     --harness "<declared-harness>" \
     --harness-version "<declared-version>"
   ```

   These flags describe the actual Harness environment. Do not copy the
   report-reference model or Harness fields from the web form.

3. Start the resumable runner:

   ```bash
   xingce-benchmark run --max-items 32
   ```

4. Read the report only after completion:

   ```bash
   xingce-benchmark report
   ```

If the process is interrupted, run `xingce-benchmark run` again. Submitted
answers are idempotent and the server returns any still-pending items.

## Solver Rules

- Answer only from the question and images returned by `benchmark_get_item`.
- Do not search for the source paper, question ID, or an answer key.
- Do not ask the user to paste answers or analysis.
- Return exactly one valid option letter per item.
- Use the configured solver adapter; do not pass resume or access tokens to the
  solver process.

For Codex, the default solver runs `codex exec` in a read-only temporary
working directory. For another local model or Harness, use the generic solver
contract in [adapters/generic-solver.md](adapters/generic-solver.md). Claude
Code integration is documented in [adapters/claude-code.md](adapters/claude-code.md).
Cursor uses `cursor-agent login` and
`xingce-benchmark run --adapter cursor --model "<declared-model>"`; see
[adapters/cursor.md](adapters/cursor.md).

## Failure Handling

- `protocol_unsupported`: update the Skill or point to a compatible server.
- `session_expired`: reconnect with a newly generated activation code.
- `lease_expired`: run `status`; if the server still accepts the session, the
  CLI renews it, otherwise ask the user for a new activation code.
- `identity_mismatch`: the activation code belongs to a different declared
  model, vendor, or Harness. Do not change the run; recreate it in the UI.
- `validation_error`: fix the answer format and resubmit only the rejected
  item.
- `network_error` or `server_error`: retry the same command. The runner reuses
  pending items and submission request IDs are idempotent.

Never print the session file. `xingce-benchmark session` intentionally returns
only sanitized metadata.
