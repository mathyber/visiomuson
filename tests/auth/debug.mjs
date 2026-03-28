import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

page.on('console', msg => {
  if (msg.type() === 'error') console.log('CONSOLE ERROR:', msg.text());
});
page.on('pageerror', err => console.log('PAGE ERROR:', err.message));

try {
  console.log('Navigating to http://localhost:3000 ...');
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle', timeout: 20000 });
  console.log('Page title:', await page.title());

  // Get all buttons
  const btns = await page.$$eval('button', els =>
    els.map(e => ({
      text: e.textContent.trim().substring(0, 40),
      title: e.getAttribute('title'),
      class: e.className,
    }))
  );
  console.log('All buttons on page:');
  btns.forEach(b => console.log(' -', JSON.stringify(b)));

  // Check for the topbar
  const topbar = await page.$('#topbar');
  console.log('Topbar exists:', !!topbar);

  // Check what's in the topbar-right
  const topbarRight = await page.$('.topbar-right');
  if (topbarRight) {
    const html = await topbarRight.innerHTML();
    console.log('topbar-right HTML:', html.substring(0, 500));
  }

  await page.screenshot({ path: 'tests/auth/screenshots/debug-page.png', fullPage: true });
  console.log('Screenshot saved');
} catch (e) {
  console.error('Error:', e.message);
}

await browser.close();
