"""Independent enumeration with a separate optional desktop MI check."""
from sequences import baseline, nodes, out, complete_sides
from compare import table
from real import emit
from collections import Counter
import math
import sys
import json
import traceback


def check():
    rows,_,_=baseline()
    freq=Counter(w for row in rows for w in row)
    n=sum(freq.values())
    scores=json.loads((out/'scores.json').read_text(encoding='utf8'))
    result={}
    for mode,records in scores.items():
        counts=Counter()
        for row in rows:
            for i,a in enumerate(row):
                if mode=='complete':
                    neighbors=(row[i-4:i] if i>=4 else [])+(row[i+1:i+5] if i+4<len(row) else [])
                    counts.update((a,b) for b in neighbors if a!=b)
                else:
                    for b in row[i+1:i+5]:
                        if a!=b:
                            counts[tuple(sorted((a,b),key=lambda s:s.encode('utf-16-be')))]+=1
        actual={(a,b):c for a,b,c,score,mi in records}
        assert len(records)==len(actual) and actual==counts
        totals=Counter()
        for row in rows:
            for i,w in enumerate(row):
                totals[w]+=4*((i>=4)+(i+4<len(row)))
        for a,b,c,score,mi in records:
            if mode=='complete':
                assert abs(mi-math.log2((c/totals[a])/(freq[b]/n)))<1e-10
            expected=math.log2((c/n)/((freq[a]/n)*(freq[b]/n)))
            assert abs(score-expected)<1e-10
        result[mode]=len(records)
    assert set(result)=={'available','complete'}
    print(result)
    return rows,freq,scores,result


def desktop(rows,freq,scores,result):
    by_pair={(a,b):(c,p,m) for a,b,c,p,m in scores['complete']}
    details=[]
    result['desktop']={}
    errors=0
    for i,node in enumerate(nodes):
        data=table(out/f'c{i}.txt')
        header=data[0]
        left,right=complete_sides(rows,node,4)
        seen=set()
        differences=[]
        for row in data[1:]:
            word=row[header.index('Collocate')]
            assert word not in seen
            seen.add(word)
            count=int(row[header.index('FreqLR')])
            assert count==left[word]+right[word]
            assert int(row[header.index('FreqL')])==left[word]
            assert int(row[header.index('FreqR')])==right[word]
            if word==node:
                continue
            actual,pmi,mi=by_pair[node,word]
            assert actual==count
            effect=float(row[header.index('Effect')])
            assert math.isfinite(effect)
            differences.append(effect-mi)
        assert seen==set(left+right)
        assert seen-{node}=={b for a,b in by_pair if a==node}
        bad=sum(abs(d)>0.00050001 for d in differences)
        errors+=bad
        result['desktop'][node]=dict(pairs=len(differences),bad=bad,max_error=max(map(abs,differences)))
        details.append(f'{node} {len(differences)}/{bad}/{min(differences):.5f}/{max(differences):.5f}')
    emit('details',' '.join(details))
    return errors


if __name__=='__main__':
    try:
        rows,freq,scores,result=check()
        errors=desktop(rows,freq,scores,result) if '--desktop' in sys.argv else 0
        (out/'mi-summary.json').write_text(json.dumps(result,indent=2),encoding='utf8')
        emit('summary',f"Available {result['available']} Complete {result['complete']} errors {errors}")
    except Exception as exc:
        emit('summary',type(exc).__name__+' '+str(traceback.extract_tb(exc.__traceback__)[-1].lineno))
        sys.exit(2)
    sys.exit(int(bool(errors)))
