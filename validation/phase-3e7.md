# Phase 3E.7 · KWIC context conventions

[Validation run 52705477153](https://github.com/Sourasky-DHLAB/shamanism/actions/runs/52705477153) tested [the implementation and harness](https://github.com/Sourasky-DHLAB/shamanism/tree/fe84508f326c1784bd24b692282a7e74fda87435). The comparison used the frozen 500-record sample from four accounts and 26 controlled records. Both corpora ran on Windows with AntConc 4.4.3.

## Using the settings

Open KWIC and choose the context convention. The size control sets the window in tokens. Both modes stop at record boundaries. The convention is independent of tokenization, collocation boundaries and case sensitivity.

- **Symmetric context** is the default. Size 6 gives up to six tokens before and six after the entire hit.
- **AntConc context (4.4.3)** counts the matched tokens toward the right window. At size 6, a one-token hit leaves room for five words and a two-token hit leaves room for four. If the hit fills or exceeds the window, the archive shows the full hit with no following text. This last case is an implementation choice covered by a local test, outside the desktop comparison.

Settings versions 1 and 2 without this field restore symmetric context. Selecting AntConc context writes version 3 so older clients cannot silently change that convention. Reset restores symmetric context. The same lines feed both CSV exports. Save the settings JSON alongside the CSV to record the convention.

## Direct comparison

The harness exported both production modes. Independent Python calculations matched their source fields and UTF-16 spans. The desktop comparison used the new AntConc mode directly, with no subsequent shortening of the archive output. It compared file identity and original-case left, hit and right token sequences. Desktop offsets were inferred from unique matching triples. The test used AntConc Default tokenization, case-insensitive matching and a window of six for the following eight queries.

| Query | Hits | Symmetric matches | AntConc-mode matches |
|---|---:|---:|---:|
| mudang | 125 | 78 | 125 |
| beautiful | 30 | 13 | 30 |
| ritual | 31 | 2 | 31 |
| thank you | 58 | 24 | 58 |
| 무당 | 8 | 6 | 8 |
| spirit world | 3 | 1 | 3 |
| beautiful beautiful | 0 | 0 | 0 |
| the | 532 | 36 | 532 |
| Total | 787 | 160 | 787 |

All 125 mudang hits also matched at sizes 3 and 20. Case-sensitive Mudang matched 72 times. Both sort directions passed the six unambiguous controlled examples. Equal neighboring words can have different tie orders. Only three of the 787 triples matched literally across all fields because the desktop export often attaches separators to the hit. The archive keeps its original match boundaries and punctuation. All 787 joined excerpts matched after whitespace and outer separator normalization.

The 27 Node tests and Chrome settings and CSV checks passed. To repeat the local regression suite, run `node --test tests/analysis*.cjs`. The separate experimental branch retains the Windows validation workflow.