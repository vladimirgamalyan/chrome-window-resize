# Viewport Resizer

A Chrome extension that resizes the browser window so the page area of the current tab
gets an exact size.

## Why

I used the Window Resizer extension for this. This is my own replacement: small,
transparent and without any permissions.

## How it works

- Click the extension button on the toolbar and choose a size. While the popup is open,
  the keys **1**–**9** choose a size too.
- The window changes size so that the page area is exactly the chosen size. The page area
  is the part of the tab where the page is drawn: without the tab strip, the toolbar, the
  bookmarks bar and docked DevTools, with the scrollbars. It is what the page sees as
  `window.innerWidth × window.innerHeight` at 100% zoom.
- The popup shows the current page area size and highlights the matching size in the list.
- A maximized window is restored first.
- If the window would stick out past the right or bottom edge of the screen, it moves left
  or up. Chrome refuses window sizes that leave less than half of the window on screen.
- If a size cannot be reached (the screen is too small, or the size is below Chrome's
  minimum window size), the window gets as close as it can and the popup says what size
  it got.

## Sizes

For now the list is fixed: `SIZES` at the top of `extension/src/popup.js`. It is the
page area presets I had in Window Resizer.

| Key | Page area   |
|-----|-------------|
| 1   | 1280 × 1072 |
| 2   | 2148 × 1072 |
| 3   | 1280 × 720  |
| 4   | 1280 × 800  |
| 5   | 1280 × 850  |

Sizes are in CSS pixels at 100% zoom. With Windows display scaling the page area takes more
physical pixels: at 150%, 800 × 600 is 1200 × 900 pixels on screen, while the page still
sees 800 × 600. Page zoom (Ctrl + / −) does not change the window: at 125% zoom a 1280 × 720
area shows the page 1024 × 576 CSS pixels.

## Installation

1. Open `chrome://extensions`.
2. Turn on "Developer mode" (the toggle in the top right corner).
3. Click "Load unpacked" and select the `extension` folder of this project.
4. Pin the button to the toolbar: the puzzle icon → the pin next to "Viewport Resizer".

No tabs need reloading: the extension does not run anything inside pages.

After changing the code, click the reload button of the extension on `chrome://extensions`.

## Security principles

- No permissions at all: the manifest has no `permissions`, no `host_permissions` and no
  content scripts, so Chrome shows no warnings at install time. The extension works through
  `chrome.windows` and `chrome.tabs`, which need no permissions. Without the "tabs"
  permission it cannot see the addresses or titles of tabs, only their sizes.
- No access to page content: nothing is injected into pages. That is also why it works on
  Chrome's own pages (`chrome://…`, the new tab page, the Web Store).
- No network requests: the extension sends nothing anywhere. The CSP in `manifest.json`
  forbids the extension from loading anything (`default-src 'none'`).
- No analytics or telemetry. The extension stores nothing.
- No third-party libraries and no code loaded from outside: all of the extension's code is
  in the `extension` folder (under 400 lines with the styles) and can be read in full.
- Manifest V3.

## Structure

```
extension/
  manifest.json      — extension manifest
  icons/             — toolbar and extension page icons (rendered by tools/make-icons.mjs)
  src/popup.html     — the popup with the list of sizes
  src/popup.css
  src/popup.js       — the sizes, current size, keys 1–9
  src/background.js  — the resize: measures the page area, resizes and corrects the window
tests/
  e2e.test.mjs       — end-to-end tests in a real Chromium
tools/
  make-icons.mjs     — renders the icon SVG into PNG files (npm run icons)
```

## Tests

The tests launch Chromium with the extension loaded, choose sizes in the popup and measure
the page. Playwright is needed only for the tests and the icons and is not part of the
extension.

```
npm install
npx playwright install chromium
npm test
```

`HEADED=1 npm test` runs them in a visible window on the real screen.

## License

[MIT](LICENSE)
