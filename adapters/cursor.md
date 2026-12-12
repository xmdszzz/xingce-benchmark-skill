# Cursor Adapter

Install the Skill files and authenticate the Cursor Agent CLI:

```bash
xingce-benchmark install-skill --harness cursor
cursor-agent login
```

Run with the same model declared in the web console:

```bash
xingce-benchmark run --adapter cursor --model "<declared-model>"
```

The adapter invokes `cursor-agent -p --mode ask` in an item workspace and
passes only the benchmark question file and downloaded image paths. Cursor
must return the requested answer JSON without reading the session file.
