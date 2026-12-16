// End-to-end test: loads the unpacked extension into Chrome with native XSLT
// gone, opens test/site/workflow.html (a stand-in for a legacy Web Client
// dialog) and test/site/report.xml, and checks what XSLT rendered.
//
//   npm install
//   npm test                       (uses Chrome from CHROME_PATH or the default install)
//
// The page is served from http://127.0.0.1, so the test runs a temporary copy
// of the extension whose content scripts also match that origin.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const site = path.join(root, 'test', 'site');
const chromePath = process.env.CHROME_PATH || {
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
}[process.platform] || '/usr/bin/google-chrome';

// .xsl is served as text/xml: browsers only build responseXML for XML MIME types,
// and the legacy Web Client loads its stylesheets through responseXML.
const types = { '.html': 'text/html', '.xml': 'text/xml', '.xsl': 'text/xml', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const file = path.join(site, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(site) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cwef-test-'));
const extDir = path.join(tmp, 'ext');
for (const item of ['manifest.json', 'background.js', 'page', 'options', 'icons']) {
  fs.cpSync(path.join(root, item), path.join(extDir, item), { recursive: true });
}
const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
for (const cs of manifest.content_scripts) cs.matches.push('http://127.0.0.1/*');
fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify(manifest));

const failures = [];
const expect = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`}`);
  if (!ok) failures.push(name);
};

const ctx = await chromium.launchPersistentContext(path.join(tmp, 'profile'), {
  executablePath: chromePath,
  headless: true,
  args: ['--disable-features=XSLT', `--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
});
try {
  const page = await ctx.newPage();
  await page.goto(`${origin}/workflow.html`);
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => ({
    results: window.results,
    heading: document.querySelector('#heading')?.textContent,
    rows: [...document.querySelectorAll('#fields tr')].map((tr) => tr.textContent.trim().replace(/\s+/g, ' ')),
    checked: [...document.querySelectorAll('#fields input:checked')].map((i) => i.value),
    footer: document.querySelector('.footer')?.textContent,
    mode: window.__legacyWebClientFix?.mode,
  }));
  expect('polyfill active', r.mode, 'polyfill');
  expect('synchronous transform succeeds', r.results.main, 'ok');
  expect('xsl:param passed through', r.heading, 'Select Fields');
  expect('xsl:include templates applied', r.rows, ['Account Name', 'Main Phone', 'Email']);
  expect('selected fields checked', r.checked, ['name', 'emailaddress1']);
  expect('xsl:import named template available', r.footer, 'footer from imported base.xsl');
  expect('script-created about:blank iframe has XSLTProcessor', r.results.frame, 'in iframe');

  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  await page.goto(`${origin}/add-columns.html`);
  await page.waitForTimeout(500);
  const a = await page.evaluate(() => ({
    results: window.results,
    order: [...document.querySelectorAll('#Fields tr')].map((tr) => tr.getAttribute('name')),
    types: [...document.querySelectorAll('#Fields td.type')].map((td) => td.textContent),
    tableIsHtml: document.querySelector('#Fields') instanceof HTMLTableElement,
  }));
  expect('Web Client wrapper: html output transforms', a.results.html, 'ok');
  expect('xsl:sort with lang="$languageName" sorts (case-insensitive, like native)', a.order, ['name', 'accountnumber', 'revenue']);
  expect('exslt:node-set() works', a.types, ['Single Line of Text', 'Single Line of Text', 'Currency']);
  expect('output lands in the page as HTML', a.tableIsHtml, true);
  expect('xml output with XML owner keeps no namespace and attribute case', a.results.xml,
    '<cell fieldName="revenue" displayName="Annual Revenue"/><cell fieldName="name" displayName="Account Name"/><cell fieldName="accountnumber" displayName="account Number"/>');
  expect('no console errors in the mock dialog', consoleErrors, []);

  await page.goto(`${origin}/report.xml`);
  await page.waitForTimeout(1500);
  expect('<?xml-stylesheet?> document transformed', await page.evaluate(() => document.getElementById('report-title')?.textContent ?? null), 'Rendered by XSLT');
} finally {
  await ctx.close();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (failures.length) {
  console.log(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll checks passed.');
