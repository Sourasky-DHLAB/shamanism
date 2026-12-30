import json, threading, os, sys, traceback
def failed(kind,error,tb):
    line=next((x.lineno for x in reversed(traceback.extract_tb(tb)) if x.filename.endswith('audio-browser.py')),0)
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
    page.goto(url+'#post=DhBt0wZE6vg')
    panel=page.locator('.provenance .audio-info')
    expect(panel).to_contain_text('Dragon Tree')
    expect(panel).to_contain_text('1177893271026070')
    expect(page.locator('#result-count')).to_contain_text('2186 in archive')
    ids=page.evaluate('async()=>ArchiveLoader.flatten(await ArchiveLoader.load()).map(p=>p.id)')
    assert sorted(ids)==sorted(data)
    import csv
    def download(mode):
        page.select_option('#export-format',mode)
        with page.expect_download() as event: page.click('#export-csv')
        with open(event.value.path(),encoding='utf-8-sig',newline='') as source:
            return list(csv.DictReader(source))
    page.click('#close-dialog')
    page.fill('#query','Dragon Tree Gozupa')
    expect(page.locator('[data-post-id="DhBt0wZE6vg"]')).to_be_visible()
    page.fill('#query','')
    page.fill('#music-title','dragon tree')
    page.fill('#music-credit','blood quartet')
    page.fill('#music-id','1177893271026070')
    expect(page.locator('.post-card')).to_have_count(1)
    expect(page.locator('.card-audio')).to_contain_text('Dragon Tree')
    for mode in ['post','comment','music']:
        result=download(mode)
        assert result and all(r['audio_id']=='1177893271026070' and r['track_title']=='Dragon Tree' for r in result)
        assert len(result)==(3 if mode=='comment' else 1)
    page.fill('#music-title','')
    page.fill('#music-credit','')
    expect(page.locator('.post-card')).to_have_count(1)
    page.fill('#music-id','0')
    expect(page.locator('#export-csv')).to_be_disabled()
    page.click('#clear-filters')
    result=download('music')
    assert len(result)==len(data)
    for row in result:
        entry=data[row['shortcode'].lstrip("'")]
        assert entry['status']==row['audio_status']
        assert entry.get('id','')==row['audio_id']
    page.select_option('#music-status','Named song')
    page.select_option('#sort-filter','oldest')
    page.click('#next-page')
    result=download('music')
    assert len(result)==380 and len(set(r['audio_id'] for r in result))==345
    assert [r['post_date'][:10] for r in result]==sorted(r['post_date'][:10] for r in result)
    page.select_option('#music-reuse','cross')
    result=download('music')
    assert len(result)==12 and len(set(r['audio_id'] for r in result))==5
    assert all(r['audio_across_accounts']=='yes' and r['related_post_shortcodes'] for r in result)
    page.select_option('#music-reuse','')
    page.select_option('#type-filter','Carousel')
    assert len(download('music'))==107
    page.select_option('#collection-filter','the.baby.mudang')
    subset=download('music')
    assert subset and all(r['collection_id']=='the.baby.mudang' and r['post_type']=='Carousel' for r in subset)
    page.click('#clear-filters')
    page.set_viewport_size({'width':390,'height':810})
    assert page.locator('#music-controls').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
    page.select_option('#music-reuse','repeat')
    assert len(download('music'))==70
    page.click('#clear-filters')
    for width in [1200,390]:
        page.set_viewport_size({'width':width,'height':810})
        page.goto(url+'#post=DL6SQrLS2ic')
        link=panel.locator('[data-audio-post="DMQCawrsLAP"]')
        expect(link).to_have_count(1)
        assert panel.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
        link.click()
        expect(panel.locator('[data-audio-post="DL6SQrLS2ic"]')).to_have_count(1)
        assert page.url.endswith('#post=DMQCawrsLAP')
        page.go_back()
        expect(link).to_have_count(1)
    page.goto(url+'#post=C9SVrUZJ1gi')
    expect(panel).to_contain_text('did not finish')
    page.route('**/data/audio-provenance.json',lambda route:route.abort())
    page.reload()
    expect(panel).to_contain_text('could not be loaded')
    assert page.locator('#music-controls').evaluate('el=>el.disabled')
    for name in ['title','credit','id','status','reuse']:
        expect(page.locator('#music-'+name)).to_be_disabled()
    expect(page.locator('#export-format option[value=music]')).to_be_disabled()
    assert not errors,errors
    browser.close()
