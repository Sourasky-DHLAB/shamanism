# Instagram Research Archive

A reusable, static, searchable archive designed for GitHub Pages. It accepts the two JSON formats supplied for this project:

- a posts array (`posts.json`)
- a comments array (`comments.json`)

The included sample contains four posts and four separately attributed comments.

## Features

- Browser search across captions, comments, usernames, locations, and alt text
- Filters by collection, content type, date, and comment availability
- Deep links to individual post views using URL hashes
- Carousel and video-aware media display
- Reported-versus-preserved comment counts
- Multi-profile collections
- Local browser importer with optional commenter pseudonymization
- Python importer with optional media download
- GitHub Actions deployment workflow

## Preview locally

GitHub Pages sites should be viewed through a web server rather than by double-clicking `index.html`.

```bash
cd docs
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Add another archive in the browser

1. Open `docs/importer.html` through the local server.
2. Select the new `posts.json` and `comments.json`.
3. Optionally select the existing `docs/data/archive.json` to merge with it.
4. Validate and download the generated `archive.json`.
5. Replace `docs/data/archive.json` with the downloaded file.
6. Commit and push.

The browser importer does not send data anywhere. It cannot permanently download Instagram media because browser cross-origin rules and expiring CDN URLs make that unreliable.

## Add another archive with Python

```bash
python tools/import_archive.py \
  --posts path/to/posts.json \
  --comments path/to/comments.json \
  --output docs/data/archive.json \
  --merge
```

Optional stable commenter pseudonyms:

```bash
python tools/import_archive.py \
  --posts path/to/posts.json \
  --comments path/to/comments.json \
  --output docs/data/archive.json \
  --merge \
  --anonymize-comments
```

Attempt to preserve media locally:

```bash
python tools/import_archive.py \
  --posts path/to/posts.json \
  --comments path/to/comments.json \
  --output docs/data/archive.json \
  --merge \
  --download-media docs/media
```

Instagram CDN links can expire or reject automated downloads. Check the command output and verify every media item before publication.

## Deploy to GitHub Pages

1. Create a new GitHub repository.
2. Upload the contents of this project.
3. Ensure the default branch is named `main`.
4. In **Settings → Pages**, choose **GitHub Actions** as the source.
5. Push a commit. The included workflow deploys the `docs` directory.

The public URL will normally be:

```text
https://YOUR-USERNAME.github.io/REPOSITORY-NAME/
```

## Data completeness

The posts export may report more comments than the comments export actually preserves. The interface deliberately displays both figures. It does not describe absent comments as archived.

## Privacy

The importer can replace commenter usernames with stable pseudonyms. Review consent, copyright, institutional ethics requirements, and data-protection obligations before publishing third-party comments or profile links.


## Collaborative research notes and tags

The research workspace adds one shared notes field and multiple free-form tags to each post, with tag filtering, overview counts, revision history, and CSV/JSON exports. It requires a configured shared Supabase project and allowlisted researcher accounts. Follow [RESEARCH_SETUP.md](RESEARCH_SETUP.md) to activate it. Without configuration, the archive remains browsable and annotations are disabled.

## Instagram account metadata

For the.baby.mudang, Provenance includes linked original publisher, collaborators, tagged accounts, caption mentions, and Instagram hashtags. These values are searchable and retained in a separate metadata file keyed by shortcode, so comments and research annotations are unaffected. Missing live matches fall back to archived caption mentions/hashtags; unavailable structured fields are labeled Not recovered. Other collections are unchanged. The recovery file is a snapshot of currently retrievable posts, not a guarantee of historical completeness.

## Media hosting and Pages deployments

Archived `media/account/file` references are resolved by `docs/assets/media-url.js` to `https://d3ond2bpn3cm3y.cloudfront.net/account/file`. The original media files remain in `docs/media` for preservation, but `docs/_config.yml` excludes that folder from the published Pages build. Existing absolute URLs are preserved. Before importing new local media references, upload their account/file keys to the AWS archive and run the coverage check; local downloads alone will not be published by Pages.

## Music in future updates

The browser and Python importers retain supplied Instagram musicInfo on archive-format posts as a compact audioLookup. Include music data when collecting posts, including images and carousels. Supply audio IDs as decimal strings and retrievedAt as a UTC timestamp when available. The archive uses saved credits first and accepts imported credits for new posts and unresolved lookups. A routine reimport keeps the first saved credit. Music search, related posts and CSV use the same lookup.

After a data change on main, the Audio update workflow checks coverage across the main archive and supplemental collections. It attaches music-input.json only when posts lack a lookup. The workflow and importers never launch paid jobs. Keep actor inputs and raw results outside docs and out of Git.

For a local update, prepare the same input before publishing.

```sh
python tools/audio_update.py --queue ../music-input.json
```

An empty object means no work. Otherwise, when authorized and within budget, use the generated input with apify/instagram-post-scraper. Export its detailed results as a JSON array. Use the actual UTC date of the run in place of YYYY-MM-DD.

```sh
python tools/audio_update.py --results ../results.json --date YYYY-MM-DD
```

Commit the updated docs/data/audio-provenance.json with the archive changes. Use --retry on both commands to include prior Not found and No response records. Unreturned posts remain pending. Duplicate, unrequested and mismatched responses stop the merge before writing. No credit returned describes a completed lookup without attribution and does not establish silence.
