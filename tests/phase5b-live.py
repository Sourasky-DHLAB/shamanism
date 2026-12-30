"""Verify Phase 5B on the public Pages site using real CloudFront responses."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

site = 'https://sourasky-dhlab.github.io/shamanism/'
prefix = 'https://d3ond2bpn3cm3y.cloudfront.net/shaman.mudang/recovery-5b-v1/'
archive = json.loads(Path('docs/data/archive.json').read_text())
posts = next(c['posts'] for c in archive['collections'] if c['id']=='shaman.mudang')
targets = [(p['id'],m) for p in posts for m in p['media'] if not m.get('localPath')]
assert len(targets)==17 and len(set(c for c,m in targets))==13
counts = {'images':0,'videos':0}
errors = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    page = browser.new_page()
    page.set_default_timeout(15000)
    responses = set()
    page.on('response',lambda r: responses.add(r.url) if r.status in (200,206) else None)
    if os.getenv('PREVIEW_LOADER') == '1':
        page.route('**/assets/archive-loader.js*', lambda r: r.fulfill(path='docs/assets/archive-loader.js',content_type='application/javascript'))
    page.goto(site+'#post=C_6R5KgSEqO',wait_until='domcontentloaded',timeout=50000)
    expect(page.locator('#post-dialog')).to_be_visible(timeout=60000)
    diagnostics = page.evaluate("""async()=>{const a=await ArchiveLoader.load();const m=a.collections.find(c=>c.id==='shaman.mudang').posts.find(p=>p.id==='C_6R5KgSEqO').media[0];return [typeof m.id,String(m.id),m.localPath||'missing',document.querySelector('#post-dialog source')?.src?.split('/')[2]]}""")
    for code, media in targets:
        index = int(media['index'])
        video = media['type']=='Video'
        ext = 'mp4' if video else 'webp' if code=='DAD0nmKuJDa' else 'jpg'
        url = prefix + f'{code}-{index:02}.{ext}'
        try:
            page.evaluate('(code)=>{location.hash="post="+code}',code)
            item = page.locator('#post-dialog .media-item').nth(index)
            element = item.locator('video' if video else 'img')
            expect(element.locator('source') if video else element).to_have_attribute('src',url,timeout=6000)
            element.scroll_into_view_if_needed()
            if video:
                element.evaluate("""v=>{v.muted=true; v.preload='auto'; if(v.readyState<1) v.load()}""")
                page.wait_for_function('v=>v.readyState>=1 && v.duration>0 && Number.isFinite(v.duration)',arg=element.element_handle())
                element.evaluate('v=>{v.currentTime=v.duration*0.8}')
                page.wait_for_function('v=>!v.seeking && v.currentTime>=0.75*v.duration && v.readyState>=2 && v.videoWidth>0 && v.videoHeight>0',arg=element.element_handle())
            else:
                page.wait_for_function('i=>i.complete && i.naturalWidth>0 && i.naturalHeight>0',arg=element.element_handle())
                element.evaluate('i=>i.decode()')
            expect(element).to_be_visible()
            expect(item.locator('.media-fallback')).to_be_hidden()
            assert url in responses
            counts['videos' if video else 'images']+=1
        except Exception as exc:
            errors.append(f'{code}-{index} L{exc.__traceback__.tb_lineno} '+page.evaluate("""()=>[location.hash,document.querySelector('#post-dialog .detail-meta a')?.pathname,document.querySelector('#post-dialog .media-item :is(img,source)')?.src.split('/')[2]].join(' ')"""))
            print(errors[-1],str(exc)[:200])
    browser.close()
summary = f"{counts['images']} images, {counts['videos']} videos, {len(errors)} failures " + str(diagnostics) + ', '.join(errors[:1])
print(summary)
with open(os.environ['GITHUB_OUTPUT'],'a') as file:
    print('summary='+summary,file=file)
assert counts == {'images':9,'videos':8} and not errors