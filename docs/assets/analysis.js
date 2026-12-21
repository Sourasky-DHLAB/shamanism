(() => {
  const els = {};
  const state = { archive: null, posts: [], filtered: [] };
  let uploadedStopwords = new Set();
  let uploadedFile = null;
  let stopwordImportId = 0;

  const STOP_WORDS = new Set([
    'a','an','and','are','as','at','be','by','for','from','has','he','in','is','it','its','of','on','that','the','to','was','were','will','with','i','you','your','we','they','them','their','this','those','these','or','not','but','if','then','than','so','too','very','can','could','should','would','may','might','into','over','under','about','after','before','between','among','through','during','again','further','once','here','there','when','where','why','how','all','any','both','each','few','more','most','other','some','such','no','nor','only','own','same','s','t','d','ll','m','o','re','ve','y','ma'
  ]);

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    Object.assign(els, {
      notice: document.querySelector('#notice'),
      collection: document.querySelector('#collection-filter'),
      type: document.querySelector('#type-filter'),
      from: document.querySelector('#date-from'),
      to: document.querySelector('#date-to'),
      commentsOnly: document.querySelector('#comments-only'),
      sources: [...document.querySelectorAll('input[name="source"]')],
      sourceStatus: document.querySelector('#source-status'),
      removeStopwords: document.querySelector('#remove-stopwords'),
      tokenizer: document.querySelector('#tokenizer'),
      rules: [...document.querySelectorAll('input[name="token-rule"]')],
      profileHelp: document.querySelector('#tokenizer-help'),
      preview: document.querySelector('#preview-text'),
      previewCount: document.querySelector('#preview-count'),
      previewTokens: document.querySelector('#preview-tokens'),
      caseSensitive: document.querySelector('#case-sensitive'),
      ngramSize: document.querySelector('#ngram-size'),
      windowSize: document.querySelector('#window-size'),
      contextSize: document.querySelector('#context-size'),
      kwicTerm: document.querySelector('#kwic-term'),
      runBtn: document.querySelector('#run-btn'),
      clearBtn: document.querySelector('#clear-btn'),
      summary: document.querySelector('#summary'),
      frequencyOutput: document.querySelector('#frequency-output'),
      collocationOutput: document.querySelector('#collocation-output'),
      ngramsOutput: document.querySelector('#ngrams-output'),
      kwicOutput: document.querySelector('#kwic-output')
    });

    bindEvents();
    syncProfile();
    renderPreview();

    try {
      state.archive = await ArchiveLoader.load();
      state.posts = ArchiveLoader.flatten(state.archive);
      populateFilters();
      if (state.archive.notice) {
        els.notice.textContent = state.archive.notice;
        els.notice.hidden = false;
      }
      runAnalysis();
    } catch (error) {
      els.notice.textContent = `${error.message}. Open this site through a local web server rather than directly from the file system.`;
      els.notice.hidden = false;
    }
  }

  const descriptions = {
    legacy: 'Reproduces earlier counts. Case-insensitive matching decomposes accents and Korean syllables.',
    unicode: 'Unicode letters and combining marks. Keeps accents and Korean syllables. Splits at digits and punctuation.',
    linguistic: 'Keeps internal apostrophes and hyphens. Curly apostrophes and typographic hyphens count with their plain forms.',
    social: 'Extended linguistic rules plus numbers, hashtags, account mentions and emojis. Tags and mentions include their prefixes.',
    custom: 'Unicode letters with your selected rules. Digits inside preserved hashtags and mentions stay part of the token.'
  };
  function activeProfile() {
    if (els.tokenizer.value !== 'custom') return els.tokenizer.value;
    return Object.fromEntries(els.rules.map(input => [input.value, input.checked]));
  }

  function syncProfile() {
    const profile = activeProfile();
    const rules = AnalysisRecords.options(profile);
    for (const input of els.rules) input.checked = !!rules[input.value];
    els.profileHelp.textContent = descriptions[els.tokenizer.value];
    updateStopwords(uploadedFile);
  }

  function excludedWord(token, profile) {
    const key = AnalysisRecords.stopwordKey(token, profile);
    return STOP_WORDS.has(key) || uploadedStopwords.has(key);
  }

  function renderPreview() {
    const profile = activeProfile();
    const tokens = AnalysisRecords.tokenize(els.preview.value, !els.caseSensitive.checked, profile, true);
    let kept = 0;
    const shown = [];
    for (const token of tokens) {
      const excluded = els.removeStopwords.checked && excludedWord(token.key, profile);
      if (!excluded) kept++;
      if (shown.length >= 100) continue;
      const chip = document.createElement('span');
      chip.setAttribute('role', 'listitem');
      chip.dir = 'auto';
      chip.title = 'Token ' + (token.position + 1) + (excluded ? ' (stopword)' : '');
      chip.textContent = token.original === token.key ? token.key : token.original + ' → ' + token.key;
      if (excluded) chip.className = 'excluded';
      shown.push(chip);
    }
    els.previewTokens.replaceChildren(...shown);
    els.previewCount.textContent = tokens.length + (tokens.length === 1 ? ' token · ' : ' tokens · ') + kept + ' counted' +
      (tokens.length > shown.length ? ' · First 100 shown' : '');
  }

  function updateStopwords(file) {
    if (!file) return;
    const skipped = [];
    const words = AnalysisRecords.parseStopwords(file.text, activeProfile(), skipped);
    uploadedFile = file;
    uploadedStopwords = words;
    document.querySelector('#stopwords-status').textContent =
      `${file.name}: ${words.size} custom stopwords loaded. ` +
      (skipped.length ? `Skipped entries: ${skipped.length} (current rules). ` : '') +
      'Enable Remove stop words to apply them.';
  }

  function bindEvents() {
    document.querySelector('#stopwords-file').addEventListener('change', async event => {
      const file = event.target.files[0];
      const importId = ++stopwordImportId;
      if (!file) return;
      const status = document.querySelector('#stopwords-status');
      try {
        if (file.size > 1024 * 1024) throw new Error('Choose a text file smaller than 1 MB.');
        const text = await file.text();
        if (importId !== stopwordImportId) return;
        updateStopwords({ text, name: file.name });
        runAnalysis();
      } catch (error) {
        if (importId === stopwordImportId) status.textContent = `${error.message} The previous list has been kept.`;
      }
    });
    document.querySelector('#clear-stopwords').addEventListener('click', () => {
      stopwordImportId++;
      uploadedFile = null;
      uploadedStopwords = new Set();
      document.querySelector('#stopwords-file').value = '';
      document.querySelector('#stopwords-status').textContent = 'No custom stopword file loaded.';
      runAnalysis();
    });
    els.preview.addEventListener('input', renderPreview);
    for (const input of els.rules) input.addEventListener('change', () => {
      els.tokenizer.value = 'custom';
      syncProfile();
      runAnalysis();
    });
    els.tokenizer.addEventListener('change', () => {
      if (els.tokenizer.value === 'custom') document.querySelector('#token-options').open = true;
      syncProfile();
      runAnalysis();
    });
    [els.collection, els.type, els.from, els.to, els.commentsOnly, ...els.sources, els.removeStopwords, els.caseSensitive, els.ngramSize, els.windowSize, els.contextSize]
      .forEach(el => el.addEventListener('change', runAnalysis));
    els.runBtn.addEventListener('click', runAnalysis);
    els.clearBtn.addEventListener('click', () => {
      els.collection.value = '';
      els.type.value = '';
      els.from.value = '';
      els.to.value = '';
      els.commentsOnly.checked = false;
      for (const source of els.sources) source.checked = source.defaultChecked;
      els.removeStopwords.checked = true;
      els.caseSensitive.checked = false;
      els.tokenizer.value = 'legacy';
      syncProfile();
      els.ngramSize.value = 2;
      els.windowSize.value = 4;
      els.contextSize.value = 6;
      els.kwicTerm.value = '';
      runAnalysis();
    });
    document.querySelectorAll('.tab').forEach(button => {
      button.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.panel').forEach(panel => panel.classList.remove('active'));
        button.classList.add('active');
        document.querySelector(`#${button.dataset.panel}`).classList.add('active');
      });
    });
  }

  function populateFilters() {
    const collections = [...state.archive.collections.map(c => [c.id, c.title])];
    for (const [id, title] of collections) els.collection.add(new Option(title, id));
    const types = [...new Set(state.posts.map(p => p.contentType).filter(Boolean))].sort();
    for (const type of types) els.type.add(new Option(type, type));
  }

  function runAnalysis() {
    const profile = activeProfile();
    renderPreview();
    state.filtered = filterPosts(state.posts);
    const sources = els.sources.filter(input => input.checked).map(input => input.value);
    els.sourceStatus.hidden = sources.length > 0;
    const docs = AnalysisRecords.buildDocuments(state.filtered, sources);
    const streams = docs.map(doc => AnalysisRecords.tokenize(doc.text, !els.caseSensitive.checked, profile));
    const excluded = new Set();
    if (els.removeStopwords.checked) {
      const seen = new Set();
      for (const stream of streams) for (const token of stream) {
        if (seen.has(token)) continue;
        seen.add(token);
        if (excludedWord(token, profile)) excluded.add(token);
      }
    }
    const eligible = excluded.size ? streams.map(row => row.filter(t => !excluded.has(t))) : streams;
    renderSummary(docs, eligible.reduce((sum, row) => sum + row.length, 0));
    renderWordFrequency(eligible);
    renderCollocations(streams, token => excluded.has(token));
    renderNgrams(streams, token => excluded.has(token));
    renderKwic(docs);
  }

  function filterPosts(posts) {
    const from = els.from.value ? new Date(`${els.from.value}T00:00:00`) : null;
    const to = els.to.value ? new Date(`${els.to.value}T23:59:59`) : null;
    return posts.filter(post => {
      const date = new Date(post.datePosted);
      return (!els.collection.value || post.collectionIds.includes(els.collection.value))
        && (!els.type.value || post.contentType === els.type.value)
        && (!from || date >= from)
        && (!to || date <= to)
        && (!els.commentsOnly.checked || (post.comments || []).length > 0);
    });
  }

  function renderSummary(docs, tokenCount) {
    const posts = state.filtered.length;
    const comments = state.filtered.reduce((sum, post) => sum + (post.commentsPreserved || 0), 0);
    const media = state.filtered.reduce((sum, post) => sum + (post.media || []).length, 0);
    els.summary.innerHTML = [
      ['Posts', posts],
      ['Text records', docs.length],
      ['Tokens', tokenCount],
      ['Preserved comments on filtered posts', comments],
      ['Media on filtered posts', media]
    ].map(([label, value]) => `<span class="pill"><strong>${formatNumber(value)}</strong> ${escapeHtml(label)}</span>`).join('');
  }

  function renderWordFrequency(streams) {
    const counts = AnalysisRecords.frequencies(streams);
    const rows = counts.slice(0, 50).map(({ term, count, records }) => `<tr><td>${escapeHtml(term)}</td><td>${formatNumber(count)}</td><td>${formatNumber(records)}</td></tr>`).join('');
    els.frequencyOutput.innerHTML = rows ? tableWrap('Term', 'Total occurrences', rows, ['Records']) : emptyState('No tokens matched your filters.');
  }

  function renderCollocations(streams, exclude) {
    const windowSize = clampInt(els.windowSize.value, 2, 10);
    const { pairMap, freq, totalTokens } = AnalysisRecords.collocations(streams, windowSize, exclude);

    const rowsData = [...pairMap.entries()].map(([key, count]) => {
      const [a, b] = key.split('|||');
      const fa = freq.get(a) || 1;
      const fb = freq.get(b) || 1;
      const pmi = Math.log2((count * Math.max(totalTokens, 1)) / (fa * fb));
      return { a, b, count, pmi };
    }).sort((x, y) => y.count - x.count || y.pmi - x.pmi).slice(0, 50);

    const rows = rowsData.map(row => `<tr><td>${escapeHtml(row.a)}</td><td>${escapeHtml(row.b)}</td><td>${formatNumber(row.count)}</td><td>${row.pmi.toFixed(2)}</td></tr>`).join('');
    els.collocationOutput.innerHTML = rows ? tableWrap('Word 1', 'Word 2', rows, ['Count', 'PMI']) : emptyState('No collocations found for the current subset.');
  }

  function renderNgrams(streams, exclude) {
    const n = clampInt(els.ngramSize.value, 2, 5);
    const counts = AnalysisRecords.ngrams(streams, n, exclude);
    const rowsData = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 50);
    const rows = rowsData.map(([gram, count]) => `<tr><td>${escapeHtml(gram)}</td><td>${formatNumber(count)}</td></tr>`).join('');
    els.ngramsOutput.innerHTML = rows ? tableWrap(`${n}-gram`, 'Count', rows) : emptyState('No n-grams found for the current subset.');
  }

  function renderKwic(docs) {
    const term = String(els.kwicTerm.value || '').trim();
    const contextSize = clampInt(els.contextSize.value, 3, 20);
    if (!term) {
      els.kwicOutput.innerHTML = emptyState('Type a KWIC term to see concordance lines.');
      return;
    }

    const lines = AnalysisRecords.kwic(docs, term, contextSize, els.caseSensitive.checked, 100, activeProfile());

    if (!lines.length) {
      els.kwicOutput.innerHTML = emptyState('No KWIC matches in the current subset.');
      return;
    }

    els.kwicOutput.innerHTML = lines.map(line => `
      <div class="kwic-item">
        <div class="kwic-line" dir="auto">${escapeHtml(line.left)}<span class="hit">${escapeHtml(line.hit)}</span>${escapeHtml(line.right)}</div>
        <div class="result-meta">
          <span>${escapeHtml(line.doc.collectionTitle || '')}</span>
          <span>${escapeHtml(line.doc.contentType || '')}</span>
          <span>${escapeHtml(line.doc.sourceType)} · ${escapeHtml(line.doc.recordId)}</span>
          <span>${escapeHtml(line.doc.recordAuthor ? '@' + line.doc.recordAuthor : 'Author not supplied')}</span>
          <span>${line.doc.sourceDate ? formatDate(line.doc.sourceDate) : 'Date not supplied'}</span>
          <a href="index.html#post=${encodeURIComponent(line.doc.id)}">View archived post</a>
        </div>
      </div>
    `).join('');
  }

  function tableWrap(head1, head2, rows, extraHeaders = []) {
    const headers = [head1, head2, ...extraHeaders];
    return `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function emptyState(message) {
    return `<p class="muted">${escapeHtml(message)}</p>`;
  }

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? 'Unknown date' : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  }

  function formatNumber(value) {
    return new Intl.NumberFormat().format(value || 0);
  }

  function clampInt(value, min, max) {
    const n = Number.parseInt(value, 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  }
})();

