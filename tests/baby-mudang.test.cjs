const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = path => fs.readFileSync('docs/'+path, 'utf8');
for (const [account, file, files, comments, nested] of [
  ['hwaranghealer', 'hwaranghealer', 215, 189, 38],
  ['the.baby.mudang', 'baby-mudang', 404, 1569, 904],
  ['shaman.mudang', 'shaman-mudang', 118, 164, 19]
]) {
const data = account === 'hwaranghealer' ? JSON.parse(read('data/hwaranghealer.json')).posts : JSON.parse(read('data/'+file+'-20261221.json'));

if (account === 'shaman.mudang') {
  data.push(...JSON.parse(read('data/shaman-mudang-reels-20261221.json')));
  assert.equal(new Set(data.map(p => p.id)).size, 51);
}

for (const ready of [false, true]) test(account+' media ready = '+ready, async () => {
  const base = JSON.parse(read('data/archive.json'));
  const old = base.collections.find(c => c.id === account)?.posts || [];
  const ctx = vm.createContext({
    document: {addEventListener() {}}, setTimeout, clearTimeout, AbortSignal,
    Image: class {
      set src(url) {
        this.naturalWidth = this.naturalHeight = !url.includes('/'+account+'/') || ready ? 1 : 0;
        this.onload();
      }
    },
    fetch: async path => ({ok:true,json:async()=>JSON.parse(read(path))})
  });
  ctx.window = ctx;
  for (const file of ['media-url','post-metadata','archive-loader','app']) {
    vm.runInContext(read('assets/'+file+'.js').replace(/\}\)\(\);\s*$/, file === 'app'
      ? 'window.render = p => {els.dialogContent={querySelectorAll:()=>[]};renderDialog(p);return els.dialogContent.innerHTML}; window.tree=buildCommentTree;})();'
      : '})();'), ctx);
  }
  const archive = await ctx.PostMetadata.attach(await ctx.ArchiveLoader.load());
  const posts = archive.collections.find(c=>c.id===account)?.posts || [];
  assert(archive.collections.some(c=>c.id==='helenasoholm'));
  const expected = new Set(old.concat(ready ? data : []).map(p=>p.id));
  assert.equal(posts.length,expected.size);
  assert.deepEqual(new Set(posts.map(p=>p.id)),expected);
  if (account === 'hwaranghealer') {
    const all = ctx.ArchiveLoader.flatten(archive);
    assert.equal(all.length, new Set(all.map(p=>p.id)).size);
    assert.equal(all.filter(p=>p.collectionIds.includes('the.baby.mudang')).length,315);
    const selected = ctx.ArchiveLoader.flatten(archive, account).filter(p=>p.collectionIds.includes(account));
    assert.equal(selected.length, ready ? 143 : 0);
    assert(selected.every(p=>p.collectionId===account));
    for (const id of ['DQhfZz1kXn0','DK8NcX2Seu5']) {
      assert.equal(selected.filter(p=>p.id===id).length, ready ? 1 : 0);
      assert.equal(all.filter(p=>p.id===id).length,1);
    }
  }
  if (!ready) return;
  const assets = new Set(), ids = new Set();
  let replies = 0;
  for (const source of data) {
    const p = posts.find(x=>x.id===source.id);
    assert.equal(p.instagramMetadata.recoveryStatus,'recovered');
    const html = ctx.render(p);
    for (const path of [p.thumbnailUrl,...p.media.map(m=>m.localPath), ...p.comments.filter(c=>c.media).map(c=>c.media.localPath)]) {
      assert(path.startsWith('media/'+account+'/'));
      assets.add(path);
      assert(html.includes('https://d3ond2bpn3cm3y.cloudfront.net/'+path.slice(6)));
    }
    const roots = ctx.tree(p.comments);
    assert.equal(roots.length,p.comments.filter(c=>!c.parentCommentId).length);
    assert.equal((html.match(/<li class="comment">/g)||[]).length,p.comments.length);
    for (const root of roots) {
      assert(!root.parentCommentId);
      ids.add(root.id);
      for (const child of root.replies) {
        assert.equal(child.parentCommentId,root.id);
        assert(child.commentUrl.includes('/c/'+root.id+'/r/'+child.id));
        ids.add(child.id);
        replies++;
      }
    }
  }
  assert.equal(assets.size,files);
  assert.equal(ids.size,comments);
  assert.equal(replies,nested);
});
}
