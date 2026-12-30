(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AnalysisRecords = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';
  const profiles = {
    antconc443: {},
    unicode: {},
    linguistic: { hyphens: true, apostrophes: true },
    social: { hyphens: true, apostrophes: true, numbers: true, hashtags: true, mentions: true, emojis: true }
  };
  const patterns = new Map();
  function options(profile) {
    return typeof profile === 'object' ? profile : profiles[profile] || profiles.unicode;
  }

  function wordPattern(profile) {
    // AntConc 4.4.3 default observed on the controlled corpus. Marks break letter runs.
    if (profile === 'antconc443') return /\p{L}+/gu;
    const rules = options(profile);
    const flags = ['hyphens','apostrophes','numbers','hashtags','mentions','emojis'].map(k => +!!rules[k]).join('');
    if (patterns.has(flags)) return patterns.get(flags);
    const parts = [];
    if (rules.emojis) {
      // Match keycaps before numbers, paired flags, modifiers and joined pictographs.
      const picture = /\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?/.source;
      parts.push(/[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}/.source,
        picture + '(?:\\u200D' + picture + ')*(?:[\\u{E0020}-\\u{E007E}]+\\u{E007F})?');
    }
    if (rules.mentions) parts.push(/(?<![\p{L}\p{N}._])@[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*(?:\.[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)*/.source);
    if (rules.hashtags) parts.push(/#[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*/.source);
    const letter = /\p{L}\p{M}*/.source;
    const digit = rules.emojis ? /\p{N}(?!\uFE0F?\u20E3)/.source : /\p{N}/.source;
    const unit = rules.numbers ? '(?:' + letter + '|' + digit + ')' : letter;
    const joiners = (rules.apostrophes ? "'’" : '') + (rules.hyphens ? '‐‑-' : '');
    const run = '(?:' + unit + ')+';
    parts.push(joiners ? run + '(?:[' + joiners + ']' + run + ')*' : run);
    const pattern = new RegExp(parts.join('|'), 'gu');
    patterns.set(flags, pattern);
    return pattern;
  }

  // Offsets are zero-based UTF-16 indices into the original record, end exclusive.
  function tokenize(text, normalize = true, profile = 'legacy', positions = false, recordId = null) {
    const source = String(text ?? '');
    const unicode = profile !== 'legacy';
    const value = unicode || !normalize ? source : source.normalize('NFKD').toLowerCase();
    const pattern = unicode ? wordPattern(profile) : /\p{L}[\p{L}\p{N}'’_-]*/gu;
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
      const key = unicode ? unicodeKey(word, normalize, profile) : word.replace(/’/g, "'");
      if (!positions) { tokens.push(key); continue; }
      const last = match.index + word.length - 1;
      const start = offsets ? offsets[match.index].start : match.index;
      const end = offsets ? offsets[last].end : last + 1;
      tokens.push({ recordId, position: tokens.length, start, end, original: source.slice(start, end), key });
    }
    return tokens;
  }
  function unicodeKey(word, lower, profile) {
    if (profile === 'antconc443') return lower ? word.toLowerCase() : word;
    const rules = options(profile);
    let composed = word.normalize('NFC');
    if (rules.apostrophes) composed = composed.replace(/’/g, "'");
    if (rules.hyphens) composed = composed.replace(/[‐‑]/g, '-');
    if (rules.ignoreDiacritics) {
      composed = composed.normalize('NFD').replace(/(?=\p{Diacritic})\p{M}/gu, '').normalize('NFC');
    }
    return lower ? composed.toLowerCase().normalize('NFC') : composed;
  }
  function searchKey(word, profile, caseSensitive) {
    if (profile !== 'legacy') return unicodeKey(word, !caseSensitive, profile);
    return (caseSensitive ? word : word.normalize('NFKD').toLowerCase()).replace(/’/g, "'");
  }
  function stopwordKey(word, profile) {
    return searchKey(word, profile, false);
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
  function collocations(streams, windowSize, exclude = () => false, boundary = 'available') {
    if (!['available','complete'].includes(boundary)) throw new RangeError('Unknown collocation boundary');
    const complete = boundary === 'complete';
    const pairMap = new Map(), freq = new Map();
    const contextTotals = new Map();
    let totalTokens = 0;
    function add(a, b) {
      // Self matches contribute context positions, but are never displayed as pairs.
      if (complete) contextTotals.set(a, (contextTotals.get(a) || 0) + 1);
      if (a === b) return;
      const key = a + '|||' + b;
      pairMap.set(key, (pairMap.get(key) || 0) + 1);
    }
    for (const tokens of streams) {
      const eligible = tokens.filter(token => !exclude(token));
      totalTokens += eligible.length;
      eligible.forEach(token => freq.set(token, (freq.get(token) || 0) + 1));
      for (let i = 0; i < tokens.length; i++) for (let j = i + 1; j < Math.min(tokens.length, i + windowSize + 1); j++) {
        const a = tokens[i], b = tokens[j];
        if (!a || !b || exclude(a) || exclude(b)) continue;
        if (complete) {
          // Each endpoint is a potential node. Exclusions do not close gaps.
          if (i + windowSize < tokens.length) add(a, b);
          if (j >= windowSize) add(b, a);
        } else if (a < b) add(a, b);
        else add(b, a);
      }
    }
    return { pairMap, freq, totalTokens, contextTotals };
  }
  function pmi(stats, a, b, count) {
    return Math.log2(count * stats.totalTokens / (stats.freq.get(a) * stats.freq.get(b)));
  }
  function antconcMI(stats, node, neighbor, count) {
    return Math.log2(count * stats.totalTokens / (stats.contextTotals.get(node) * stats.freq.get(neighbor)));
  }
  function kwic(docs, term, contextSize, caseSensitive, limit = Infinity, profile = 'legacy', convention = 'symmetric') {
    if (!['symmetric','antconc443'].includes(convention)) throw new RangeError('Unknown KWIC context convention');
    const needle = tokenize(term, !caseSensitive, profile);
    if (!needle.length) return [];
    const rightSize = convention === 'antconc443' ? Math.max(0, contextSize - needle.length) : contextSize;
    const lines = [];
    for (const doc of docs) {
      const tokens = tokenize(doc.text, !caseSensitive, profile, true, doc.recordId);
      for (let i = 0; i <= tokens.length - needle.length; i++) {
        if (!needle.every((token, k) => token === tokens[i + k].key)) continue;
        const after = i + needle.length;
        const start = tokens[i].start;
        const end = tokens[after - 1].end;
        const leftEdge = i <= contextSize ? 0 : tokens[i - contextSize].start;
        const rightEdge = rightSize === 0 ? end : after + rightSize >= tokens.length ? doc.text.length : tokens[after + rightSize - 1].end;
        lines.push({ number: lines.length + 1, leftKey: tokens[i - 1]?.key ?? '', rightKey: tokens[after]?.key ?? '',
          left: doc.text.slice(leftEdge, start), hit: doc.text.slice(start, end),
          right: doc.text.slice(end, rightEdge), doc, position: i, start, end });
        if (lines.length >= limit) return lines;
      }
    }
    return lines;
  }
  // Sample occurrences before sorting so changing the display order keeps the same sample.
  function kwicView(lines, sort = 'archive', size = 0, seed = '1') {
    let rows = lines.slice();
    if (size > 0 && size < rows.length) {
      let state = 2166136261;
      for (const char of String(seed)) state = Math.imul(state ^ char.codePointAt(0), 16777619);
      // Partial Fisher-Yates shuffle with a seeded Mulberry32 generator.
      for (let i = 0; i < size; i++) {
        state = (state + 0x6D2B79F5) | 0;
        let x = Math.imul(state ^ state >>> 15, 1 | state);
        x ^= x + Math.imul(x ^ x >>> 7, 61 | x);
        const random = ((x ^ x >>> 14) >>> 0) / 4294967296;
        const j = i + Math.floor(random * (rows.length - i));
        [rows[i], rows[j]] = [rows[j], rows[i]];
      }
      rows = rows.slice(0, size).sort((a,b) => a.number - b.number);
    }
    if (sort === 'left' || sort === 'right') {
      const key = sort + 'Key';
      const collator = new Intl.Collator('en');
      rows.sort((a,b) => collator.compare(a[key], b[key]) || a.number - b.number);
    }
    return rows;
  }

  function kwicCsv(rows) {
    const output = ['Hit number,Post ID,Collection,Post account,Record type,Record ID,Parent comment ID,Record author,Record date,Token position (1-based),Start (UTF-16),End (exclusive UTF-16),Left,Match,Right'];
    const cell = value => {
      const raw = String(value ?? '');
      // Guard untrusted Instagram text against spreadsheet formula evaluation.
      const safe = /^\s*[=+@-]/u.test(raw) ? "'" + raw : raw;
      return '"' + safe.replace(/"/g, '""') + '"';
    };
    for (const line of rows) {
      const d = line.doc;
      output.push([line.number, d.id, d.collectionTitle, d.username, d.sourceType, d.recordId,
        d.parentCommentId, d.recordAuthor, d.sourceDate, line.position + 1, line.start, line.end,
        line.left, line.hit, line.right].map(cell).join(','));
    }
    return '\uFEFF' + output.join('\r\n') + '\r\n';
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
  function wordStats(streams, excluded = new Set()) {
    const counts = frequencies(streams);
    const total = streams.reduce((n, row) => n + row.length, 0);
    let retained = 0;
    const rows = [];
    for (const item of counts) {
      if (excluded.has(item.term)) continue;
      retained += item.count;
      rows.push({ ...item, rank: rows.length + 1,
        perMillion: item.count * 1e6 / total, rangePercent: item.records * 100 / streams.length });
    }
    return { rows, total, retained, removed: total - retained, types: counts.length, records: streams.length };
  }

  function selectWords(rows, { query = '', minCount = 1, minRange = 1, sort = 'rank', direction = 1 } = {}) {
    const matches = rows.filter(row => row.count >= minCount && row.records >= minRange && row.term.includes(query));
    if (sort === 'rank') return direction === 1 ? matches : matches.reverse();
    return matches.sort((a,b) => direction * (sort === 'term' ?
      a.term.localeCompare(b.term) : a[sort] - b[sort]) || a.rank - b.rank);
  }

  function wordCsv(rows) {
    const lines = ['Rank,Term,Frequency,Per million,Range,Range percent'];
    for (const row of rows) {
      lines.push([row.rank, '"' + row.term.replace(/"/g, '""') + '"', row.count,
        row.perMillion, row.records, row.rangePercent].join(','));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function parseStopwords(text, profile = 'legacy', skipped = []) {
    const words = String(text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).map(line => line.trim()).filter(Boolean);
    if (words.some(word => /\s/u.test(word))) throw new Error('Use one stopword per line, without spaces inside a word.');
    const keys = new Set();
    for (const word of words) {
      if (profile !== 'legacy' && (word.match(wordPattern(profile)) || [])[0] !== word) {
        skipped.push(word);
        continue;
      }
      keys.add(stopwordKey(word, profile));
    }
    return keys;
  }
  return { options, tokenize, searchKey, stopwordKey, buildDocuments, ngrams, collocations, pmi, antconcMI, kwic, kwicView, kwicCsv, frequencies, wordStats, selectWords, wordCsv, parseStopwords };
});
