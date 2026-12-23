"""Compare independent results by key, never by table rank or display order."""
import argparse
import csv
from collections import Counter
import json
import os
from pathlib import Path
import re


OUT = Path('evidence')
diffs = []


def compare(engine, metric, expected, observed):
    if expected != observed:
        diffs.append([engine, metric, expected, observed])


def maps(engine, metric, expected, observed):
    for key in sorted(set(expected) | set(observed)):
        compare(engine, f'{metric}/{key}', expected.get(key), observed.get(key))


def table(path):
    data = path.read_text(encoding='utf-8-sig')
    return [row for row in csv.reader(data.splitlines(), delimiter='\t', quoting=csv.QUOTE_NONE) if any(row)]


def word_list(path, normalized=None):
    rows = table(path)
    def column(header, names):
        return next((i for i, value in enumerate(header) if value in names), None)
    for i, row in enumerate(rows):
        header = [re.sub('[^a-z]', '', x.lower()) for x in row]
        term = column(header, ('type','word','term','entry'))
        freq = column(header, ('freq','frequency','freqraw','rawfreq'))
        span = column(header, ('range','rangeraw','rawrange'))
        if None not in (term, freq, span):
            break
    else:
        raise ValueError('Unknown Word header '+str(rows[:1])[:115])
    result = {}
    for row in rows[i+1:]:
        if len(row) <= max(term, freq, span):
            raise ValueError('Incomplete word row '+str(row))
        # Preserve AntConc's distinct Unicode forms. Merging file ranges would
        # double-count records containing both composed and decomposed forms.
        key = row[term]
        if key in result:
            raise ValueError('Repeated exact Word entry '+ascii(key)+' '+str(row))
        result[key] = [int(row[freq]),int(row[span])]
        if normalized is not None:
            normalized[key] = (float(row[header.index('normfreq')]), float(row[header.index('normrange')]))
    if not result:
        raise ValueError('No AntConc words')
    return result


def concordance(path, valid):
    empty = path.with_name(path.name+'.empty')
    if not path.exists() and empty.exists() and 'no hits found' in empty.read_text(encoding='utf-8').lower():
        return Counter()
    rows = table(path)
    result = Counter()
    for row in rows:
        names = [Path(field.replace('\\','/')).name for field in row if field.lower().endswith('.txt')]
        if not names and not result:
            continue
        if len(names) != 1 or names[0] not in valid:
            raise ValueError('Unexpected KWIC row '+str(row)[:110])
        result[names[0]] += 1
    if not result:
        raise ValueError('No KWIC file column '+str(rows[:1])[:110])
    return result


def main(desktop):
    reference, archive = [json.loads((OUT/f'{name}.json').read_text(encoding='utf-8')) for name in ('python','archive')]
    for mode, expected in reference.items():
        for metric, value in expected.items():
            check = maps if isinstance(value,dict) else compare
            check('archive', mode+'/'+metric, value, archive[mode][metric])
    baseline = reference['antconc']
    summary = [f'JS-Py diff {len(diffs)}']
    if desktop:
        normalized = {}
        words = word_list(OUT/'word.txt', normalized)
        original = len(diffs)
        maps('AntConc','frequency and range',{t:v[:2] for t,v in baseline['words'].items()},words)
        summary.append(f'Word {len(words)} types {sum(v[0] for v in words.values())} tokens diff {len(diffs)-original}')
        # AntConc exports a range fraction. Archive displays a percentage.
        # Record normalized discrepancies separately from the raw tokenization checks.
        with (OUT/'rates.csv').open('w',encoding='utf-8-sig',newline='') as f:
            writer = csv.writer(f)
            writer.writerow(['Term','Python per million','AntConc NormFreq','Python range fraction','AntConc NormRange'])
            rates = ranges = 0
            for term in sorted(set(words) & set(baseline['words'])):
                per_million, percent = baseline['words'][term][2:]
                rate, fraction = normalized[term]
                rates += abs(rate - per_million) > 0.00050001
                ranges += abs(fraction - percent/100) > 0.00050001
                writer.writerow([term,per_million,rate,percent/100,fraction])
        summary.append(f'Rate diffs {rates},{ranges}')
        for q, file in [('mudang','hits.txt'),('beautiful','beautiful.txt'),('ritual','ritual.txt'),
                        ('go go','overlap.txt'),('무당','korean.txt'),('spirit world','phrase.txt'),
                        ('beautiful beautiful','repeat.txt'),('boundary marker','boundary.txt')]:
            hits = concordance(OUT/file,baseline['streams'])
            expected = Counter(row[0] for row in baseline['hits'][q])
            maps('AntConc','KWIC/'+q,expected,hits)
            summary.append(f'{file.split(".")[0]} {sum(hits.values())}/{sum(expected.values())}')
    with (OUT/'differences.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer = csv.writer(f)
        writer.writerow(['Engine','Check','Python expected','Observed'])
        writer.writerows(diffs)
    message = ' '.join(summary)
    (OUT/'summary.txt').write_text(message+'\n',encoding='utf-8')
    print(message, diffs[:5])
    return message


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--desktop', action='store_true')
    args = parser.parse_args()
    try:
        msg = main(args.desktop)
    except Exception as exc:
        msg = 'Comparison error '+str(exc)
        raise
    finally:
        if 'GITHUB_OUTPUT' in os.environ:
            with open(os.environ['GITHUB_OUTPUT'],'a',encoding='utf-8') as out:
                print('summary='+ ' '.join(msg.split())[:200],file=out)
                print('details='+ ' '.join(str([ (r[1].split('/')[-1],r[2],r[3]) for r in diffs[:12] ]).split())[:215],file=out)
    if diffs:
        raise SystemExit(1)
