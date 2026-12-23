# Controlled corpus validation

Phase 3E.1 uses synthetic text only. Each entry in `cases.json` becomes one UTF-8 file. The 30 inputs include an empty file and two nonblank records with no letter tokens. The archive drops the empty record and retains the other two when calculating record percentages. Preserve this distinction when investigating differences in normalization.

## Reproduce the local comparison

From the repository root, use a fresh working directory for results. The generator refuses to overwrite an existing corpus. Use Python 3.11+ and Node.js 22+. Neither local calculation needs third-party packages.

```sh
python validation/antconc/prepare.py
python validation/antconc/reference.py
node validation/antconc/archive.cjs
python validation/antconc/compare.py
```

The Python reference scans Unicode categories with the standard library. It counts letter sequences with attached marks, composes them to NFC and lowercases for the baseline. The archive adapter calls the actual production module on the same records using Unicode letters. It models one file as one caption. This isolates record boundaries and token rules from Instagram ingestion.

Both engines also run a case-sensitive condition and a separate case-insensitive condition excluding `the`, `and` and `of`. Frequencies use unfiltered token totals for rates per million. Range is the number of distinct nonblank text records containing a term. Removing stopwords suppresses bigrams containing them and leaves KWIC positions unchanged.

Compare by term and by record, independent of presentation order. Each word row in the JSON contains frequency, range, rate per million and range percent. Each KWIC row contains filename, zero-based token index, then start and exclusive end offsets in UTF-16 code units. Inspect the original token streams when keys differ.

## Desktop comparison

The isolated Windows workflow on `experiment/antconc-3e1` downloads AntConc 4.4.3 Portable from the publisher. It uses the approved individual academic license for this experiment. It opens only the synthetic files as a Quick Corpus and uses the fresh installation's default settings. It records the package checksum. Running the Python reference locally does not launch AntConc.

The desktop comparison runs with `python validation/antconc/compare.py --desktop` after GUI exports. It compares raw frequency and file range for the full Word table, plus KWIC counts by file for the selected queries. Preserve the unmodified desktop exports. A difference is evidence to investigate, not an instruction to change one of the engines. The workflow keeps the evidence even when the comparison fails.

The local comparisons additionally check individual token offsets, overlapping bigrams, zero-hit queries and stopword positions. Agreement on those checks between Python and the archive does not establish desktop agreement. The experiment excludes PMI, collocate rankings and real archive records.
