// Viewport Resizer: the popup with the list of sizes.
// Shows the current page area of the tab and asks the background script to resize
// the window when a size is chosen. Keys 1–9 choose a size too.
'use strict';

// Sizes of the page area to choose from, in CSS pixels at 100% zoom.
// The list is the page area presets I had in the Window Resizer extension.
const SIZES = [
  { width: 1280, height: 1072 },
  { width: 2148, height: 1072 },
  { width: 1280, height: 720 },
  { width: 1280, height: 800 },
  { width: 1280, height: 850 },
];

// Message type shared with background.js.
const MSG_RESIZE = 'viewport-resizer:resize';

const list = document.getElementById('sizes');
const pageSize = document.getElementById('page-size');
const status = document.getElementById('status');

const format = ({ width, height }) => `${width} × ${height}`;
const sameSize = (a, b) => a.width === b.width && a.height === b.height;

let windowId;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const buttons = SIZES.map((size, index) => {
  const button = element('button');
  button.type = 'button';
  button.dataset.width = size.width;
  button.dataset.height = size.height;

  button.append(format(size));
  if (index < 9) button.append(element('kbd', '', String(index + 1)));

  button.addEventListener('click', () => resize(size));
  list.appendChild(element('li')).append(button);
  return button;
});

function show(size) {
  pageSize.textContent = format(size);
  SIZES.forEach((s, i) => buttons[i].setAttribute('aria-current', sameSize(s, size)));
}

function explain(got, wanted) {
  if (sameSize(got, wanted)) return '';
  if (got.width < wanted.width || got.height < wanted.height) {
    return `Got ${format(got)}: the window does not fit on this screen.`;
  }
  return `Got ${format(got)}: Chrome does not make windows that small.`;
}

async function resize(size) {
  if (windowId === undefined) return;
  buttons.forEach((button) => (button.disabled = true));
  status.textContent = '';
  try {
    const response = await chrome.runtime.sendMessage({
      type: MSG_RESIZE,
      windowId,
      size: { width: size.width, height: size.height },
      // The background script has no access to the screen: pass the area the window
      // may take, so it can keep the window on screen.
      screen: {
        left: screen.availLeft,
        top: screen.availTop,
        width: screen.availWidth,
        height: screen.availHeight,
      },
    });
    if (response?.error) throw new Error(response.error);
    show(response.size);
    status.textContent = explain(response.size, size);
  } catch (error) {
    status.textContent = `Could not resize: ${error.message}`;
  } finally {
    buttons.forEach((button) => (button.disabled = false));
  }
}

document.addEventListener('keydown', (event) => {
  const index = Number(event.key) - 1;
  if (buttons[index] && !buttons[index].disabled) buttons[index].click();
});

chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  windowId = tab.windowId;
  show(tab);
});
