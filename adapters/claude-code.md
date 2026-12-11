# Claude Code Adapter

Install the package and expose a generic solver wrapper that invokes Claude Code
in non-interactive mode. The wrapper reads the JSON request from stdin, writes
the prompt and image paths into a temporary directory, invokes `claude`, and
prints the response object required by
[generic-solver.md](generic-solver.md).

Use the wrapper only with a model account and Harness declaration that match
the run created in the web console. Do not switch models after claiming items.

Example runner command:

```bash
xingce-benchmark run \
  --adapter generic \
  --solver-command "node" \
  --solver-arg "./claude-code-solver.mjs"
```

The wrapper must use its own provider authentication. It must not read the
Xingce session file or inherit resume/access token environment variables.
