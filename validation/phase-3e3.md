# Phase 3E.3 · Archive comparison with AntConc 4.4.3

## Sample

The archive loader returned 2,186 unique posts and 19,496 nonblank records. The sample covers all four collections and all four source types, including media descriptions. Shared posts count once under the first collection. Proportional allocation by largest remainder gives each populated cell at least one record. Within cells, sample.cjs ranks record keys by a seeded SHA-256 digest. This design estimates archive-wide behavior. The 14 Hwarang Healer records provide limited evidence for that account alone.

| Collection | Population | Captions | Comments | Replies | Alt text | Selected |
|---|---:|---:|---:|---:|---:|---:|
| helenasoholm | 3,251 | 10 | 30 | 24 | 19 | 83 |
| hwaranghealer | 516 | 4 | 4 | 1 | 5 | 14 |
| shaman.mudang | 12,697 | 34 | 160 | 74 | 57 | 325 |
| the.baby.mudang | 3,032 | 8 | 25 | 32 | 13 | 78 |
| **Total** | **19,496** | **56** | **219** | **131** | **94** | **500** |

Of 500 records, 117 contained Hangul, including 113 with both Hangul and Latin characters. The 44 records without letter tokens were retained in the denominator for record percentages.

## Reproduction

Use a fresh checkout of `def3bb0b10502abf3fcab71b7d450581f95d6c8d` and run these commands from its root.

```sh
python validation/antconc/test_controls.py
node validation/antconc/sample.cjs
node validation/antconc/archive.cjs
python validation/antconc/real.py
```

The seed is `shamanism-3e3-sample-1`. The ordered sample digest is `67d1bf62690a99b95c9eb9e5d41434fa821b438e5004185d1f232ad23526b659`. Each record becomes one UTF-8 file. Keep the evidence directory private. The Windows workflow runs desktop.py with the portable AntConc release, then real.py --desktop. It uploads only aggregate results, sample metadata and the executable archive checksum.

## Results

The production JavaScript module and independent Python implementation agreed in the default, case-sensitive and stopword-filtered conditions of the AntConc profile, including token streams and offsets, frequencies, record ranges, bigrams and KWIC positions. The default run contained 13,383 tokens, 3,105 types and 9,554 distinct bigrams.

[Windows run 51285896942](https://github.com/Sourasky-DHLAB/shamanism/actions/runs/51285896942) confirmed the same totals in AntConc Default (4.4.3). No entries were unique to either word list. All 3,105 frequencies and record ranges matched exactly. Frequencies per million and fractional ranges agreed within half a unit at three decimal places. The first attempt exported only 100 rows per table. Expanding the page size before saving recovered the full results without changing tokenization or sampling.

| Query | Hits in each engine | Records with hits | Files with different counts |
|---|---:|---:|---:|
| mudang | 125 | 115 | 0 |
| beautiful | 30 | 26 | 0 |
| ritual | 31 | 13 | 0 |
| thank you | 58 | 52 | 0 |
| 무당 | 8 | 7 | 0 |
| spirit world | 3 | 3 | 0 |
| beautiful beautiful | 0 | 0 | 0 |
| the | 532 | 124 | 0 |

The desktop comparison covered default Word results and KWIC counts per file. It did not check desktop character offsets, displayed context, bigrams, case-sensitive or filtered runs. These results apply to this sample and version.
