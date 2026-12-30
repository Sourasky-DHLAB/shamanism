window.ArchiveLoader = (() => {
  'use strict';
  let pending;

  async function read(path) {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
    return response.json();
  }

  // The uploader writes this image only after verifying every object through CloudFront.
  function mediaReady(path) {
    return new Promise(resolve => {
      const marker = new Image();
      const timeout = setTimeout(() => resolve(false), 5000);
      marker.onload = marker.onerror = () => {
        clearTimeout(timeout);
        resolve(marker.naturalWidth === 1 && marker.naturalHeight === 1);
      };
      marker.src = ArchiveMedia.url(path);
    });
  }

  async function expand(archive, account, name, count, path, marker) {
    const collection = archive.collections.find(c => c.id === account);
    if (!collection || !await mediaReady(marker)) return;
    try {
      const additions = await read(path);
      if (!Array.isArray(additions) || additions.length !== count ||
          new Set(additions.map(p => p.id)).size !== count ||
          additions.some(p => !p.id || p.username !== collection.username)) {
        throw new Error('Unexpected posts for ' + name);
      }
      const existing = new Set(collection.posts.map(p => p.id));
      collection.posts = collection.posts.concat(additions.filter(p => !existing.has(p.id)))
        .sort((a, b) => Date.parse(b.datePosted) - Date.parse(a.datePosted));
    } catch (error) {
      archive.notice = [archive.notice, 'Additional ' + name + ' posts could not be loaded. Refresh to retry.'].filter(Boolean).join(' ');
    }
  }

  async function assemble() {
    const archive = await read('data/archive.json');
    // Phase 5B: verified CloudFront recovery, keyed by exact Instagram media ID.
    const recovered = {
      "3459840353446193165": "DAD0nmKuJDa-02.webp",
      "3457154359040166542": "C_6R5KgSEqO-00.mp4",
      "3445624476366596127": "C_RUTXQuTje-00.jpg",
      "3445624476358281300": "C_RUTXQuTje-01.jpg",
      "3445624476358367756": "C_RUTXQuTje-02.jpg",
      "3440395099525724102": "C--vR9NOykA-00.jpg",
      "3440395099517286156": "C--vR9NOykA-01.jpg",
      "3440395099634772073": "C--vR9NOykA-02.jpg",
      "2632899758004189109": "CSJ8GFVDTe1-00.mp4",
      "2632890900774936217": "CSJ6FMZDF6Z-00.mp4",
      "2631364434503430337": "CSEfAL5LHDB-00.jpg",
      "2630010357872066068": "CR_rHxwj_4U-00.mp4",
      "2534476610561432890": "CMsRQyQDN06-00.mp4",
      "2534422661678618869": "CMsE_ucDdj1-00.mp4",
      "2467164074557149032": "CI9IKd6lY9o-00.jpg",
      "2398044029734183976": "CFHkFb0DWQo-00.mp4",
      "2062800651390677646": "BygikNklfKO-00.mp4"
    };
    const shaman = archive.collections.find(c => c.id === 'shaman.mudang');
    for (const post of shaman?.posts || []) {
      for (const media of post.media || []) {
        const file = recovered[media.id];
        if (!media.localPath && file && file.startsWith(`${post.id}-${String(media.index).padStart(2, '0')}.`)) {
          media.localPath = 'media/shaman.mudang/recovery-5b-v1/' + file;
        }
      }
    }
    const [helenaReady, healerReady] = await Promise.all([
      !archive.collections.some(c => c.id === 'helenasoholm') &&
        mediaReady('media/helenasoholm/ready-20261221-v1.png'),
      !archive.collections.some(c => c.id === 'hwaranghealer') &&
        mediaReady('media/hwaranghealer/ready-20261221-143.png'),
      expand(archive, 'the.baby.mudang', 'Baby Mudang', 195,
        'data/baby-mudang-20261221.json', 'media/the.baby.mudang/ready-20261221-195.png'),
      expand(archive, 'shaman.mudang', 'Shaman Mudang', 24,
        'data/shaman-mudang-20261221.json', 'media/shaman.mudang/ready-20261221-24.png'),
      expand(archive, 'shaman.mudang', 'Shaman Mudang', 27,
        'data/shaman-mudang-reels-20261221.json', 'media/shaman.mudang/ready-20261221-27.png')
    ]);
    if (healerReady) {
      try {
        const healer = await read('data/hwaranghealer.json');
        const baby = archive.collections.find(c => c.id === 'the.baby.mudang');
        const existing = new Set(archive.collections.flatMap(c => c.posts.map(p => p.id)));
        if (healer.id !== 'hwaranghealer' || healer.posts.length !== 141 ||
            new Set(healer.posts.map(p => p.id)).size !== 141 ||
            healer.posts.some(p => !p.id || existing.has(p.id)) ||
            new Set(healer.sharedPostIds).size !== 2 ||
            !healer.sharedPostIds.every(id => baby?.posts.some(p => p.id === id))) {
          throw new Error('Unexpected Hwarang Healer collection');
        }
        archive.collections.push(healer);
      } catch (error) {
        archive.notice = [archive.notice, 'Hwarang Healer could not be loaded. Refresh to retry.'].filter(Boolean).join(' ');
      }
    }
    if (!helenaReady) return archive;
    try {
      const collection = await read('data/helenasoholm.json');
      if (collection.id !== 'helenasoholm' || !Array.isArray(collection.posts)) {
        throw new Error('Unexpected Helena Soholm collection');
      }
      archive.collections.push(collection);
    } catch (error) {
      archive.notice = [archive.notice, 'Helena Soholm could not be loaded. Refresh to retry.'].filter(Boolean).join(' ');
    }
    return archive;
  }

  // A shared post has one record and can match several collection filters.
  function flatten(archive, selected = '') {
    const shared = new Map();
    for (const c of archive.collections) {
      for (const id of c.sharedPostIds || []) shared.set(id, c);
    }
    return archive.collections.flatMap(c => c.posts.map(post => {
      const other = shared.get(post.id);
      const groups = other ? [c, other] : [c];
      const labels = selected && groups.some(g => g.id === selected)
        ? groups.filter(g => g.id === selected) : groups;
      return { ...post, collectionIds: groups.map(g => g.id),
        collectionId: labels.map(g => g.id).join(' | '),
        collectionTitle: labels.map(g => g.title).join(' | ') };
    }));
  }

  return { load: () => pending ??= assemble(), flatten };
})();
