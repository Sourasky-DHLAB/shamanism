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
    const [helenaReady] = await Promise.all([
      !archive.collections.some(c => c.id === 'helenasoholm') &&
        mediaReady('media/helenasoholm/ready-20261221-v1.png'),
      expand(archive, 'the.baby.mudang', 'Baby Mudang', 195,
        'data/baby-mudang-20261221.json', 'media/the.baby.mudang/ready-20261221-195.png'),
      expand(archive, 'shaman.mudang', 'Shaman Mudang', 24,
        'data/shaman-mudang-20261221.json', 'media/shaman.mudang/ready-20261221-24.png'),
      expand(archive, 'shaman.mudang', 'Shaman Mudang', 27,
        'data/shaman-mudang-reels-20261221.json', 'media/shaman.mudang/ready-20261221-27.png')
    ]);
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

  // Use the same collection snapshot for browsing and CSV export.
  return { load: () => pending ??= assemble() };
})();
