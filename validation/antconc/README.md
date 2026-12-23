# Controlled corpus validation

Phase 3E.2 uses synthetic text only. Each entry in `cases.json` becomes one UTF-8 file. The 30 inputs include an empty file and two nonblank records with no letter tokens. The archive drops the empty record and retains the other two when calculating record percentages. Preserve this distinction when investigating differences in normalization.

## Reproduce the local comparison

From the repository root, use a fresh working directory for results. The generator refuses to overwrite an existing corpus. Use Python 3.11+ and Node.js 22+. Neither local calculation needs third-party packages.

```sh
python validation/antconc/prepare.py
python validation/antconc/reference.py
node validation/antconc/archive.cjs
python validation/antconc/compare.py
```

The Python reference scans Unicode categories with the standard library. The Unicode control retains combining marks and composes text to NFC. The AntConc Default (4.4.3) condition counts uninterrupted letter sequences without Unicode normalization. Both lowercase keys for case-insensitive analysis. The archive adapter calls the actual production module on the same records using both profiles. It models one file as one caption. This isolates record boundaries and token rules from Instagram ingestion.

Both engines also run a case-sensitive condition and a separate case-insensitive condition excluding `the`, `and` and `of`. Frequencies use unfiltered token totals for rates per million. Range is the number of distinct nonblank text records containing a term. Removing stopwords suppresses bigrams containing them and leaves KWIC positions unchanged.

Compare by term and by record, independent of presentation order. Each word row in the JSON contains frequency, range, rate per million and range percent. Each KWIC row contains filename, zero-based token index, then start and exclusive end offsets in UTF-16 code units. Inspect the original token streams when keys differ.

## Desktop comparison

The isolated Windows workflow on `experiment/antconc-3e2` downloads AntConc 4.4.3 Portable from the publisher. It uses the approved individual academic license for this experiment. It opens only the synthetic files as a Quick Corpus and uses the fresh installation's default settings. It records the package checksum. Running the Python reference locally does not launch AntConc.

The desktop comparison uses the unfiltered, case-insensitive AntConc Default condition and runs with `python validation/antconc/compare.py --desktop` after GUI exports. It compares raw frequency and file range for the full Word table, plus KWIC counts by file for the selected queries. Preserve the unmodified desktop exports. A difference is evidence to investigate, not an instruction to change one of the engines. The workflow keeps the evidence even when the comparison fails.

The local comparisons additionally check individual token offsets, overlapping bigrams, zero-hit queries and stopword positions. Agreement on those checks between Python and the archive does not establish desktop agreement. The experiment excludes PMI, collocate rankings and real archive records.


The raw comparison checks all word counts and record ranges plus the distribution of hits by file for eight KWIC searches. The three settings per profile are unfiltered, case-sensitive and filtered. Only the first of these settings is exercised on desktop. The Python and JavaScript checks cover all six profile and settings combinations.

The separate `rates.csv` diagnostic compares per-million frequencies and fractional range to three decimal places. The archive percentage is divided by 100 first. This diagnostic is independent of the raw comparison exit code. Verify the denominator for zero-token files before interpreting a difference. The saved settings version remains compatible with older profiles.

## Controlled run

[Windows run 51281533959](https://github.com/Sourasky-DHLAB/shamanism/actions/runs/51281533959) compared 91 tokens and 49 distinct entries. The JavaScript and Python implementations agreed in all six conditions. The fresh AntConc 4.4.3 desktop run agreed on raw frequency and range for all 49 terms, with zero rate discrepancies at export precision. The eight concordance queries agreed by file, including both zero-hit controls. This result applies to this fixture and these settings. It does not establish agreement on the real archive or other AntConc tools.
