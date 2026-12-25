# Changelog

## Origins

This is a personal fork of [Calibre-Web-NextGen](https://github.com/new-usemame/Calibre-Web-NextGen)
(CWNG), which is built on [Calibre-Web-Automated](https://github.com/crocodilestick/Calibre-Web-Automated)
(CWA), itself built on [Calibre-Web](https://github.com/janeczku/calibre-web).

- **Based on:** upstream `main` commit `e1858f8f6` (2026-12-28), just after CWNG v4.1.111; `VERSION` 4.1.111.
- **Updates:** this fork is rebased on upstream from time to time (see [`DEVELOPMENT.md`](DEVELOPMENT.md)); the line above moves to the new upstream commit each time. Upstream's own release notes are not copied here.
- **Earlier history:** the upstream projects' release notes, for example
  [CWNG releases](https://github.com/new-usemame/Calibre-Web-NextGen/releases) and
  [CWA releases](https://github.com/crocodilestick/Calibre-Web-Automated/releases).

## Changes in this fork

Newest last. Add an entry here with each change that someone using the app would notice.

### Changed

- **Book covers in the grid keep their own shape.** A cover is no longer letterboxed inside a fixed 2:3 frame: it takes the image's natural proportions and grows until it reaches the width or height the frame used to have. Covers sit at the bottom of their space, so titles still line up along a row, and the badges, focus outline and cover buttons follow the cover's edge. Books with no cover image keep the 2:3 placeholder.
- **A book cover stays still under the mouse.** Hovering a book in the grid no longer raises the cover or draws an outline and shadow around it; the cover buttons still appear. Keyboard focus still raises and outlines the focused book.
- **Book covers sit flat on the page.** Covers in the grid, the Discover strip and list thumbnails no longer cast a drop shadow; the thin border still marks their edge.
- **New interface fonts: Fraunces and Commissioner.** Headings and book titles use Fraunces; everything else uses Commissioner. Both are bundled with the app. A font chosen in account settings still takes precedence.
- **Author and series share one line under a book's title, and both are links.** A grid card reads "Lewis Carroll · Las aventur… #1" right below the title. When the line is too short the series name is cut first and its position always stays visible. The book list API returns `author_ids` alongside `authors`.
- **A new look for the Dark theme, and the library uses the whole window.** Blue-grey zones that lighten inwards (top bar, sidebar, page, cards), hairlines instead of shadows, an amber accent and rounder corners; Midnight keeps its black background with the same amber. Pages fill the window. Book grids size columns, gaps and margins for desktop, tablet and phone, with bigger covers; on narrow cards the series moves to its own line. "Read" and the series position are amber pills. The sidebar starts pinned open on screens 1440px wide and up; a pin or unpin you choose still holds.
- **The book page reads like a book's page.** Cover and details centred as one block with a large title; the author is a link and the series reads "Book 1 of <series>". Actions come right under them, then the tags as pills, the details card, the description, and last your reading status, rating and review. Identifiers are a quiet row of links at the end, and the UUID is no longer shown. Tags are added and removed only in Edit metadata.

### Added

- **Frontend hot reload against a running server, for development.** With `CWNG_DEV_BACKEND` set to the server's address, `npm run dev` serves the new UI's source with hot reload and forwards everything else to that server. See [`DEVELOPMENT.md`](DEVELOPMENT.md).
- **The Docker image is built from this fork** by GitHub Actions and published as `ghcr.io/fcruzel/calibre-web-nextgen`.

### Changed (fork identity)

- **Update checks and links point at this fork.** "Update available" looks at this fork's releases (and stays quiet until there is one), "Update now" names this fork's image, the Help menu's Documentation opens this README, and requests to Wikidata and cover sites identify this fork.

### Removed

- **Upstream project material:** README images, the wiki and its generator, the release history and changelog-fragment process, maintainers' working notes and audit findings (the important points are in [`DEVELOPMENT.md`](DEVELOPMENT.md)), upstream's website and feedback-server code, community documents, and upstream's GitHub automation. None of it is part of the running app.
- **What's New and its release notes.** The page, its entry in the Help menu and the unread dot are gone, along with about 330 KB of release-note text the app loaded on every page.
- **Upstream promotion and issue reporting.** No Ko-fi links or banner, no "report an issue" banner, no links to upstream's GitHub tracker or Discord in the Help menu, the crash page or the classic error page, and no feedback popup in the classic interface (it sent feedback to upstream's server, which the security policy no longer allows). A support link set by an administrator still shows, for every account.
