# Notes for Claude Code

Viewport Resizer is my own replacement for the Window Resizer extension: it resizes the
Chrome window so the page area of the current tab gets a size chosen from a list. The
README describes how it works; this file keeps the requirements and the reasons behind
the decisions.

Status on 2026-12-02: version 0.2.0 (editable sizes) is pushed to GitHub and installed
unpacked from `extension/`. I am trying it out and may come back with remarks.

## Requirements

- Minimum permissions. The only one is `storage`, for the editable list; Chrome shows no
  warning for it. No host permissions, no content scripts, no "tabs", no network access.
  Ask me before adding any permission.
- Everything in the repo is in English, code comments included. We talk in Russian.
- Keep the UI simple.
- The list holds sizes only, without names, and only page-area sizes, no whole-window
  presets. Both were removed on purpose: don't bring them back.

## Decisions

- The list is in `chrome.storage.local`. `localStorage` would be wiped when browsing data
  is cleared. `storage.sync` was offered and not chosen: the list would go through
  Google's servers.
- Sizes are integers from 100 to 10000. `DEFAULT_SIZES` in `popup.js` are the page-area
  presets from Window Resizer. Once the list is saved, even empty, the defaults are not
  shown again.
- Edit mode saves on every input, because the popup closes whenever it loses focus. Each
  row keeps its last valid size, which is saved while a field is invalid.
- `tab.width`/`tab.height` give the page area without the "tabs" permission. They exclude
  docked DevTools and equal `innerWidth`/`innerHeight` at 100% zoom.
- Chrome rejects window bounds that leave less than half of the window on screen, so
  `keepOnScreen` moves the window left or up. The service worker has no `screen`, so the
  popup sends `screen.avail*` with the request.
- The window frame size is not known in advance, so the resize corrects itself up to
  3 times, waiting each time until the page area stops changing.
- No `.crx`: Chrome on Windows blocks extensions packed outside the Web Store.

## Tests

- `npm test` runs 12 end-to-end tests with Playwright, headless with a 2560×1440 screen
  (`--screen-info`). `HEADED=1 npm test` runs them on the real screen. All pass on 0.2.0.
- A test and the README check that the manifest asks for exactly `["storage"]`: update
  both if that changes.
- Bump `version` in `manifest.json` for changes I will see.

## Ideas not done

Only if I ask: syncing the list (`storage.sync`), reordering sizes (now: delete and add
again), a keyboard shortcut to open the popup (`commands`, needs no permission).
