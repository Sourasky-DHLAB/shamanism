import json,threading,http.server,os
from playwright.sync_api import sync_playwright
os.chdir('docs')
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 page=b.new_page()
 errors=[]
 page.on("pageerror",lambda e:errors.append(str(e)))
 page.add_init_script('window.Image=class {set src(s){this.naturalWidth=this.naturalHeight=1; this.onload()}}')
 page.set_default_timeout(60000)
 page.goto(f'http://127.0.0.1:{server.server_port}/analysis.html')
 page.wait_for_selector('#settings-save:enabled')
 page.click('[data-panel=collocation]')
 control=page.locator('#collocation-boundary')
 assert control.input_value()=='available'
 page.select_option('#tokenizer','antconc443')
 def save():
  with page.expect_download() as dl:page.click('#settings-save')
  return json.load(open(dl.value.path()))
 def load(s):
  page.evaluate("document.querySelector('#settings-status').textContent=''")
  page.set_input_files('#settings-file',dict(name='settings.json',mimeType='application/json',buffer=json.dumps(s).encode()))
  page.wait_for_function("()=>/Loaded settings|unavailable|Invalid/.test(document.querySelector('#settings-status').textContent)")
  print(page.inner_text('#settings-status')[:125])
 old=save()
 assert old['version']==1
 del old['settings']['controls']['boundary']
 control.select_option('complete')
 assert 'Neighbor' in page.inner_text('#collocation-output')
 assert 'AntConc MI' in page.inner_text('#collocation-output')
 assert page.locator('#collocation-output tbody tr:first-child td').count()==5
 assert 'NaN' not in page.inner_text('#collocation-output')
 full=save()
 assert full['version']==2
 assert full['corpus']['posts']==2186
 load(old)
 assert control.input_value()=='available'
 assert 'AntConc MI' not in page.inner_text('#collocation-output')
 load(full)
 assert control.input_value()=='complete'
 full['settings']['controls']['boundary']='wrong'
 load(full)
 assert control.input_value()=='complete'
 page.click('#clear-btn')
 assert control.input_value()=='available'
 assert not errors,errors
 print('PASS')
 b.close()
