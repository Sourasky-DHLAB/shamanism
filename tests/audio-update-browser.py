import json, threading, os, sys, traceback
def failed(kind,error,tb):
    line=next((x.lineno for x in reversed(traceback.extract_tb(tb)) if x.filename.endswith('audio-update-browser.py')),0)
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
    page.goto(url.replace('index.html','importer.html'))
    post=dict(shortCode="TestMusic",date_posted='2026-12-30',user_posted='sample',audioUrl='secret',musicInfo=dict(song_name='Unique Song',artist_name='Example',audio_id=1234567890123456789))
    for selector,rows in [('posts',[post]),('comments',[])]:
        page.set_input_files('#'+selector+'-file',dict(name='source.json',mimeType='application/json',buffer=json.dumps(rows).encode()))
    page.click('#validate')
    expect(page.locator('#download')).to_be_enabled(timeout=3000)
    with page.expect_download() as event: page.click('#download')
    archive=event.value.path().read_text()
    assert 'secret' not in archive
    page.route('**/data/archive.json',lambda route:route.fulfill(body=archive,content_type='application/json'))
    page.goto(url)
    page.fill('#music-title','unique song')
    expect(page.locator('.card-audio')).to_contain_text('Unique Song',timeout=5000)
    page.select_option('#export-format','music')
    with page.expect_download() as event: page.click('#export-csv')
    with open(event.value.path(),encoding='utf-8-sig',newline='') as source:
        rows=list(csv.DictReader(source))
    assert len(rows)==1 and rows[0]['audio_id']=='1234567890123456789' and not errors, (rows, errors)
    print('PASS import, filter and export')
