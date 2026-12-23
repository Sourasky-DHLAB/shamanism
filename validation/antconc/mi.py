from sequences import *
from compare import table
import math
try:
    rows,grams,_=baseline()
    freq=Counter(w for row in rows for w in row)
    details=[]
    for i,node in enumerate(nodes):
        data=table(out/f'c{i}.txt')
        header=data[0]
        l,r=complete_sides(rows,node,4)
        diffs=[]
        scaled=[]
        for row in data[1:]:
            word=row[header.index('Collocate')]
            count=int(row[header.index('FreqLR')])
            assert count==l[word]+r[word]
            effect=float(row[header.index('Effect')])
            raw=math.log2(count*sum(freq.values())/(freq[node]*freq[word]))
            diffs.append(round(effect-raw,4))
            scaled.append(round(float(row[2])/count,5))
        details.append(f'{node} {len(diffs)} {min(diffs)}/{max(diffs)} {min(scaled)}/{max(scaled)}')
    emit('details',' '.join(details))
except Exception as exc:
    emit('summary',type(exc).__name__+' '+str(traceback.extract_tb(exc.__traceback__)[-1].lineno))
    sys.exit(1)
