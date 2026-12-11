# Generic Solver Contract

The generic adapter starts the configured executable without a shell. It sends
one UTF-8 JSON object on stdin and expects one UTF-8 JSON object on stdout.

## Request

```json
{
  "protocol_version": "xingce-benchmark/2",
  "run_item_id": "123",
  "position": 1,
  "question": {
    "prompt_blocks": [],
    "option_letters": ["A", "B", "C", "D"],
    "stem": "",
    "material": null
  },
  "images": [
    {
      "path": "/absolute/cache/path/asset.png",
      "mime_type": "image/png"
    }
  ]
}
```

## Response

```json
{
  "answer": "A",
  "solution_summary": "Short reasoning used only for auditing.",
  "usage": {
    "source": "provider_usage",
    "input_tokens": 1200,
    "output_tokens": 180,
    "cached_tokens": 0,
    "reasoning_tokens": 40,
    "total_tokens": 1380
  }
}
```

`usage` is optional. If it is absent or marked `unavailable`, the platform
records zero tokens and the run remains in the public ranking but is excluded
from the token-efficiency view.

The child process receives a sanitized environment. It must not receive,
request, or print the benchmark resume key or access token.
