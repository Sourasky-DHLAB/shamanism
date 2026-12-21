"""Browser regression for comment record boundaries in the analysis page."""
import json
import threading
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

def run():
    root = Path(__file__).resolve().parents[1]
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(root / 'docs')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    post = {'id':'test-post', 'username':'publisher', 'caption': ' '.join(['mudang'] * 10) + ' caption boundary', 'datePosted':'2026-01-01', 'contentType':'Image', 'commentsPreserved':4, 'media':[], 'comments':[
        {'id':str(i), 'username':f'author{i}', 'date':'2026-02-01', 'text':text}
        for i, text in enumerate(['beautiful','beautiful','beautiful','oh wow you have been here ' + ' '.join(['mudang'] * 5)], 1)
    ]}
    post['altText'] = 'descriptiononly'
    post['comments'][3]['parentCommentId'] = '1'
    archive = {'collections':[{'id':'test','title':'Test','posts':[post]}]}
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route('**/data/archive.json', lambda r: r.fulfill(content_type='application/json', body=json.dumps(archive)))
        page.route('**/ready-*.png', lambda r: r.abort())
        page.goto(f'http://127.0.0.1:{server.server_port}/analysis.html')
        expect(page.locator('#summary')).to_contain_text('Text records')
        row = page.locator('#frequency-output tbody tr').filter(has=page.get_by_role('cell', name='mudang', exact=True))
        expect(row.locator('td')).to_have_text(['mudang', '15', '2'])
        page.locator('#stopwords-file').set_input_files({'name':'stopwords.txt','mimeType':'text/plain','buffer':b'mudang\naccordance\naccording\naccordingly\nacross\n'})
        expect(page.locator('#stopwords-status')).to_contain_text('5 custom stopwords loaded')
        expect(row).to_have_count(0)
        page.locator('#remove-stopwords').uncheck()
        expect(row.locator('td')).to_have_text(['mudang', '15', '2'])
        page.locator('#remove-stopwords').check()
        expect(row).to_have_count(0)
        page.locator('#clear-stopwords').click()
        expect(row.locator('td')).to_have_text(['mudang', '15', '2'])
        alt = page.get_by_role('cell', name='descriptiononly', exact=True)
        expect(alt).to_have_count(0)
        page.locator('#source-captions').uncheck()
        page.locator('#source-comments').uncheck()
        expect(row.locator('td')).to_have_text(['mudang', '5', '1'])
        page.locator('#source-replies').uncheck()
        expect(row).to_have_count(0)
        expect(page.locator('#source-status')).to_be_visible()
        page.locator('#source-alt').check()
        expect(alt).to_have_count(1)
        page.locator('#clear-btn').click()
        expect(alt).to_have_count(0)
        expect(row.locator('td')).to_have_text(['mudang', '15', '2'])
        page.locator('#source-captions').uncheck()
        page.locator('#source-replies').uncheck()
        expect(row).to_have_count(0)
        page.locator('#source-replies').check()
        expect(row.locator('td')).to_have_text(['mudang', '5', '1'])
        page.locator('#kwic-term').fill('beautiful')
        page.locator('#run-btn').click()
        page.locator('[data-panel=kwic]').click()
        expect(page.locator('.kwic-item')).to_have_count(3)
        for line in page.locator('.kwic-line').all():
            expect(line).to_have_text('beautiful')
        expect(page.locator('.kwic-item').first).to_contain_text('author1')
        expect(page.locator('.kwic-item a').first).to_have_attribute('href','index.html#post=test-post')
        page.locator('[data-panel=ngrams]').click()
        expect(page.locator('#ngrams-output')).not_to_contain_text('beautiful oh')
        expect(page.locator('#ngrams-output')).not_to_contain_text('beautiful beautiful')
        expect(page.locator('#ngrams-output')).to_contain_text('oh wow')
        page.locator('[data-panel=collocation]').click()
        expect(page.locator('#collocation-output')).not_to_contain_text('beautiful')
        positional = {'collections':[{'id':'positions','title':'Positions','posts':[{
            'id':'positions','username':'author','caption':'real adjacent','datePosted':'2026-01-01','media':[], 'commentsPreserved':2,
            'comments':[{'id':'near','text':'ritual and healing'}, {'id':'far','text':'distant the and of healing'}]
        }]}]}
        page.route('**/data/archive.json', lambda r: r.fulfill(content_type='application/json', body=json.dumps(positional)))
        page.reload()
        page.locator('#window-size').fill('2')
        page.locator('#run-btn').click()
        page.locator('[data-panel=ngrams]').click()
        expect(page.locator('#ngrams-output')).to_contain_text('real adjacent')
        expect(page.locator('#ngrams-output')).not_to_contain_text('ritual healing')
        expect(page.locator('#ngrams-output')).not_to_contain_text('distant healing')
        page.locator('[data-panel=collocation]').click()
        expect(page.locator('#collocation-output')).to_contain_text('ritual')
        expect(page.locator('#collocation-output')).not_to_contain_text('distant')
        page.locator('#window-size').fill('4')
        page.locator('#run-btn').click()
        expect(page.locator('#collocation-output')).to_contain_text('distant')
        page.locator('#kwic-term').fill('ritual')
        page.locator('#run-btn').click()
        page.locator('[data-panel=kwic]').click()
        expect(page.locator('.kwic-line')).to_have_text('ritual and healing')
        page.locator('#tokenizer').select_option('unicode')
        page.locator('#stopwords-file').set_input_files({'name':'words.txt','mimeType':'text/plain','buffer':b'real-adjacent'})
        expect(page.locator('#stopwords-status')).to_contain_text('Skipped entries: 1')
        page.locator('#tokenizer').select_option('legacy')
        expect(page.locator('#stopwords-status')).to_contain_text('1 custom stopwords loaded')
        page.locator('#tokenizer').select_option('unicode')
        page.locator('#clear-btn').click()
        expect(page.locator('#tokenizer')).to_have_value('legacy')
        page.locator('#clear-stopwords').click()
        page.locator('#tokenizer').select_option('social')
        page.locator('#token-preview summary').click()
        page.locator('#preview-text').fill('Café K-pop #서울 @Name.one 2026 🙏🏽 and')
        expect(page.locator('#preview-count')).to_have_text('7 tokens · 6 counted')
        expect(page.locator('#preview-tokens .excluded')).to_have_text('and')
        page.locator('#token-options summary').click()
        page.locator('input[value="emojis"]').uncheck()
        expect(page.locator('#tokenizer')).to_have_value('custom')
        expect(page.locator('#preview-count')).to_have_text('6 tokens · 5 counted')
        page.locator('input[value="ignoreDiacritics"]').check()
        expect(page.locator('#preview-tokens')).to_contain_text('Café → cafe')
        assert not errors, errors
        browser.close()
    server.shutdown()
    print('PASS: analysis KWIC attribution and record boundaries in browser')

if __name__ == '__main__':
    run()
