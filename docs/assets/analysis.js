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
      builtin: document.querySelector('#builtin-stopwords'),
      custom: document.querySelector('#custom-stopwords'),
      tokenizer: document.querySelector('#tokenizer'),
      rules: [...document.querySelectorAll('input[name="token-rule"]')],
      profileHelp: document.querySelector('#tokenizer-help'),
      preview: document.querySelector('#preview-text'),
      previewCount: document.querySelector('#preview-count'),
      previewTokens: document.querySelector('#preview-tokens'),
      caseSensitive: document.querySelector('#case-sensitive'),
      ngramSize: document.querySelector('#ngram-size'),
      boundary: document.querySelector('#collocation-boundary'),
      windowSize: document.querySelector('#window-size'),
      kwicContext: document.querySelector('#kwic-context'),
      contextSize: document.querySelector('#context-size'),
      kwicTerm: document.querySelector('#kwic-term'),
      runBtn: document.querySelector('#run-btn'),
      clearBtn: document.querySelector('#clear-btn'),
      summary: document.querySelector('#summary'),
      search: document.querySelector('#word-search'),
      minCount: document.querySelector('#min-count'),
      minRange: document.querySelector('#min-range'),
      size: document.querySelector('#word-size'),
      prev: document.querySelector('#word-prev'),
      next: document.querySelector('#word-next'),
      page: document.querySelector('#word-page'),
      pages: document.querySelector('#word-pages'),
      export: document.querySelector('#word-export'),
      wordStatus: document.querySelector('#word-status'),
      rows: document.querySelector('#word-rows'),
      sorters: [...document.querySelectorAll('[data-sort]')],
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
      bindSettings();
    } catch (error) {
      els.notice.textContent = `${error.message}. Open this site through a local web server rather than directly from the file system.`;
      els.notice.hidden = false;
    }
  }

  const descriptions = {
    legacy: 'Reproduces earlier counts. Case-insensitive matching decomposes accents and Korean syllables.',
    antconc443: 'Counts consecutive Unicode letters. Combining marks split words. Composed and decomposed Korean spellings stay separate. For an unfiltered comparison, turn off both stopword lists.',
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
    return (els.builtin.checked && STOP_WORDS.has(key)) || (els.custom.checked && uploadedStopwords.has(key));
  }

  function renderPreview() {
    const profile = activeProfile();
    const tokens = AnalysisRecords.tokenize(els.preview.value, !els.caseSensitive.checked, profile, true);
    let kept = 0;
    const shown = [];
    for (const token of tokens) {
      const excluded = excludedWord(token.key, profile);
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
      'Use the uploaded stopwords checkbox to switch this list on or off.';
  }

  function clearUpload() {
    stopwordImportId++;
    uploadedFile = null;
    uploadedStopwords = new Set();
    els.custom.checked = false;
    els.custom.disabled = true;
    document.querySelector('#stopwords-file').value = '';
    document.querySelector('#stopwords-status').textContent = 'No custom stopword file loaded.';
  }

  function bindEvents() {
    bindWords();
    bindKwic();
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
        els.custom.disabled = false;
        els.custom.checked = true;
        runAnalysis();
      } catch (error) {
        if (importId === stopwordImportId) status.textContent = `${error.message} The previous list has been kept.`;
      }
    });
    document.querySelector('#clear-stopwords').addEventListener('click', () => {
      clearUpload();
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
    [els.collection, els.type, els.from, els.to, els.commentsOnly, ...els.sources, els.builtin, els.custom, els.caseSensitive, els.ngramSize, els.windowSize, els.boundary, els.contextSize, els.kwicContext]
      .forEach(el => el.addEventListener('change', runAnalysis));
    els.runBtn.addEventListener('click', runAnalysis);
    els.clearBtn.addEventListener('click', () => {
      els.collection.value = '';
      els.type.value = '';
      els.from.value = '';
      els.to.value = '';
      els.commentsOnly.checked = false;
      for (const source of els.sources) source.checked = source.defaultChecked;
      els.builtin.checked = true;
      clearUpload();
      els.search.value = '';
      els.minCount.value = els.minRange.value = 1;
      els.size.value = '50';
      words.sort = 'rank';
      words.direction = 1;
      els.caseSensitive.checked = false;
      els.tokenizer.value = 'legacy';
      syncProfile();
      els.ngramSize.value = 2;
      els.windowSize.value = 4;
      els.boundary.value = 'available';
      els.contextSize.value = 6;
      els.kwicContext.value = 'symmetric';
      els.kwicTerm.value = '';
      kw.sortEl.value = 'archive';
      kw.sampleEl.value = '0';
      kw.seedEl.value = '1';
      kw.sizeEl.value = '50';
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
    if (els.builtin.checked || els.custom.checked) {
      const seen = new Set();
      for (const stream of streams) for (const token of stream) {
        if (seen.has(token)) continue;
        seen.add(token);
        if (excludedWord(token, profile)) excluded.add(token);
      }
    }
    const stats = AnalysisRecords.wordStats(streams, excluded);
    state.counts = {posts:state.filtered.length, records:docs.length, total:stats.total,
      removed:stats.removed, retained:stats.retained, types:stats.types, retainedTypes:stats.rows.length};
    renderSummary(docs, stats);
    words.rows = stats.rows;
    filterWords();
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

  function renderSummary(docs, stats) {
    const posts = state.filtered.length;
    const comments = state.filtered.reduce((sum, post) => sum + (post.commentsPreserved || 0), 0);
    const media = state.filtered.reduce((sum, post) => sum + (post.media || []).length, 0);
    els.summary.innerHTML = [
      ['Posts', posts],
      ['Text records', docs.length],
      ['Total tokens', stats.total],
      ['Excluded tokens', stats.removed],
      ['Retained tokens', stats.retained],
      ['Unique types before exclusions', stats.types],
      ['Retained types', stats.rows.length],
      ['Preserved comments on filtered posts', comments],
      ['Media on filtered posts', media]
    ].map(([label, value]) => `<span class="pill"><strong>${formatNumber(value)}</strong> ${escapeHtml(label)}</span>`).join('');
  }

  const words = { rows: [], matches: [], sort: 'rank', direction: 1, page: 1 };
  const decimal = new Intl.NumberFormat(undefined, {minimumFractionDigits:2, maximumFractionDigits:2});

  function bindWords() {
    for (const input of [els.search, els.minCount, els.minRange]) input.addEventListener('input', filterWords);
    els.size.addEventListener('change', () => showPage(1));
    els.prev.addEventListener('click', () => showPage(words.page - 1));
    els.next.addEventListener('click', () => showPage(words.page + 1));
    els.page.addEventListener('change', () => showPage(els.page.value));
    for (const button of els.sorters) button.addEventListener('click', () => {
      const key = button.dataset.sort;
      words.direction = key === words.sort ? -words.direction : ['term','rank'].includes(key) ? 1 : -1;
      words.sort = key;
      filterWords();
    });
    els.export.addEventListener('click', () => downloadCsv('word-frequency.csv', AnalysisRecords.wordCsv(words.matches)));
  }

  function downloadCsv(name, content) {
    downloadFile(name,content,'text/csv;charset=utf-8');
  }

  function downloadFile(name, content, type) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], {type}));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  function filterWords() {
    const text = els.search.value.trim();
    const profile = activeProfile();
    const query = AnalysisRecords.searchKey(text, profile, els.caseSensitive.checked);
    words.matches = AnalysisRecords.selectWords(words.rows, {
      query, minCount: clampInt(els.minCount.value,1,Number.MAX_SAFE_INTEGER),
      minRange: clampInt(els.minRange.value,1,Number.MAX_SAFE_INTEGER),
      sort: words.sort, direction: words.direction
    });
    for (const button of els.sorters) {
      const th = button.parentElement;
      if (button.dataset.sort === words.sort) th.setAttribute('aria-sort', words.direction === 1 ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    }
    showPage(1);
  }

  function showPage(requested) {
    const size = Number(els.size.value) || 50;
    const total = words.matches.length;
    const pages = Math.max(1, Math.ceil(total / size));
    words.page = clampInt(requested, 1, pages);
    const start = (words.page - 1) * size;
    const end = Math.min(start + size, total);
    els.page.max = pages;
    els.page.value = words.page;
    els.pages.textContent = formatNumber(pages);
    els.prev.disabled = words.page === 1;
    els.next.disabled = words.page === pages;
    els.export.disabled = !total;
    els.wordStatus.textContent = total ?
      formatNumber(start+1) + '–' + formatNumber(end) + ' of ' + formatNumber(total) + ' matching terms' :
      'No terms match these filters.';
    els.rows.innerHTML = words.matches.slice(start,end).map(row =>
      '<tr><td>' + formatNumber(row.rank) + '</td><td dir="auto"><button type="button" data-kwic>' + escapeHtml(row.term) +
      '</button></td><td>' + formatNumber(row.count) + '</td><td>' + decimal.format(row.perMillion) +
      '</td><td>' + formatNumber(row.records) + '</td><td>' + decimal.format(row.rangePercent) + '%</td></tr>').join('');
  }

  function renderCollocations(streams, exclude) {
    const windowSize = clampInt(els.windowSize.value, 2, 10);
    const complete = els.boundary.value === 'complete';
    document.querySelector('#boundary-help').textContent = (complete
      ? 'Each side counts only if all ' + windowSize + ' token positions fit in the record. Swapping the search word and neighbor can change the count.'
      : 'Count each pair once, using up to ' + windowSize + ' tokens on either side within the record. Word order does not matter.')
      + ' Pairs of identical words are hidden. The table shows up to 50 pairs ranked by count.';
    document.querySelector('#mi-help').hidden = !complete;
    const stats = AnalysisRecords.collocations(streams, windowSize, exclude, els.boundary.value);

    const rowsData = [...stats.pairMap.entries()].map(([key, count]) => {
      const [a, b] = key.split('|||');
      return { a, b, count, pmi: AnalysisRecords.pmi(stats, a, b, count) };
    }).sort((x, y) => y.count - x.count || y.pmi - x.pmi).slice(0, 50);

    const rows = rowsData.map(row => `<tr><td>${escapeHtml(row.a)}</td><td>${escapeHtml(row.b)}</td><td>${formatNumber(row.count)}</td><td>${row.pmi.toFixed(2)}</td>${complete ? '<td>' + AnalysisRecords.antconcMI(stats, row.a, row.b, row.count).toFixed(3) + '</td>' : ''}</tr>`).join('');
    els.collocationOutput.innerHTML = rows ? tableWrap(complete ? 'Search word' : 'Word 1', complete ? 'Neighbor' : 'Word 2', rows, complete ? ['Count', 'PMI', 'AntConc MI'] : ['Count', 'PMI']) : emptyState('No collocations found for the current subset.');
  }

  function renderNgrams(streams, exclude) {
    const n = clampInt(els.ngramSize.value, 2, 5);
    const counts = AnalysisRecords.ngrams(streams, n, exclude);
    const rowsData = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 50);
    const rows = rowsData.map(([gram, count]) => `<tr><td>${escapeHtml(gram)}</td><td>${formatNumber(count)}</td></tr>`).join('');
    els.ngramsOutput.innerHTML = rows ? tableWrap(`${n}-gram`, 'Count', rows) : emptyState('No n-grams found for the current subset.');
  }

  const kw = { docs: [], all: [], rows: [], page: 1, records: 0 };

  function bindKwic() {
    for (const id of ['sort','size','sample','seed','page','pages','prev','next','total','export']) {
      kw[id + 'El'] = document.querySelector('#kwic-' + id);
    }
    kw.sampleExport = document.querySelector('#kwic-export-sample');
    document.querySelector('#kwic-search').addEventListener('submit', event => {
      event.preventDefault();
      renderKwic(kw.docs);
    });
    els.kwicTerm.addEventListener('input', () => {
      kw.searched = null;
      kw.all = [];
      kw.records = 0;
      refreshKwic();
    });
    els.rows.addEventListener('click', event => {
      const button = event.target.closest('button[data-kwic]');
      if (!button) return;
      els.kwicTerm.value = button.textContent;
      kw.sampleEl.value = '0';
      document.querySelector('[data-panel="kwic"]').click();
      renderKwic(kw.docs);
      els.kwicTerm.focus();
    });
    for (const input of [kw.sortEl,kw.sizeEl,kw.sampleEl,kw.seedEl]) {
      input.addEventListener('change', refreshKwic);
    }
    kw.prevEl.addEventListener('click', () => showKwic(kw.page - 1));
    kw.nextEl.addEventListener('click', () => showKwic(kw.page + 1));
    kw.pageEl.addEventListener('change', () => showKwic(kw.pageEl.value));
    kw.exportEl.addEventListener('click', () => downloadCsv('kwic-all.csv',
      AnalysisRecords.kwicCsv(AnalysisRecords.kwicView(kw.all, kw.sortEl.value))));
    kw.sampleExport.addEventListener('click', () => downloadCsv('kwic-sample.csv', AnalysisRecords.kwicCsv(kw.rows)));
  }

  function renderKwic(docs) {
    kw.docs = docs;
    kw.searched = els.kwicTerm.value.trim();
    const term = els.kwicTerm.value.trim();
    const contextSize = clampInt(els.contextSize.value, 3, 20);
    const mode = els.kwicContext.value;
    const profile = activeProfile();
    const length = term ? AnalysisRecords.tokenize(term, !els.caseSensitive.checked, profile).length : 0;
    const help = mode === 'symmetric'
      ? 'Show up to ' + contextSize + ' tokens on each side of the match.'
      : 'Show up to ' + contextSize + ' tokens before the match. The match counts toward the right window.' +
        (length ? ' This leaves a maximum of ' + Math.max(0, contextSize - length) + ' tokens after this match.' : '');
    document.querySelector('#kwic-context-help').textContent = help + ' Context stops at record boundaries. CSV exports use the same window.';
    kw.all = term ? AnalysisRecords.kwic(docs, term, contextSize, els.caseSensitive.checked, Infinity, profile, mode) : [];
    kw.records = new Set(kw.all.map(line => line.doc)).size;
    refreshKwic();
  }

  function refreshKwic() {
    const size = clampInt(kw.sampleEl.value, 0, Number.MAX_SAFE_INTEGER);
    kw.rows = AnalysisRecords.kwicView(kw.all, kw.sortEl.value, size, kw.seedEl.value);
    kw.exportEl.disabled = !kw.all.length;
    kw.sampleExport.hidden = kw.rows.length === kw.all.length;
    showKwic(1);
  }

  function showKwic(requested) {
    const size = Number(kw.sizeEl.value) || 50;
    const pages = Math.max(1, Math.ceil(kw.rows.length / size));
    kw.page = clampInt(requested, 1, pages);
    const start = (kw.page - 1) * size;
    const end = Math.min(start + size, kw.rows.length);
    kw.pageEl.value = kw.page;
    kw.pageEl.max = pages;
    kw.pagesEl.textContent = formatNumber(pages);
    kw.prevEl.disabled = kw.page === 1;
    kw.nextEl.disabled = kw.page === pages;
    if (els.kwicTerm.value.trim() !== kw.searched) {
      kw.totalEl.textContent = '';
      els.kwicOutput.innerHTML = emptyState('Select Find all or press Enter to search.');
      return;
    }
    kw.totalEl.textContent = formatNumber(kw.all.length) + (kw.all.length === 1 ? ' hit in ' : ' hits in ') +
      formatNumber(kw.records) + (kw.records === 1 ? ' record' : ' records') +
      (kw.rows.length < kw.all.length ? ' · Sample of ' + formatNumber(kw.rows.length) : '') +
      (end ? ' · Showing ' + formatNumber(start + 1) + '–' + formatNumber(end) : '');
    if (!kw.rows.length) {
      els.kwicOutput.innerHTML = emptyState(els.kwicTerm.value.trim() ?
        'No KWIC matches in the current subset.' : 'Enter a word or phrase to see concordance lines.');
      return;
    }
    els.kwicOutput.innerHTML = kw.rows.slice(start,end).map(line => `
      <div class="kwic-item">
        <div class="kwic-line" dir="auto">${escapeHtml(line.left)}<span class="hit">${escapeHtml(line.hit)}</span>${escapeHtml(line.right)}</div>
        <div class="result-meta">
          <span>Hit #${formatNumber(line.number)} · Token ${formatNumber(line.position + 1)}</span>
          <span>${escapeHtml(line.doc.username ? '@' + line.doc.username : '')}</span>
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

  // Only these controls are portable. Never look up arbitrary selectors from a file.
  const engine = 'shamanism-analysis-3D.1';
  const checks = ['commentsOnly','caseSensitive','builtin','custom'];
  const choices = ['collection','type','tokenizer','size','boundary','kwicContext'];
  const limits = { ngramSize:[2,5], windowSize:[2,10], contextSize:[3,20], minCount:[1], minRange:[1] };
  const values = inputs => Object.fromEntries(inputs.map(input => [input.value, input.checked]));
  const inRange = (input, min, max = Number.MAX_SAFE_INTEGER) => clampInt(input.value, min, max);

  function captureSettings() {
    const controls = {};
    for (const key of checks) controls[key] = els[key].checked;
    for (const key of choices) controls[key] = els[key].value;
    for (const [key,bounds] of Object.entries(limits)) controls[key] = inRange(els[key], ...bounds);
    return {
      controls, sources:values(els.sources), rules:values(els.rules),
      from:els.from.value, to:els.to.value,
      builtInWords:[...STOP_WORDS], uploaded:uploadedFile,
      panel:document.querySelector('.tab.active').dataset.panel,
      frequency:{search:els.search.value, sort:words.sort, direction:words.direction, page:words.page},
      kwic:{term:els.kwicTerm.value, sort:kw.sortEl.value, size:kw.sizeEl.value,
        sample:inRange(kw.sampleEl,0), seed:kw.seedEl.value, page:kw.page}
    };
  }

  function validateSettings(file) {
    const requireValue = (condition, message = 'Invalid or incomplete settings file.') => {
      if (!condition) throw new Error(message);
    };
    const text = v => typeof v === 'string' && !/[\r\n]/.test(v);
    const integer = (v, min = 1, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= min && v <= max;
    const validChoice = (input, value) => [...input.options].some(option => option.value === value);
    requireValue(file?.format === 'shamanism-settings' && [1,2,3].includes(file.version) && file.engine === engine,
      'Choose a compatible archive analysis settings file (version 1, 2 or 3).');
    const s = file.settings;
    const c = s?.controls, w = s?.frequency, k = s?.kwic;
    requireValue(c && w && k && file.corpus && typeof file.savedAt === 'string' && Number.isFinite(Date.parse(file.savedAt)));
    if (file.version < 3 && !Object.hasOwn(c,'kwicContext')) c.kwicContext = 'symmetric';
    if (file.version === 1 && !Object.hasOwn(c,'boundary')) c.boundary = 'available';
    const digest = /^[a-f0-9]{64}$/;
    requireValue(digest.test(file.corpus.sha256) && digest.test(file.archive?.sha256));
    for (const key of ['posts','records','total','removed','retained','types','retainedTypes','hits','matchingRecords']) {
      requireValue(integer(file.corpus[key],0));
    }
    for (const key of checks) requireValue(typeof c[key] === 'boolean');
    for (const key of choices) requireValue(validChoice(els[key], c[key]),
      'A saved collection, content type or option is unavailable. Check that the complete archive has loaded.');
    for (const [key,bounds] of Object.entries(limits)) requireValue(integer(c[key], ...bounds));
    for (const input of els.sources) requireValue(typeof s.sources?.[input.value] === 'boolean');
    for (const input of els.rules) {
      const checked = s.rules?.[input.value];
      requireValue(typeof checked === 'boolean' && (c.tokenizer === 'custom' ||
        checked === !!AnalysisRecords.options(c.tokenizer)[input.value]));
    }
    for (const date of [s.from,s.to]) {
      requireValue(date === '' || (text(date) && /^\d{4}-\d\d-\d\d$/.test(date) && !date.startsWith('0000') &&
        Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date));
    }
    requireValue(['frequency','collocation','ngrams','kwic'].includes(s.panel));
    requireValue(text(w.search) && els.sorters.some(button => button.dataset.sort === w.sort) &&
      [1,-1].includes(w.direction) && integer(w.page));
    requireValue(text(k.term) && text(k.seed) && k.seed.length <= 100 && integer(k.page) && integer(k.sample,0) &&
      validChoice(kw.sizeEl,k.size) && validChoice(kw.sortEl,k.sort));
    requireValue(JSON.stringify(s.builtInWords) === JSON.stringify([...STOP_WORDS]), 'The built-in stopword list has changed.');
    requireValue(!c.custom || s.uploaded);
    if (s.uploaded !== null) {
      requireValue(text(s.uploaded?.name) && typeof s.uploaded.text === 'string' &&
        new TextEncoder().encode(s.uploaded.text).length <= 1024 * 1024);
      AnalysisRecords.parseStopwords(s.uploaded.text, c.tokenizer === 'custom' ? s.rules : c.tokenizer);
    }
    return s;
  }

  function restoreSettings(s) {
    clearUpload();
    for (const key of checks) els[key].checked = s.controls[key];
    for (const key of [...choices,...Object.keys(limits)]) els[key].value = s.controls[key];
    for (const input of els.sources) input.checked = s.sources[input.value];
    for (const input of els.rules) input.checked = s.rules[input.value];
    els.from.value = s.from;
    els.to.value = s.to;
    uploadedFile = s.uploaded && {name:s.uploaded.name, text:s.uploaded.text};
    els.custom.disabled = !uploadedFile;
    syncProfile();
    document.querySelector('#token-options').open = s.controls.tokenizer === 'custom';
    els.search.value = s.frequency.search;
    words.sort = s.frequency.sort;
    words.direction = s.frequency.direction;
    els.kwicTerm.value = s.kwic.term;
    kw.sortEl.value = s.kwic.sort;
    kw.sizeEl.value = s.kwic.size;
    kw.sampleEl.value = s.kwic.sample;
    kw.seedEl.value = s.kwic.seed;
    runAnalysis();
    showPage(s.frequency.page);
    showKwic(s.kwic.page);
    document.querySelector('[data-panel="' + s.panel + '"]').click();
  }

  async function fingerprint(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
  }

  async function snapshot() {
    const settings = captureSettings();
    const corpus = {...state.counts, hits:kw.all.length, matchingRecords:kw.records};
    const archive = {generatedAt:state.archive.generatedAt || null, collections:state.archive.collections.map(c => c.id),
      posts:state.posts.length};
    const records = kw.docs.map(d => [d.id,d.sourceType,d.recordId,d.text,d.recordAuthor,d.sourceDate]);
    const selected = state.filtered.map(p => p.id);
    const savedAt = new Date().toISOString();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    state.archiveHash ??= fingerprint(state.posts);
    [archive.sha256,corpus.sha256] = await Promise.all([state.archiveHash,fingerprint([selected,records])]);
    return {format:'shamanism-settings',version:settings.controls.kwicContext === 'antconc443' ? 3 : settings.controls.boundary === 'complete' ? 2 : 1,engine,savedAt,timeZone,archive,corpus,settings};
  }

  function bindSettings() {
    const save = document.querySelector('#settings-save');
    const load = document.querySelector('#settings-load');
    const input = document.querySelector('#settings-file');
    const status = document.querySelector('#settings-status');
    const layout = document.querySelector('.analysis-layout');
    function report(message, warning = false) {
      status.textContent = message;
      status.classList.toggle('warning',warning);
    }
    async function busy(action) {
      save.disabled = load.disabled = layout.inert = true;
      try { await action(); }
      catch (error) { report(error.message, true); }
      finally { save.disabled = load.disabled = layout.inert = false; }
    }
    if (!globalThis.crypto?.subtle) {
      report('Save and load require an HTTPS or localhost connection.', true);
      return;
    }
    save.disabled = load.disabled = false;
    save.addEventListener('click', () => busy(async () => {
      if (kw.searched !== els.kwicTerm.value.trim()) renderKwic(kw.docs);
      const file = await snapshot();
      validateSettings(file);
      const content = JSON.stringify(file,null,2);
      if (new TextEncoder().encode(content).length > 8 * 1024 * 1024) {
        throw new Error('Settings exceed 8 MB. Shorten the search text before saving.');
      }
      downloadFile('analysis-' + file.savedAt.slice(0,19).replace(/:/g,'-') + 'Z.json',
        content, 'application/json;charset=utf-8');
      report('Settings exported for ' + formatNumber(file.corpus.records) + ' records and ' +
        formatNumber(file.corpus.total) + ' tokens.');
    }));
    load.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      const selected = input.files[0];
      input.value = '';
      if (!selected) return;
      return busy(async () => {
        if (selected.size > 8 * 1024 * 1024) throw new Error('Choose a settings file smaller than 8 MB.');
        let file;
        try { file = JSON.parse(await selected.text()); }
        catch { throw new Error('Cannot read this file. Choose a JSON file from Save settings.'); }
        const settings = validateSettings(file);
        const previous = captureSettings();
        try {
          restoreSettings(settings);
          const current = await snapshot();
          const changed = Object.keys(current.corpus).some(key => current.corpus[key] !== file.corpus[key]);
          const archiveChanged = current.archive.sha256 !== file.archive.sha256;
          const summary = 'Loaded settings from ' + new Date(file.savedAt).toLocaleString() + '. ';
          if (changed) {
            report(summary + 'The selected records, order or results have changed. Saved ' +
              formatNumber(file.corpus.records) + ' records and ' + formatNumber(file.corpus.total) +
              ' tokens. Now ' + formatNumber(current.corpus.records) + ' records and ' +
              formatNumber(current.corpus.total) + ' tokens. Check the corpus before comparing results.', true);
          } else if (archiveChanged) {
            report(summary + 'The archive changed. The selected records and counts still match.', true);
          } else {
            report(summary + 'The archive, selected records and counts match. ' +
              formatNumber(current.corpus.records) + ' records and ' + formatNumber(current.corpus.total) + ' tokens.');
          }
        } catch (error) {
          restoreSettings(previous);
          throw error;
        }
      });
    });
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

