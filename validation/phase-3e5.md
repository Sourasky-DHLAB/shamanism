# Phase 3E.5 · Collocation boundaries and mutual information

[Windows and Chrome validation](https://github.com/Sourasky-DHLAB/shamanism/actions/runs/51303878530) ran on [the validation branch](https://github.com/Sourasky-DHLAB/shamanism/tree/5f75132d34b064bcffdaf66c948c3b8e0e9d5e27/validation/antconc). The 500-record sample from four accounts has SHA-256 digest `67d1bf62690a99b95c9eb9e5d41434fa821b438e5004185d1f232ad23526b659`. The test used 13,383 tokens with AntConc Default (4.4.3), case-insensitive matching, no stopwords, one file per record and four positions on each side.

## What changes

Available context remains the default, including on reset and when loading a version 1 file without a boundary setting. It counts each unordered pair of different words once within the chosen distance, even near a record edge.

Complete context checks the left and right windows separately for each search word. A side contributes only if the entire window fits in the record. A search word and its neighbor can therefore have different counts when their roles are reversed. Complete context saves as version 2 so older clients reject it instead of silently using available context. Tokenization and the stopword lists remain independent choices.

Both views display up to 50 pairs by count. Both exclude identical-word pairs from the table. Excluded tokens occupy positions. They do not contribute to word frequencies, pair counts or the total used for scoring.

## Which score to compare

Let N be the retained token count, c the pair count, f the individual word frequency and T(a) the total number of eligible neighbor positions in all complete windows of search word a. Overlapping windows contribute separately. T(a) includes positions occupied by a itself.

- The original archive PMI is log₂(c × N / (f(a) × f(b))).
- The additional AntConc MI column in Complete context is log₂(c × N / (T(a) × f(b))).

For example, mudang occurred 125 times and had 576 context positions, including seven self matches. For the same complete-context pair count, the AntConc MI score is about 2.204 bits lower than archive PMI. This relationship was inferred from the desktop exports and tested on the sample. The original PMI and the desktop effect column are different measures.

## Checks

Independent Python enumeration matched the JavaScript counts and archive PMI for all 32,221 unordered pairs in Available context and all 62,199 directed pairs in Complete context. It also verified the additional MI formula for the complete set. AntConc desktop was tested on the following subset, with all effect and likelihood values enabled. Counts were checked by direction. The MI comparison excludes identical-word pairs and allows half a unit in the third decimal place.

| Search word | Compared MI scores | Mismatches |
|---|---:|---:|
| mudang | 193 | 0 |
| beautiful | 96 | 0 |
| ritual | 143 | 0 |
| 무당 | 26 | 0 |
| the | 1,254 | 0 |
| Total | 1,712 | 0 |

The desktop result covers these five words and these settings. It does not establish parity for filtered corpora, other windows or other versions. Chrome exercised the archive with all 2,186 posts, including reset, settings migration, invalid values and table headers.

## Reproduction

Run `node --test tests/analysis*.cjs` for the archive regression suite. The [validation workflow](https://github.com/Sourasky-DHLAB/shamanism/blob/5f75132d34b064bcffdaf66c948c3b8e0e9d5e27/.github/workflows/antconc-3e0.yml) lists the sample-generation, Python and JavaScript commands and Windows desktop steps. Use a fresh checkout of that commit. Keep raw evidence local. The workflow publishes only aggregate metadata and the release checksum.
