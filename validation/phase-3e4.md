# Phase 3E.4 · N-grams and collocations

[Windows validation run 51297664154](https://github.com/Sourasky-DHLAB/shamanism/actions/runs/51297664154) used commit `a2431a87e1f7b049b1d2729c778a7b0acfdef84b` and the [Phase 3E.3 sample](phase-3e3.md). The ordered digest was `67d1bf62690a99b95c9eb9e5d41434fa821b438e5004185d1f232ad23526b659`. All 500 records from four accounts remained separate files, including 44 without letter tokens. We used the AntConc 4.4.3 letter profile, lowercased text and no stopword exclusions.

## N-grams

The archive, Python and AntConc agreed on every sequence and frequency. Python and AntConc also agreed on the number of files containing each sequence. The archive n-gram function returns counts only. The driver saved all 11 result pages at up to 5,000 rows per page. Checks covered single occurrences, duplicate keys, missing keys and counts before the archive interface's display limit.

| Words | Distinct sequences | Occurrences | Frequency differences | File range differences |
|---:|---:|---:|---:|---:|
| 2 | 9,554 | 12,927 | 0 | 0 |
| 3 | 11,604 | 12,507 | 0 | 0 |
| 4 | 11,667 | 12,110 | 0 | 0 |
| 5 | 11,471 | 11,744 | 0 | 0 |
| Total | 44,296 | 49,288 | 0 | 0 |

## Collocation counts

The archive and Python agreed on the full unordered maps at distances 1–4 (32,221 distinct pairs, 48,942 occurrences) and 1–5 (38,503 pairs, 60,217 occurrences). Pairs of identical words are excluded. The desktop comparison used a four-word window on each side, five search terms and the broadest likelihood and effect selections. It revealed a systematic difference in handling record boundaries.

| Search term | Archive occurrences | AntConc occurrences | Neighbors with different counts | Differences after matching the boundary rule |
|---|---:|---:|---:|---:|
| mudang | 749 | 569 | 24 | 0 |
| beautiful | 172 | 156 | 14 | 0 |
| ritual | 243 | 240 | 3 | 0 |
| 무당 | 51 | 44 | 7 | 0 |
| the | 3,951 | 3,881 | 65 | 0 |

Both occurrence columns exclude self-pairs. AntConc also reported 7 self occurrences for mudang and 179 for the. The directional checks included these before exclusion.

For a word with two words before it and six after it in one record, the archive counts two on the left and four on the right. The AntConc results are consistent with zero on the left and four on the right. Each side must have four available words to contribute. Neither method joins records. This matters particularly for short comments and replies.

We tested that explanation in Python by scanning each side independently and in JavaScript-derived results by taking the first and last words of each production five-gram as anchors and weighting their four neighbors by frequency. Both reconstructions matched every AntConc left, right and combined count for the five searches. This is an empirical finding for this sample and software version. The passing workflow checks the reconstructed counts and reports the native differences separately. The archive's production behavior remains unchanged.

An additional local check recomputed the archive's 50 displayed PMI scores with Python and matched the displayed precision. The desktop checks cover counts only. AntConc likelihood, effect scores, rankings and collocate file ranges remain outside this comparison.

## Reproduction

Use a fresh checkout of the run commit. Run the following in the repository root with Node and Python.

```sh
python validation/antconc/test_controls.py
node validation/antconc/sample.cjs
node validation/antconc/archive.cjs
python validation/antconc/real.py
node validation/antconc/sequences.cjs
python validation/antconc/test_sequences.py
python validation/antconc/sequences.py
```

The [Windows workflow](../.github/workflows/antconc-3e0.yml) runs the desktop driver and then `python validation/antconc/sequences.py --desktop`. The aggregate artifact contains the counts, mismatch statistics, sample metadata and release checksum. Keep raw files local. The desktop job requires an interactive Windows session. The original Phase 3E.3 branch retains the Word and KWIC driver.
