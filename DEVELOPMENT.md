# Development

How to run and work on this fork, and the points worth knowing before changing it.
The user-facing setup is in [`README.md`](README.md); changes are recorded in
[`CHANGELOG.md`](CHANGELOG.md).

## Layout

| Path | What it is |
|---|---|
| `cps/` | The Flask server: API (`cps/api/`), services, Kobo and KOReader sync, the classic UI's templates and static files |
| `frontend/` | The new UI (React + Vite). Built into `cps/static/app`, which is not committed |
| `scripts/` | Runtime scripts the container runs (ingest, auto-library, setup) and translation tooling |
| `root/` | The container's s6 services and init |
| `koreader/` | The KOReader sync plugin |
| `tests/` | Python unit, smoke, integration and Docker tests; frontend tests live in `frontend/` |
| `docs/` | Feature documentation linked from the README |

## Local instance

A live-edit container runs your working tree's `cps/` and `scripts/`:

```bash
cp docker-compose.yml.dev docker-compose.override.yml   # then edit the host paths
docker compose -f docker-compose.override.yml up -d
docker compose -f docker-compose.override.yml logs -f
```

Add source binds under the service's `volumes`:

```yaml
- ./cps:/app/calibre-web-automated/cps
- ./scripts:/app/calibre-web-automated/scripts
```

Python changes take effect after `docker compose -f docker-compose.override.yml restart`.
Mounting `cps/` hides the image's built frontend, so build it once (Node 22 or newer):

```bash
cd frontend && npm ci && npm run build
```

### Frontend with hot reload

With the container running, the Vite dev server serves the frontend source with hot reload
and forwards everything else (API, sign-in, covers, readers) to the container, which also
supplies the `/app` page:

```bash
cd frontend
CWNG_DEV_BACKEND=http://localhost:8083 npm run dev
```

Open `http://localhost:5173/app`. Without `CWNG_DEV_BACKEND`, `npm run dev` is unchanged, and
`npm run build` never uses it.

## Tests

```bash
python -m pip install -e '.[dev]'
PYTHONPATH="$PWD:$PWD/scripts" pytest -m "smoke or unit" -n auto --dist=loadfile

cd frontend
npm run test:unit
npx playwright install chromium
E2E_BASE_URL=http://localhost:8083 npm run test:e2e
```

Docker integration tests run one at a time: `pytest tests/docker/ tests/integration/ -v`.
GitHub Actions runs the Python unit and smoke tests and the frontend build and unit tests on
every push (`.github/workflows/tests.yml`).

## Image

`.github/workflows/docker-image.yml` builds the image on every push to `main` and every `v*`
tag and publishes it as `ghcr.io/fcruzel/calibre-web-nextgen` (`latest`, the tag, and
`sha-<commit>`). To build by hand: `docker build -t calibre-web-nextgen .` (needs BuildKit).
Python is the python-build-standalone release and kepubify is built from source, both pinned
by `ARG`s at the top of the `Dockerfile`.

## Updating from upstream

This fork keeps its changes as commits on top of upstream
([new-usemame/Calibre-Web-NextGen](https://github.com/new-usemame/Calibre-Web-NextGen)) and is rebased
on it, so screens upstream moves to the new interface arrive here too.

```bash
git fetch upstream
git rebase upstream/main          # on the working branch
```

Conflicts follow one pattern: upstream edits files this fork deleted or rewrote.

- Files this fork deleted (README images, `changelog.d/`, `findings/`, `notes/`, `state/`, the wiki,
  upstream's workflows and process scripts): keep them deleted (`git rm`). After the rebase, remove any
  new files upstream added in those folders, notably new `changelog.d/` fragments.
- `README.md`, `CHANGELOG.md`, `.github/workflows/tests.yml`: keep this fork's version. In
  `CHANGELOG.md`, move "Based on" to the new upstream commit and `VERSION`.
- Code: merge by hand; translations (`cps/translations`, `cps/spa_strings.py`) usually merge on their own.

Then run the frontend build and unit tests locally and push the branch so GitHub runs the Python
tests. When they pass, fast-forward `main`; that also builds the image.

## Translations

The new UI's English strings are the gettext msgids. A string used only in the frontend must
also be listed in `cps/spa_strings.py`, or the next catalog refresh drops its translations:
`python scripts/extract_spa_strings.py` checks, `--write` regenerates. A user sees the
language set in their account, or the server's default language.

## Annotation sync: rules

Kobo, the KOReader plugin and the web reader all sync highlights through the same server. An
incident on 2026-08-15 destroyed 182 highlights through three separate design mistakes; these
rules keep the next device from repeating them.

1. **Never answer "you have none" when you mean "I don't know".** A client acts on an empty
   success destructively. Known book with no annotations: 200 and an empty set. Unknown book or
   not authoritative: a response the client can tell apart. Backend down: 503 with
   `Retry-After`. Still violated: the KOReader pull returns 200 and an empty list for an unknown
   book (`cps/progress_syncing/protocols/koreader_annotations.py`); fix it additively (a
   `book_known` field), not by changing the status code shipped plugins parse.
2. **Never destroy irreplaceable data to satisfy a validator.** Highlight text, notes and anchors
   are irreplaceable; `content_id` and anything a backfill can rebuild are derived. A bad derived
   field degrades that field, never the record. Log the rejected value, and prove the guard is
   reachable in a test.
3. **Accept untidy device paths, stop escapes.** Normalize what is unambiguous
   (`OPS/../OPS/x.xml` is `OPS/x.xml`); reject only paths that escape the container.
4. **Fix the producer first.** Fix the package, re-deliver it, and only then repair existing
   rows; repairing rows first exposes them to deletion.
5. **Device-agnostic core.** The annotation model and package normalizer never encode a device;
   device behaviour belongs in `cps/readingservices.py`, `cps/kobo.py` and
   `cps/progress_syncing/protocols/`.
6. **Make gaps explicit.** Never encode "unknown" as a value of a real field; use an explicit
   discriminator (see `position_type` for unanchored notes).
7. **Repairs are additive, reversible and proven isolated.** Back up and verify the backup, scope
   writes by an explicit key, hash what you did not mean to touch before and after, and prefer
   `UPDATE` or an added row to `DELETE`.

## Kobo facts measured on hardware

- A Kobo identifies a chapter as `<book-uuid>!<opf-dir>!<href>` and draws a highlight only when
  `Bookmark.ContentID` exactly matches a `content` row with `ContentType=9`. No fuzzy matching.
- Nickel joins the OPF directory and an href without normalizing `..`, so an OPF that points
  outside its folder (`../nav.xhtml`) produces chapter IDs that match nothing: highlights save
  but never render. A table of contents that links into a chapter (`chapter.xhtml#frag`) splits
  the identity the same way and is far more common (42% of one library's books).
- Answering an annotation download with an empty success makes the device delete its local
  highlights. The server answers 503 for books it owns instead of passing through Kobo's empty
  answer (`cps/readingservices.py`).
- Read the device database from a copy: `sqlite3` read-only against the mounted volume fails.
  Re-read `.kobo/version` when you measure; firmware changes behaviour.

## Known open issues

From the upstream maintainers' audit at the fork point: problems noticed, not yet fixed.

### Data integrity (12)

**ingest**

- Ingest conversion timeout is flat, not proportional to book size

**kobo**

- A Kobo deletion uploads on BOOK CLOSE, not on the library sync - a deletion made while the book stays open sits un-uploaded indefinitely
- A last_modified bump makes a Kobo drop its downloaded copy (the onward orphaning claim is CORRECTED - it did not reproduce)
- A reading-state repair can be acknowledged before a Kobo materializes its download
- Annotation backup retention is count-based and evicts the pre-loss snapshot, and no restore path exists to use one
- Annotations made outside a working capture window are unrecoverable, and no seed capture has ever run
- CWNG's hidden=1 never reaches the reader, and the re-download GET proxied to Kobo hands the deleted row back (cause of the resurrection: #1923)
- KEPUB repair may never reach a device that already has the book, and two places document a mechanism the code does not implement
- Naming a ContentId in checkforchanges and then answering its GET with a 304 wipes that book's annotations on the device
- The KEPUB backfill splits books that have already been on a Kobo, gated on a predicate that cannot see device highlights
- The annotations PATCH is answered success even when a member failed to commit
- Two of the operator's real annotations are unrenderable on hardware: the #1657 fragment defect, measured in the wild

### Bugs (1)

**kobo-annotations**

- Kobo import drops annotations with bare-chapter-path ContentIDs (newer firmware shape)

### Correctness (143)

**admin**

- Duplicates status: cache-missing response can't distinguish a running scan from 'needs a manual scan'
- [a11y] View-settings popup promises a menu it does not provide

**api**

- Bookmark routes can raise before any commit guard, leaving the shared session failed
- Integration tests on fork PRs: can a fork's GITHUB_TOKEN pull the private pbs-cache mirror?
- Read-status toggle routes still report success on a rolled-back write (#1318 contract gap)
- The server drops connections under parallel e2e load, failing tests transport-level
- cps/redirect.py::remove_prefix strips the mount prefix without a segment boundary
- refresh_for_new_data() only refreshes the calling request's session, not other in-flight ones

**auth**

- Global limiter key_func is the literal True, so any rate limit added without an explicit key_func 500s
- MAX_LOGIN_REDIRECTS=3 permits four automatic OAuth starts

**autopilot**

- A contributor PR that is red is invisible to the follow-up board
- A rule-6 hold has no delivery step, so the escalation never reaches the operator
- An armed auto-merge that cannot merge is exempted by every repair path
- Follow-up board is blind to PRs, so a waiting contributor is invisible to it
- Issues closed by the #1391 migration read as shipped; findings migrated from them read as open
- Load-sensitive fingerprint flake in test_tick_lock.sh silently kills whole ticks
- Phase-7 mutates other sessions' branches in the shared repo/ checkout
- Preflight failure diagnostics are overwritten by the next successful tick
- The orphaned-PR heuristic counts rollup state, not required-check presence, so it reports PRs that can never merge
- awaiting-verification sweep counts a third party's comment as the reporter verifying
- completed-log self-heal is blind to a missing timestamp, the defect that wedges preflight
- findings.py --force keys on the title, so an edited title silently forks a second finding
- findings/INDEX.md has no consistency gate, so it drifts silently and is repaired by hand each time
- sync-wiki aborts on a wrong gh active user that the adjacent step reads correctly
- verification-sweep discards gh's stderr, so the regression radar's failure reason is unrecoverable

**ci**

- A superseded Test Suite run wedges forever waiting for an image its own producer was cancelled from publishing, and holds the concurrency group against the newest run
- CI: a failed (not skipped) changed_paths silently disables the build gate
- CI: an integration suite that cannot run at all still reports the workflow green
- CI: the Docker integration suite is dead — tests/docker/ shadows the Docker SDK
- TIER1_PATHS_REGEX is declared as tier policy but enforces nothing
- Test Suite Summary reports success when a required job was CANCELLED — it tests for failure, never for success
- The :dev image publishes from commits whose Test Suite never passed
- The identity firewall blocks forward-merging main, so a PR whose base moves can never satisfy the strict up-to-date rule
- The reverse-proxy sub-path e2e suite has never run in CI
- Triage the 37 tests that were red behind the CI marker gap
- Wiki sync has no CI gate, and repo/wiki-src is a divergent unpublished copy
- auto-merge arms without pinning the validated head (TOCTOU)
- auto-revert workflow can't open PRs, so the red-main safety net produces nothing actionable
- cancel-in-progress on main discards ~80% of Test Suite runs before they dispatch, so most commits land unverified
- findings/INDEX.md is generated and committed, so concurrent findings PRs always conflict
- preflight-release-tag.sh is a correct gate with no caller — invocation depends on prose in LOOP.md
- safe-tier-1's path allowlist was loaded but never enforced
- test_1094 conversion-deadline test asserts against ambient wall-clock, flakes under load
- withdrawing merge authorisation does not disable auto-merge

**container**

- cwa-auto-library swallows its own exit code, so a failed boot step reads as success
- metadata-change-detector starts two watchers as root while its sibling drops to abc

**container-init**

- Dropping the s6 chdir moves relative stored paths from the app root to /config
- Non-root container start leaves three real residual failures (ImageMagick policy, cps/cache, dirs.json) and the 0-EPERM claim is a Docker Desktop fakeowner artifact

**core**

- X-Forwarded-Prefix reaches SCRIPT_NAME unvalidated: every consumer of request.script_root inherits it

**cover-picker**

- Cover picker fan-out omits copy_current_request_context, silently dropping per-user Hardcover tokens and all DNB language data

**covers**

- book_cover_is_locked fails OPEN, so a failing lock query silently permits the overwrite it exists to prevent

**cwa-db**

- add_missing_setting treats a lost duplicate-column race as a failed migration

**cwa-functions**

- download_current_log siblings rewrite their own abort(403)/abort(404) as 400

**db**

- DESKTOP_COMPAT_MODE logs 'WAL mode remains disabled' without ever converting an existing WAL library back to DELETE
- Duplicate visibility revalidation is recomputed per page render and per status poll
- db.py: fill_indexpage and get_search_results put defaulted params before *args

**epub**

- Kindle fixer retains a CSS charset declaration after re-encoding to UTF-8

**i18n**

- SPA i18n: fuzzy-flagged translations silently fall back to English across all locales
- auto-revert is a dead safety net, and would be dangerous if revived
- extract_spa_strings.py --write drops ~30 msgids that are still live in .tsx
- extract_spa_strings.py --write silently discards hand-added anchors
- messages.pot is stale, so ~198 real user-facing strings are invisible to every translator
- pt_BR: 415 fuzzy entries fall back to English, including "Book not found" and "No books found."
- tier-1 auto-merge validation does not enforce the "no code" clause of its own tier definition

**infra**

- metadata_db_write_lock hard-codes /config, so callers break on installs without it

**ingest**

- Books already in the ingest folder when the container starts are never imported
- Count messages have no plural form: English reads "1 books", and inflected languages cannot render them at all
- Ingest: a converter's child processes can outlive the conversion deadline
- Ingest: a failure after a successful conversion can still drop the book
- The whole app stops answering while a book is being ingested
- convert_library and kindle_epub_fixer avoid the import-time lock but cannot reclaim one from a killed run
- test_ingest_batch_dirty fails on a clean main
- test_script_import_side_effects is racy under xdist: the lockfile assertion fails on a different parameter each run

**kobo**

- A book deleted outside the app is never removed from Kobos
- A malformed reading-state LastModified is stored as an invented server clock
- CWA_COVER_PICKER_TIMEOUT is a dead knob — the cover-picker fan-out has no overall deadline
- Clearing a series or tag still doesn't reach the .kepub (ebook-meta merges, ebook-polish replaces)
- Cover changes do not bust the browser cache outside the edit page
- Custom-column mark-read never reaches the Kobo for a book with no prior reading state
- KOReader sync: a mismatched content_id makes a zero-row Kobo read look like an emptied device
- Kobo deferred KEPUB download advertises the EPUB's byte size
- Kobo unarchive can leave a removed book absent from the reader
- Kobo: failed on-demand KEPUB conversion silently falls back to plain EPUB (book loses highlighting/annotations)
- Marking a book Read part-way through freezes a stale progress percentage beside the Read checkmark
- Ranker buries a shipped-then-broken issue: 'handled' outranks everything and 'pushback' is read by nothing (#324 is bucket 5)
- Read state has more writers than the read toggle, and the two-carrier write is not atomic
- SPA and classic readers can land on different bookmark rows when the served format switches to kepub
- Shelf tombstone has a single consumer: second device on the same account never receives DeletedTag and keeps a ghost collection
- Verify checksums on the Python and kepubify downloads
- Version probes can hang the server if a binary is chatty (process_wait reads pipes after wait)

**koreader**

- Integration: 36 kosync tests skip because cwa_api_client cannot log in
- KOReader bulk pull costs one blocking request plus a file hash per book, with no yield
- KOReader library manifest renders years below 1000 per interpreter and unparseable
- KOReader sync can un-finish a book marked Read on a default install (the #1340 guard is web-reader-only)
- KOReader sync plugin: move releases to a dedicated repository
- KOReader sync: "No book found for checksum" is undiagnosable from the log alone
- KOReader: deleting a large batch of highlights can time out — the delete path is unbounded on both sides
- KOReader: no pull prompt when the device wakes with the book already open
- KOReader: the "couldn't read the local set" guard is inert on the default provider path
- Plugin publish is only partly resumable: a push that lands with no release still reports success
- The KOReader plugin's Lua test suite has no CI runner
- The KOReader plugin's Lua tests never run in CI

**kosync**

- CWA_DB's SystemExit escapes the fail-closed guard in progress_syncing/settings.py

**logging**

- Unusual stdout descriptor reassignment can evade shared-log sink provenance

**metadata**

- A metadata change log can sit unprocessed until an unrelated edit arrives
- Bulk metadata edits leave stale cards in the library, and report success even when every write failed
- Metadata edits are a silent no-op when enforcement is off — no indication anywhere in the UI
- Metadata enforcement reports DONE and stores a checksum even when the calibre subprocess failed
- Two more request-path time.sleep retries can freeze the gevent hub (web.py)
- Web-reader savepoint can roll back app.db while metadata.db stays committed

**metadata-editor**

- Typeahead query interpolates the raw term into a LIKE pattern, so % and _ act as wildcards

**oauth**

- Cancelled or failed OAuth loops back to the provider instead of the login page

**outreach**

- The outreach dupe-guard makes self-correction impossible on any thread we got wrong

**reader**

- Search rejects one-character queries, which are real words in CJK

**release**

- KOReader plugin publish has failed on every release since v4.1.33, and the pre-tag gate cannot see why
- The release-tag gate is invoked only by prose, so a tick can simply not run it

**scripts**

- scripts/ still hardcodes /config for processed_books, cwa.db and ingest batch markers

**spa**

- "Edit default view" opens a blank Advanced search form
- A perPage change after paging has advanced can query the old page number at the new size
- A rating-type custom column renders a second control with the identical accessible name 'Rating'
- Book covers fail silently when the session is gone: /cover/<id> redirects to the login page instead of answering an image
- Comics/manga reader still pages left-to-right for right-to-left titles
- Duplicates sidebar link is gated on the wrong role bit, failing in both directions
- Finishing a book in the web reader marks it read for every user on a custom-read-column install
- Light theme fails WCAG contrast across the sidebar, and the SPA a11y gate is skipped on main
- New UI Tasks drops the start time and the failure message it already receives
- New UI Tasks has no equivalent of classic's two scheduled-work queues
- New UI Tasks renders the server's HTML task message as literal text
- New UI: moving a shelf in the sidebar drags the separator line with it
- Reader save failures are invisible to sighted users; classic reader never retries in-session; SPA loses position on tab close
- Reader save-retry: coalesced re-entry races the armed retry timer, and retries outlive the reader
- SPA e2e: count-pinned specs break on a drifted seed, and mutating specs aren't isolated
- Sorting: Å, Ä and Ö belong after Z for Swedish, Danish, Norwegian and Finnish readers

**test**

- Every local rig runs NETWORK_SHARE_MODE=false; production runs true, so no local test exercises prod's transaction mode

**testing**

- Correction: my annotation-store measurements from 2026-08-18 do not reproduce
- Four unit tests fail on a clean local checkout but pass in CI
- Source-pinned tests promise runtime behaviour they never execute, and at least one pinned claim is false
- test_ingest_batch_dirty hot-loop test fails locally but is green in CI

**triage**

- The follow-up board's 48h grace hides an explicit request for a human

**web**

- Health check SELECT 1 never reads metadata.db, so a corrupt library probes healthy
- Health probe and book count turn any exception into a plausible wrong answer

**web-reader**

- The SPA reader's note composer repaints a recolour it never persists
- The legacy reader's safeColorToken can strip an unknown colour down to a palette name

Also open, not listed: chore 13, test 30, perf 8, ux 40, feature 1, docs 5.
