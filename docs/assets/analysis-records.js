(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AnalysisRecords = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';
  // Offsets are zero-based UTF-16 indices into the original record, end exclusive.
  function tokenize(text, normalize = true, profile = 'legacy', positions = false, recordId = null) {
    const source = String(text ?? '');
    const unicode = profile === 'unicode';
    const value = unicode || !normalize ? source : source.normalize('NFKD').toLowerCase();
    const pattern = unicode ? /\p{L}[\p{L}\p{M}]*/gu : /\p{L}[\p{L}\p{N}'’_-]*/gu;
    const tokens = [];
    // Legacy normalization can expand one source character into several units.
    let offsets;
    if (positions && !unicode && normalize && source.length !== value.length) {
      offsets = [];
      let start = 0;
      for (const char of source) {
        const end = start + char.length;
        const length = char.normalize('NFKD').toLowerCase().length;
        for (let i = 0; i < length; i++) offsets.push({ start, end });
        start = end;
      }
    }
    for (const match of value.matchAll(pattern)) {
      const word = match[0];
      const key = unicode ? unicodeKey(word, normalize) : word.replace(/’/g, "'");
      if (!positions) { tokens.push(key); continue; }
      const last = match.index + word.length - 1;
      const start = offsets ? offsets[match.index].start : match.index;
      const end = offsets ? offsets[last].end : last + 1;
      tokens.push({ recordId, position: tokens.length, start, end, original: source.slice(start, end), key });
    }
    return tokens;
  }
  function unicodeKey(word, lower) {
    const composed = word.normalize('NFC');
    return lower ? composed.toLowerCase().normalize('NFC') : composed;
  }
  function stopwordKey(word, profile) {
    return profile === 'unicode' ? unicodeKey(word, true) : word.normalize('NFKD').toLowerCase().replace(/’/g, "'");
  }
  function buildDocuments(posts, mode) {
    // Legacy single-mode callers grouped comments and replies together.
    const selected = new Set(Array.isArray(mode) ? mode :
      mode === 'both' ? ['captions', 'comments', 'replies', 'alt'] :
      mode === 'comments' ? ['comments', 'replies'] : [mode]);
    const records = [];
    for (const post of posts) {
      const add = (sourceType, recordId, text, recordAuthor, sourceDate, extra = {}) => {
        if (String(text || '').trim()) records.push({ ...post, sourceType, recordId, text: String(text), recordAuthor, sourceDate, ...extra });
      };
      if (selected.has('captions')) add('Caption', `${post.id}:caption`, post.caption, post.username, post.datePosted);
      if (selected.has('comments') || selected.has('replies')) {
        const seen = new Set();
        function visit(comments, path = 'comments', enclosingId = null) {
          (comments || []).forEach((comment, index) => {
            const id = comment.id == null || comment.id === '' ? `${path}:${index}` : String(comment.id);
            if (seen.has(id)) return;
            seen.add(id);
            const parentCommentId = comment.parentCommentId || enclosingId;
            const reply = parentCommentId != null;
            if (selected.has(reply ? 'replies' : 'comments')) {
              add(reply ? 'Reply' : 'Comment', id, comment.text, comment.username, comment.date, { parentCommentId });
            }
            visit(comment.replies, `${path}:${index}:replies`, id);
          });
        }
        visit(post.comments);
      }
      if (selected.has('alt')) {
        const media = (post.media || []).map((item, i) => ({ item, i })).filter(({ item }) => String(item.altText || '').trim());
        // The post-level description is often a copy of its first media description.
        if (!media.some(({ item }) => item.altText === post.altText)) add('Alt text', `${post.id}:alt`, post.altText, post.username, post.datePosted);
        for (const { item, i } of media) add('Alt text', `${post.id}:media:${item.id || i}:alt`, item.altText, post.username, post.datePosted);
      }
    }
    return records;
  }
  function ngrams(streams, n, exclude = () => false) {
    const counts = new Map();
    for (const tokens of streams) for (let i = 0; i <= tokens.length - n; i++) {
      const span = tokens.slice(i, i + n);
      if (span.some(exclude)) continue;
      const gram = span.join(' ');
      counts.set(gram, (counts.get(gram) || 0) + 1);
    }
    return counts;
  }
  function collocations(streams, windowSize, exclude = () => false) {
    const pairMap = new Map(), freq = new Map();
    let totalTokens = 0;
    for (const tokens of streams) {
      const eligible = tokens.filter(token => !exclude(token));
      totalTokens += eligible.length;
      eligible.forEach(token => freq.set(token, (freq.get(token) || 0) + 1));
      for (let i = 0; i < tokens.length; i++) for (let j = i + 1; j < Math.min(tokens.length, i + windowSize + 1); j++) {
        const a = tokens[i], b = tokens[j];
        if (!a || !b || a === b || exclude(a) || exclude(b)) continue;
        const key = a < b ? `${a}|||${b}` : `${b}|||${a}`;
        pairMap.set(key, (pairMap.get(key) || 0) + 1);
      }
    }
    return { pairMap, freq, totalTokens };
  }
  function kwic(docs, term, contextSize, caseSensitive, limit = 100, profile = 'legacy') {
    const needle = tokenize(term, !caseSensitive, profile);
    if (!needle.length) return [];
    const lines = [];
    for (const doc of docs) {
      const tokens = tokenize(doc.text, !caseSensitive, profile, true, doc.recordId);
      for (let i = 0; i <= tokens.length - needle.length; i++) {
        if (!needle.every((token, k) => token === tokens[i + k].key)) continue;
        const after = i + needle.length;
        const start = tokens[i].start;
        const end = tokens[after - 1].end;
        const leftEdge = i <= contextSize ? 0 : tokens[i - contextSize].start;
        const rightEdge = after + contextSize >= tokens.length ? doc.text.length : tokens[after + contextSize - 1].end;
        lines.push({ left: doc.text.slice(leftEdge, start), hit: doc.text.slice(start, end),
          right: doc.text.slice(end, rightEdge), doc, position: i, start, end });
        if (lines.length >= limit) return lines;
      }
    }
    return lines;
  }
  function frequencies(streams) {
    const counts = new Map();
    for (const tokens of streams) {
      const seen = new Set();
      for (const term of tokens) {
        const row = counts.get(term) || { term, count: 0, records: 0 };
        row.count++;
        if (!seen.has(term)) { row.records++; seen.add(term); }
        counts.set(term, row);
      }
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.term.localeCompare(b.term));
  }
  function parseStopwords(text, profile = 'legacy', skipped = []) {
    const words = String(text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).map(line => line.trim()).filter(Boolean);
    if (words.some(word => /\s/u.test(word))) throw new Error('Use one stopword per line, without spaces inside a word.');
    const keys = new Set();
    for (const word of words) {
      if (profile === 'unicode' && !/^\p{L}[\p{L}\p{M}]*$/u.test(word)) {
        skipped.push(word);
        continue;
      }
      keys.add(stopwordKey(word, profile));
    }
    return keys;
  }
  return { tokenize, stopwordKey, buildDocuments, ngrams, collocations, kwic, frequencies, parseStopwords };
});
