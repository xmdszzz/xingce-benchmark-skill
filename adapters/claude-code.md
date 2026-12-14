# Claude Code Adapter

Install the Skill files and run with the built-in Claude adapter:

```bash
xingce-benchmark install-skill --harness claude-code
```

Claude Code appears in the connect picker only when `claude --help` shows a
`models` command and that command prints a catalog. A display name chosen
there is the declared model, and the id is the solver model. `run` then uses
the claude adapter.

```bash
xingce-benchmark run --solver-timeout-ms 900000
```

The adapter invokes `claude -p --permission-mode plan` in the item workspace.
The model reads the benchmark question file and downloaded images there and
returns the requested answer JSON.

Use the adapter only with a model account and Harness declaration that match
the run created in the web console. Do not switch models after claiming items.
