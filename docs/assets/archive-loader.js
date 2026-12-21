window.ArchiveLoader = (() => {
  'use strict';
  let pending;

  async function read(path) {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
    return response.json();
  }

  // The uploader writes this image only after verifying every object through CloudFront.
  function mediaReady() {
    return new Promise(resolve => {
      const marker = new Image();
      const timeout = setTimeout(() => resolve(false), 5000);
      marker.onload = marker.onerror = () => {
        clearTimeout(timeout);
        resolve(marker.naturalWidth === 1 && marker.naturalHeight === 1);
      };
      marker.src = ArchiveMedia.url('media/helenasoholm/ready-20261221-v1.png');
    });
  }

  async function assemble() {
    const archive = await read('data/archive.json');
    if (archive.collections.some(c => c.id === 'helenasoholm')) return archive;
    if (!await mediaReady()) return archive;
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
