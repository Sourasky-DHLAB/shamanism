"""Independent Unicode-letter baseline. No archive code or AntConc output is read."""
import json
import unicodedata as ud
from collections import Counter
from pathlib import Path

OUT = Path('evidence')
CASES = json.loads(Path(__file__).with_name('cases.json').read_text(encoding='utf-8'))


def tokens(text, sensitive=False, letters_only=False):
    # A combining mark extends an existing word but cannot start one.
    start = None
    units = 0
    for i, char in enumerate(text + '\0'):
        category = ud.category(char)[0]
        if category == 'L':
            if start is None:
                start, offset = i, units
        elif start is not None and (letters_only or category != 'M'):
            original = text[start:i]
            key = original if letters_only else ud.normalize('NFC', original)
            if not sensitive:
                key = key.lower() if letters_only else ud.normalize('NFC', key.lower())
            yield [key, offset, units, original]
            start = None
        units += 2 if ord(char) > 65535 else 1


def analyze(files, sensitive=False, exclude=(), letters_only=False):
    streams = {name: list(tokens(text, sensitive, letters_only)) for name, text in files.items() if text.strip()}
    counts, ranges, pairs = Counter(), Counter(), Counter()
    queries = {q: [t[0] for t in tokens(q, sensitive, letters_only)] for q in CASES['queries']}
    hits = {q: [] for q in queries}
    total = 0
    for name, stream in streams.items():
        keys = [t[0] for t in stream]
        total += len(keys)
        keep = [k for k in keys if k.lower() not in exclude]
        counts.update(keep)
        ranges.update(set(keep))
        pairs.update(a+' '+b for a,b in zip(keys,keys[1:]) if a.lower() not in exclude and b.lower() not in exclude)
        for q, needle in queries.items():
            for i in range(len(keys)-len(needle)+1):
                if keys[i:i+len(needle)] == needle:
                    hits[q].append([name, i, stream[i][1], stream[i+len(needle)-1][2]])
    return dict(records=len(streams), total=total, retained=sum(counts.values()), streams=streams,
                words={k:[v,ranges[k],v*1000000/total,100*ranges[k]/len(streams)] for k,v in counts.items()},
                bigrams=pairs, hits=hits)


def check(result):
    base, exact, filtered = (result[k] for k in ['baseline','case','filtered'])
    assert base['records'] == 29 and len(base['streams']['15_emoji.txt']) == 0
    assert base['words']['mudang'][:2] == [15,2] and len(base['hits']['mudang']) == 15
    assert base['bigrams']['mudang mudang'] == 13
    assert base['words']['beautiful'][:2] == [2,2] and not base['hits']['beautiful beautiful']
    assert not base['hits']['boundary marker'] and len(base['hits']['go go']) == 2
    assert base['words']['무당'][:2] == [3,3]
    assert base['words']['café'][:2] == [3,2]
    assert base['words']['ritual'][:2] == [7,4] and exact['words']['ritual'][:2] == [5,4]
    assert base['bigrams']['spirit world'] == filtered['bigrams']['spirit world'] == 2
    assert 'and' not in filtered['words'] and filtered['words']['mudang'] == base['words']['mudang']
    assert base['hits'] == filtered['hits']


if __name__ == '__main__':
    docs = {f.name:f.read_text(encoding='utf-8') for f in sorted((OUT/'corpus').glob('*.txt'))}
    assert list(docs.values()) == [text for _,text in CASES['records']]
    result = dict(baseline=analyze(docs), case=analyze(docs,True), filtered=analyze(docs,exclude=CASES['exclude']))
    result.update(antconc=analyze(docs,letters_only=True),
                  antconcCase=analyze(docs,True,letters_only=True),
                  antconcFiltered=analyze(docs,exclude=CASES['exclude'],letters_only=True))
    check(result)
    target = result['antconc']
    assert target['total'] == 91 and len(target['words']) == 49
    assert target['words']['무당'][:2] == [2,2] and target['words']['무당'][:2] == [1,1]
    assert target['words']['café'][:2] == [2,1] and target['words']['cafe'][:2] == [1,1]
    (OUT/'python.json').write_text(json.dumps(result,ensure_ascii=False,indent=2), encoding='utf-8')
    for mode, data in result.items():
        print(mode, data['records'],data['total'],data['retained'],len(data['words']))
