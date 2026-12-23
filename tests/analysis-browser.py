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
        expect(row.locator('td')).to_have_text(['1', 'mudang', '15', '576,923.08', '2', '40.00%'])
        page.locator('#builtin-stopwords').uncheck()
        expect(row.locator('td')).to_have_text(['1', 'mudang', '15', '576,923.08', '2', '40.00%'])
        page.locator('#min-range').fill('3')
        expect(row).to_have_count(0)
        page.locator('#min-range').fill('1')
        page.locator('#word-search').fill('MUD')
        expect(page.locator('#word-rows tr')).to_have_count(1)
        page.locator('#word-search').fill('')
        page.locator('#stopwords-file').set_input_files({'name':'stopwords.txt','mimeType':'text/plain','buffer':b'mudang\naccordance\naccording\naccordingly\nacross\n'})
        expect(page.locator('#stopwords-status')).to_contain_text('5 custom stopwords loaded')
        expect(row).to_have_count(0)
        page.locator('#builtin-stopwords').check()
        expect(row).to_have_count(0)
        page.locator('#custom-stopwords').uncheck()
        expect(row.locator('td')).to_have_text(['1', 'mudang', '15', '576,923.08', '2', '40.00%'])
        page.locator('#custom-stopwords').check()
        expect(row).to_have_count(0)
        page.locator('#clear-stopwords').click()
        expect(row.locator('td')).to_have_text(['1', 'mudang', '15', '576,923.08', '2', '40.00%'])
        alt = page.get_by_role('cell', name='descriptiononly', exact=True)
        expect(alt).to_have_count(0)
        page.locator('#source-captions').uncheck()
        page.locator('#source-comments').uncheck()
        expect(row.locator('td')).to_have_text(['1', 'mudang', '5', '454,545.45', '1', '100.00%'])
        page.locator('#source-replies').uncheck()
        expect(row).to_have_count(0)
        expect(page.locator('#source-status')).to_be_visible()
        page.locator('#source-alt').check()
        expect(alt).to_have_count(1)
        page.locator('#clear-btn').click()
        expect(alt).to_have_count(0)
        expect(row.locator('td')).to_have_text(['1', 'mudang', '15', '576,923.08', '2', '40.00%'])
        page.locator('#source-captions').uncheck()
        page.locator('#source-replies').uncheck()
        expect(row).to_have_count(0)
        page.locator('#source-replies').check()
        expect(row.locator('td')).to_have_text(['1', 'mudang', '5', '454,545.45', '1', '100.00%'])
        page.locator('[data-panel=kwic]').click()
        page.locator('#kwic-term').fill('beautiful')
        page.locator('#kwic-term').press('Enter')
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
        page.locator('[data-panel=kwic]').click()
        page.locator('#kwic-term').fill('ritual')
        page.locator('#kwic-term').press('Enter')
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
        page.locator('[data-panel=frequency]').click()
        page.locator('#word-size').select_option('25')
        page.locator('[data-sort=term]').click()
        with page.expect_download() as download:
            page.locator('#word-export').click()
        assert 'healing' in download.value.path().read_text(encoding='utf-8-sig')
        import csv
        post['caption'] = ' '.join(['mudang'] * 126)
        post['comments'] = [{'id':'extra','text':'mudang'}]
        page.route('**/data/archive.json', lambda r: r.fulfill(content_type='application/json', body=json.dumps(archive)))
        page.reload()
        page.locator('#word-rows button').first.click()
        expect(page.locator('#kwic-total')).to_contain_text('127 hits in 2 records')
        expect(page.locator('.kwic-item')).to_have_count(50)
        page.locator('#kwic-next').click()
        page.locator('#kwic-next').click()
        expect(page.locator('.kwic-item')).to_have_count(27)
        expect(page.locator('.kwic-item').last).to_contain_text('Hit #127')
        page.locator('#kwic-sample').fill('7')
        page.locator('#kwic-sample').press('Tab')
        expect(page.locator('.kwic-item')).to_have_count(7)
        for control, count in [('#kwic-export',127),('#kwic-export-sample',7)]:
            with page.expect_download() as result:
                page.locator(control).click()
            with result.value.path().open(encoding='utf-8-sig', newline='') as f:
                assert len(list(csv.DictReader(f))) == count
        original = page.locator('.kwic-item').all_text_contents()
        with page.expect_download() as result:
            page.locator('#settings-save').click()
        saved = result.value.path().read_bytes()
        assert json.loads(saved)['corpus']['hits'] == 127
        page.reload()
        expect(page.locator('#settings-load')).to_be_enabled()
        page.locator('#settings-file').set_input_files({
            'name':'research.json','mimeType':'application/json','buffer':saved})
        expect(page.locator('#settings-status')).to_contain_text('counts match')
        expect(page.locator('#kwic')).to_be_visible()
        expect(page.locator('#kwic-sample')).to_have_value('7')
        assert page.locator('.kwic-item').all_text_contents() == original
        assert not errors, errors
        browser.close()
    server.shutdown()
    print('PASS: analysis KWIC attribution and record boundaries in browser')

if __name__ == '__main__':
    run()
