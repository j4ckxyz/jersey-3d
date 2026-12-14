#!/usr/bin/env node
/**
 * Headless screenshot harness: drives the real app in the installed Chrome with GPU rendering,
 * waits until streaming has settled, and saves a PNG. Used to check the rendering by eye.
 *
 *   node tools/shot.mjs --out shots/a.png --lat 49.18 --lon -2.11 --yaw 90 --time 2026-06-21T12:00:00Z
 *   node tools/shot.mjs --out shots/b.png --query "lat=49.2&lon=-2.1&h=300&pitch=-20" --w 1600 --h 900
 *   node tools/shot.mjs --batch views.json          (an array of option objects, one screenshot each)
 *
 * The app is served by a Vite dev server started inside this process, unless --url points at one.
 */
import puppeteer from 'puppeteer-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) {
    const k = a.slice(2);
    const v = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : 'true';
    args[k] = v;
  }
}
const width = Number(args.w ?? 1600);
const height = Number(args.h ?? 900);

// several views in one run: --batch file.json holds an array of option objects (same names as the flags)
const batch = args.batch ? JSON.parse(readFileSync(args.batch, 'utf8')) : [{}];

// Unless a URL is given, serve the app from an in-process Vite dev server for the length of the run.
let server = null;
let base = args.url;
if (!base) {
  const { createServer } = await import('vite');
  server = await createServer({ server: { host: '127.0.0.1', port: 5199, strictPort: false }, logLevel: 'error', clearScreen: false });
  await server.listen();
  base = server.resolvedUrls.local[0];
}

function target(a) {
  const qs = new URLSearchParams(a.query ?? '');
  for (const k of ['lat', 'lon', 'yaw', 'pitch', 'time', 'q', 'rate', 'fov', 'tide', 'weather', 'vis']) if (a[k] !== undefined) qs.set(k, a[k]);
  if (a.height !== undefined) qs.set('h', a.height);
  if (!qs.has('hud')) qs.set('hud', a.hud ?? '0');
  return `${base}?${qs.toString()}`;
}

const profileDir = process.env.JERSEY_CHROME_PROFILE ?? resolve('.cache/chrome-profile');
const homeDir = process.env.JERSEY_CHROME_HOME ?? resolve('.cache/chrome-home');
mkdirSync(profileDir, { recursive: true });
mkdirSync(homeDir, { recursive: true });
const browser = await puppeteer.launch({
  userDataDir: profileDir,
  // keep Chrome's own files inside the project cache instead of ~/Library
  env: { ...process.env, CFFIXED_USER_HOME: homeDir },
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: [
    `--window-size=${width},${height}`,
    '--use-angle=metal',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-webgpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-crash-reporter',
    '--disable-breakpad',
    `--crash-dumps-dir=${profileDir}/crashes`,
    '--mute-audio',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
  defaultViewport: { width, height, deviceScaleFactor: Number(args.dpr ?? 1) },
});
let failed = false;
try {
  for (const b of batch) {
    const a = { ...args, ...b };
    if (await shoot(a)) failed = true;
  }
} finally {
  await browser.close();
  await server?.close();
}
process.exit(failed ? 2 : 0);

async function shoot(a) {
  const url = target(a);
  const out = resolve(a.out ?? 'shots/shot.png');
  const timeout = Number(a.timeout ?? 90000);
  const extraWait = Number(a.wait ?? 600);
  const page = await browser.newPage();
  try {
    const logs = [];
    page.on('console', (m) => {
      const t = m.type();
      if (t === 'error' || t === 'warn' || a.verbose) logs.push(`[${t}] ${m.text()}`);
    });
    page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
    page.on('requestfailed', (r) => logs.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText ?? ''}`));
    await page.goto(url, { waitUntil: 'load', timeout });
    const t0 = Date.now();
    let settled = false;
    while (Date.now() - t0 < timeout) {
      settled = await page.evaluate(() => {
        const j = window.__jersey;
        return !!(j && j.app && j.app.isSettled && j.app.isSettled());
      });
      if (settled) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (a.eval) {
      const res = await page.evaluate(a.eval);
      if (res !== undefined) console.log('eval:', JSON.stringify(res));
      await new Promise((r) => setTimeout(r, Number(a.evalwait ?? 1500)));
    }
    await new Promise((r) => setTimeout(r, extraWait));
    const info = await page.evaluate(() => {
      const j = window.__jersey;
      if (!j || !j.app) return null;
      const a = j.app;
      const ri = a.renderer.info;
      return {
        tier: a.quality.name,
        fps: Math.round(a.fps),
        frameMs: Math.round(a.frameMs * 10) / 10,
        calls: ri.render.calls,
        tris: ri.render.triangles,
        geometries: ri.memory.geometries,
        textures: ri.memory.textures,
        scale: a.renderScale,
        where: a.whereAmI(),
        sunAltDeg: Math.round((a.sky.state.sun.altitude * 1800) / Math.PI) / 10,
        time: new Date(a.clock.ms).toISOString(),
      };
    });
    mkdirSync(dirname(out), { recursive: true });
    await page.screenshot({ path: out, type: 'png' });
    console.log(JSON.stringify({ out, settled, ms: Date.now() - t0, info }));
    if (logs.length) console.log(logs.slice(0, 40).join('\n'));
    return logs.some((l) => l.startsWith('[pageerror]') || /THREE\.WebGLProgram|Shader Error/.test(l));
  } finally {
    await page.close();
  }
}
