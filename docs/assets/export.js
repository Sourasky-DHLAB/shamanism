(() => {
  const els = {};


  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    els.exportBtn = document.querySelector('#export-csv');
    els.exportFormat = document.querySelector('#export-format');
    if (!els.exportBtn || !els.exportFormat) return;
    els.exportBtn.addEventListener('click', exportCurrentCollection);
  }

  const musicHeaders = ['audio_status','track_title','artist_or_audio_credit','audio_id','audio_lookup_utc_date',
    'audio_unavailability_reason','archive_audio_post_count','audio_across_accounts','related_post_shortcodes'];
  const provenanceHeaders = [...musicHeaders,
    'post_collected_at','post_location','original_publisher','collaborators',
    'tagged_accounts','caption_mentions','instagram_hashtags','metadata_status',
    'metadata_retrieved_at','metadata_note','original_publisher_url','collaborator_urls',
    'tagged_account_urls','caption_mention_urls','instagram_hashtag_urls',
    'audio_source','audio_note','related_post_labels','related_post_archive_urls'];

  const join = values => values.join(' | ');
  const accountUrl = name => 'https://www.instagram.com/' + encodeURIComponent(name) + '/';
  const urls = names => join((names || []).map(accountUrl));
  const accounts = names => names == null ? 'Not recovered' : names.length ? join(names) : 'None returned';
  function safeField(value) {
    const text = String(value ?? '');
    return /^\s*[=+@-]/u.test(text) ? "'" + text : text;
  }

  function provenanceCells(post, audio) {
    const m = audio?.info(post.id) || {status:'Metadata unavailable'};
    const meta = post.instagramMetadata;
    const tags = meta?.hashtags || [];
    const peers = m.others || [];
    return [
      m.status,m.title,m.credit,m.audio,m.date,m.reason,m.audio ? peers.length+1 : '',
      m.audio ? (m.cross ? 'yes' : 'no') : '',join(peers),
      post.collectedAt, (post.location || []).join(', ') || 'Not supplied',
      meta?.ownerUsername || 'Not recovered', accounts(meta?.collaborators),
      accounts(meta?.taggedUsers), accounts(meta?.mentions),
      !meta ? 'Not recovered' : tags.length ? join(tags.map(t=>'#'+t)) : 'None found in the available caption or metadata.',
      meta?.recoveryStatus || 'Not recovered', meta?.retrievedAt,
      meta ? window.PostMetadata.sourceNote(meta) : '',
      meta?.ownerUsername ? accountUrl(meta.ownerUsername) : '',
      urls(meta?.collaborators), urls(meta?.taggedUsers), urls(meta?.mentions),
      join(tags.map(t=>'https://www.instagram.com/explore/tags/'+encodeURIComponent(t)+'/')),
      m.source, m.note, join(m.relatedLabels || []),
      join(peers.map(code=>new URL('#post='+encodeURIComponent(code), window.location.href).href))
    ].map(safeField);
  }

  function exportCurrentCollection() {
    const {posts,audio} = window.archiveExport();
    if (!posts.length) return;
    const mode = els.exportFormat.value;
    const csv = mode==='music' ? buildMusicCsv(posts,audio) :
      mode==='post' ? buildPostCsv(posts,audio) : buildCommentCsv(posts,audio);
    downloadText(csv,makeFilename(mode),'text/csv;charset=utf-8;');
  }

  function buildMusicCsv(posts,audio) {
    const rows=[['collection_id','collection_title','shortcode','post_date','post_type','post_url',...provenanceHeaders,'post_media_count']];
    for (const p of posts) {
      const fields=[p.collectionId,p.collectionTitle,p.shortcode||p.id,p.datePosted,p.contentType,p.url];
      rows.push([...fields.map(safeField),...provenanceCells(p,audio),(p.media || []).length]);
    }
    return '\uFEFF'+rows.map(toCsvRow).join('\r\n');
  }

  function buildCommentCsv(posts,audio) {
    const headers = [
      'collection_id','collection_title','post_id','shortcode','post_date','post_type','post_username','post_url','post_caption','post_likes','post_comments_reported','post_comments_preserved','post_media_count','comment_username','comment_date','comment_text','comment_likes','comment_replies_reported','comment_url','research_notes','research_tags',...provenanceHeaders
    ];

    const rows = [headers];
    for (const post of posts) {
      const comments = post.comments || [];
      const provenance = provenanceCells(post,audio);
      if (!comments.length) {
        rows.push([
          post.collectionId, post.collectionTitle, post.id, post.shortcode || post.id, post.datePosted, post.contentType, post.username,
          post.url, post.caption, post.likes, post.commentsReported, post.commentsPreserved, (post.media || []).length,
          '', '', '', '', '', '', ...annotationCells(post), ...provenance
        ]);
        continue;
      }
      for (const comment of comments) {
        rows.push([
          post.collectionId, post.collectionTitle, post.id, post.shortcode || post.id, post.datePosted, post.contentType, post.username,
          post.url, post.caption, post.likes, post.commentsReported, post.commentsPreserved, (post.media || []).length,
          comment.username, comment.date, comment.text, comment.likes, comment.repliesReported, comment.userUrl || '', ...annotationCells(post), ...provenance
        ]);
      }
    }
    return rows.map(toCsvRow).join('\r\n');
  }

  function buildPostCsv(posts,audio) {
    const headers = [
      'collection_id','collection_title','post_id','shortcode','post_date','post_type','post_username','post_url','post_caption','post_likes','post_comments_reported','post_comments_preserved','post_media_count','comments_count','comments_usernames','comments_dates','comments_text','research_notes','research_tags',...provenanceHeaders
    ];

    const rows = [headers];
    for (const post of posts) {
      const comments = post.comments || [];
      rows.push([
        post.collectionId,
        post.collectionTitle,
        post.id,
        post.shortcode || post.id,
        post.datePosted,
        post.contentType,
        post.username,
        post.url,
        post.caption,
        post.likes,
        post.commentsReported,
        post.commentsPreserved,
        (post.media || []).length,
        comments.length,
        comments.map(c => c.username).filter(Boolean).join(' | '),
        comments.map(c => c.date).filter(Boolean).join(' | '),
        comments.map(c => `${c.username ? `@${c.username}: ` : ''}${c.text || ''}`).join(' || '),
        ...annotationCells(post), ...provenanceCells(post,audio)
      ]);
    }
    return rows.map(toCsvRow).join('\r\n');
  }

  function annotationCells(post) {
    const row = window.ResearchUI?.annotation(post);
    return [row?.notes || '', JSON.stringify(row?.tags || [])];
  }

  function toCsvRow(values) {
    return values.map(v => {
      const text = v === null || v === undefined ? '' : String(v);
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }).join(',');
  }

  function makeFilename(mode) {
    const date = new Date().toISOString().slice(0, 10);
    const collectionSelect = document.querySelector('#collection-filter');
    const selected = collectionSelect?.value
      ? collectionSelect.selectedOptions?.[0]?.textContent || collectionSelect.value
      : 'all-collections';
    const name = sanitize(selected);
    const suffix = mode === 'music' ? 'music' : mode === 'post' ? 'posts' : 'comments';
    return `${name}-${suffix}-${date}.csv`;
  }

  function sanitize(value) {
    return String(value || 'collection')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'collection';
  }

  function downloadText(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
})();
