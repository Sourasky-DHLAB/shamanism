"""Build the public provenance index from a private reconciled extraction."""
import json
import re
import sys
from pathlib import Path

def build(data):
    posts = {}
    for row in data['records']:
        key = row['code']
        if not re.fullmatch(r'[A-Za-z0-9_-]+',key) or key in posts:
            raise ValueError('Missing or duplicate shortcode')
        status = row['status'] or row['lookup']
        entry = {'status':status}
        if row.get('retrievedAt'):
            entry['date'] = row['retrievedAt'][:10]
        if status in ('Named song','Original audio'):
            music = row['musicInfo']
            audio = music.get('audio_id')
            if isinstance(audio,str) and re.fullmatch('[1-9][0-9]*',audio):
                entry['id'] = audio
            entry.update(title=music['song_name'],credit=music['artist_name'])
        if status == 'Unavailable':
            entry['reason'] = row['musicInfo'].get('should_mute_audio_reason','')
        posts[key] = entry
    if len(posts)!=data['total']:
        raise ValueError('Unexpected record count')
    return posts

if __name__=='__main__':
    records=build(json.loads(Path(sys.argv[1]).read_text(encoding='utf8')))
    dest=Path('docs/data/audio-provenance.json')
    dest.write_text(json.dumps(records,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n',encoding='utf8')
