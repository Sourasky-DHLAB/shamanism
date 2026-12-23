"""Validate all lines and original UTF-16 offsets without logging corpus text."""
import json, sys, re, traceback
from collections import Counter,defaultdict
from pathlib import Path
from reference import tokens
from real import emit

out=Path('evidence')
here=Path(__file__).parent
def read(path):
    return json.loads(path.read_text(encoding='utf8'))

def prepare(kind):
    controlled=kind=='controlled'
    if controlled:
        import fixture
    else:
        assert read(out/'sample.json')['sha256']=='67d1bf62690a99b95c9eb9e5d41434fa821b438e5004185d1f232ad23526b659'
    terms=['node','go go','thank you','무당','café','absent'] if controlled else read(here/'queries.json')
    target=terms[0]
    tests=[(q,6,False,'archive') for q in terms]
    for w in [3,20]:
        tests.append((target,w,False,'archive'))
    for order in ['left','right']:
        tests.append((target,6,False,order))
    tests.append(('NODE' if controlled else 'Mudang',6,True,'archive'))
    plan=[dict(q=q,w=w,exact=exact,sort=sort) for q,w,exact,sort in tests]
    (out/'plan.json').write_text(json.dumps(plan),encoding='utf8')

def reference(files,q,w,exact,sort):
    needle=[v[0] for v in tokens(q,exact,True)]
    hits=[]
    for name,text in files.items():
        ts=list(tokens(text,exact,True))
        keys=[t[0] for t in ts]
        encoded=text.encode('utf-16-le')
        def part(a,b):
            return encoded[2*a:2*b].decode('utf-16-le')
        for i in range(len(keys)-len(needle)+1):
            j=i+len(needle)
            if keys[i:j]!=needle: continue
            lo,hi=ts[i][1],ts[j-1][2]
            left=ts[i-w][1] if i>w else 0
            right=ts[j+w-1][2] if j+w<len(ts) else len(encoded)//2
            hits.append([name,part(left,lo),part(lo,hi),part(hi,right),lo,hi,i,
                         keys[i-1] if i else '',keys[j] if j<len(ts) else '',len(hits)+1])
    return hits

def baseline():
    files={f.name:f.read_bytes().decode('utf8') for f in sorted((out/'corpus').glob('*.txt'))}
    plan=read(out/'plan.json')
    js=read(out/'lines.json')
    assert len(js)==len(plan)
    for case,actual in zip(plan,js):
        expected=reference(files,**case)
        assert sorted(actual,key=lambda x:x[-1])==expected
        if case['sort']=='archive': assert expected==actual
    return files,plan,js

def words(s):
    return tuple(t[3] for t in tokens(s,True,True))

def export(i):
    path=out/f'q{i}.txt'
    if not path.exists():
        if path.with_suffix('.txt.empty').exists(): return []
        return None
    lines=path.read_text(encoding='utf-8-sig').splitlines()
    assert lines[0].split('\t')==['File','KPF','Left Context','Hit','Right Context']
    result=[]
    for line in lines[1:]:
        if not line: continue
        f,_,l,m,r=line.split('\t')
        result.append((Path(f).name,l,m,r))
    return result

def check(files,plan,js,kind):
    report=[]
    small=[]
    more=[]
    failed=False
    for i,(case,expected) in enumerate(zip(plan,js)):
        actual=export(i)
        if actual is None:
            failed=True
            small.append('missing'+str(i))
            break
        def key(line):
            return (line[0],*map(words,line[1:4]))
        ref=Counter(key(e) for e in expected)
        obs=Counter(map(key,actual))
        missing=sum((ref-obs).values())
        extra=sum((obs-ref).values())
        matches=sum((ref&obs).values())
        unique=sum(v==1 and obs[k]==1 for k,v in ref.items())
        literal=sum((Counter(tuple(x[:4]) for x in expected)&Counter(actual)).values())
        hit=sum((Counter((x[0],words(x[2])) for x in expected)&Counter((x[0],words(x[2])) for x in actual)).values())
        maxw=max((max(len(words(x[1])),len(words(x[3]))) for x in actual),default=0)
        report.append(dict(case,archive=len(expected),desktop=len(actual),matched=matches,unique=unique,literal=literal,hit=hit,missing=missing,extra=extra,maxw=maxw))
        small.append(f'{len(actual)}/{matches}/{unique}')
        more.append(f'{hit}/{literal}/{maxw}')
        failed |= bool(missing or extra)
    (out/'kwic-summary.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    emit(kind,' '.join(small))
    emit(kind+'Stats',' '.join(more))
    return failed

if __name__=='__main__':
    mode,kind=sys.argv[1:]
    try:
        failed=False
        if mode=='prepare': prepare(kind)
        elif mode=='local': baseline()
        else: failed=check(*baseline(),kind)
    except Exception as exc:
        frame=traceback.extract_tb(exc.__traceback__)[-1]
        emit(kind+'Stats',type(exc).__name__+' '+str(frame.lineno))
        sys.exit(2)
    sys.exit(int(failed))
