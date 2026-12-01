// End-to-end tests: a real Chromium with the extension loaded.
// The popup page is opened as an ordinary tab, so the window being resized is its own
// window and the page measures its own size (innerWidth/innerHeight). Playwright cannot
// click the toolbar button, so the resize of a web page is checked through the
// background script directly.
// Run: npm test   (HEADED=1 npm test shows the browser window, on the real screen)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const EXTENSION = fileURLToPath(new URL('../extension', import.meta.url));
const MSG_RESIZE = 'viewport-resizer:resize';

let context;
let worker;
let popupUrl;

before(async () => {
  // Empty path: Playwright creates and removes a temporary profile itself.
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: !process.env.HEADED,
    viewport: null, // the real window size, not an emulated viewport
    args: [
      `--disable-extensions-except=${EXTENSION}`,
      `--load-extension=${EXTENSION}`,
      // A headless browser has an 800 × 600 screen, too small for the larger sizes.
      ...(process.env.HEADED ? [] : ['--screen-info={2560x1440}']),
    ],
  });
  // The extension's service worker appears only if the manifest was accepted.
  worker = context.serviceWorkers()[0]
    ?? (await context.waitForEvent('serviceworker', { timeout: 10_000 }));
  popupUrl = new URL('popup.html', worker.url()).href;
});

after(async () => {
  await context?.close();
});

// Opens the popup page in a tab. Unless keepSizes is set, the list of sizes is reset to
// the defaults first, so that tests do not depend on each other.
async function openPopup({ keepSizes = false } = {}) {
  const page = await context.newPage();
  await page.goto(popupUrl);
  if (!keepSizes) {
    await page.evaluate(() => chrome.storage.local.clear());
    await page.reload();
  }
  await page.bringToFront();
  await page.locator('#page-size').filter({ hasText: '×' }).waitFor();
  return page;
}

const pageSize = (page) => page.evaluate(() => ({ width: innerWidth, height: innerHeight }));

const currentWindow = (page) => page.evaluate(() => chrome.windows.getCurrent());

const updateWindow = (page, update) => page.evaluate(async (update) => {
  const win = await chrome.windows.getCurrent();
  await chrome.windows.update(win.id, update);
}, update);

const screenArea = (page) => page.evaluate(() => ({
  left: screen.availLeft, top: screen.availTop, width: screen.availWidth, height: screen.availHeight,
}));

const sizeOf = (button) => button.evaluate((b) => ({
  width: Number(b.dataset.width),
  height: Number(b.dataset.height),
}));

// Whether the window can give the page area this size on this screen.
async function fits(page, { width, height }) {
  const area = await screenArea(page);
  const win = await currentWindow(page);
  const now = await pageSize(page);
  return width + win.width - now.width <= area.width
    && height + win.height - now.height <= area.height;
}

// Chooses a size with a click (or another way), waits until the popup is done and
// returns what was chosen.
async function choose(page, button, how = () => button.click()) {
  const size = await sizeOf(button);
  await how();
  // The buttons stay disabled until the background script answers.
  await page.waitForFunction(() => !document.querySelector('#sizes button:disabled'));
  return size;
}

async function assertSize(page, size) {
  // The page may get its new size a moment after the browser reports it.
  await page.waitForFunction(
    ({ width, height }) => innerWidth === width && innerHeight === height,
    size,
    { timeout: 2_000 },
  ).catch(() => {});
  assert.deepEqual(await pageSize(page), size);
}

test('the manifest asks only for storage and runs no scripts on pages', async () => {
  const manifest = JSON.parse(await readFile(`${EXTENSION}/manifest.json`, 'utf8'));
  // "storage" keeps the list of sizes and shows no warning at install time.
  assert.deepEqual(manifest.permissions, ['storage']);
  for (const key of ['optional_permissions', 'host_permissions',
    'optional_host_permissions', 'content_scripts']) {
    assert.equal(manifest[key], undefined, key);
  }
});

test('each size in the popup gives the page area exactly that size', async (t) => {
  const page = await openPopup();
  const buttons = page.locator('#sizes button');
  const count = await buttons.count();
  assert.ok(count >= 2, 'the popup lists sizes');
  // Twice round, so every size is reached both from a smaller and from a larger one.
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < count; i++) {
      const size = await sizeOf(buttons.nth(i));
      const name = `${size.width} × ${size.height}`;
      if (!(await fits(page, size))) {
        t.diagnostic(`${name} does not fit on this screen, not checked`);
        continue;
      }
      await choose(page, buttons.nth(i));
      await assertSize(page, size);
      assert.equal(await page.locator('#page-size').textContent(), name);
      assert.equal(await page.locator('#status').textContent(), '', name);
      assert.equal(await buttons.nth(i).getAttribute('aria-current'), 'true', name);
    }
  }
  await page.close();
});

test('keys 1–9 choose the sizes', async () => {
  const page = await openPopup();
  const buttons = page.locator('#sizes button');
  const count = Math.min(await buttons.count(), 9);
  for (const i of [count - 1, 0, 1]) {
    const size = await choose(page, buttons.nth(i), () => page.keyboard.press(String(i + 1)));
    await assertSize(page, size);
  }
  await page.close();
});

test('a maximized window is restored and then resized', async (t) => {
  const page = await openPopup();
  await updateWindow(page, { state: 'maximized' });
  await page.waitForTimeout(500);
  if ((await currentWindow(page)).state !== 'maximized') {
    t.skip('this browser mode does not maximize windows');
    await page.close();
    return;
  }
  const size = await choose(page, page.locator('#sizes button').last());
  await assertSize(page, size);
  assert.equal((await currentWindow(page)).state, 'normal');
  await page.close();
});

test('a window that would grow off the screen is moved to stay on it', async () => {
  const page = await openPopup();
  const area = await screenArea(page);
  // A small window near the bottom-right corner. Chrome refuses window bounds that are
  // less than half on screen, so growing it in place would fail.
  await updateWindow(page, {
    left: area.left + area.width - 500, top: area.top + area.height - 400, width: 600, height: 500,
  });
  const size = await choose(page, page.locator('#sizes button').last());
  await assertSize(page, size);
  const win = await currentWindow(page);
  assert.ok(win.left + win.width <= area.left + area.width, 'fits horizontally');
  assert.ok(win.top + win.height <= area.top + area.height, 'fits vertically');
  await page.close();
});

test('the page area of a web page tab gets the size', async () => {
  const page = await context.newPage();
  await page.goto('data:text/html,<h1>A web page</h1>');
  await page.bringToFront();
  const size = { width: 1100, height: 700 };
  const got = await worker.evaluate(async (size) => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return resizePageArea(tab.windowId, size);
  }, size);
  assert.deepEqual(got, size);
  assert.deepEqual(await pageSize(page), size);
  await page.close();
});

test('a size the window cannot get is reported as the size it did get', async () => {
  const page = await openPopup();
  // Chrome does not make windows this small.
  const wanted = { width: 50, height: 50 };
  const response = await page.evaluate(async ({ type, size }) => {
    const win = await chrome.windows.getCurrent();
    return chrome.runtime.sendMessage({ type, windowId: win.id, size });
  }, { type: MSG_RESIZE, size: wanted });
  assert.equal(response.error, undefined);
  assert.deepEqual(response.size, await pageSize(page));
  assert.notDeepEqual(response.size, wanted);
  await page.close();
});

// The sizes listed in the popup, as "W × H" strings.
const listed = (page) => page.locator('#sizes button.size')
  .evaluateAll((buttons) => buttons.map((b) => `${b.dataset.width} × ${b.dataset.height}`));

const rows = (page) => page.locator('#sizes .edit-row');

test('a size can be edited, and the change is kept', async () => {
  const page = await openPopup();
  const before = await listed(page);
  await page.locator('#edit').click();
  assert.equal(await rows(page).count(), before.length);
  await rows(page).first().getByLabel('Width').fill('1111');
  await rows(page).first().getByLabel('Height').fill('777');
  await page.locator('#done').click();
  assert.deepEqual(await listed(page), ['1111 × 777', ...before.slice(1)]);

  const again = await openPopup({ keepSizes: true });
  assert.deepEqual(await listed(again), ['1111 × 777', ...before.slice(1)]);
  const size = await choose(again, again.locator('#sizes button.size').first());
  await assertSize(again, size);
  await again.close();
  await page.close();
});

test('a new size starts as the current page area; a size can be deleted', async () => {
  const page = await openPopup();
  const before = await listed(page);
  const current = await page.locator('#page-size').textContent();
  await page.locator('#edit').click();
  await page.locator('#add').click();
  assert.equal(await rows(page).count(), before.length + 1);
  const added = rows(page).last();
  const [width, height] = current.split(' × ');
  assert.equal(await added.getByLabel('Width').inputValue(), width);
  assert.equal(await added.getByLabel('Height').inputValue(), height);
  assert.ok(await added.getByLabel('Width').evaluate((input) => input === document.activeElement));
  await rows(page).first().getByRole('button', { name: 'Delete' }).click();
  await page.locator('#done').click();
  const expected = [...before.slice(1), current];
  assert.deepEqual(await listed(page), expected);

  const again = await openPopup({ keepSizes: true });
  assert.deepEqual(await listed(again), expected);
  await again.close();
  await page.close();
});

test('an empty or out-of-range value is not saved', async () => {
  const page = await openPopup();
  const before = await listed(page);
  await page.locator('#edit').click();
  const width = rows(page).first().getByLabel('Width');
  for (const value of ['', '50', '20000', '12.5']) {
    await width.fill(value);
    assert.ok(await width.evaluate((input) => input.matches(':invalid')), `"${value}" is marked`);
    const again = await openPopup({ keepSizes: true });
    assert.deepEqual(await listed(again), before, `"${value}" is not saved`);
    await again.close();
  }
  await page.bringToFront();
  // After "Done" the row shows its last valid size again.
  await page.locator('#done').click();
  assert.deepEqual(await listed(page), before);
  await page.close();
});

test('in edit mode keys type into the fields instead of resizing, Enter finishes', async () => {
  const page = await openPopup();
  const size = await pageSize(page);
  await page.locator('#edit').click();
  const width = rows(page).first().getByLabel('Width');
  await width.selectText();
  await page.keyboard.type('3000');
  assert.equal(await width.inputValue(), '3000');
  await page.waitForTimeout(500);
  assert.deepEqual(await pageSize(page), size, 'the window did not change');
  await page.keyboard.press('Enter');
  assert.equal(await rows(page).count(), 0, 'edit mode is over');
  assert.equal((await listed(page))[0], '3000 × 1072');
  await page.close();
});

test('a list emptied on purpose stays empty', async () => {
  const page = await openPopup();
  await page.locator('#edit').click();
  while (await rows(page).count()) {
    await rows(page).first().getByRole('button', { name: 'Delete' }).click();
  }
  await page.locator('#done').click();
  assert.equal(await page.locator('#sizes .empty').textContent(), 'No sizes yet.');

  const again = await openPopup({ keepSizes: true });
  assert.deepEqual(await listed(again), []);
  assert.equal(await again.locator('#sizes .empty').count(), 1);
  await again.close();
  await page.close();
});
