import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  headless: true,
});
try {
  const page = await browser.newPage({viewport: {width: 320, height: 180}});
  await page.setContent(`<style>
    body { margin: 0; }
    #player { position: absolute; top: -600px; transform: translateZ(0); overflow: hidden; width: 320px; height: 180px; }
    video { width: 320px; height: 180px; background: red; }
    </style><div id="player"><video></video></div>`);
  await page.evaluate(await fs.readFile(new URL('../../assets/runtime/media_runtime.js', import.meta.url), 'utf8'));
  await page.evaluate(() => window.__mvMedia.pip(true));
  const video = page.locator('video');
  await page.waitForTimeout(100);
  const rect = await video.boundingBox();
  assert.equal(rect.y, 0, 'PiP video must escape the offscreen transformed player');
  assert.equal(rect.width, 320);
  assert.equal(rect.height, 180);
  await page.evaluate(() => window.__mvMedia.pip(false));
  assert.equal((await video.boundingBox()).y, -600, 'Leaving PiP must restore page layout');
  console.log('PASS: PiP video stays in viewport and page layout restores');
  await page.route('https://music.youtube.com/**', route => route.fulfill({
    contentType: 'text/html',
    body: `<ytmusic-player style="display:none"><div id="song-image"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='544' height='544'%3E%3Crect width='544' height='544' fill='red'/%3E%3C/svg%3E"></div></ytmusic-player><video></video>`,
  }));
  await page.goto('https://music.youtube.com/fixture');
  await page.evaluate(await fs.readFile(new URL('../../assets/runtime/media_runtime.js', import.meta.url), 'utf8'));
  await page.waitForFunction(() => document.querySelector('#song-image img').naturalWidth === 544);
  assert.equal(await page.evaluate(() => window.__mvMedia.snapshot().aspectRatio), 1);
  await page.evaluate(() => window.__mvMedia.pip(true));
  const cover = page.locator('.mv-media-artwork');
  assert.equal(await cover.isVisible(), true, 'Cover must escape the hidden Music player');
  assert.equal(await cover.evaluate(el => getComputedStyle(el).objectFit), 'contain');
  assert.equal((await cover.boundingBox()).y, 0);
  await page.evaluate(() => window.__mvMedia.pip(false));
  assert.equal(await cover.isVisible(), false);
  console.log('PASS: Music audio shows square artwork and hides it after PiP');
} finally {
  await browser.close();
}
