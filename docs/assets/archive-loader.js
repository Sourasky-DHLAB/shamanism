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

  async function assemble() {
    const archive = await read('data/archive.json');
    const baby = archive.collections.find(c => c.id === 'the.baby.mudang');
    const [helenaReady, babyReady] = await Promise.all([
      !archive.collections.some(c => c.id === 'helenasoholm') &&
        mediaReady('media/helenasoholm/ready-20261221-v1.png'),
      baby && mediaReady('media/the.baby.mudang/ready-20261221-195.png')
    ]);
    if (babyReady) {
      try {
        const additions = await read('data/baby-mudang-20261221.json');
        if (additions.length !== 195 || new Set(additions.map(p => p.id)).size !== 195 ||
            additions.some(p => !p.id || p.username !== baby.username)) {
          throw new Error('Unexpected Baby Mudang posts');
        }
        const existing = new Set(baby.posts.map(p => p.id));
        baby.posts = baby.posts.concat(additions.filter(p => !existing.has(p.id)))
          .sort((a, b) => Date.parse(b.datePosted) - Date.parse(a.datePosted));
      } catch (error) {
        archive.notice = [archive.notice, 'Additional Baby Mudang posts could not be loaded. Refresh to retry.'].filter(Boolean).join(' ');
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

  // Use the same collection snapshot for browsing and CSV export.
  return { load: () => pending ??= assemble() };
})();
