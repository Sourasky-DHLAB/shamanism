"""AWS CloudShell upload. Keep downloads.json private. No embedded credentials or URLs."""
import base64, hashlib, json, os, subprocess, time, re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.parse import urlsplit

BUCKET = 'shamanism-media-054037119136-us-east-1-an'
OWNER = '054037119136'
PREFIX = 'phase-6a-v1/'
CDN = 'https://d3ond2bpn3cm3y.cloudfront.net/'
WORK = Path.home() / 'phase-6a-v1'
TYPES = {'jpg':'image/jpeg','webp':'image/webp','mp4':'video/mp4','png':'image/png'}
def validate(data, ext):
    if ext == 'png' and data.startswith(b'\x89PNG\r\n\x1a\n') and data.endswith(b'IEND\xaeB`\x82'):
        return
    if ext == 'jpg' and data.startswith(b'\xff\xd8\xff') and data.endswith(b'\xff\xd9') and b'\xff\xda' in data:
        return
    if ext == 'webp' and data[:4] == b'RIFF' and data[8:12] == b'WEBP' and int.from_bytes(data[4:8],'little')+8 == len(data):
        return
    if ext == 'mp4':
        pos, boxes = 0, set()
        while pos+8 <= len(data):
            size = int.from_bytes(data[pos:pos+4], 'big')
            kind = data[pos+4:pos+8]
            if size == 1:
                size = int.from_bytes(data[pos+8:pos+16], 'big')
            if size < 8 or (kind == b'mdat' and size == 8) or pos+size > len(data):
                break
            boxes.add(kind)
            pos += size
        if pos == len(data) and {b'ftyp',b'moov',b'mdat'} <= boxes and b'vide' in data:
            return
    raise ValueError('Incomplete or unexpected '+ext+' file')

def aws(*args):
    result = subprocess.run(['aws','--region','us-east-1','--no-cli-pager',*args],
                            capture_output=True, text=True)
    if result.returncode:
        if 'PreconditionFailed' in result.stderr:
            return
        raise RuntimeError(result.stderr.strip()[:240])
    return result.stdout

def get(url):
    host = urlsplit(url).hostname
    if not url.startswith('https://') or not (url.startswith(CDN) or host.endswith(('.cdninstagram.com','.fbcdn.net'))):
        raise ValueError('Unexpected source')
    with urlopen(Request(url, headers={'User-Agent':'Mozilla/5.0','Accept-Encoding':'identity'}),timeout=60) as res:
        data = res.read()
        if res.status != 200 or len(data) != int(res.headers.get('Content-Length',len(data))):
            raise ValueError('Partial download')
        return data

def publish(path, data):
    name = path.name
    key = PREFIX + name
    digest = hashlib.sha256(data).digest()
    aws('s3api','put-object','--bucket',BUCKET,'--expected-bucket-owner',OWNER,
        '--key',key,'--body',str(path),'--content-type',TYPES[path.suffix[1:]],
        '--checksum-sha256',base64.b64encode(digest).decode(),'--if-none-match','*')
    for wait in (0,3,10,20):
        time.sleep(wait)
        try:
            if hashlib.sha256(get(CDN+key)).digest() != digest:
                raise ValueError('CloudFront content mismatch')
            return dict(key=key,bytes=len(data),sha256=digest.hex())
        except Exception:
            if wait == 20:
                raise


def upload(row):
    stem=row['stem']
    try:
        data=get(row['url'])
        ext='mp4' if row['video'] else ('webp' if data.startswith(b'RIFF') else 'png' if data.startswith(b'\x89PNG') else 'jpg')
        validate(data,ext)
        path=WORK/(stem+'.'+ext)
        path.write_bytes(data)
        result=publish(path,data)
        print('Verified',stem,len(data),flush=True)
        return dict(result,id=row['id'],stem=stem)
    except Exception as exc:
        print('Failed',stem,type(exc).__name__,getattr(exc,'code',''),flush=True)
        return dict(stem=stem,failed=True)


def main():
    os.umask(0o077)
    rows=json.loads(Path('downloads.json').read_text())
    targets=set('DE_kaFBzMKA DQpn9VvEqR2 C1F7UmhueSI CuP4jSGuf_S B0ub6M6lLqZ'.split())
    if {row['code'] for row in rows}!=targets or len(set(r['stem'] for r in rows))!=len(rows):
        raise SystemExit('Incomplete or duplicate manifest')
    for r in rows:
        if not re.fullmatch(re.escape(r['code'])+r'-[0-9]{2}',r['stem']):
            raise SystemExit('Invalid media key')
    if aws('sts','get-caller-identity','--query','Account','--output','text').strip()!=OWNER:
        raise SystemExit('Select the AWS archive account')
    WORK.mkdir(exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        results=list(pool.map(upload,rows))
    Path('phase6a-results.json').write_text(json.dumps(results,indent=2))
    if any(r.get('failed') for r in results):
        raise SystemExit('Incomplete media. Do not publish.')
    print('Verified all',len(rows),'files through CloudFront')


if __name__=='__main__':
    main()
