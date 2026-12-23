/**
 * Takes the website screenshots in public/landing/ from a LOCAL app running on
 * demo data: 6 views × light and dark × 1x and @2x, as WebP (24 files).
 *
 * Before running (see plans/landing-page.md, part B):
 *   - a local demo database seeded with `npm run seed` (never a real one),
 *   - the backend on port 8001 and the frontend on port 5175 using it.
 *
 *   node scripts/landing-capture.mjs
 *
 * Environment (all optional):
 *   APP_URL        frontend, default http://localhost:5175
 *   API_URL        API, default http://localhost:8001/api/v1
 *   DEMO_EMAIL     default: the seed's demo owner
 *   DEMO_PASSWORD  default: the seed's demo password
 *
 * Uses the installed Google Chrome (no browser download). Both URLs must be on
 * this computer. Files are replaced only after every screenshot has worked.
 */
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
// The only outside requests allowed: the web fonts the app loads.
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

function localUrl(name, value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL.`);
  }
  if (!['http:', 'https:'].includes(url.protocol) || !LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(`${name} must be on this computer (localhost). Refusing ${url.hostname}.`);
  }
  return url.href.replace(/\/$/, '');
}

const APP_URL = localUrl('APP_URL', process.env.APP_URL || 'http://localhost:5175');
const API_URL = localUrl('API_URL', process.env.API_URL || 'http://localhost:8001/api/v1');
// The demo values printed by the backend's seed script
const EMAIL = process.env.DEMO_EMAIL || 'ali@alitraders.com';
const PASSWORD = process.env.DEMO_PASSWORD || 'password123';

const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'landing');
const THEMES = ['light', 'dark'];
const SCALES = [1, 2];
// Same sizes as src/pages/landing/Screenshot.jsx
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function api(endpoint, { token, body } = {}) {
  const res = await fetch(`${API_URL}${endpoint}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
    redirect: 'error',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${endpoint} failed (${res.status}): ${data.message ?? 'no message'}`);
  return data;
}

/** Add in-stock products to the Counter cart, by their position among the tiles. */
async function fillCart(page, picks) {
  const tiles = page.locator('[data-testid="product-tile"]:not([aria-disabled])');
  await tiles.first().waitFor();
  const count = await tiles.count();
  if (count <= Math.max(...picks)) throw new Error('Not enough products in stock for the Counter screenshot.');
  for (const i of picks) await tiles.nth(i).click();
  // No tile left focused or hovered in the picture
  await page.evaluate(() => document.activeElement?.blur());
  await page.mouse.move(0, 0);
}

const shotsFor = (branchId) => [
  { name: 'owner-home', path: '/dashboard' },
  { name: 'counter', path: '/pos', branch: branchId, prepare: (p) => fillCart(p, [0, 2, 2, 3, 4]) },
  { name: 'counter-phone', path: '/pos', branch: branchId, phone: true, prepare: (p) => fillCart(p, [0, 1, 1]) },
  { name: 'stock-levels', path: '/stock', ready: 'table tbody tr' },
  { name: 'customer-dues', path: '/reports/customer-dues', ready: 'table tbody tr' },
  { name: 'day-close', path: `/day-close?branch=${encodeURIComponent(branchId)}` },
];

/** Width and height from a WebP file's header. */
function webpSize(buf) {
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new Error('Chrome did not return a WebP image.');
}

async function capture(browser, shot, { theme, scale, session, outDir }) {
  const viewport = shot.phone ? PHONE : DESKTOP;
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    isMobile: Boolean(shot.phone),
    hasTouch: Boolean(shot.phone),
    colorScheme: theme,
    reducedMotion: 'reduce',
    timezoneId: 'Asia/Karachi',
    serviceWorkers: 'block',
  });
  try {
    // A frontend pointed at a remote API must never be used (or screenshotted).
    let blocked = null;
    await context.route('**/*', (route) => {
      const { protocol, hostname } = new URL(route.request().url());
      if (protocol === 'data:' || protocol === 'blob:' || LOCAL_HOSTS.has(hostname) || FONT_HOSTS.has(hostname)) {
        return route.continue();
      }
      blocked = hostname;
      return route.abort();
    });
    await context.addInitScript(
      (values) => {
        for (const [key, value] of Object.entries(values)) window.localStorage.setItem(key, value);
      },
      {
        token: session.token,
        user: JSON.stringify(session.user),
        theme,
        language: 'en',
        selectedBranchId: shot.branch ?? 'all',
      }
    );

    const page = await context.newPage();
    await page.goto(`${APP_URL}${shot.path}`, { waitUntil: 'networkidle' });
    const wanted = new URL(shot.path, APP_URL).pathname;
    if (new URL(page.url()).pathname !== wanted) {
      throw new Error(`${shot.name}: expected ${wanted} but the app went to ${new URL(page.url()).pathname}.`);
    }
    await page.locator(shot.ready ?? (wanted === '/pos' ? '[data-testid="product-tile"]' : 'main h1')).first().waitFor();
    if (shot.prepare) await shot.prepare(page);
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => !document.querySelector('.animate-pulse'));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500); // charts, and the Counter's one second line highlight
    if (blocked) throw new Error(`${shot.name}: the app tried to reach ${blocked}. Point it at the local backend.`);

    // Playwright itself cannot write WebP; Chrome can.
    const cdp = await context.newCDPSession(page);
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'webp',
      quality: 90,
      // CDP answers in CSS pixels unless the clip asks for the scale.
      clip: { x: 0, y: 0, ...viewport, scale },
    });
    const image = Buffer.from(data, 'base64');
    const size = webpSize(image);
    if (size.width !== viewport.width * scale || size.height !== viewport.height * scale) {
      throw new Error(`${shot.name}: got ${size.width}x${size.height}, expected ${viewport.width * scale}x${viewport.height * scale}.`);
    }
    const file = `${shot.name}-${theme}${scale === 2 ? '@2x' : ''}.webp`;
    await writeFile(path.join(outDir, file), image);
    console.log(`  ${file}`);
    return file;
  } finally {
    await context.close();
  }
}

async function main() {
  const login = await api('/login', { body: { email: EMAIL, password: PASSWORD } });
  const session = { token: login.token, user: login.user };
  if (!session.token || !session.user) throw new Error('Login answered without a token and user.');

  const branchList = (await api('/branches', { token: session.token })).data;
  const branches = Array.isArray(branchList) ? branchList : (branchList?.branches ?? []);
  const branch = branches.find((b) => /lahore/i.test(b.name)) ?? branches[0];
  if (!branch) throw new Error('The demo shop has no branches. Seed the demo database first.');

  const tempDir = await mkdtemp(path.join(tmpdir(), 'landing-capture-'));
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const files = [];
    for (const shot of shotsFor(String(branch._id ?? branch.id))) {
      for (const theme of THEMES) {
        for (const scale of SCALES) {
          files.push(await capture(browser, shot, { theme, scale, session, outDir: tempDir }));
        }
      }
    }
    await mkdir(OUT_DIR, { recursive: true });
    for (const file of files) await copyFile(path.join(tempDir, file), path.join(OUT_DIR, file));
    console.log(`Wrote ${files.length} files to ${OUT_DIR}`);
  } finally {
    await browser.close();
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`Screenshots not updated: ${err.message}`);
  process.exitCode = 1;
});
