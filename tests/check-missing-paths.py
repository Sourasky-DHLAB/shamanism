"""Read only response headers for expected CloudFront filenames."""

from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

def check(key):
    url = 'https://d3ond2bpn3cm3y.cloudfront.net/shaman.mudang/' + key
    try:
        with urlopen(Request(url, method='HEAD'), timeout=12) as r:
            return str(r.status) + '/' + r.headers.get('Content-Length', '?')
    except HTTPError as e:
        return str(e.code)
    except URLError:
        return 'unreachable'

archive = json.loads(Path('docs/data/archive.json').read_text())
posts = next(c['posts'] for c in archive['collections'] if c['id']=='shaman.mudang')
keys = []
for post in posts:
    for item in post['media']:
        if item.get('localPath'):
            continue
        assert re.fullmatch('[a-zA-Z0-9_-]+',post['id'])
        extensions = ['mp4'] if item['type']=='Video' else ['jpg','webp','jpeg','png']
        for ext in extensions:
            keys.append(f"{post['id']}-{int(item['index']):02}.{ext}")
with ThreadPoolExecutor(5) as pool:
    results = dict(zip(keys,pool.map(check,keys)))
for key,status in results.items():
    print(key,status)
control = check('DAD0nmKuJDa-00.webp')
summary = f"Control {control}, Reel {results.get('C_6R5KgSEqO-00.mp4')}, accessible bytes {[(k,v.split('/')[-1]) for k,v in results.items() if v.startswith('200/')]}"
print(summary)
with open(os.environ['GITHUB_OUTPUT'],'a') as out:
    print('summary='+summary,file=out)
