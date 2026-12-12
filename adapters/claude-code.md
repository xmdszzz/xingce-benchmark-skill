# Claude Code Adapter

Install the Skill files and run with the built-in Claude adapter:

```bash
xingce-benchmark install-skill --harness claude-code
xingce-benchmark run --adapter claude --model "<declared-model>"
```

The adapter invokes `claude -p --permission-mode plan` in the item workspace.
The model reads the benchmark question file and downloaded images there and
returns the requested answer JSON.

Use the adapter only with a model account and Harness declaration that match
the run created in the web console. Do not switch models after claiming items.
