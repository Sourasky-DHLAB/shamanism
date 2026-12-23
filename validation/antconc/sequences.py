"""Cross-check full maps, including singletons, with no text in CI output."""
from collections import Counter
from pathlib import Path
from reference import tokens
from real import emit
import json
import sys
import traceback

out = Path('evidence')
nodes = ['mudang', 'beautiful', 'ritual', '무당', 'the']
sizes = [2, 3, 4, 5]


def baseline():
    rows = [[t[0] for t in tokens(f.read_bytes().decode('utf8'), letters_only=True)]
            for f in sorted((out/'corpus').glob('*.txt'))]
    assert len(rows) == 500
    js = json.loads((out/'sequences.json').read_text(encoding='utf8'))
    results = {'grams': {}, 'pairs': {}}
    grams = {}
    for n in sizes:
        counts = Counter(' '.join(group) for row in rows
                         for group in zip(*(row[i:] for i in range(n))))
        assert counts == js['grams'][str(n)]
        grams[n] = counts
        results['grams'][n] = [len(counts),sum(counts.values())]
    freq = Counter(word for row in rows for word in row)
    assert sum(freq.values()) == 13383
    for span in [4,5]:
        counts = Counter()
        for row in rows:
            for gap in range(1,span+1):
                for a,b in zip(row,row[gap:]):
                    if a != b:
                        # JS orders strings by UTF-16 code units.
                        key = '|||'.join(sorted((a,b),key=lambda s:s.encode('utf-16-be')))
                        counts[key] += 1
        observed = js['pairs'][str(span)]
        assert counts == observed['counts']
        assert freq == observed['freq'] and sum(freq.values()) == observed['totalTokens']
        results['pairs'][span] = [len(counts),sum(counts.values())]
    return rows,grams,results


def around(rows,node,span):
    left,right = Counter(),Counter()
    for row in rows:
        for i,word in enumerate(row):
            if word == node:
                left.update(row[max(0,i-span):i])
                right.update(row[i+1:i+span+1])
    return left,right


def complete_sides(rows,node,span):
    # AntConc treats each side of a node independently at a file boundary.
    left,right = Counter(),Counter()
    for row in rows:
        for i,w in enumerate(row):
            if w!=node: continue
            if i>=span:
                left.update(row[i-span:i])
            if i+span<len(row):
                right.update(row[i+1:i+1+span])
    return left,right


def from_grams(grams,node):
    # An independent projection of the archive's production five-gram map.
    left,right = Counter(),Counter()
    for gram,count in grams.items():
        seq = gram.split(' ')
        if seq[-1]==node:
            for w in seq[:-1]: left[w]+=count
        if seq[0]==node:
            for w in seq[1:]: right[w]+=count
    return left,right

def read_export(name):
    from compare import table
    import re
    rows = table(out/(name+'.txt'))
    for i,row in enumerate(rows):
        header = [re.sub('[^a-z]', '', x.lower()) for x in row]
        if 'range' in header and ('freq' in header or 'freqlr' in header):
            break
    else:
        raise ValueError('missing header')
    result = {}
    term = next(header.index(h) for h in ('type','ngram','collocate','word') if h in header)
    for row in rows[i+1:]:
        key = row[term]
        if not key or key in result:
            raise ValueError('invalid key')
        result[key] = {h:int(row[header.index(h)]) for h in
                       ('freq','freqlr','freql','freqr','range') if h in header}
    if not result:
        raise ValueError('empty export')
    return result


def differences(a,b):
    return sum(a.get(k,0)!=b.get(k,0) for k in a.keys()|b.keys())


def desktop(rows,grams,results):
    errors = 0
    summary,details = [],[]
    for n in sizes:
        data = {}
        for page in range(1,1+(len(grams[n])+4999)//5000):
            part = read_export(f'g{n}' if page==1 else f'g{n}p{page}')
            if data.keys() & part.keys():
                raise ValueError('duplicate across pages')
            data.update(part)
        counts = {k:v['freq'] for k,v in data.items()}
        ranges = Counter()
        for row in rows:
            ranges.update(set(' '.join(row[i:i+n]) for i in range(len(row)-n+1)))
        bad = differences(grams[n],counts)
        bad_range = differences(ranges,{k:v['range'] for k,v in data.items()})
        errors += bad+bad_range
        results['grams'][n] += [len(data),sum(counts.values()),bad,bad_range]
        summary.append(f"{n}g {len(data)}/{sum(counts.values())}/{bad}/{bad_range}")
    emit('summary','Ngrams types/total/bad/range '+ ' '.join(summary))
    results['collocates'] = {}
    for i,node in enumerate(nodes):
        data = read_export(f'c{i}')
        total = {k:v['freqlr'] for k,v in data.items()}
        left = {k:v['freql'] for k,v in data.items()}
        right = {k:v['freqr'] for k,v in data.items()}
        l,r = around(rows,node,4)
        full_l,full_r = complete_sides(rows,node,4)
        assert (full_l,full_r) == from_grams(grams[5],node)
        bad = differences(full_l+full_r,total)
        side = differences(full_l,left)+differences(full_r,right)
        errors += bad+side
        self_count = total.pop(node,0)
        native = l+r
        native.pop(node,None)
        raw = differences(native,total)
        results['collocates'][node] = dict(types=len(total),total=sum(total.values()),
            self_excluded=self_count,native_types=len(native),native_total=sum(native.values()),
            native_differences=raw,complete_side_errors=bad,directional_errors=side)
        details.append(f'{node} {len(total)}/{sum(total.values())}/{self_count}/{raw}/{bad}/{side}')
    emit('details',' '.join(details))
    return errors


if __name__ == '__main__':
    try:
        rows,grams,results = baseline()
        errors = desktop(rows,grams,results) if '--desktop' in sys.argv else 0
        (out/'sequences-summary.json').write_text(json.dumps(results,indent=2),encoding='utf8')
        print(json.dumps(results))
    except Exception as exc:
        frame = traceback.extract_tb(exc.__traceback__)[-1]
        emit('summary',f'Check failed {type(exc).__name__} line {frame.lineno}')
        sys.exit(2)
    sys.exit(int(bool(errors)))
