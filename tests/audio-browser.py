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
    assert not errors,errors
    browser.close()
