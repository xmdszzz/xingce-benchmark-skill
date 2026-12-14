# Cursor Adapter

Install the Skill files and authenticate the Cursor Agent CLI:

```bash
xingce-benchmark install-skill --harness cursor
cursor-agent login
```

When `connect` is missing `--harness` or `--model`, it opens a local page.
The Harness dropdown lists only tools that can print a local model catalog.
Cursor's models come from `cursor-agent models`. Choose once. The display name
is the declared model, and the id is the solver model.

To skip the page, pass both flags. `--solver-model` is the catalog id:

```bash
xingce-benchmark connect \
  --activation-code "<code>" \
  --mcp-url "http://127.0.0.1:8000/mcp" \
  --harness "cursor" \
  --model "Grok 4.7 High Fast" \
  --solver-model "grok-4.7-high-fast" \
  --vendor "cursor" \
  --harness-version "<declared-version>"

xingce-benchmark run --solver-timeout-ms 900000
```

`run` uses the saved solver model id. A display name is rejected before any
question is claimed. The declared name must match the run created in the web
console.

The adapter invokes `cursor-agent -p --mode ask` in an item workspace and
passes only the benchmark question file and downloaded image paths. The solver
is told to read those files and not run shell commands. Cursor must return the
requested answer JSON without reading the session file.
