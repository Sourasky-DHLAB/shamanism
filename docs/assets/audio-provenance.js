// Keep audio credits separate from the preserved text and media.
const AudioProvenance = (() => {
  const descriptions = new Map([
    ['Named song', 'Instagram credited a track. Playback was not tested.'],
    ['Original audio', 'Instagram labeled this original audio. It may contain music.'],
    ['Unavailable', 'Instagram marked the track unavailable.'],
    ['Stream only', 'An audio stream was listed without a track or artist credit.'],
    ['No credit returned', 'The lookup returned no audio attribution. This does not establish silence.'],
    ['Restricted', 'The account was reported private. This lookup was matched by elimination.'],
    ['Not found', 'The post could not be retrieved. Its audio status is unknown.'],
    ['No response', 'The lookup did not finish. Its audio status is unknown.']
  ]);
  function imported(row) {
    const m = row.musicInfo || {};
    if (row.error || typeof m !== 'object' || Array.isArray(m)) return;
    const clean = value => typeof value === 'string' ? value.trim() : '';
    const title = clean(m.song_name);
    let entry;
    if (m.uses_original_audio === true || title) {
      entry = {status:m.uses_original_audio === true ? 'Original audio' : 'Named song',
        title, credit:clean(m.artist_name)};
      const id = m.audio_id;
      if ((typeof id === 'string' || Number.isSafeInteger(id)) && /^[1-9][0-9]*$/.test(id))
        entry.id = String(id);
    } else if (m.should_mute_audio === true) {
      entry = {status:'Unavailable',reason:clean(m.should_mute_audio_reason)};
    } else if (row.audioUrl || row.stream === true) {
      entry = {status:'Stream only'};
    } else return;
    if (/^\d{4}-\d\d-\d\d(?:$|T.*Z$)/.test(row.retrievedAt))
      entry.date = row.retrievedAt.slice(0,10);
    return entry;
  }
  function create(posts, data) {
    const records = new Map(), groups = new Map();
    for (const post of posts) {
      const id = post.id;
      const saved = data?.[post.shortcode || id];
      const inline = post.audioLookup || imported(post);
      const useImport = inline && (!saved || ['Not found','No response'].includes(saved.status));
      const entry = useImport ? inline : saved;
      if (!entry || !descriptions.has(entry.status) || records.has(id)) continue;
      const audio = ['Named song','Original audio'].includes(entry.status) &&
        typeof entry.id === 'string' && /^[1-9][0-9]*$/.test(entry.id) ? entry.id : null;
      records.set(id, {entry, audio, useImport});
      if (audio) {
        if (!groups.has(audio)) groups.set(audio, []);
        groups.get(audio).push(post);
      }
    }
    function related(id) {
      const group = groups.get(records.get(id)?.audio) || [];
      return group.filter(p => p.id !== id).sort((a,b) => String(b.datePosted).localeCompare(String(a.datePosted)));
    }
    const relatedLabel = p => [p.collectionTitle || p.username, String(p.datePosted || '').slice(0,10), p.contentType, p.shortcode || p.id].filter(Boolean).join(' · ');
    const missingNote = data ? 'This post has no audio lookup record.' : 'Audio metadata could not be loaded. Refresh to retry.';
    function render(id) {
      const row = records.get(id);
      const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
        ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      if (!row) return '<section class="audio-info"><h4>Music and audio</h4><p>' +
        missingNote + '</p></section>';
      const {entry:e, audio} = row;
      const links = related(id).map(p => {
        const code = esc(p.id);
        const label = relatedLabel(p);
        return '<li><a data-audio-post="'+code+'" href="#post='+esc(encodeURIComponent(p.id))+'">'+esc(label)+'</a></li>';
      });
      const title = e.title && e.title !== e.status ? '<p class="audio-title" dir="auto">'+esc(e.title)+'</p>' : '';
      const credit = e.credit ? '<p dir="auto">'+(e.status === 'Original audio' ? 'Audio credit · ' : 'Artist · ')+esc(e.credit)+'</p>' : '';
      return '<section class="audio-info" aria-label="Music and audio"><h4>Music and audio</h4>' +
        '<strong class="audio-type">'+esc(e.status)+'</strong>'+title+credit+
        '<p>'+esc(info(id).note)+'</p>'+
        (audio ? '<p>Instagram audio ID · <code>'+audio+'</code></p>' : '')+
        '<p class="audio-source">'+esc(info(id).source)+(e.date ? ' · Lookup '+esc(e.date)+' UTC' : row.useImport ? ' · Lookup date unknown' : ' · Lookup incomplete')+'</p>'+
        (links.length ? '<h5>Other archived posts using this audio ('+links.length+')</h5><ul>'+links.join('')+'</ul>' : '')+
        '</section>';
    }
    const fold = text => String(text || '').normalize('NFKD').toLowerCase();
    const metadata = new Map();
    for (const [id,{entry, audio, useImport}] of records) {
      const peers = related(id);
      const sources = new Set((groups.get(audio) || []).map(p => p.collectionIds?.[0] || p.collectionId || p.username).filter(Boolean));
      const title = entry.title || '', credit = entry.credit || '';
      metadata.set(id, {
        source:useImport ? 'Imported metadata' : 'Instagram via Apify',
        note:entry.reason || descriptions.get(entry.status),
        relatedLabels:peers.map(relatedLabel),
        title, credit, audio:audio || '', status:entry.status, date:entry.date || '', reason:entry.reason || '',
        text:fold([title,credit,audio].join(' ')), cross:sources.size > 1,
        others:peers.map(p=>p.shortcode || p.id)
      });
    }
    const empty = {note:missingNote,status:data ? 'Not checked' : 'Metadata unavailable',title:'',credit:'',audio:'',text:'',others:[],cross:false};
    function info(id) { return metadata.get(id) || empty; }
    function filter({title='',credit='',audio='',status='',reuse=''}) {
      const t=fold(title.trim()), c=fold(credit.trim()), key=audio.trim();
      return id => {
        const row=info(id);
        return (!status || status===row.status) && (!key || key===row.audio) &&
          (!t || fold(row.title).includes(t)) && (!c || fold(row.credit).includes(c)) &&
          (!reuse || (reuse==='cross' ? row.cross : reuse==='single' ? row.audio && !row.others.length : row.others.length>0));
      };
    }
    return {render, related, info, filter, ready:metadata.size>0};
  }
  async function load() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('data/audio-provenance.json', {signal:controller.signal, cache:'no-cache'});
      if (!response.ok) return null;
      const data = await response.json();
      return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
    } catch { return null; }
    finally { clearTimeout(timeout); }
  }
  return {create, load, imported};
})();
if (typeof module !== 'undefined') module.exports = AudioProvenance;
if (typeof window !== 'undefined') window.AudioProvenance = AudioProvenance;
