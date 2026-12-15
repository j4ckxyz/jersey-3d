import{a as e,f as t,l as n,o as r,p as i,u as a}from"./index-Bb5QMBxc.js";import{n as o,r as s,t as c}from"./tide-BvDOvHZs.js";var l=5.88,u=[`Jan`,`Feb`,`Mar`,`Apr`,`May`,`Jun`,`Jul`,`Aug`,`Sep`,`Oct`,`Nov`,`Dec`],d=[`N`,`NE`,`E`,`SE`,`S`,`SW`,`W`,`NW`],f=`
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
`;function p(e,t,n){let r=document.createElement(e);return t&&(r.className=t),n!==void 0&&(r.innerHTML=n),r}var m=e=>String(e).padStart(2,`0`);function h(e){let t=i(e);return`${m(t.hour)}:${m(t.minute)}`}var g=class{app;travel;root;whereName;whereInfo;clockEl;dateEl;liveBtn;slider;dateInput;speed;facts;modeEl;hint;fpsEl;sheet;list;help;credits;places=[];placeXZ=[];lastSlow=0;lastFast=0;sliding=!1;factsKey=``;constructor(e,n){this.app=e,this.travel=n;let r=document.createElement(`style`);r.textContent=f,document.head.appendChild(r),this.root=document.getElementById(`hud`);let a=p(`div`,`panel where`);this.whereName=p(`b`,void 0,`Jersey`),this.whereInfo=p(`span`),a.append(this.whereName,this.whereInfo);let o=p(`div`,`panel time`),s=p(`div`,`row`);this.clockEl=p(`div`,`clock`,`--:--`),this.dateEl=p(`div`,`date`),this.liveBtn=p(`button`,`live on`,`LIVE`),this.liveBtn.title=`Follow the real time in Jersey`,s.append(this.clockEl,this.dateEl,this.liveBtn),this.slider=p(`input`),this.slider.type=`range`,this.slider.min=`0`,this.slider.max=`1439`,this.slider.step=`1`,this.slider.title=`Time of day`;let c=p(`div`,`ctl`);this.dateInput=p(`input`),this.dateInput.type=`date`,this.speed=p(`select`);for(let[e,t]of[[`0`,`Paused`],[`1`,`Real time`],[`60`,`1 min / s`],[`600`,`10 min / s`],[`3600`,`1 hour / s`]])this.speed.append(new Option(t,e));this.speed.title=`How fast time passes`,c.append(this.dateInput,this.speed),this.facts=p(`div`,`facts`),o.append(s,this.slider,c,this.facts);let l=p(`div`,`bar`);this.modeEl=p(`div`,`panel mode`,`Walking`);let u=p(`div`,`panel`,`Places <kbd>M</kbd>`),d=p(`div`,`panel`,`Help <kbd>H</kbd>`),m=p(`select`);m.className=`panel`;for(let e of[`low`,`medium`,`high`,`ultra`])m.append(new Option(`Quality: ${e}`,e));m.value=e.quality.name,m.title=`Detected: ${e.gpu.renderer}`;let h=p(`div`,`panel`,`Credits`);l.append(this.modeEl,u,d,m,h),this.hint=p(`div`,`panel hint`,`Click the view to look around &nbsp;·&nbsp; <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to walk`),this.fpsEl=p(`div`,`panel fps`),this.fpsEl.style.display=new URLSearchParams(location.search).has(`fps`)?``:`none`,this.sheet=p(`div`,`panel sheet`);let g=p(`input`);g.type=`search`,g.placeholder=`Search places`,this.list=p(`div`,`list`),this.sheet.append(p(`h2`,void 0,`Places`),g,this.list),this.help=p(`div`,`panel modal`),this.help.innerHTML=`<button class="close">&times;</button><h2>Getting around</h2>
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
      they are over Jersey at the time shown. Set any date and time with the clock at the top right.</p>`,this.credits=p(`div`,`panel modal`),this.credits.innerHTML=`<button class="close">&times;</button><h2>Data and credits</h2>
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
      from 30 m global data, and many buildings are approximated.</p>`,this.root.append(a,o,l,this.hint,this.fpsEl,this.sheet,this.help,this.credits),this.liveBtn.onclick=()=>this.setLive(),this.slider.oninput=()=>{this.sliding=!0,this.setLocalMinutes(Number(this.slider.value))},this.slider.onchange=()=>this.sliding=!1,this.dateInput.onchange=()=>{let[n,r,a]=this.dateInput.value.split(`-`).map(Number);if(!n||!r||!a)return;let o=i(e.clock.ms);e.clock.setManual(t(n,r,a,o.hour*60+o.minute),e.clock.mode===`manual`?e.clock.rate:0)},this.speed.onchange=()=>{let t=Number(this.speed.value);e.clock.setManual(e.clock.ms,t)},m.onchange=()=>e.setQuality(m.value),u.onclick=()=>this.toggle(this.sheet),d.onclick=()=>this.toggle(this.help),h.onclick=()=>this.toggle(this.credits);for(let e of[this.help,this.credits])e.querySelector(`.close`).onclick=()=>e.classList.remove(`open`);g.oninput=()=>this.renderPlaces(g.value);for(let e of[g,this.dateInput])e.addEventListener(`keydown`,e=>e.stopPropagation());window.addEventListener(`keydown`,e=>{let t=e.target;if((!t||t.tagName!==`INPUT`&&t.tagName!==`SELECT`&&t.tagName!==`TEXTAREA`)&&!(e.metaKey||e.ctrlKey||e.altKey)){if(e.code===`KeyM`)this.toggle(this.sheet);else if(e.code===`KeyH`)this.toggle(this.help);else if(e.code===`KeyT`)this.setLive();else if(e.code===`BracketLeft`)this.shift(-36e5);else if(e.code===`BracketRight`)this.shift(36e5);else if(e.code===`Escape`)for(let e of[this.sheet,this.help,this.credits])e.classList.remove(`open`)}}),e.controls.onModeChange=e=>this.modeEl.textContent=e===`fly`?`Flying`:`Walking`,e.controls.onLockChange=e=>{if(e){this.hint.classList.add(`off`);for(let e of[this.sheet,this.help,this.credits])e.classList.remove(`open`)}},this.modeEl.textContent=e.controls.mode===`fly`?`Flying`:`Walking`,this.update(!0)}setPlaces(e){this.places=e,this.placeXZ=e.map(e=>n(e.lat,e.lon)),this.renderPlaces(``)}renderPlaces(e){let t=e.trim().toLowerCase();this.list.textContent=``;let n=``;for(let e of this.places){if(t&&!e.name.toLowerCase().includes(t)&&!e.group.toLowerCase().includes(t))continue;e.group!==n&&(n=e.group,this.list.append(p(`h3`,void 0,n)));let r=p(`div`,`item`);r.append(document.createTextNode(e.name)),e.note&&r.append(p(`span`,void 0,e.note)),r.onclick=()=>{this.sheet.classList.remove(`open`),this.travel(e)},this.list.append(r)}}toggle(e){let t=!e.classList.contains(`open`);for(let e of[this.sheet,this.help,this.credits])e.classList.remove(`open`);t&&(e.classList.add(`open`),document.pointerLockElement&&document.exitPointerLock())}setLive(){this.app.clock.setLive(),this.speed.value=`1`}shift(e){let t=this.app.clock;t.setManual(t.ms+e,t.mode===`manual`?t.rate:0)}setLocalMinutes(e){let n=this.app.clock,r=i(n.ms);n.setManual(t(r.year,r.month,r.day,e),n.mode===`manual`?n.rate:0)}update(t=!1){let n=performance.now(),f=this.app;if(t||n-this.lastFast>250){this.lastFast=n;let e=f.clock,t=i(e.ms);this.clockEl.textContent=`${m(t.hour)}:${m(t.minute)}`,this.dateEl.textContent=`${t.day} ${u[t.month-1]} ${t.year}`,this.liveBtn.classList.toggle(`on`,e.mode===`live`),this.sliding||(this.slider.value=String(t.hour*60+t.minute));let r=`${t.year}-${m(t.month)}-${m(t.day)}`;if(document.activeElement!==this.dateInput&&this.dateInput.value!==r&&(this.dateInput.value=r),document.activeElement!==this.speed&&(this.speed.value=e.mode===`live`?`1`:String(e.rate)),this.fpsEl.style.display!==`none`){let e=f.renderer.info.render;this.fpsEl.textContent=`${Math.round(f.fps)} fps · ${(e.triangles/1e3).toFixed(0)}k tris · ${e.calls} calls · ${Math.round(f.renderScale*100)}%`}let a=f.whereAmI(),o=f.ground.height(f.controls.position.x,f.controls.position.z)??0,s=d[Math.round(a.yawDeg/45)%8],c=`${Math.abs(a.lat).toFixed(4)}°${a.lat>=0?`N`:`S`}`,l=`${Math.abs(a.lon).toFixed(4)}°${a.lon>=0?`E`:`W`}`;this.whereInfo.textContent=`${c} ${l} · ${Math.round(Math.max(o,f.ground.seaLevel()))} m · ${s}`}if(t||n-this.lastSlow>1e3){this.lastSlow=n;let t=f.clock.ms;if(this.places.length){let e=f.controls.position,t=-1,n=36e4;for(let r=0;r<this.placeXZ.length;r++){let i=this.placeXZ[r].x-e.x,a=this.placeXZ[r].z-e.z,o=i*i+a*a;o<n&&(n=o,t=r)}this.whereName.textContent=t>=0?this.places[t].name:`Jersey`}let i=`${Math.floor(t/6e4)}`;if(i!==this.factsKey){this.factsKey=i;let n=o(t)+l,u=s(t),d=c(t,t+486e5)[0],f=a(t,e,r),p=Math.abs(u)<.15?`slack`:u>0?`rising`:`falling`,m=`<i>Tide</i><span>${n.toFixed(1)} m, ${p}${d?` · ${d.type} water ${h(d.time)} (${(d.height+l).toFixed(1)} m)`:``}</span>`;f.rise!==null&&f.set!==null&&(m+=`<i>Sun</i><span>rises ${h(f.rise)} · sets ${h(f.set)}</span>`),this.facts.innerHTML=m}}}};export{g as Hud};