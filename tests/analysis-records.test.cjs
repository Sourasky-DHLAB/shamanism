const { test } = require('node:test');
const assert = require('node:assert/strict');
const A = require('../docs/assets/analysis-records.js');
test('frequency counts 15 occurrences across two individual records', () => {
  const docs = A.buildDocuments([{ id: 'example', caption: Array(10).fill('mudang').join(' '), comments: [{ id: 'comment', text: Array(5).fill('mudang').join(' ') }] }], 'both');
  assert.deepEqual(A.frequencies(docs.map(d => A.tokenize(d.text))), [{ term: 'mudang', count: 15, records: 2 }]);
  assert.deepEqual(A.frequencies([['a', 'a'], [], ['b', 'a']]), [{ term: 'a', count: 3, records: 2 }, { term: 'b', count: 1, records: 1 }]);
  assert.deepEqual(A.frequencies([]), []);
});
const post = { id: 'p1', username: 'publisher', caption: 'caption boundary', altText: 'image description', media: [{ altText: 'image description' }], comments: [
  { id: '1', username: 'a', text: 'beautiful' },
  { id: '2', username: 'b', text: 'beautiful' },
  { id: '3', username: 'c', text: 'beautiful' },
  { id: '4', username: 'd', text: 'oh wow you have been here' }
] };
test('reported four-comment example produces three isolated KWIC hits', () => {
  const docs = A.buildDocuments([post], 'comments');
  assert.equal(docs.length, 4);
  const hits = A.kwic(docs, 'beautiful', 6, false);
  assert.equal(hits.length, 3);
  assert.ok(hits.every(hit => hit.left === '' && hit.right === ''));
  assert.deepEqual(hits.map(hit => hit.doc.recordId), ['1', '2', '3']);
  assert.deepEqual(hits.map(hit => hit.doc.recordAuthor), ['a', 'b', 'c']);
});
test('n-grams and collocations do not cross comment, source, or post boundaries', () => {
  const docs = A.buildDocuments([post, { id: 'p2', caption: 'other post', comments: [] }], 'both');
  const streams = docs.map(d => A.tokenize(d.text));
  const grams = A.ngrams(streams, 2);
  assert.equal(grams.has('beautiful beautiful'), false);
  assert.equal(grams.has('beautiful oh'), false);
  assert.equal(grams.has('boundary beautiful'), false);
  assert.equal(grams.has('description other'), false);
  assert.equal(grams.get('oh wow'), 1);
  const pairs = A.collocations(streams, 4).pairMap;
  assert.equal(pairs.has('beautiful|||oh'), false);
  assert.equal(pairs.get('oh|||wow'), 1);
  assert.equal(docs.filter(d => d.sourceType === 'Alt text').length, 1);
});
test('replies are separate records; repeated storage of the same reply is deduplicated', () => {
  const reply = { id: 'r', parentCommentId: 'c', username: 'replyauthor', text: 'reply words' };
  const docs = A.buildDocuments([{ id: 'p', comments: [{ id: 'c', text: 'parent words', replies: [reply] }, reply, { id: 'blank', text: ' ' }] }], 'comments');
  assert.equal(docs.length, 2);
  assert.equal(docs[1].sourceType, 'Reply');
  assert.equal(A.kwic(docs, 'words reply', 4, false).length, 0);
  assert.equal(A.kwic(docs, 'reply words', 4, false).length, 1);
});

test('stopword text files support BOM, CRLF, blank lines, duplicates, and Hebrew', () => {
  assert.deepEqual([...A.parseStopwords('\ufeffaccordance\r\naccording\r\naccordingly\nacross\n\nACROSS\nשלום')], ['accordance','according','accordingly','across','שלום']);
  assert.equal(A.parseStopwords(' \n').size, 0);
  assert.throws(() => A.parseStopwords('two words'), /one stopword per line/);
});

test('stopwords cannot create artificial n-grams or shorten collocation distances', () => {
  const excluded = new Set(['and', 'the', 'of']);
  const skip = t => excluded.has(t);
  const streams = [['ritual', 'and', 'healing'], ['ritual', 'the', 'and', 'of', 'healing'], ['real', 'adjacent']];
  const grams = A.ngrams(streams, 2, skip);
  assert.deepEqual([...grams], [['real adjacent', 1]]);
  assert.equal(A.collocations([streams[0]], 1, skip).pairMap.size, 0);
  assert.equal(A.collocations([streams[0]], 2, skip).pairMap.get('healing|||ritual'), 1);
  const result = A.collocations([streams[1]], 3, skip);
  assert.equal(result.pairMap.size, 0);
  assert.equal(result.freq.get('ritual'), 1);
  assert.equal(result.totalTokens, 2);
  assert.equal(A.collocations([streams[1]], 4, skip).pairMap.get('healing|||ritual'), 1);
  assert.equal(A.ngrams([streams[0]], 2).get('ritual and'), 1);
  assert.equal(A.ngrams([streams[0]], 3, skip).size, 0);
  assert.equal(A.ngrams([['and', 'the']], 2, skip).size, 0);
  assert.equal(A.collocations([['and', 'the']], 2, skip).totalTokens, 0);
});

test('all 16 independent text source combinations preserve record boundaries', () => {
  const sample = { ...post, comments: [
    { id: 'parent', text: 'root', replies: [{ id: 'nested', text: 'nested' }] },
    { id: 'flat', parentCommentId: 'parent', text: 'flat' },
    { id: 'nested', parentCommentId: 'parent', text: 'nested' }
  ] };
  const keys = ['captions','comments','replies','alt'];
  const ids = [['p1:caption'],['parent'],['nested','flat'],['p1:media:0:alt']];
  for (let mask=0; mask<16; mask++) {
    const selected = keys.filter((_, i) => mask & (1 << i));
    const docs = A.buildDocuments([sample], selected);
    assert.deepEqual(docs.map(d=>d.recordId), ids.filter((_, i)=>mask & (1 << i)).flat());
    for (const reply of docs.filter(d=>d.sourceType==='Reply')) assert.equal(reply.parentCommentId,'parent');
    assert.equal(A.kwic(docs, 'nested flat', 6, false).length, 0);
  }
});

test('Unicode separates case from boundaries and preserves original UTF-16 offsets', () => {
  const text = "🙏 Café cafe\u0301 naïve 무당 무당 K-pop don’t July4th @a.b 2026 سَلَام";
  const lower = A.tokenize(text, true, 'unicode', true, 'r1');
  const exact = A.tokenize(text, false, 'unicode', true, 'r1');
  assert.deepEqual(lower.map(t=>t.key), ['café','café','naïve','무당','무당','k','pop','don','t','july','th','a','b','سَلَام']);
  assert.equal(exact[0].key, 'Café');
  for (const [i,t] of lower.entries()) {
    assert.equal(t.position, i);
    assert.equal(t.recordId, 'r1');
    assert.equal(text.slice(t.start,t.end), t.original);
    assert.equal(t.start,exact[i].start);
    assert.equal(t.end,exact[i].end);
  }
  assert.deepEqual(A.tokenize("K-pop don’t July4th naïve"), ['k-pop',"don't",'july4th','nai','ve']);
});

test('KWIC matches normalized phrases but shows original text and punctuation', () => {
  const text = '🌏 Café, 무당! K-pop 🙏';
  for (const profile of ['legacy', 'unicode']) {
    const [line] = A.kwic([{text}], 'café 무당', 6, false, 100, profile);
    assert.equal(line.hit,'Café, 무당');
    assert.equal(line.left+line.hit+line.right,text);
    assert.equal(text.slice(line.start,line.end),line.hit);
    assert.equal(A.kwic([{text}], 'café', 6, true, 100, profile).length,0);
  }
  assert.equal(A.kwic([{text}],'k pop',6,false,100,'unicode')[0].hit,'K-pop');
  assert.equal(A.kwic([{text}],'k pop',6,false,100,'legacy').length,0);
});

test('Unicode stopwords match canonical forms without silently excluding fragments', () => {
  const skipped = [];
  const words = A.parseStopwords('Café\ncafe\u0301\n무당\nK-pop\n2026', 'unicode', skipped);
  assert.deepEqual([...words],['café','무당']);
  assert.deepEqual(skipped,['K-pop','2026']);
  assert(words.has(A.stopwordKey('CAFÉ','unicode')));
  assert(!words.has(A.stopwordKey('cafe','unicode')));
});

test('linguistic joins internal punctuation and normalizes variants', () => {
  assert.deepEqual(A.tokenize("Café 무당 K‑Pop don’t 'a' --hello- 2026", true, 'linguistic'),
    ['café','무당','k-pop',"don't",'a','hello']);
  assert.deepEqual(A.tokenize("K-pop don’t", false, {hyphens:true}), ['K-pop','don','t']);
});
test('social preserves distinct tags, handles, numbers and emoji sequences', () => {
  assert.deepEqual(A.tokenize("무당 #무당 #한국_1 @Shaman.Mudang. July4th 2026 🙏🏽❤️👨‍👩‍👧‍👦🇰🇷1️⃣",true,'social'),
    ['무당','#무당','#한국_1','@shaman.mudang','july4th','2026','🙏🏽','❤️','👨‍👩‍👧‍👦','🇰🇷','1️⃣']);
  assert.deepEqual(A.tokenize('2026 #한국_1 @a.b 🙏🏽',true,{hashtags:true}), ['#한국_1','a','b']);
});
test('custom rules apply to stopwords and KWIC without changing source offsets', () => {
  const rules = {...A.options('social'),ignoreDiacritics:true};
  const skipped = [];
  assert.deepEqual([...A.parseStopwords('#CAFÉ\n@A.b\nK‑Pop\nno!',rules,skipped)], ['#cafe','@a.b','k-pop']);
  assert.deepEqual(skipped,['no!']);
  const doc = {text:'🙏🏽 #Café K‑Pop 무당'};
  const [line] = A.kwic([doc],'#cafe k-pop',1,false,100,rules);
  assert.equal(line.hit,'#Café K‑Pop');
  assert.equal(doc.text.slice(line.start,line.end),line.hit);
  assert.deepEqual(A.tokenize(doc.text,true,rules),['🙏🏽','#cafe','k-pop','무당']);
  assert.equal(A.kwic([doc],'cafe',1,false,100,rules).length,0);
});

test('rates keep raw token and record denominators even for empty and excluded records', () => {
  const corpus = [['the','무당','무당'],['the'],[],['무당','and']];
  const all = A.wordStats(corpus);
  const filtered = A.wordStats(corpus,new Set(['the','and']));
  assert.deepEqual(filtered, {total:6, retained:3, removed:3, records:4, types:3,
    rows:[{rank:1,term:'무당',count:3,records:2,perMillion:500000,rangePercent:50}]});
  assert.deepEqual(all.rows[0], filtered.rows[0]);
  assert.deepEqual(A.wordStats([]).rows, []);
  assert.deepEqual(A.wordStats([[],['a']], new Set(['a'])).rows, []);
});

test('word filters and sorting preserve original ranks and CSV covers all matching pages', () => {
  const terms = Array.from({length:115}, (_,i) => 'word'+i);
  const {rows} = A.wordStats([terms,['word2','word1','word1','other','other']]);
  const selected = A.selectWords(rows,{query:'word',minCount:2,minRange:2,sort:'count',direction:1});
  assert.deepEqual(selected.map(r=>r.term),['word2','word1']);
  assert.equal(selected[0].rank,3);
  assert.equal(A.selectWords(rows,{minRange:2}).length,2);
  assert.equal(A.selectWords(rows,{minCount:2}).length,3);
  const csv = A.wordCsv(A.selectWords(rows,{query:'word',sort:'term'}));
  assert.equal(csv.trim().split('\r\n').length,116);
  assert(csv.includes('"word99"'));
  assert(!csv.includes('"other"'));
  assert.equal(rows[0].term,'word1');
});

test('KWIC covers all occurrences and preserves overlapping phrases across pages', () => {
  const docs = Array.from({length:105}, (_,id) => ({id,recordId:'same',text:'go go go'}));
  const lines = A.kwic(docs,'go go',3,false);
  assert.equal(lines.length,210);
  assert.equal(new Set(lines.map(x=>x.doc)).size,105);
  assert.equal(lines.at(-1).position,1);
  assert.equal(lines.at(-1).number,210);
  assert.equal(A.kwicCsv(lines).trim().split('\r\n').length,211);
  const sample = A.kwicView(lines,'archive',40,'class');
  assert.equal(new Set(sample).size,40);
  assert.deepEqual(sample,A.kwicView(lines,'archive',40,'class'));
  assert.notDeepEqual(sample,A.kwicView(lines,'archive',40,'other'));
  assert.deepEqual(new Set(A.kwicView(lines,'right',40,'class')),new Set(sample));
  assert.equal(A.kwicView(lines,'archive',0).length,210);
  assert.equal(A.kwicView(lines,'archive',999).length,210);
});

test('KWIC sorts by nearest left and right tokens with stable archive order', () => {
  const docs = ['a Zed Go beta','b amy go zulu','z Amy go alpha'].map(text=>({text}));
  const hits = A.kwic(docs,'go',4,false);
  assert.deepEqual(A.kwicView(hits,'left').map(x=>x.number),[2,3,1]);
  assert.deepEqual(A.kwicView(hits,'right').map(x=>x.number),[3,1,2]);
  assert.deepEqual(hits.map(x=>x.number),[1,2,3]);
});

test('KWIC CSV preserves multilingual context, quotes, line breaks and guards spreadsheet formulas', () => {
  const hits = A.kwic([{text:'=1, "무당"\n@Name.abc here',recordId:'c1',sourceType:'Reply'}], '@name.abc',3,false,Infinity,'social');
  const csv = A.kwicCsv(hits);
  assert(csv.includes('"Reply","c1"'));
  assert(csv.includes('"\'=1, ""무당""\n","\'@Name.abc"," here"'));
});

test('AntConc Default (4.4.3) separates combining marks and preserves distinct spellings', () => {
  const profile = 'antconc443';
  const jamo = '무당'.normalize('NFD');
  const text = "Café Cafe\u0301 naïve nai\u0308ve שָׁלוֹם 무당 " + jamo + " #K-pop don't 2026";
  assert.deepEqual(A.tokenize(text,true,profile),['café','cafe','naïve','nai','ve','ש','לו','ם','무당',jamo,'k','pop','don','t']);
  assert.deepEqual(A.tokenize('MuDang 무당 '+jamo,false,profile),['MuDang','무당',jamo]);
  assert.equal(A.searchKey(jamo,profile,false),jamo);
  assert.equal(A.kwic([{text}],'무당',6,false,Infinity,profile).length,1);
  assert.equal(A.kwic([{text}],'무당',6,false,Infinity,'unicode').length,2);
  const skipped = [];
  assert.deepEqual([...A.parseStopwords('무당\n'+jamo+'\nCafe\u0301',profile,skipped)],['무당',jamo]);
  assert.deepEqual(skipped,['Cafe\u0301']);
  const [hit] = A.kwic([{text:'🙏🏽 Café!'}],'café',6,false,Infinity,profile);
  assert.deepEqual([hit.start,hit.end,hit.hit],[5,9,'Café']);
});

test('complete contexts require a full window independently at each endpoint', () => {
  const rows = [['a','x','b','c'],['a','b']];
  const skip = w=>w==='x';
  const original = A.collocations(rows,2,skip);
  assert.deepEqual(original,A.collocations(rows,2,skip,'available'));
  assert.equal(original.pairMap.get('a|||b'),2);
  const full = A.collocations(rows,2,skip,'complete');
  assert.deepEqual(Object.fromEntries(full.pairMap),{'a|||b':1,'b|||a':1,'c|||b':1});
  assert.throws(()=>A.collocations(rows,2,skip,'invalid'));
});

test('self matches contribute to the MI denominator without creating a displayed pair', () => {
  const stats=A.collocations([['a','a','b','c']],2,undefined,'complete');
  assert.equal(stats.pairMap.has('a|||a'),false);
  assert.equal(stats.contextTotals.get('a'),4);
  const count=stats.pairMap.get('a|||b');
  assert.equal(count,2);
  assert.equal(A.pmi(stats,'a','b',count),2);
  assert.equal(A.antconcMI(stats,'a','b',count),1);
});

test('KWIC applies the selected span to the original text and CSV without moving the hit', () => {
  const docs=[{id:'1',text:'😀 alpha thank-you, one two three four'},{id:'2',text:'five'}];
  const run=mode=>A.kwic(docs,'thank you',3,false,Infinity,'antconc443',mode);
  const [full]=run(), [short]=run('antconc443');
  assert.deepEqual(run(),run('symmetric'));
  assert.equal(full.right,', one two three');
  assert.deepEqual(short,{...full,right:', one'});
  assert.ok(A.kwicCsv([short]).includes(', one"'));
  assert.equal(A.kwic(docs,'thank you one two',3,false,Infinity,'antconc443','antconc443')[0].right,'');
  assert.throws(()=>run('unknown'));
});
