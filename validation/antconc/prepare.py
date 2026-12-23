"""Materialize only the synthetic fixture in a fresh directory."""
import json
from pathlib import Path

cases = json.loads(Path(__file__).with_name('cases.json').read_text(encoding='utf-8'))
out = Path('evidence/corpus')
out.mkdir(parents=True, exist_ok=False)
for i, (name, text) in enumerate(cases['records'], 1):
    (out / f'{i:02}_{name}.txt').write_bytes(text.encode('utf-8'))
