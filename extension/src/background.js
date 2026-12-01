// Viewport Resizer: background service worker.
// Resizes a browser window so that the page area of its active tab gets the requested size.
// The work is done here and not in the popup, so it completes even if the popup closes
// on the way. Only chrome.windows and chrome.tabs are used: they need no permissions.
// No network requests and no data storage here.
'use strict';

// Message type shared with popup.js.
const MSG_RESIZE = 'viewport-resizer:resize';

// The first resize is usually exact, but the window frame may change with the size
// (for example, the bookmarks bar or the toolbar layout), so measure again and correct.
const MAX_ATTEMPTS = 3;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sameSize = (a, b) => a.width === b.width && a.height === b.height;

// The page area of the window's active tab, in CSS pixels at 100% zoom.
// tab.width and tab.height are available without the "tabs" permission.
async function pageSize(windowId) {
  const [tab] = await chrome.tabs.query({ windowId, active: true });
  if (!tab) throw new Error('The window has no active tab.');
  return { width: tab.width, height: tab.height };
}

// Chrome may lay the tab out a moment after the window changes, so wait until the page
// area stops changing. If it does not change at all (the window could not get that size),
// give up after half a second.
async function settledPageSize(windowId, before) {
  let last = before;
  for (let i = 0; i < 20; i++) {
    await sleep(25);
    const size = await pageSize(windowId);
    if (sameSize(size, last) && !sameSize(size, before)) return size;
    last = size;
  }
  return last;
}

// If the window would stick out past the right or bottom edge of the screen area,
// moves it left or up. Never moves it right or down, so a window placed flush against
// the left edge (Windows counts invisible borders there) stays where it is.
function keepOnScreen(win, size, area) {
  if (!area) return {};
  const fit = (pos, length, start, span) => Math.min(pos, Math.max(start, start + span - length));
  const left = fit(win.left, size.width, area.left, area.width);
  const top = fit(win.top, size.height, area.top, area.height);
  return {
    ...(left !== win.left && { left }),
    ...(top !== win.top && { top }),
  };
}

// Returns the page area size actually reached: a screen that is too small or Chrome's
// minimum window size may not allow the requested one.
async function resizePageArea(windowId, target, screenArea) {
  const win = await chrome.windows.get(windowId);
  if (win.state !== 'normal') {
    // A maximized or full-screen window cannot change size: restore it first.
    const before = await pageSize(windowId);
    await chrome.windows.update(windowId, { state: 'normal' });
    await settledPageSize(windowId, before);
  }

  let size = await pageSize(windowId);
  for (let attempt = 0; attempt < MAX_ATTEMPTS && !sameSize(size, target); attempt++) {
    const { left, top, width, height } = await chrome.windows.get(windowId);
    const bounds = {
      width: width + target.width - size.width,
      height: height + target.height - size.height,
    };
    Object.assign(bounds, keepOnScreen({ left, top }, bounds, screenArea));
    await chrome.windows.update(windowId, bounds);
    size = await settledPageSize(windowId, size);
  }
  return size;
}

const isSize = (size) => Number.isInteger(size?.width) && Number.isInteger(size?.height)
  && size.width > 0 && size.height > 0;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only the extension's own pages can send to onMessage: web pages cannot.
  // The checks below are an extra safeguard.
  if (sender.id !== chrome.runtime.id || message?.type !== MSG_RESIZE) return;
  if (!Number.isInteger(message.windowId) || !isSize(message.size)) return;

  resizePageArea(message.windowId, message.size, message.screen).then(
    (size) => sendResponse({ size }),
    (error) => sendResponse({ error: String(error?.message ?? error) }),
  );
  return true; // the response is sent asynchronously
});
