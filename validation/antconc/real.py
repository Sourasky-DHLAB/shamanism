"""Aggregate real-data validation. Outputs exclude user text and record identifiers."""
from collections import Counter
import json
import os
from pathlib import Path
import sys
from reference import analyze, CASES
from compare import word_list, concordance

out = Path('evidence')
queries = json.loads(Path(__file__).with_name('queries.json').read_text(encoding='utf-8'))
CASES['queries'] = queries


def emit(name, text):
    print(text)
    if 'GITHUB_OUTPUT' in os.environ:
        with open(os.environ['GITHUB_OUTPUT'],'a',encoding='utf-8') as f:
            print(f'{name}={text}',file=f)


def run():
    sample = json.loads((out/'sample.json').read_text())
    assert sample['sha256'] == '67d1bf62690a99b95c9eb9e5d41434fa821b438e5004185d1f232ad23526b659', 'Snapshot mismatch'
    files = {p.name:p.read_bytes().decode('utf-8') for p in sorted((out/'corpus').glob('*.txt'))}
    assert len(files) == 500
    results = json.loads((out/'archive.json').read_text(encoding='utf-8'))
    mismatches = {}
    for key, sensitive, exclude in [('antconc',False,()),('antconcCase',True,()),('antconcFiltered',False,CASES['exclude'])]:
        reference = analyze(files,sensitive,exclude,letters_only=True)
        mismatches[key] = [field for field in reference if reference[field] != results[key][field]]
        if key == 'antconc':
            base = reference
    assert base['records'] == 500
    report = dict(python_archive_mismatches=mismatches, tokens=base['total'], types=len(base['words']),
                  snapshot=sample['sha256'], queries={})
    summary = [f"JS-Py {sum(map(len,mismatches.values()))} diffs",f"Py {base['total']}/{len(base['words'])}"]
    failed = any(mismatches.values())
    if '--desktop' in sys.argv:
        norms = {}
        desktop = word_list(out/'word.txt',norms)
        a, b = set(base['words']), set(desktop)
        shared = a & b
        word = dict(tokens=sum(f for f,r in desktop.values()),types=len(desktop),
                    python_only=len(a-b),desktop_only=len(b-a),
                    freq_diff=sum(desktop[t][0]!=base['words'][t][0] for t in shared),
                    range_diff=sum(desktop[t][1]!=base['words'][t][1] for t in shared),
                    rate_diff=sum(abs(norms[t][0]-base['words'][t][2])>0.00050001 for t in shared),
                    fraction_diff=sum(abs(norms[t][1]-base['words'][t][3]/100)>0.00050001 for t in shared))
        report['desktop']=word
        report['import_warning']=(out/'import-warning.json').exists()
        summary += [f"AC {word['tokens']}/{word['types']}",'diff '+','.join(str(v) for v in list(word.values())[2:])]
        failed |= any(list(word.values())[2:])
        details=[]
        for i,query in enumerate(queries):
            counts = concordance(out/f'q{i}.txt',files)
            expected = Counter(hit[0] for hit in base['hits'][query])
            bad=sum(counts[f]!=expected[f] for f in set(counts)|set(expected))
            report['queries'][query] = dict(archive=len(results['antconc']['hits'][query]),
                python=sum(expected.values()),desktop=sum(counts.values()),python_range=len(expected),
                desktop_range=len(counts),different_files=bad)
            failed |= bool(bad)
            details.append(f'{query} {sum(counts.values())}/{sum(expected.values())}/{bad}')
        emit('details',' '.join(details))
    (out/'aggregate.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    emit('summary',' '.join(summary))
    return failed


if __name__ == '__main__':
    try:
        failed = run()
    except Exception as exc:
        # Never send a term, concordance or traceback containing archive text to the public log.
        import traceback
        frame = traceback.extract_tb(exc.__traceback__)[-1]
        emit('summary',f'Check failed {type(exc).__name__} at {Path(frame.filename).name} line {frame.lineno}')
        sys.exit(2)
    sys.exit(int(failed))
