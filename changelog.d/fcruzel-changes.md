### Changed

- **Book covers in the grid keep their own shape.** A cover is no longer letterboxed inside a fixed 2:3 frame: it takes the image's natural proportions and grows until it reaches the width or height the frame used to have, so covers of different shapes show at different sizes. Covers sit at the bottom of their space, so titles still line up along a row, and the badges, focus outline and cover buttons follow the cover's edge. Books with no cover image keep the 2:3 placeholder.
- **A book cover stays still under the mouse.** Hovering a book in the grid no longer raises the cover or draws the outline and shadow around it; the cover buttons still appear. Moving through the grid with the keyboard still raises and outlines the focused book.
- **Book covers sit flat on the page.** Covers in the grid, the Discover strip and list thumbnails no longer cast a drop shadow; the thin border still marks their edge.
- **New interface fonts: Fraunces and Commissioner.** Headings and book titles use Fraunces; everything else uses Commissioner. Both are bundled with the app, so no font is fetched from a third party. Book titles in list view, the table view, connected-device tiles, shelf reordering and the add-books list use Fraunces too. A font chosen in account settings still takes precedence; the picker's default entries now read "Default (Fraunces)" and "Default (Commissioner)".

### Added

- **Frontend hot reload against a running server, for contributors.** With `CWNG_DEV_BACKEND` set to the server's address, `npm run dev` serves the new UI's source with hot reload and forwards the API, sign-in, covers and readers to that server, which also supplies the `/app` page. Unset, `npm run dev` and `npm run build` are unchanged. See CONTRIBUTING.md.
