const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = path => fs.readFileSync('docs/'+path, 'utf8');
const data = JSON.parse(read('data/baby-mudang-20261221.json'));
const account = 'the.baby.mudang';

for (const ready of [false, true]) test('Baby Mudang media ready = '+ready, async () => {
  const base = JSON.parse(read('data/archive.json'));
  const old = base.collections.find(c => c.id === account).posts;
  const ctx = vm.createContext({
    document: {addEventListener() {}}, setTimeout, clearTimeout, AbortSignal,
    Image: class {
      set src(url) {
        this.naturalWidth = this.naturalHeight = url.includes('/helenasoholm/') || ready ? 1 : 0;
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
  const posts = archive.collections.find(c=>c.id===account).posts;
  assert(archive.collections.some(c=>c.id==='helenasoholm'));
  const expected = new Set(old.concat(ready ? data : []).map(p=>p.id));
  assert.equal(posts.length,expected.size);
  assert.deepEqual(new Set(posts.map(p=>p.id)),expected);
  if (!ready) return;
  const assets = new Set(), ids = new Set();
  let replies = 0;
  for (const source of data) {
    const p = posts.find(x=>x.id===source.id);
    assert.equal(p.instagramMetadata.recoveryStatus,'recovered');
    const html = ctx.render(p);
    for (const path of [p.thumbnailUrl,...p.media.map(m=>m.localPath)]) {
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
  assert.equal(assets.size,404);
  assert.equal(ids.size,1569);
  assert.equal(replies,904);
});
