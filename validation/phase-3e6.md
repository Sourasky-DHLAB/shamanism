# Phase 3E.6 · KWIC accuracy and context

[Windows run 51359931276](https://github.com/Sourasky-DHLAB/shamanism/actions/runs/51359931276) tested [commit 2230072](https://github.com/Sourasky-DHLAB/shamanism/tree/223007207744d5c6b80a136c7ce2507c9b8b7288). The archive analysis module matched the live Phase 3E.5 module. No live code was changed.

## Results

The default six-token archive window and the AntConc 4.4.3 size setting of six returned the same 787 occurrences. Just 160 had identical sequences of words on both sides with those settings. The remaining 627 are explained by how the right context is measured. All 787 could be uniquely located in their source files after accounting for the difference.

| Query | Hits in each engine | Both sides match at native width 6 | Both sides match after adjusting the right span |
|---|---:|---:|---:|
| mudang | 125 | 78 | 125 |
| beautiful | 30 | 13 | 30 |
| ritual | 31 | 2 | 31 |
| thank you | 58 | 24 | 58 |
| 무당 | 8 | 6 | 8 |
| spirit world | 3 | 1 | 3 |
| beautiful beautiful | 0 | 0 | 0 |
| the | 532 | 36 | 532 |
| **Total** | **787** | **160** | **787** |

### Measuring context

The archive returns up to W tokens before and W tokens after the hit. AntConc's exported lines were consistent with W before and W minus the number of matched tokens after the hit. At W = 6 the right context contains up to five words for a single word and four for a two-word phrase. Both stop at file boundaries. No words from other files appeared.

| Width | Native contexts matching for mudang | Adjusted contexts matching |
|---|---:|---:|
| 3 | 10/125 | 125/125 |
| 6 | 78/125 | 125/125 |
| 20 | 94/125 | 125/125 |

The alternate widths were tested on mudang and the controlled node query. The phrase tests used width six. These findings do not cover phrases longer than the window, other tokenizers or regular expressions.

### Text and positions

The independent Python scanner matched JavaScript's raw left, hit and right strings, token positions and UTF-16 offsets for every query. AntConc TSV did not supply offsets. We inferred positions by requiring a one-to-one match on file, original-case hit tokens and both surrounding token sequences with the observed right-span convention. We compared multiplicities and checked uniqueness. A matching position is thus an inference from exported evidence.

Only 3 of 787 adjusted triples matched literally across all three fields. AntConc often included trailing separators in the hit field. After joining the fields, trimming nonletters outside the first and last letters, and collapsing whitespace, all 787 excerpts matched, including internal punctuation. Trimming can hide differences in leading hashtags, trailing emoji or whitespace. Literal display equivalence is not established.

### Sorting

With AntConc set to Order by value, there were zero inversions between different nearest-word keys in either direction on 125 mudang hits. Only 34 left-sorted and 62 right-sorted hits occupied exactly the same ranks. The archive preserves original occurrence order within a tie. The AntConc presets can use additional sorting keys. All six unique-key pivot examples matched in rank in both directions. For the 20 controlled node hits the corresponding ranks matched for 18 left and 11 right, again with zero primary inversions.

### Controlled checks and case

The [26 synthetic records](antconc/controlled.json) include mixed case, emoji, hyphens, tabs, newlines, hashtags, mentions, accents, Korean, short files and repeated tokens. All three engines found three overlapping go go hits in four consecutive instances of go. They found three thank you hits within a single record, including one separated by an emoji. The separate files ending with thank and beginning with you produced no cross-file hit. The controlled zero-hit query absent returned zero. Case-sensitive Mudang returned 72 hits in the archive sample and NODE returned two on the fixture, with all adjusted contexts matching.

## Reproduction and scope

The [workflow](../.github/workflows/antconc-3e0.yml) runs separate Windows jobs with the portable AntConc 4.4.3 executable. Use a fresh checkout and a separate clean working directory for each corpus. The sample is the same stratified set from [Phase 3E.3](phase-3e3.md), one record per file, SHA-256 `67d1bf62690a99b95c9eb9e5d41434fa821b438e5004185d1f232ad23526b659`. The profile is AntConc Default, with no stopword filtering. The tests cover 13 queries or configurations per corpus. Repeated settings and sorting tests reuse hits and are excluded from the 787 total.

The workflow saves only aggregate reports, sample metadata and the release checksum as artifacts. The sample and controlled job names show actual/matched/unique followed by native context matches in plan order. The Stats names show literal triples/literal hits/normalized excerpts/normalized hit cores. S marks sort checks, beginning with same ranks and inversion counts. A passing job allows documented native differences. The comparator checks adjusted counts and the untied sort controls. Literal text, uniqueness and tie statistics were also reviewed for this run.

For reproducible comparisons, specify the counting convention and tie handling. Keep the archive's symmetric window as the default. An optional AntConc-compatible display could reproduce the observed right span without changing the underlying hit locations.
