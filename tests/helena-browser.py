"""Check Helena's media paths, thread relationships and collection selection."""
import base64
import csv
import json
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1] / 'docs'
collection = json.loads((root / 'data/helenasoholm.json').read_text())
posts = collection['posts']
assert len({p['id'] for p in posts}) == len(posts) == 408
assert sum(len(p['comments']) for p in posts) == 2123
replies = 0
for post in posts:
    roots = {c['id'] for c in post['comments'] if not c['parentCommentId']}
    for comment in post['comments']:
        parent = comment['parentCommentId']
        if parent:
            assert parent in roots
            assert f"/c/{parent}/r/{comment['id']}" in comment['commentUrl']
            replies += 1
    assert all(m['localPath'].startswith('media/helenasoholm/') for m in post['media'])
assert replies == 958

server = ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f'http://127.0.0.1:{server.server_port}'
marker = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page()
    page.route('https://**/*', lambda r: r.abort())
    page.route('**/ready-20261221-v1.png', lambda r: r.fulfill(content_type='image/png', body=marker))
    page.route('**/data/archive.json', lambda r: r.fulfill(json={'collections': []}))
    page.route('**/data/the-baby-mudang-metadata.json', lambda r: r.fulfill(json={'account':'the.baby.mudang','posts':[]}))
    post = max(posts, key=lambda p: len(p['comments']))
    page.goto(f"{origin}/index.html#post={post['id']}")
    expect(page.locator('#post-dialog')).to_be_visible()
    expected = [[c['text'], [r['text'] for r in post['comments'] if r['parentCommentId'] == c['id']]]
                for c in post['comments'] if not c['parentCommentId']]
    actual = page.locator('.comment-list > li').evaluate_all("""nodes => nodes.map(node => [
        node.querySelector(':scope > p').textContent,
        [...node.querySelectorAll(':scope > ul > li > p')].map(p => p.textContent)
    ])""")
    assert actual == expected
    page.locator('#close-dialog').click()
    page.select_option('#collection-filter', 'helenasoholm')
    page.select_option('#export-format', 'post')
    with page.expect_download() as download:
        page.locator('#export-csv').click()
    with download.value.path().open(encoding='utf-8-sig') as file:
        assert len(list(csv.reader(file))) == 409
    page.goto(f'{origin}/analysis.html')
    page.select_option('#collection-filter', 'helenasoholm')
    expect(page.locator('#summary')).to_contain_text('Text records')
    browser.close()
server.shutdown()
