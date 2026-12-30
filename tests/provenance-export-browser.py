import json, threading, os, sys, traceback
def failed(kind,error,tb):
    line=next((x.lineno for x in reversed(traceback.extract_tb(tb)) if x.filename.endswith('provenance-export-browser.py')),0)
    if 'GITHUB_OUTPUT' in os.environ:
        with open(os.environ['GITHUB_OUTPUT'],'a') as out: print(f'error={kind.__name__} at line {line}',file=out)
    sys.__excepthook__(kind,error,tb)
sys.excepthook=failed
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]/'docs'
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/index.html'
data=json.loads((root/'data/audio-provenance.json').read_text())
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    page=browser.new_page()
    page.set_default_timeout(25000)
    errors=[]
    page.on('pageerror',lambda exc: errors.append(str(exc)))
    def intercept(route):
        u=route.request.url
        if u.startswith('http://127.0.0.1:'): route.continue_()
        elif '/ready-' in u: route.fulfill(content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')
        else: route.abort()
    page.route('**/*',intercept)
    import csv
    csv.field_size_limit(10**7)
    page.goto(url)
    expect(page.locator('#result-count')).to_contain_text('2186 in archive')
    posts=page.evaluate("""()=>window.archiveExport().posts.map(p=>({
      code:p.shortcode||p.id, date:p.collectedAt||'', location:(p.location||[]).join(', ')||'Not supplied',
      count:p.media.length, comments:p.comments.length, meta:p.instagramMetadata
    }))""")
    expected={p['code']:p for p in posts}
    def download(mode):
        page.select_option('#export-format',mode)
        with page.expect_download() as event: page.click('#export-csv')
        with open(event.value.path(),encoding='utf-8-sig',newline='') as source:
            rows=csv.DictReader(source)
            assert len(set(rows.fieldnames))==len(rows.fieldnames)
            for row in rows:
                assert None not in row and None not in row.values()
                yield row
    def accounts(values):
        if values is None: return 'Not recovered'
        return ' | '.join(values) or 'None returned'
    from collections import Counter
    for mode in ['post','music','comment']:
        counts=Counter()
        for row in download(mode):
            code=row['shortcode'].lstrip("'")
            counts[code]+=1
            p=expected[code]
            meta=p.get('meta') or {}
            assert row['post_media_count']==str(p['count'])
            assert row['post_collected_at']==p['date']
            assert row['post_location'].lstrip("'")==p['location'].lstrip("'")
            assert row['metadata_status']==meta.get('recoveryStatus','Not recovered')
            assert row['metadata_retrieved_at']==(meta.get('retrievedAt') or '')
            assert row['original_publisher']==(meta.get('ownerUsername') or 'Not recovered')
            assert row['collaborators']==accounts(meta.get('collaborators'))
            assert row['tagged_accounts']==accounts(meta.get('taggedUsers'))
            assert row['caption_mentions']==accounts(meta.get('mentions'))
            if meta.get('hashtags'):
                assert row['instagram_hashtags']==' | '.join('#'+tag for tag in meta['hashtags'])
            assert row['audio_status']==data[code]['status']
            assert row['audio_note'] and row['audio_source']=='Instagram via Apify'
            if row['related_post_shortcodes']:
                links=row['related_post_archive_urls'].split(' | ')
                peers=row['related_post_shortcodes'].lstrip("'").split(' | ')
                assert links==[url+'#post='+peer for peer in peers]
                assert all(data[peer]['id']==data[code]['id'] for peer in peers)
        assert counts=={code:max(1,p['comments']) if mode=='comment' else 1 for code,p in expected.items()}
        print(mode,sum(counts.values()),'rows')
    page.fill('#query','DZz386fRxiW')
    expect(page.locator('.post-card')).to_have_count(1)
    row,=download('post')
    assert row['shortcode']=='DZz386fRxiW'
    page.click('[data-post-id="DZz386fRxiW"]')
    links=page.locator('.provenance a').evaluate_all('(items)=>items.map(a=>a.href)')
    assert links and all(any(link in cell for cell in row.values()) for link in links)
    assert not errors,errors
