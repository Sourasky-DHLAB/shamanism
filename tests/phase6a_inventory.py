"""Check current and historical datasets for Phase 6A post records and references."""
import json
import os
from pathlib import Path

targets = {'DE_kaFBzMKA','DQpn9VvEqR2','C1F7UmhueSI','CuP4jSGuf_S','B0ub6M6lLqZ'}
hits = set()
files = sorted([*Path('docs/data').glob('*.json'),*Path().glob('sd_*.json'),*Path('recovery').glob('*.json')])
for path in files:
    data = path.read_bytes()
    for target in targets:
        if target.encode() in data:
            print(path, target)
            hits.add(target)
print(f'Checked {len(files)} sources')
if 'GITHUB_OUTPUT' in os.environ:
    with open(os.environ['GITHUB_OUTPUT'],'a') as out:
        print('inventory='+str(len(files))+' files, matches '+(', '.join(sorted(hits)) or 'none'),file=out)
