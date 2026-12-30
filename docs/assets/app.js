(() => {
  const state = { archive: null, posts: [], filtered: [], query: '', page: 1, pageSize: 24 };
  const els = {};

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    Object.assign(els, {
      music: document.querySelector('#music-controls'),
      query: document.querySelector('#query'),
      collection: document.querySelector('#collection-filter'),
      type: document.querySelector('#type-filter'),
      sort: document.querySelector('#sort-filter'),
      from: document.querySelector('#date-from'),
      to: document.querySelector('#date-to'),
      commentsOnly: document.querySelector('#comments-only'),
      clear: document.querySelector('#clear-filters'),
      stats: document.querySelector('#stats'),
      results: document.querySelector('#results'),
      count: document.querySelector('#result-count'),
      empty: document.querySelector('#empty-state'),
      pagination: document.querySelector('#pagination'),
      previousPage: document.querySelector('#previous-page'),
      nextPage: document.querySelector('#next-page'),
      jumps: document.querySelectorAll('.page-jump'),
      pageStatus: document.querySelector('#page-status'),
      notice: document.querySelector('#notice'),
      dialog: document.querySelector('#post-dialog'),
      dialogContent: document.querySelector('#dialog-content'),
      closeDialog: document.querySelector('#close-dialog')
    });

    bindEvents();
    await window.ResearchUI?.init({ changed: applyFilters });
    try {
      const audio = window.AudioProvenance?.load();
      state.archive = await ArchiveLoader.load();
      await window.PostMetadata?.attach(state.archive);
      state.posts = ArchiveLoader.flatten(state.archive);
      state.audio = window.AudioProvenance?.create(state.posts, await audio);
      els.music.disabled = !state.audio?.ready;
      if (els.music.disabled) {
        for (const el of els.music.elements) el.value = '';
        document.querySelector('#music-help').textContent = 'Music metadata could not be loaded. Refresh to retry.';
        const format = document.querySelector('#export-format');
        format.querySelector('option[value="music"]').disabled = true;
        if (format.value === 'music') format.value = 'post';
      }
      window.ResearchUI?.setPosts(state.posts);
      populateFilters();
      renderStats();
      if (state.archive.notice) {
        els.notice.textContent = state.archive.notice;
        els.notice.hidden = false;
      }
      applyFilters();
      openFromHash();
    } catch (error) {
      els.notice.textContent = `${error.message}. Open this site through a local web server rather than directly from the file system.`;
      els.notice.hidden = false;
    }
  }

  // Export the current ordered matches, with collection labels scoped to the selection.
  window.archiveExport = () => {
    const selected = els.collection.value;
    const scoped = selected && new Map(ArchiveLoader.flatten(state.archive,selected).map(p=>[p.id,p]));
    return {posts:scoped ? state.filtered.map(p=>scoped.get(p.id)) : state.filtered.slice(), audio:state.audio};
  };

  function bindEvents() {
    [els.query, els.collection, els.type, els.sort, els.from, els.to, els.commentsOnly, ...els.music.elements]
      .forEach(el => el.addEventListener(el.tagName === 'INPUT' && el.type === 'search' ? 'input' : 'change', applyFilters));
    els.previousPage.addEventListener('click', () => goToPage(state.page - 1));
    els.nextPage.addEventListener('click', () => goToPage(state.page + 1));
    els.jumps.forEach(form => {
      const input = form.elements.namedItem('page');
      input.addEventListener('focus', () => input.select());
      form.addEventListener('submit', event => {
        event.preventDefault();
        goToPage(input.valueAsNumber);
      });
    });
    els.clear.addEventListener('click', () => {
      state.page = 1;
      window.ResearchUI?.resetFilters();
      els.query.value = '';
      for (const el of els.music.elements) el.value = '';
      els.collection.value = '';
      els.type.value = '';
      els.sort.value = 'newest';
      els.from.value = '';
      els.to.value = '';
      els.commentsOnly.checked = false;
      applyFilters();
    });
    els.dialogContent.addEventListener('click', event => {
      const link = event.target.closest('a[data-audio-post]');
      if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openPost(link.dataset.audioPost);
    });
    els.closeDialog.addEventListener('click', closeDialog);
    els.dialog.addEventListener('click', event => { if (event.target === els.dialog) closeDialog(); });
    els.dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
    window.addEventListener('hashchange', openFromHash);
  }

  function populateFilters() {
    const collections = [...state.archive.collections.map(c => [c.id, c.title])];
    for (const [id, title] of collections) els.collection.add(new Option(title, id));
    const types = [...new Set(state.posts.map(p => p.contentType).filter(Boolean))].sort();
    for (const type of types) els.type.add(new Option(type, type));
  }

  function normalize(value) {
    return String(value || '').normalize('NFKD').toLowerCase();
  }

  function searchableText(post) {
    return normalize([
      post.shortcode || post.id,
      post.caption,
      state.audio?.info(post.id).text,
      ...post.collectionIds,
      window.PostMetadata?.searchText(post),
      window.ResearchUI?.searchText(post),
      post.username,
      post.contentType,
      ...(post.location || []),
      post.altText,
      ...(post.media || []).map(m => m.altText),
      ...(post.comments || []).flatMap(c => [c.username, c.text])
    ].join(' '));
  }

  function applyFilters(event) {
    if (event?.type) state.page = 1;
    const query = normalize(els.query.value.trim());
    state.query = els.query.value.trim();
    const urlMatch = state.query.match(/^https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:[^/?#]+\/)?(?:p|reel|tv)\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/i);
    const exactCode = urlMatch?.[1] || (state.posts.some(post => (post.shortcode || post.id) === state.query) ? state.query : null);
    const terms = query.split(/\s+/).filter(Boolean);
    const from = els.from.value ? new Date(`${els.from.value}T00:00:00`) : null;
    const to = els.to.value ? new Date(`${els.to.value}T23:59:59`) : null;

    const field = name => els.music.elements.namedItem('music-' + name).value;
    const music = state.audio?.filter({
      title: field('title'), credit: field('credit'), audio: field('id'),
      status: field('status'), reuse: field('reuse')
    });
    let posts = state.posts.filter(post => {
      if (music && !music(post.id)) return false;
      const date = new Date(post.datePosted);
      const haystack = terms.length ? searchableText(post) : '';
      const matchesQuery = exactCode !== null
        ? (post.shortcode || post.id) === exactCode
        : terms.every(term => haystack.includes(term));
      return matchesQuery
        && (!window.ResearchUI || window.ResearchUI.matches(post))
        && (!els.collection.value || post.collectionIds.includes(els.collection.value))
        && (!els.type.value || post.contentType === els.type.value)
        && (!from || date >= from)
        && (!to || date <= to)
        && (!els.commentsOnly.checked || (post.comments || []).length > 0);
    });

    const sorters = {
      newest: (a, b) => new Date(b.datePosted) - new Date(a.datePosted),
      oldest: (a, b) => new Date(a.datePosted) - new Date(b.datePosted),
      likes: (a, b) => (b.likes || 0) - (a.likes || 0),
      comments: (a, b) => (b.commentsPreserved || 0) - (a.commentsPreserved || 0)
    };
    posts.sort(sorters[els.sort.value] || sorters.newest);
    if (posts.length !== state.filtered.length || posts.some((p, i) => p.id !== state.filtered[i]?.id)) state.page = 1;
    state.filtered = posts;
    document.querySelector('#export-csv').disabled = !posts.length;
    renderResults();
  }

  function renderStats() {
    const posts = state.posts.length;
    const comments = state.posts.reduce((sum, p) => sum + (p.commentsPreserved || 0), 0);
    const reported = state.posts.reduce((sum, p) => sum + (p.commentsReported || 0), 0);
    const media = state.posts.reduce((sum, p) => sum + (p.media || []).length, 0);
    const values = [
      [posts, 'Posts preserved'],
      [media, 'Media records'],
      [comments, 'Comments preserved'],
      [reported, 'Comments reported']
    ];
    els.stats.innerHTML = values.map(([value, label]) => `<div class="stat"><strong>${formatNumber(value)}</strong><span>${escapeHtml(label)}</span></div>`).join('');
  }

  function renderResults() {
    const pages = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
    state.page = Math.min(Math.max(1, state.page), pages);
    const start = (state.page - 1) * state.pageSize;
    const visible = state.filtered.slice(start, start + state.pageSize);
    els.count.textContent = state.filtered.length ? `Showing ${start + 1}–${start + visible.length} of ${state.filtered.length} matching posts (${state.posts.length} in archive)` : `0 of ${state.posts.length} posts`;
    els.pagination.hidden = pages <= 1;
    els.jumps.forEach(form => {
      const input = form.elements.namedItem('page');
      input.max = pages;
      input.value = state.page;
      form.querySelector('span').textContent = 'of ' + pages;
      form.hidden = pages <= 1;
    });
    els.previousPage.disabled = state.page === 1;
    els.nextPage.disabled = state.page === pages;
    els.pageStatus.textContent = `Page ${state.page} of ${pages}`;
    els.empty.hidden = state.filtered.length !== 0;
    els.results.innerHTML = visible.map(renderCard).join('');
    els.results.querySelectorAll('[data-post-id]').forEach(button => {
      button.addEventListener('click', () => openPost(button.dataset.postId));
    });
    installImageFallbacks(els.results);
  }

  function goToPage(page) {
    if (!Number.isInteger(page)) return;
    state.page = page;
    renderResults();
    const heading = document.querySelector('#results-heading');
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ behavior: 'auto', block: 'start' });
  }

  function renderCard(post) {
    const media = (post.media || [])[0];
    const audio = state.audio?.info(post.id);
    const credit = audio && [audio.title, audio.credit].filter(Boolean).join(' · ');
    const captionTitle = firstMeaningfulLine(post.caption) || `${post.contentType || 'Post'} ${post.shortcode}`;
    const captionRemainder = afterFirstMeaningfulLine(post.caption);
    const complete = post.commentsPreserved >= post.commentsReported;
    return `<article class="post-card">
      <div class="media-preview">
        ${renderMedia(media, post, true)}
        <span class="media-badge">${escapeHtml(post.contentType || 'Post')}${(post.media || []).length > 1 ? ` · ${(post.media || []).length}` : ''}</span>
      </div>
      <div class="card-body">
        <div class="card-meta"><span>${escapeHtml(post.collectionTitle)}</span><time datetime="${escapeAttr(post.datePosted)}">${formatDate(post.datePosted)}</time></div>
        <h3>${highlight(captionTitle, state.query)}</h3>
        ${credit ? '<p class="card-audio" dir="auto">'+escapeHtml(credit)+'</p>' : ''}
        ${captionRemainder ? `<div class="caption">${highlight(captionRemainder, state.query)}</div>` : ''}
        <span class="completeness ${complete ? '' : 'incomplete'}">${complete ? 'Comments complete for supplied count' : `${post.commentsPreserved} preserved of ${post.commentsReported} reported`}</span>
        ${window.ResearchUI?.badges(post) || ''}
        <div class="card-footer">
          <span class="metrics">♥ ${formatNumber(post.likes)} · ${formatNumber(post.commentsPreserved)} preserved comments</span>
          <button class="button secondary" data-post-id="${escapeAttr(post.id)}">View post</button>
        </div>
      </div>
    </article>`;
  }

  function renderMedia(media, post, compact = false) {
    if (!media || !(media.localPath || media.sourceUrl)) return `<div class="media-fallback">No archived media file</div>`;
    const alt = media.altText || post.altText || `Media from Instagram post ${post.shortcode}`;
    if (String(media.type).toLowerCase().includes('video')) {
      const attributes = compact ? 'muted playsinline' : 'controls playsinline';
      return `<video ${attributes} preload="metadata" poster="${escapeAttr(ArchiveMedia.url(post.thumbnailUrl || ''))}"><source src="${escapeAttr(ArchiveMedia.url(media.localPath || media.sourceUrl))}"></video><div class="media-fallback" hidden>Video unavailable</div>`;
    }
    return `<img src="${escapeAttr(ArchiveMedia.url(media.localPath || media.sourceUrl))}" alt="${escapeAttr(alt)}" loading="lazy"><div class="media-fallback" hidden>Media URL unavailable. Import a local copy for permanent display.</div>`;
  }

  function installImageFallbacks(root) {
  root.querySelectorAll('img').forEach(img => {
    const fallback = img.nextElementSibling;

    const showFallback = () => {
      img.hidden = true;
      if (fallback?.classList.contains('media-fallback')) {
        fallback.hidden = false;
      }
    };

    const hideFallback = () => {
      img.hidden = false;
      if (fallback?.classList.contains('media-fallback')) {
        fallback.hidden = true;
      }
    };

    if (img.complete) {
      if (img.naturalWidth > 0) {
        hideFallback();
      } else {
        showFallback();
      }
    } else {
      img.addEventListener('load', hideFallback, { once: true });
      img.addEventListener('error', showFallback, { once: true });
    }
  });

  root.querySelectorAll('video').forEach(video => {
    const fallback = video.nextElementSibling;

    const showFallback = () => {
      video.hidden = true;
      if (fallback?.classList.contains('media-fallback')) {
        fallback.hidden = false;
      }
    };

    const hideFallback = () => {
      video.hidden = false;
      if (fallback?.classList.contains('media-fallback')) {
        fallback.hidden = true;
      }
    };

    const revealPreviewFrame = () => {
      hideFallback();
      if (video.closest('.media-preview') && Number.isFinite(video.duration) && video.duration > 0 && video.currentTime === 0) {
        video.currentTime = Math.min(0.1, video.duration / 2);
      }
    };

    if (video.readyState >= 1) {
      revealPreviewFrame();
    } else {
      video.addEventListener('loadedmetadata', revealPreviewFrame, { once: true });
    }
    video.addEventListener('loadeddata', hideFallback, { once: true });
    video.addEventListener('seeked', hideFallback, { once: true });
    video.addEventListener('error', showFallback, { once: true });
    // The single nested source can fail without an error event on the video.
    video.querySelector('source')?.addEventListener('error', showFallback, { once: true });
    if (video.error || video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) showFallback();
  });
}

  function openPost(id) {
    const post = state.posts.find(p => p.id === id);
    if (!post || (window.ResearchUI && !window.ResearchUI.canLeave())) return;
    if (location.hash !== `#post=${encodeURIComponent(id)}`) history.pushState(null, '', `#post=${encodeURIComponent(id)}`);
    renderDialog(post);
    if (!els.dialog.open) els.dialog.showModal();
  }

  function openFromHash() {
    const match = location.hash.match(/^#post=(.+)$/);
    if (!match) return;
    const id = decodeURIComponent(match[1]);
    const post = state.posts.find(p => p.id === id);
    if (post) {
      if (window.ResearchUI && !window.ResearchUI.canLeave()) return;
      renderDialog(post);
      if (!els.dialog.open) els.dialog.showModal();
    }
  }

  function closeDialog() {
    if (window.ResearchUI && !window.ResearchUI.canLeave()) return;
    window.ResearchUI?.closeEditor();
    els.dialog.close();
    if (location.hash.startsWith('#post=')) history.pushState(null, '', location.pathname + location.search);
  }

  function renderDialog(post) {
    const comments = post.comments || [];
    const commentTree = buildCommentTree(comments);
    const gallery = (post.media || []).map((m, i) => `<figure class="media-item">${renderMedia(m, post)}<figcaption class="media-badge">${i + 1} / ${(post.media || []).length}</figcaption></figure>`).join('');
    els.dialogContent.innerHTML = `<div class="detail">
      <header class="detail-header" tabindex="-1">
        <p class="eyebrow">${escapeHtml(post.collectionTitle)} · ${escapeHtml(post.contentType)}</p>
        <h2>${escapeHtml(firstMeaningfulLine(post.caption) || post.shortcode)}</h2>
        <p class="detail-meta"><time datetime="${escapeAttr(post.datePosted)}">${formatDateTime(post.datePosted)}</time> · ${formatNumber(post.likes)} likes · <a href="${escapeAttr(post.url)}" target="_blank" rel="noopener">Original Instagram post</a></p>
      </header>
      <div class="media-gallery">${gallery || '<div class="media-item"><div class="media-fallback">No media record</div></div>'}</div>
      <h3>Caption</h3>
      <div class="detail-caption">${linkify(escapeHtml(post.caption))}</div>
      <h3>Preserved comments</h3>
      ${comments.length ? `<ul class="comment-list">${commentTree.map(renderComment).join('')}</ul>` : '<p>No separate comment records were supplied for this post.</p>'}
      <p class="completeness ${post.commentsPreserved < post.commentsReported ? 'incomplete' : ''}">${post.commentsPreserved} preserved of ${post.commentsReported} comments reported by the post export.</p>
      <h3>Provenance</h3>
      <div class="provenance">
        <div><strong>Post shortcode</strong><br>${escapeHtml(post.shortcode)}</div>
        <div><strong>Collected</strong><br>${formatDateTime(post.collectedAt)}</div>
        <div><strong>Location</strong><br>${escapeHtml((post.location || []).join(', ') || 'Not supplied')}</div>
        ${window.PostMetadata?.render(post) || ''}
        <div><strong>Media records</strong><br>${formatNumber((post.media || []).length)}</div>
        ${state.audio?.render(post.id) || ''}
      </div>
    </div>`;
    if (els.dialog.open) {
      els.dialog.scrollTop = 0;
      els.dialogContent.querySelector('.detail-header').focus({preventScroll:true});
    }
    window.ResearchUI?.mountEditor(post, els.dialogContent);
    installImageFallbacks(els.dialogContent);
  }

  function buildCommentTree(comments) {
    const nodes = new Map(comments.map(comment => [
      String(comment.id),
      { ...comment, replies: [] }
    ]));
    const roots = [];
    for (const comment of comments) {
      const node = nodes.get(String(comment.id));
      const parentId = comment.parentCommentId == null ? '' : String(comment.parentCommentId);
      const parent = parentId && parentId !== String(comment.id) ? nodes.get(parentId) : null;
      if (parent) parent.replies.push(node);
      else roots.push(node);
    }
    return roots;
  }

  function renderComment(comment) {
    return `<li class="comment">
      <div class="comment-head"><strong>${comment.userUrl ? `<a href="${escapeAttr(comment.userUrl)}" target="_blank" rel="noopener">@${escapeHtml(comment.username)}</a>` : `@${escapeHtml(comment.username)}`}</strong><time datetime="${escapeAttr(comment.date)}">${formatDateTime(comment.date)}</time></div>
      <p>${highlight(comment.text, state.query)}</p>
      ${comment.media?.type === 'GIF' && comment.media.localPath?.startsWith('media/') ?
        `<img loading="lazy" style="max-width:100%;height:auto" alt="GIF comment by @${escapeAttr(comment.username)}" src="${escapeAttr(ArchiveMedia.url(comment.media.localPath))}">` : ''}
      <small>♥ ${formatNumber(comment.likes)} · ${formatNumber(comment.repliesReported)} replies reported</small>
      ${comment.replies?.length ? `<ul class="comment-replies">${comment.replies.map(renderComment).join('')}</ul>` : ''}
    </li>`;
  }

  function firstMeaningfulLine(text) {
    return String(text || '').split(/\n+/).map(s => s.trim()).find(Boolean)?.slice(0, 100) || '';
  }

  function afterFirstMeaningfulLine(text) {
    const lines = String(text || '').split(/\n/);
    const firstIndex = lines.findIndex(line => line.trim());
    return firstIndex < 0 ? '' : lines.slice(firstIndex + 1).join('\n').trim();
  }

  function highlight(text, query) {
    const safe = escapeHtml(text || '');
    const terms = String(query || '').trim().split(/\s+/).filter(Boolean).sort((a,b) => b.length - a.length);
    if (!terms.length) return safe;
    const pattern = terms.map(escapeRegExp).join('|');
    return safe.replace(new RegExp(`(${pattern})`, 'gi'), '<mark>$1</mark>');
  }

  function linkify(text) {
    return text.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  }

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? 'Unknown date' : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  }

  function formatDateTime(value) {
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? 'Not supplied' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  function formatNumber(value) { return new Intl.NumberFormat().format(value || 0); }
  function escapeHtml(value) { return String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }
  function escapeAttr(value) { return escapeHtml(value); }
  function escapeRegExp(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
})();
