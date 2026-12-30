"""Stage detailed post and nested comment exports privately. No network calls."""
import argparse
from collections import Counter
from datetime import datetime
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
if __package__:
    from .audio_update import credit
else:
    from audio_update import credit

BABY = 'the.baby.mudang'
SHAMAN = 'shaman.mudang'
TARGETS = {'DE_kaFBzMKA': BABY, **dict.fromkeys(
    ['DQpn9VvEqR2', 'C1F7UmhueSI', 'CuP4jSGuf_S', 'B0ub6M6lLqZ'], SHAMAN)}
URLS = ['https://www.instagram.com/p/'+code+'/' for code in TARGETS]


def inputs():
    return {'apify/instagram-post-scraper': dict(username=URLS, includeMusicData=True,
                                                 dataDetailLevel='detailedData'),
            'apify/instagram-comment-scraper': dict(directUrls=URLS, includeNestedComments=True)}


def check_url(url):
    u = urlsplit(url)
    match = re.search(r'/(?:p|reels?|tv)/([\w-]+)(?:/|$)', u.path)
    if u.hostname not in ('instagram.com','www.instagram.com','m.instagram.com') or not match or match[1] not in TARGETS:
        raise ValueError('Unexpected post URL')
    return match[1]


def threads(rows):
    grouped = {code:{} for code in TARGETS}
    def add(r, code, parent=None):
        if r.get('error') or r.get('requestErrorMessages'):
            raise ValueError('Comment request failed: '+code)
        for key in ('postUrl','commentUrl','parentCommentUrl'):
            if r.get(key) and check_url(r[key]) != code:
                raise ValueError('Cross-post reply')
        cid = str(r['id'])
        if not cid.isdecimal():
            raise ValueError('Invalid comment ID')
        declared = r.get('parentCommentId')
        if r.get('parentCommentUrl'):
            match = re.search(r'/c/(\d+)(?:/|$)',urlsplit(r['parentCommentUrl']).path)
            if not match or (declared and str(declared)!=match[1]):
                raise ValueError('Ambiguous parent')
            declared = match[1]
        if declared and parent and str(declared)!=parent:
            raise ValueError('Conflicting parent')
        parent = str(declared) if declared else parent
        user = r.get('ownerUsername') or (r.get('owner') or {}).get('username')
        entry = dict(id=cid, parentCommentId=parent, text=r['text'], username=user,
                     userUrl='https://www.instagram.com/'+user+'/' if user else None,
                     commentUrl=r.get('commentUrl'), date=r.get('timestamp'),
                     likes=r.get('likesCount'), repliesReported=r.get('repliesCount'),
                     source='apify/instagram-comment-scraper')
        prev = grouped[code].get(cid)
        if prev and any(prev[k]!=entry[k] for k in ('parentCommentId','text','username')):
            raise ValueError('Conflicting comment ID: '+cid)
        if not prev:
            grouped[code][cid] = entry
        for child in r.get('replies') or []:
            add(child,code,cid)
    for r in rows:
        add(r,check_url(r.get('postUrl') or r.get('commentUrl') or r.get('inputUrl') or r['url']))
    for code,items in grouped.items():
        for cid in items:
            seen=set()
            while cid:
                if cid in seen or cid not in items:
                    raise ValueError('Orphan or cycle: '+code)
                seen.add(cid)
                cid=items[cid]['parentCommentId']
    return grouped


def names(values):
    if values is None:
        return None
    return list(dict.fromkeys((v if isinstance(v,str) else v['username']).lstrip('@') for v in values))


def stage(posts, comments, retrieved):
    if not retrieved.endswith('Z'):
        raise ValueError('Use UTC retrieval time')
    datetime.fromisoformat(retrieved[:-1]+'+00:00')
    if len(posts)!=5 or {p.get('shortCode') for p in posts}!=set(TARGETS):
        raise ValueError('Need exactly one response per requested post')
    grouped = threads(comments)
    archive, downloads, audit = [], [], {}
    for p in posts:
        code=p['shortCode']
        if p.get('error') or check_url(p['url'])!=code or (p.get('inputUrl') and check_url(p['inputUrl'])!=code):
            raise ValueError('Unmatched post: '+code)
        account=TARGETS[code]
        children=p.get('childPosts') if p['type']=='Sidecar' else [p]
        if not children or len({str(x['id']) for x in children})!=len(children):
            raise ValueError('Missing or duplicate media: '+code)
        media=[]
        for i,item in enumerate(children):
            video=item['type']=='Video'
            url=item['videoUrl' if video else 'displayUrl']
            parsed=urlsplit(url)
            if parsed.scheme!='https' or not (parsed.hostname or '').endswith(('.cdninstagram.com','.fbcdn.net')):
                raise ValueError('Unexpected media host')
            name=f'{code}-{i:02}'
            downloads.append(dict(account=account,code=code,stem=name,id=str(item['id']),video=video,url=url))
            media.append(dict(id=str(item['id']),index=i,type='Video' if video else 'Photo',
                              altText=item.get('alt'),localPath=None))
        cs=list(grouped[code].values())
        counts=Counter(c['parentCommentId'] for c in cs)
        gaps={c['id']:c['repliesReported']-counts[c['id']] for c in cs if
              (c['repliesReported'] or 0)>counts[c['id']]}
        reported=p.get('commentsCount')
        meta=dict(ownerUsername=p.get('ownerUsername'),collaborators=names(p.get('coauthorProducers')),
                  taggedUsers=names(p.get('taggedUsers')),mentions=names(p.get('mentions')) or [],
                  hashtags=p.get('hashtags') or [],retrievedAt=retrieved)
        meta['recoveryStatus']='partial' if any(v is None for v in meta.values()) else 'recovered'
        audit[code]=dict(reported=reported,preserved=len(cs),replies=len(cs)-counts[None],
                         threadGaps=gaps,accountReview=account!=meta['ownerUsername'],
                         metadata=meta['recoveryStatus'])
        audio=credit(p,checked=True)
        if audio is None:
            raise ValueError('Invalid music result')
        archive.append(dict(id=code,shortcode=code,url=p['url'],username=account,
            caption=p.get('caption') or '',datePosted=p['timestamp'],likes=p.get('likesCount'),
            commentsReported=reported,commentsPreserved=len(cs),
            commentsMissing=max(0,reported-len(cs)) if reported is not None else None,
            comments=cs,media=media,thumbnailUrl=None,location=[p['locationName']] if p.get('locationName') else [],
            altText=p.get('alt'),productType=p.get('productType'),isPaidPartnership=p.get('paidPartnership'),
            contentType={'Sidecar':'Carousel','Video':'Reel','Image':'Image'}[p['type']],
            collectedAt=retrieved,instagramMetadata=meta,audioLookup=dict(audio,date=retrieved[:10])))
    return archive, downloads, audit


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('posts',type=Path)
    parser.add_argument('comments',type=Path)
    parser.add_argument('retrieved')
    parser.add_argument('private_dir',type=Path)
    args=parser.parse_args()
    out=args.private_dir.resolve()
    if Path('docs').resolve() in (out,*out.parents):
        parser.error('Keep raw data outside the public site')
    result=stage(json.loads(args.posts.read_text()),json.loads(args.comments.read_text()),args.retrieved)
    out.mkdir(mode=0o700,parents=True,exist_ok=False)
    for name,rows in zip(('staged','downloads','audit'),result):
        (out/(name+'.json')).write_text(json.dumps(rows,ensure_ascii=False,indent=2))
    print(json.dumps(result[2],indent=2))


def link_verified(archive, receipts):
    """Return a copy with verified paths only if every expected item has a receipt."""
    from copy import deepcopy
    result = deepcopy(archive)
    by_stem = {r['stem']:r for r in receipts}
    if len(by_stem)!=len(receipts) or {p['id'] for p in archive}!=set(TARGETS):
        raise ValueError('Invalid batch')
    for post in result:
        for item in post['media']:
            stem = f"{post['id']}-{item['index']:02}"
            r = by_stem.pop(stem,None)
            extensions = ['mp4'] if item['type']=='Video' else ['jpg','webp','png']
            if (not r or r.get('id')!=item['id'] or r.get('failed') or r.get('bytes',0)<=0
                or not re.fullmatch('[0-9a-f]{64}',r.get('sha256',''))
                or r.get('key') not in ['phase-6a-v1/'+stem+'.'+ext for ext in extensions]):
                raise ValueError('Missing or invalid receipt: '+stem)
            item['localPath']='media/'+r['key']
    if by_stem:
        raise ValueError('Unexpected receipts')
    return result
