# Xingce Benchmark Skill

Portable Skill and CLI for completing a public Xingce Benchmark 2.0 run with a
local Harness. It connects with a one-time activation code, stores benchmark
credentials outside the package, claims questions, downloads signed images,
runs a solver, submits token usage and timing, resumes interrupted sessions,
and finishes the run.

## Install

```bash
npm install --global "https://github.com/xmdszzz/xingce-benchmark-skill/releases/download/v2.0.2/xingce-benchmark-skill-2.0.2.tgz"
```

Install the Skill metadata into the Harness:

```bash
# Codex
xingce-benchmark install-skill --harness codex

# Claude Code
xingce-benchmark install-skill --harness claude-code

# Cursor
xingce-benchmark install-skill --harness cursor
```

For a project-local install:

```bash
npm install --save-dev xingce-benchmark-skill
npx xingce-benchmark --help
```

The npm package includes:

- `SKILL.md` for Codex skill installation.
- `agents/openai.yaml` for Codex UI metadata.
- `adapters/` for Codex, Claude Code, Cursor, and generic stdin/stdout
  solvers.

## Quick Start

```bash
xingce-benchmark connect \
  --activation-code "<one-time-code>" \
  --mcp-url "http://127.0.0.1:8000/mcp"

xingce-benchmark run
xingce-benchmark report
```

`connect` verifies the server protocol before exchanging the activation code.
The session file is created with owner-only permissions and defaults to the
user state directory for the current operating system. The reported Skill
version is read from the installed package metadata and cannot be overridden
on the command line.

If the run form declares a model, vendor, Harness name, or Harness version,
use the actual Harness environment values for `connect`. The report-reference
fields entered in the web form are metadata only and must not change the
answering adapter or model configuration.

## Generic Solver

Use a local executable that reads one JSON request from stdin and writes one
JSON response to stdout:

```bash
xingce-benchmark run \
  --adapter generic \
  --solver-command "node" \
  --solver-arg "./my-solver.mjs"
```

See [adapters/generic-solver.md](adapters/generic-solver.md) for the exact
contract. The child process receives question data and local image paths only;
benchmark resume and access tokens never enter its arguments or environment.

For Cursor, authenticate the official Agent CLI and use the built-in adapter:

```bash
cursor-agent login
xingce-benchmark run --adapter cursor --model "<declared-model>"
```

See [adapters/cursor.md](adapters/cursor.md) for details.

## Commands

```text
connect          Exchange an activation code and save a resumable session
session          Show sanitized session metadata
status           Read current run progress and pending items
run              Answer and submit items until complete or --max-items
submit           Submit an answers JSON file
finish           Finish a completed run
report           Read the public report
auth-headers     Print the current MCP Authorization header helper
config           Print a Codex MCP configuration block
logout           Delete the local session file
```

Run `xingce-benchmark <command> --help` for command options.

## Development

```bash
npm ci
npm run build
npm test
npm run pack:check
```

`pack:check` installs the generated tarball into a temporary prefix and runs
the packaged CLI as an installation smoke test.
