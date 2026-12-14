import type { App } from '../core/App';
import { jerseyLocalToUtc, jerseyParts } from '../core/WorldClock';
import type { QualityName } from '../core/quality';
import { JERSEY_LAT, JERSEY_LON, llToWorld } from '../geo/projection';
import { tideEvents, tideHeight, tideRate } from '../sea/tide';
import { sunTimes } from '../sky/astro';

/** One entry of data/places.json (pipeline/build_places.py) */
export interface Place {
  id: string;
  name: string;
  /** group heading in the list */
  group: string;
  lat: number;
  lon: number;
  /** where to stand and which way to look; worked out on arrival when absent */
  view?: { lat: number; lon: number; yaw: number; pitch?: number; height?: number };
  note?: string;
}

const CHART_DATUM = 5.88; // tide tables count from chart datum, 5.88 m below the land datum
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const CSS = `
#hud { position: fixed; inset: 0; pointer-events: none; z-index: 10; color: #eef2f6; user-select: none;
  font: 13px/1.35 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; }
#hud .panel { pointer-events: auto; background: rgba(14, 19, 25, 0.62); backdrop-filter: blur(14px) saturate(1.3);
  -webkit-backdrop-filter: blur(14px) saturate(1.3); border: 1px solid rgba(255,255,255,0.09); border-radius: 12px;
  box-shadow: 0 6px 24px rgba(0,0,0,0.25); }
#hud .where { position: absolute; left: 14px; top: 14px; padding: 9px 13px; min-width: 150px; }
#hud .where b { display: block; font-size: 15px; font-weight: 600; letter-spacing: 0.01em; }
#hud .where span { opacity: 0.72; font-variant-numeric: tabular-nums; font-size: 12px; }
#hud .time { position: absolute; right: 14px; top: 14px; padding: 11px 14px 12px; width: 268px; }
#hud .time .row { display: flex; align-items: baseline; gap: 10px; }
#hud .time .clock { font-size: 30px; font-weight: 300; letter-spacing: 0.02em; font-variant-numeric: tabular-nums; line-height: 1; }
#hud .time .date { opacity: 0.78; flex: 1; }
#hud .live { font-size: 10px; font-weight: 700; letter-spacing: 0.12em; padding: 3px 7px; border-radius: 20px; cursor: pointer;
  border: 1px solid rgba(255,255,255,0.25); background: transparent; color: inherit; }
#hud .live.on { background: #e5484d; border-color: #e5484d; }
#hud input[type=range] { width: 100%; margin: 10px 0 4px; accent-color: #9fd0ff; height: 16px; }
#hud .ctl { display: flex; gap: 8px; margin-top: 4px; }
#hud .ctl > * { flex: 1; min-width: 0; }
#hud select, #hud input[type=date], #hud button.btn { background: rgba(255,255,255,0.08); color: inherit; border: 1px solid rgba(255,255,255,0.12);
  border-radius: 7px; padding: 5px 7px; font: inherit; font-size: 12px; color-scheme: dark; cursor: pointer; }
#hud button.btn:hover, #hud select:hover { background: rgba(255,255,255,0.16); }
#hud .facts { margin-top: 9px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.1); font-size: 12px; opacity: 0.86;
  display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; font-variant-numeric: tabular-nums; }
#hud .facts i { font-style: normal; opacity: 0.6; }
#hud .bar { position: absolute; left: 14px; bottom: 14px; display: flex; gap: 8px; align-items: center; }
#hud .bar .panel { padding: 6px 11px; cursor: pointer; font-size: 12px; }
#hud .bar .panel:hover { background: rgba(30, 38, 48, 0.78); }
#hud .bar .mode { cursor: default; opacity: 0.9; }
#hud kbd { font: inherit; font-size: 11px; padding: 1px 5px; border-radius: 4px; background: rgba(255,255,255,0.14); margin: 0 1px; }
#hud .hint { position: absolute; left: 50%; bottom: 58px; transform: translateX(-50%); padding: 9px 16px; font-size: 13px;
  transition: opacity 0.5s ease; white-space: nowrap; }
#hud .hint.off { opacity: 0; pointer-events: none; }
#hud .fps { position: absolute; right: 14px; bottom: 14px; padding: 5px 10px; font-size: 11px; font-variant-numeric: tabular-nums; opacity: 0.8; }
#hud .sheet { position: absolute; left: 14px; top: 76px; bottom: 58px; width: 300px; padding: 6px 0 8px; display: none; flex-direction: column; }
#hud .sheet.open { display: flex; }
#hud .sheet h2 { margin: 8px 14px 6px; font-size: 13px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.7; }
#hud .sheet input[type=search] { margin: 0 12px 6px; padding: 7px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.08); color: inherit; font: inherit; outline: none; }
#hud .sheet .list { overflow-y: auto; flex: 1; padding: 0 6px; scrollbar-width: thin; }
#hud .sheet h3 { margin: 10px 8px 3px; font-size: 11px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.5; }
#hud .sheet .item { padding: 6px 8px; border-radius: 7px; cursor: pointer; display: flex; justify-content: space-between; gap: 8px; }
#hud .sheet .item:hover { background: rgba(255,255,255,0.1); }
#hud .sheet .item span { opacity: 0.5; font-size: 11px; white-space: nowrap; }
#hud .modal { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(560px, 88vw); max-height: 80vh; overflow-y: auto;
  padding: 18px 22px; display: none; }
#hud .modal.open { display: block; }
#hud .modal h2 { margin: 0 0 10px; font-size: 16px; font-weight: 600; }
#hud .modal p, #hud .modal li { opacity: 0.85; margin: 6px 0; }
#hud .modal ul { padding-left: 18px; margin: 6px 0; }
#hud .modal a { color: #9fd0ff; }
#hud .modal .keys { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 10px 0; }
#hud .close { float: right; cursor: pointer; opacity: 0.6; font-size: 18px; line-height: 1; background: none; border: none; color: inherit; }
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

const pad = (n: number): string => String(n).padStart(2, '0');

function localTime(ms: number): string {
  const p = jerseyParts(ms);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/**
 * The on-screen controls: where you are, the clock (live or set by hand), the tide, the list
 * of places to visit, quality and help. Everything here only reads from / writes to the App.
 */
export class Hud {
  private root: HTMLElement;
  private whereName: HTMLElement;
  private whereInfo: HTMLElement;
  private clockEl: HTMLElement;
  private dateEl: HTMLElement;
  private liveBtn: HTMLButtonElement;
  private slider: HTMLInputElement;
  private dateInput: HTMLInputElement;
  private speed: HTMLSelectElement;
  private facts: HTMLElement;
  private modeEl: HTMLElement;
  private hint: HTMLElement;
  private fpsEl: HTMLElement;
  private sheet: HTMLElement;
  private list: HTMLElement;
  private help: HTMLElement;
  private credits: HTMLElement;
  private places: Place[] = [];
  private placeXZ: { x: number; z: number }[] = [];
  private lastSlow = 0;
  private lastFast = 0;
  private sliding = false;
  private factsKey = '';

  constructor(
    private app: App,
    /** called to travel to a place (streams the destination in first) */
    private travel: (p: Place) => void,
  ) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.root = document.getElementById('hud')!;

    // where
    const where = el('div', 'panel where');
    this.whereName = el('b', undefined, 'Jersey');
    this.whereInfo = el('span');
    where.append(this.whereName, this.whereInfo);

    // time
    const time = el('div', 'panel time');
    const row = el('div', 'row');
    this.clockEl = el('div', 'clock', '--:--');
    this.dateEl = el('div', 'date');
    this.liveBtn = el('button', 'live on', 'LIVE');
    this.liveBtn.title = 'Follow the real time in Jersey';
    row.append(this.clockEl, this.dateEl, this.liveBtn);
    this.slider = el('input');
    this.slider.type = 'range';
    this.slider.min = '0';
    this.slider.max = '1439';
    this.slider.step = '1';
    this.slider.title = 'Time of day';
    const ctl = el('div', 'ctl');
    this.dateInput = el('input');
    this.dateInput.type = 'date';
    this.speed = el('select');
    for (const [v, label] of [
      ['0', 'Paused'],
      ['1', 'Real time'],
      ['60', '1 min / s'],
      ['600', '10 min / s'],
      ['3600', '1 hour / s'],
    ])
      this.speed.append(new Option(label, v));
    this.speed.title = 'How fast time passes';
    ctl.append(this.dateInput, this.speed);
    this.facts = el('div', 'facts');
    time.append(row, this.slider, ctl, this.facts);

    // bottom bar
    const bar = el('div', 'bar');
    this.modeEl = el('div', 'panel mode', 'Walking');
    const bPlaces = el('div', 'panel', 'Places <kbd>M</kbd>');
    const bHelp = el('div', 'panel', 'Help <kbd>H</kbd>');
    const quality = el('select');
    quality.className = 'panel';
    for (const q of ['low', 'medium', 'high', 'ultra'] as QualityName[]) quality.append(new Option(`Quality: ${q}`, q));
    quality.value = app.quality.name;
    quality.title = `Detected: ${app.gpu.renderer}`;
    const bCredits = el('div', 'panel', 'Credits');
    bar.append(this.modeEl, bPlaces, bHelp, quality, bCredits);

    this.hint = el('div', 'panel hint', 'Click the view to look around &nbsp;·&nbsp; <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to walk');
    this.fpsEl = el('div', 'panel fps');
    this.fpsEl.style.display = new URLSearchParams(location.search).has('fps') ? '' : 'none';

    // places
    this.sheet = el('div', 'panel sheet');
    const search = el('input');
    search.type = 'search';
    search.placeholder = 'Search places';
    this.list = el('div', 'list');
    this.sheet.append(el('h2', undefined, 'Places'), search, this.list);

    this.help = el('div', 'panel modal');
    this.help.innerHTML = `<button class="close">&times;</button><h2>Getting around</h2>
      <div class="keys">
        <div><kbd>Click</kbd></div><div>Look around with the mouse (<kbd>Esc</kbd> frees the pointer)</div>
        <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></div><div>Walk at a real walking pace</div>
        <div><kbd>Shift</kbd></div><div>Run (or fly five times faster)</div>
        <div><kbd>Space</kbd></div><div>Jump</div>
        <div><kbd>F</kbd></div><div>Fly / walk. While flying: <kbd>E</kbd> up, <kbd>Q</kbd> down, mouse wheel sets the speed</div>
        <div><kbd>M</kbd></div><div>Places to visit</div>
        <div><kbd>T</kbd></div><div>Back to live time</div>
        <div><kbd>[</kbd> <kbd>]</kbd></div><div>An hour earlier / later</div>
        <div><kbd>H</kbd></div><div>This help</div>
      </div>
      <p>The island is true to scale: distances, heights and the 12 m tide are real, and the sun and moon are where
      they are over Jersey at the time shown. Set any date and time with the clock at the top right.</p>`;
    this.credits = el('div', 'panel modal');
    this.credits.innerHTML = `<button class="close">&times;</button><h2>Data and credits</h2>
      <ul>
        <li>Map data &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL)</li>
        <li>Contains modified Copernicus Sentinel data 2024&ndash;2026 (ground colour, shore heights from tidal waterlines)</li>
        <li>Land elevation: GEDTM30, OpenGeoHub Foundation (CC BY 4.0)</li>
        <li>Sea bed: EMODnet Bathymetry Consortium, EMODnet Digital Bathymetry (DTM). Not to be used for navigation</li>
        <li>Land cover: &copy; ESA WorldCover project 2021 / contains modified Copernicus Sentinel data (CC BY 4.0)</li>
        <li>Tree canopy height: Meta and World Resources Institute, High Resolution Canopy Height Maps (CC BY 4.0)</li>
        <li>Tidal constants: TICON-4, St Helier (CC BY 4.0)</li>
        <li>Surface textures: Poly Haven and ambientCG (CC0)</li>
      </ul>
      <p>This is an independent model built from open data. It is not a navigational or surveying product: elevations are
      from 30 m global data, and many buildings are approximated.</p>`;

    this.root.append(where, time, bar, this.hint, this.fpsEl, this.sheet, this.help, this.credits);

    // behaviour
    this.liveBtn.onclick = () => this.setLive();
    this.slider.oninput = () => {
      this.sliding = true;
      this.setLocalMinutes(Number(this.slider.value));
    };
    this.slider.onchange = () => (this.sliding = false);
    this.dateInput.onchange = () => {
      const [y, m, d] = this.dateInput.value.split('-').map(Number);
      if (!y || !m || !d) return;
      const p = jerseyParts(app.clock.ms);
      app.clock.setManual(jerseyLocalToUtc(y, m, d, p.hour * 60 + p.minute), app.clock.mode === 'manual' ? app.clock.rate : 0);
    };
    this.speed.onchange = () => {
      const rate = Number(this.speed.value);
      app.clock.setManual(app.clock.ms, rate);
    };
    quality.onchange = () => app.setQuality(quality.value as QualityName);
    bPlaces.onclick = () => this.toggle(this.sheet);
    bHelp.onclick = () => this.toggle(this.help);
    bCredits.onclick = () => this.toggle(this.credits);
    for (const m of [this.help, this.credits]) (m.querySelector('.close') as HTMLElement).onclick = () => m.classList.remove('open');
    search.oninput = () => this.renderPlaces(search.value);
    // keep typing in the panels from moving the walker
    for (const e of [search, this.dateInput]) e.addEventListener('keydown', (ev) => ev.stopPropagation());

    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'KeyM') this.toggle(this.sheet);
      else if (e.code === 'KeyH') this.toggle(this.help);
      else if (e.code === 'KeyT') this.setLive();
      else if (e.code === 'BracketLeft') this.shift(-3600000);
      else if (e.code === 'BracketRight') this.shift(3600000);
      else if (e.code === 'Escape') for (const m of [this.sheet, this.help, this.credits]) m.classList.remove('open');
    });
    app.controls.onModeChange = (m) => (this.modeEl.textContent = m === 'fly' ? 'Flying' : 'Walking');
    app.controls.onLockChange = (locked) => {
      if (locked) {
        this.hint.classList.add('off');
        for (const m of [this.sheet, this.help, this.credits]) m.classList.remove('open');
      }
    };
    this.modeEl.textContent = app.controls.mode === 'fly' ? 'Flying' : 'Walking';
    this.update(true);
  }

  setPlaces(places: Place[]): void {
    this.places = places;
    this.placeXZ = places.map((p) => llToWorld(p.lat, p.lon));
    this.renderPlaces('');
  }

  private renderPlaces(filter: string): void {
    const f = filter.trim().toLowerCase();
    this.list.textContent = '';
    let group = '';
    for (const p of this.places) {
      if (f && !p.name.toLowerCase().includes(f) && !p.group.toLowerCase().includes(f)) continue;
      if (p.group !== group) {
        group = p.group;
        this.list.append(el('h3', undefined, group));
      }
      const item = el('div', 'item');
      item.append(document.createTextNode(p.name));
      if (p.note) item.append(el('span', undefined, p.note));
      item.onclick = () => {
        this.sheet.classList.remove('open');
        this.travel(p);
      };
      this.list.append(item);
    }
  }

  private toggle(panel: HTMLElement): void {
    const open = !panel.classList.contains('open');
    for (const m of [this.sheet, this.help, this.credits]) m.classList.remove('open');
    if (open) {
      panel.classList.add('open');
      if (document.pointerLockElement) document.exitPointerLock();
    }
  }

  private setLive(): void {
    this.app.clock.setLive();
    this.speed.value = '1';
  }

  private shift(ms: number): void {
    const c = this.app.clock;
    c.setManual(c.ms + ms, c.mode === 'manual' ? c.rate : 0);
  }

  private setLocalMinutes(minutes: number): void {
    const c = this.app.clock;
    const p = jerseyParts(c.ms);
    c.setManual(jerseyLocalToUtc(p.year, p.month, p.day, minutes), c.mode === 'manual' ? c.rate : 0);
  }

  /** Call every frame; the DOM is touched a few times a second at most. */
  update(force = false): void {
    const now = performance.now();
    const app = this.app;
    if (force || now - this.lastFast > 250) {
      this.lastFast = now;
      const c = app.clock;
      const p = jerseyParts(c.ms);
      this.clockEl.textContent = `${pad(p.hour)}:${pad(p.minute)}`;
      this.dateEl.textContent = `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
      this.liveBtn.classList.toggle('on', c.mode === 'live');
      if (!this.sliding) this.slider.value = String(p.hour * 60 + p.minute);
      const iso = `${p.year}-${pad(p.month)}-${pad(p.day)}`;
      if (document.activeElement !== this.dateInput && this.dateInput.value !== iso) this.dateInput.value = iso;
      if (document.activeElement !== this.speed) this.speed.value = c.mode === 'live' ? '1' : String(c.rate);
      if (this.fpsEl.style.display !== 'none') {
        const ri = app.renderer.info.render;
        this.fpsEl.textContent = `${Math.round(app.fps)} fps · ${(ri.triangles / 1000).toFixed(0)}k tris · ${ri.calls} calls · ${Math.round(app.renderScale * 100)}%`;
      }
      const w = app.whereAmI();
      const g = app.ground.height(app.controls.position.x, app.controls.position.z) ?? 0;
      const head = COMPASS[Math.round(w.yawDeg / 45) % 8];
      const lat = `${Math.abs(w.lat).toFixed(4)}°${w.lat >= 0 ? 'N' : 'S'}`;
      const lon = `${Math.abs(w.lon).toFixed(4)}°${w.lon >= 0 ? 'E' : 'W'}`;
      this.whereInfo.textContent = `${lat} ${lon} · ${Math.round(Math.max(g, app.ground.seaLevel()))} m · ${head}`;
    }
    if (force || now - this.lastSlow > 1000) {
      this.lastSlow = now;
      const ms = app.clock.ms;
      // nearest named place
      if (this.places.length) {
        const pos = app.controls.position;
        let best = -1;
        let bd = 600 * 600;
        for (let i = 0; i < this.placeXZ.length; i++) {
          const dx = this.placeXZ[i].x - pos.x;
          const dz = this.placeXZ[i].z - pos.z;
          const d = dx * dx + dz * dz;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        this.whereName.textContent = best >= 0 ? this.places[best].name : 'Jersey';
      }
      const key = `${Math.floor(ms / 60000)}`;
      if (key !== this.factsKey) {
        this.factsKey = key;
        const h = tideHeight(ms) + CHART_DATUM;
        const rate = tideRate(ms);
        const next = tideEvents(ms, ms + 13.5 * 3600000)[0];
        const sun = sunTimes(ms, JERSEY_LAT, JERSEY_LON);
        const arrow = Math.abs(rate) < 0.15 ? 'slack' : rate > 0 ? 'rising' : 'falling';
        let html = `<i>Tide</i><span>${h.toFixed(1)} m, ${arrow}${next ? ` · ${next.type} water ${localTime(next.time)} (${(next.height + CHART_DATUM).toFixed(1)} m)` : ''}</span>`;
        if (sun.rise !== null && sun.set !== null) html += `<i>Sun</i><span>rises ${localTime(sun.rise)} · sets ${localTime(sun.set)}</span>`;
        this.facts.innerHTML = html;
      }
    }
  }
}
