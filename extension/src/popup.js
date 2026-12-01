// Viewport Resizer: the popup with the list of sizes.
// Shows the current page area of the tab and asks the background script to resize
// the window when a size is chosen. Keys 1–9 choose a size too.
// In edit mode sizes can be changed, added and deleted; changes are saved as you type.
'use strict';

// The sizes the list starts with, in CSS pixels at 100% zoom: the page area presets
// I had in the Window Resizer extension.
const DEFAULT_SIZES = [
  { width: 1280, height: 1072 },
  { width: 2148, height: 1072 },
  { width: 1280, height: 720 },
  { width: 1280, height: 800 },
  { width: 1280, height: 850 },
];

// Limits for a size in the list.
const MIN_SIZE = 100;
const MAX_SIZE = 10000;

// Message type shared with background.js.
const MSG_RESIZE = 'viewport-resizer:resize';

const list = document.getElementById('sizes');
const pageSize = document.getElementById('page-size');
const status = document.getElementById('status');
const editButton = document.getElementById('edit');
const addButton = document.getElementById('add');
const doneButton = document.getElementById('done');

const format = ({ width, height }) => `${width} × ${height}`;
const sameSize = (a, b) => a.width === b.width && a.height === b.height;
const inRange = (n) => Number.isInteger(n) && n >= MIN_SIZE && n <= MAX_SIZE;
const isSize = (size) => inRange(size?.width) && inRange(size?.height);
const clamp = (n) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, n));

let sizes = [];
let current; // the page area of the active tab
let windowId;
let editing = false;

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// The list is kept in chrome.storage.local, on this computer only. Until it is first
// changed, the default sizes are shown; a list emptied on purpose stays empty.
async function loadSizes() {
  const { sizes: saved } = await chrome.storage.local.get('sizes');
  return Array.isArray(saved) ? saved.filter(isSize) : DEFAULT_SIZES;
}

const saveSizes = () => chrome.storage.local.set({ sizes });

const sizeButtons = () => [...list.querySelectorAll('button.size')];

function sizeButton(size, index) {
  const button = element('button', { type: 'button', className: 'size' }, format(size));
  button.dataset.width = size.width;
  button.dataset.height = size.height;
  if (index < 9) button.append(element('kbd', { textContent: String(index + 1) }));
  button.addEventListener('click', () => resize(size));
  return element('li', {}, button);
}

// A row of the edit mode. It remembers its last valid size: that is what is saved
// while a field is empty or out of range, and what the row shows again after "Done".
function editRow(size) {
  const field = (label, value) => {
    const input = element('input', {
      type: 'number', min: MIN_SIZE, max: MAX_SIZE, step: 1, required: true, value,
    });
    input.setAttribute('aria-label', label);
    return input;
  };
  const width = field('Width', size.width);
  const height = field('Height', size.height);
  const remove = element('button', { type: 'button', className: 'delete', title: 'Delete', textContent: '✕' });
  remove.setAttribute('aria-label', 'Delete');
  const row = element('li', { className: 'edit-row' },
    width, element('span', { className: 'times', textContent: '×' }), height, remove);
  row.size = size;

  row.addEventListener('input', () => {
    if (width.checkValidity() && height.checkValidity()) {
      row.size = { width: width.valueAsNumber, height: height.valueAsNumber };
    }
    collectAndSave();
  });
  remove.addEventListener('click', () => {
    row.remove();
    collectAndSave();
  });
  return row;
}

function collectAndSave() {
  sizes = [...list.querySelectorAll('.edit-row')].map((row) => row.size);
  saveSizes();
}

function markCurrent() {
  sizeButtons().forEach((button, i) => {
    button.setAttribute('aria-current', Boolean(current) && sameSize(sizes[i], current));
  });
}

function render() {
  document.body.classList.toggle('editing', editing);
  editButton.hidden = editing;
  addButton.hidden = !editing;
  doneButton.hidden = !editing;
  list.replaceChildren(...sizes.map(editing ? editRow : sizeButton));
  if (!editing && !sizes.length) {
    list.append(element('li', { className: 'empty', textContent: 'No sizes yet.' }));
  }
  markCurrent();
}

function showCurrent(size) {
  current = { width: size.width, height: size.height };
  pageSize.textContent = format(current);
  markCurrent();
}

function explain(got, wanted) {
  if (sameSize(got, wanted)) return '';
  if (got.width < wanted.width || got.height < wanted.height) {
    return `Got ${format(got)}: the window does not fit on this screen.`;
  }
  return `Got ${format(got)}: Chrome does not make windows that small.`;
}

function setBusy(busy) {
  for (const button of [...sizeButtons(), editButton]) button.disabled = busy;
}

async function resize(size) {
  if (windowId === undefined) return;
  setBusy(true);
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
    showCurrent(response.size);
    status.textContent = explain(response.size, size);
  } catch (error) {
    status.textContent = `Could not resize: ${error.message}`;
  } finally {
    setBusy(false);
  }
}

editButton.addEventListener('click', () => {
  editing = true;
  status.textContent = '';
  render();
  list.querySelector('input')?.focus();
});

doneButton.addEventListener('click', () => {
  editing = false;
  render();
});

// A new size starts as the current page area: resize the window by hand, then add it.
addButton.addEventListener('click', () => {
  const size = current
    ? { width: clamp(current.width), height: clamp(current.height) }
    : { width: 1280, height: 720 };
  const row = editRow(size);
  list.append(row);
  collectAndSave();
  const input = row.querySelector('input');
  input.focus();
  input.select();
});

document.addEventListener('keydown', (event) => {
  if (editing) {
    if (event.key === 'Enter' && event.target.matches('input')) doneButton.click();
    return;
  }
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const button = sizeButtons()[Number(event.key) - 1];
  if (button && !button.disabled) button.click();
});

Promise.all([chrome.tabs.query({ active: true, currentWindow: true }), loadSizes()])
  .then(([[tab], saved]) => {
    windowId = tab.windowId;
    sizes = saved;
    render();
    showCurrent(tab);
  });
