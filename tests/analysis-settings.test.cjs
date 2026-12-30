const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const read = file => fs.readFileSync(__dirname + '/../docs/' + file, 'utf8');

// Exercise the page's download, file input and rendering handlers in a fresh session.
async function session(word = 'alpha') {
  const html = read('analysis.html');
  let download;
  function element(value = '') {
    return {value, checked:false, options:[], dataset:{}, classList:{toggle(){}},
      add(option){this.options.push(option)}, addEventListener(name,fn){this[name]=fn},
      replaceChildren(){}, setAttribute(){}, removeAttribute(){}, click(){}};
  }
  const nodes = {};
  const get = selector => nodes[selector] ??= element();
  const checks = name => [...html.matchAll(new RegExp('<input [^>]*name="' + name + '"[^>]*value="([^"]+)"( checked)?','g'))]
    .map(m => ({...element(m[1]),checked:!!m[2], defaultChecked:!!m[2]}));
  const sources = checks('source'), rules = checks('token-rule');
  const sorters = [...html.matchAll(/data-sort="([^"]+)"/g)].map(m => ({...element(),dataset:{sort:m[1]},parentElement:element()}));
  for (const [,id,body] of html.matchAll(/<select id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const el = get('#'+id);
    for (const [,attrs,label] of body.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)) {
      const value = attrs.match(/value="([^"]*)"/)?.[1] ?? label;
      if (!el.options.length || attrs.includes('selected')) el.value = value;
      el.add({value});
    }
  }
  get('.tab.active').dataset.panel = 'frequency';
  for (const panel of ['frequency','kwic']) get('[data-panel="'+panel+'"]').click = () => {
    get('.tab.active').dataset.panel = panel;
  };
  const document = {...element(), querySelector:get, createElement:()=>element(),
    querySelectorAll:s=>s.includes('source') ? sources : s.includes('token-rule') ? rules : s.includes('data-sort') ? sorters : []};
  const posts = [{id:'post',collectionIds:['test'],contentType:'Image',datePosted:'2025-01-02',
    caption:word + ' Café ' + '무당 '.repeat(130),comments:[{id:'c',text:'beta'}]}];
  const ctx = vm.createContext({document, crypto:webcrypto, TextEncoder, Blob,
    URL:{createObjectURL:blob=>{download=blob;return 'blob:test'}},setTimeout(){},
    Option:function(label,value){this.value=value}, ArchiveLoader:{
      load:async()=>({collections:[{id:'test',title:'Test'}]}),flatten:()=>posts}});
  for (const name of ['analysis-records','analysis']) vm.runInContext(read('assets/'+name+'.js'),ctx);
  await document.DOMContentLoaded();
  assert(!get('#notice').textContent,get('#notice').textContent);
  get('#clear-btn').click();
  return {get,sources,rules,sorters,async save(){
    await get('#settings-save').click();
    assert(download,get('#settings-status').textContent);
    return JSON.parse(await download.text());
  },async load(data){
    get('#settings-file').files = [new Blob([JSON.stringify(data)])];
    await get('#settings-file').change();
    return get('#settings-status').textContent;
  }};
}

test('portable analysis settings restore the same sample, page, stopwords and source selection', async () => {
  const {get,sources,rules,sorters,save} = await session();
  get('#collection-filter').value = 'test';
  get('#type-filter').value = 'Image';
  get('#date-from').value = '2025-01-01';
  sources[1].checked = false;
  get('#tokenizer').value = 'social';
  get('#tokenizer').change();
  const accents = rules.find(r=>r.value==='ignoreDiacritics');
  accents.checked = true;
  accents.change();
  get('#builtin-stopwords').checked = false;
  await get('#stopwords-file').change({target:{files:[{name:'list.txt',text:async()=> 'Café\n'}]}});
  get('#kwic-term').value = '무당';
  get('#kwic-sample').value = '65';
  get('#kwic-seed').value = 'seminar';
  get('#kwic-sort').value = 'left';
  get('#word-search').value = '무';
  get('#run-btn').click();
  sorters[1].click();
  get('#kwic-next').click();
  get('[data-panel="kwic"]').click();
  const saved = await save();
  assert.equal(saved.corpus.hits,130);
  assert.equal(saved.corpus.removed,1);
  assert.equal(saved.settings.kwic.page,2);
  assert(!JSON.stringify(saved).includes('alpha'));
  const other = await session();
  assert.match(await other.load(saved),/counts match/);
  assert.equal(other.get('#kwic-output').innerHTML,get('#kwic-output').innerHTML);
  assert.equal(other.get('#word-rows').innerHTML,get('#word-rows').innerHTML);
  assert.deepEqual((await other.save()).settings,saved.settings);
  const changed = await session('omega');
  assert.match(await changed.load(saved),/have changed/);
});

test('invalid or unavailable settings leave the analysis untouched', async () => {
  const {save,load} = await session();
  const saved = await save();
  for (const patch of [{version:23},{settings:{...saved.settings,panel:'invalid'}},
    {settings:{...saved.settings,uploaded:{name:'a',text:'two words'}}},
    {settings:{...saved.settings,controls:{...saved.settings.controls,collection:'missing'}}}]) {
    assert.match(await load({...saved,...patch}),/compatible|Invalid|one stopword|unavailable/);
    assert.deepEqual((await save()).settings,saved.settings);
  }
});

test('AntConc Default remains opt-in, reloads, and leaves stopword choices independent', async () => {
  const first = await session();
  assert.equal(first.get('#tokenizer').value,'legacy');
  first.get('#builtin-stopwords').checked = false;
  first.get('#tokenizer').value = 'antconc443';
  first.get('#tokenizer').change();
  first.get('#preview-text').value = 'nai\u0308ve 무당';
  first.get('#preview-text').input();
  assert.equal(first.get('#preview-count').textContent,'3 tokens · 3 counted');
  const next = await session();
  assert.match(await next.load(await first.save()),/counts match/);
  assert.equal(next.get('#tokenizer').value,'antconc443');
  assert.equal(next.get('#builtin-stopwords').checked,false);
  next.get('#clear-btn').click();
  assert.equal(next.get('#tokenizer').value,'legacy');
});

test('complete boundaries round-trip and earlier settings restore available context', async () => {
  const {get,save,load}=await session();
  const boundary=get('#collocation-boundary');
  assert.equal(boundary.value,'available');
  const old=await save();
  delete old.settings.controls.boundary;
  boundary.value='complete';
  boundary.change();
  const full=await save();
  assert.equal(full.version,2);
  assert.match(await load(old),/counts match/);
  assert.equal(boundary.value,'available');
  assert.match(await load(full),/counts match/);
  assert.equal(boundary.value,'complete');
  get('#clear-btn').click();
  assert.equal(boundary.value,'available');
});

test('KWIC context is independent of tokenization and migrates old files',async()=>{
  const {get,save,load}=await session();
  const mode=get('#kwic-context');
  const old=await save();
  delete old.settings.controls.kwicContext;
  get('#collocation-boundary').value='complete';
  const v2=await save();
  delete v2.settings.controls.kwicContext;
  mode.value='antconc443';
  mode.change();
  const v3=await save();
  assert.equal(v3.version,3);
  for(const s of [old,v2]){
    assert.match(await load(s),/counts match/);
    assert.equal(mode.value,'symmetric');
    assert.match(await load(v3),/counts match/);
    assert.equal(mode.value,'antconc443');
    assert.equal(get('#tokenizer').value,'legacy');
  }
  v3.settings.controls.kwicContext='bad';
  assert.match(await load(v3),/unavailable/);
  get('#clear-btn').click();
  assert.equal(mode.value,'symmetric');
});
