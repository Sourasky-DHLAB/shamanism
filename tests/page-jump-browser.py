import json, threading, os, sys, traceback
def failed(kind,error,tb):
    line=next((x.lineno for x in reversed(traceback.extract_tb(tb)) if x.filename.endswith('page-jump-browser.py')),0)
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
    page.goto(url)
    page.select_option('#collection-filter','shaman.mudang')
    top = page.locator('.section-heading .page-jump input')
    bottom = page.locator('#pagination .page-jump input')
    status = page.locator('#page-status')
    expect(status).to_have_text('Page 1 of 56')
    top.fill('8')
    top.press('Enter')
    expect(status).to_have_text('Page 8 of 56')
    expect(bottom).to_have_value('8')
    expect(page.locator('[data-post-id="C_6R5KgSEqO"]')).to_be_visible()
    reel = page.locator('.post-card').filter(has=page.locator('[data-post-id="C_6R5KgSEqO"]'))
    expect(reel.locator('.media-fallback')).to_be_visible()
    expect(reel.locator('video')).to_be_hidden()
    expect(page.locator('#results-heading')).to_be_focused()
    page.click('#next-page')
    expect(top).to_have_value('9')
    page.click('#previous-page')
    for value in ['0','57','1.5','']:
        top.fill(value)
        top.press('Enter')
        expect(status).to_have_text('Page 8 of 56')
    page.set_viewport_size({'width':390,'height':844})
    bottom.fill('56')
    page.click('#pagination .page-jump button')
    expect(top).to_have_value('56')
    expect(page.locator('#next-page')).to_be_disabled()
    expect(page.locator('.post-card')).to_have_count(2)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.select_option('#export-format','post')
    with page.expect_download() as event: page.click('#export-csv')
    with open(event.value.path(),encoding='utf-8-sig',newline='') as source:
        assert len(list(csv.DictReader(source))) == 1322
    page.fill('#query','thisdoesnotmatchanything123456')
    expect(top).to_be_hidden()
    expect(bottom).to_be_hidden()
    page.fill('#query','')
    expect(top).to_have_value('1')
    assert not errors, errors
