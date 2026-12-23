import json
from pathlib import Path
rows=json.loads(Path(__file__).with_name('controlled.json').read_text(encoding='utf8'))
dest=Path('evidence/corpus')
dest.mkdir(parents=True)
for i,row in enumerate(rows,1):
    (dest/f'{i:03}.txt').write_bytes(row.encode('utf8'))
