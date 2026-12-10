import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || chromium.executablePath() });
try {
  // Chrome starts action popups with a small viewport before sizing to the document.
  const page = await browser.newPage({ viewport: { width: 350, height: 25 } });
  await page.goto(new URL('../../extension/popup/index.html', import.meta.url).href);
  const height = await page.locator('.popup').evaluate(el => el.getBoundingClientRect().height);
  assert.equal(height, 568, 'Popup must request its full height even from a small initial viewport');
  console.log('PASS: popup intrinsic height');
} finally {
  await browser.close();
}
