"""Incremental, offline music enrichment. No API calls or credentials."""
import argparse
from datetime import date
import json
from pathlib import Path
import re

CODE = re.compile(r'[A-Za-z0-9_-]+')
RETRY = {'Not found', 'No response'}


def credit(row, checked=False):
    """A generic export without evidence is not a completed music lookup."""
    music = row.get('musicInfo') or {}
    if not isinstance(music, dict) or row.get('error'):
        return None
    def string(key):
        value = music.get(key)
        return value.strip() if isinstance(value, str) else ''
    title = string('song_name')
    if music.get('uses_original_audio') is True or title:
        entry = dict(status='Original audio' if music.get('uses_original_audio') is True
                     else 'Named song', title=title, credit=string('artist_name'))
        audio = str(music.get('audio_id'))
        if re.fullmatch('[1-9][0-9]*', audio):
            entry['id'] = audio
    elif music.get('should_mute_audio') is True:
        entry = dict(status='Unavailable', reason=string('should_mute_audio_reason'))
    elif row.get('audioUrl') or row.get('stream') is True:
        entry = dict(status='Stream only')
    elif checked:
        entry = dict(status='No credit returned')
    else:
        return None
    when = str(row.get('retrievedAt', ''))
    if re.match(r'^\d{4}-\d\d-\d\d(?:$|T.*Z$)', when):
        entry['date'] = when[:10]
    return entry


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def inventory(folder):
    posts = {}
    for path in sorted(folder.glob('*.json')):
        if path.name in ('archive_old.json', 'audio-provenance.json') or 'metadata' in path.name:
            continue
        data = read(path)
        collections = [{'posts': data}] if isinstance(data, list) else data.get('collections', [data])
        for collection in collections:
            for post in collection.get('posts', []):
                code = post.get('shortcode') or post.get('id')
                if not isinstance(code, str) or not CODE.fullmatch(code):
                    raise ValueError(f'Invalid post in {path}')
                if code not in posts or post.get('audioLookup'):
                    posts[code] = post.get('audioLookup') or credit(post)
    return posts


def pending(posts, index, retry=False):
    return sorted(code for code, inline in posts.items()
                  if not inline and (code not in index or
                     (retry and index[code]['status'] in RETRY)))


def actor_input(codes):
    return dict(username=[f'https://www.instagram.com/p/{code}/' for code in codes],
                includeMusicData=True, dataDetailLevel='detailedData', resultsLimit=len(codes))


def reconcile(index, codes, rows, day):
    """Accept only responses bound to requested shortcodes. Keep omissions pending."""
    allowed = set(codes)
    additions = {}
    for row in rows:
        url = row.get('inputUrl') or row.get('url') or ''
        match = re.match(r'^https://(?:www\.)?instagram\.com/(?:p|reel|tv)/([\w-]+)(?:[/?#]|$)', url)
        code = row.get('shortCode') or (match and match[1])
        if not match or code != match[1] or code not in allowed or code in additions:
            raise ValueError(f'Unexpected, mismatched or duplicate result for {code}')
        if code in index and index[code]['status'] not in RETRY:
            raise ValueError('Refusing to replace existing credit')
        if row.get('error') in ('not_found', 'private', 'private_account'):
            entry = {'status': 'Not found' if row['error'] == 'not_found' else 'Restricted'}
            if entry['status'] == 'Restricted':
                entry['reason'] = 'The account was reported private for this input URL.'
        elif row.get('error') or not row.get('shortCode'):
            raise ValueError(f'Unverified response for {code}')
        else:
            entry = credit(row, checked=True)
            if not entry:
                raise ValueError(f'Invalid music fields for {code}')
        additions[code] = dict(entry, date=day.isoformat())
    return {**index, **additions}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, default=Path('docs/data'))
    parser.add_argument('--queue', type=Path)
    parser.add_argument('--results', type=Path)
    parser.add_argument('--date', type=date.fromisoformat)
    parser.add_argument('--retry', action='store_true')
    args = parser.parse_args()
    path = args.data / 'audio-provenance.json'
    posts, index = inventory(args.data), read(path)
    codes = pending(posts, index, args.retry)
    if args.results:
        if not args.date:
            parser.error('Supply the UTC lookup date with --date YYYY-MM-DD')
        updated = reconcile(index, codes, read(args.results), args.date)
        if updated != index:
            tmp = path.with_suffix('.tmp')
            tmp.write_text(json.dumps(updated, ensure_ascii=False, sort_keys=True,
                                      separators=(',', ':')) + '\n', encoding='utf8')
            tmp.replace(path)
        index = updated
        codes = pending(posts, index, args.retry)
    if args.queue:
        args.queue.write_text(json.dumps(actor_input(codes) if codes else {}, indent=2), encoding='utf8')
    unresolved = len(pending(posts, index, True)) - len(pending(posts, index))
    print(f'{len(posts)} posts, {len(codes)} queued, {unresolved} unresolved lookups')


if __name__ == '__main__':
    main()
