import{$ as e,A as t,B as n,C as r,D as i,E as a,F as o,G as s,H as c,I as l,J as u,K as d,L as f,M as p,N as m,O as h,P as g,Q as _,R as v,S as y,T as b,U as x,V as S,W as C,X as w,Y as T,Z as E,_ as D,b as O,c as k,d as A,et as j,g as M,h as N,i as P,j as ee,k as te,l as ne,m as F,n as re,nt as I,p as ie,q as L,r as ae,s as oe,t as R,tt as se,v as z,w as ce,x as B,y as le,z as ue}from"./index-Bb5QMBxc.js";import{n as de}from"./tide-BvDOvHZs.js";function fe(e,t){let n=e.width,r=e.height,i=new Uint8Array(e.data.buffer,e.data.byteOffset,e.data.byteLength),a=t.width,o=t.height,s=t.data,c=new Uint8Array(a*o*2);for(let e=0,t=0;e<a*o;e++,t+=4)c[e*2]=s[t],c[e*2+1]=s[t+1];let l=a/n,u=o/r;for(let e=0;e<r;e++){let t=(e+.5)*u-.5,r=Math.floor(t),c=t-r,d=(r%o+o)%o,f=(d+1)%o;for(let t=0;t<n;t++){let r=(t+.5)*l-.5,o=Math.floor(r),u=r-o,p=(o%a+a)%a,m=(p+1)%a,h=(s[(d*a+p)*4+2]*(1-u)+s[(d*a+m)*4+2]*u)*(1-c)+(s[(f*a+p)*4+2]*(1-u)+s[(f*a+m)*4+2]*u)*c;i[(e*n+t)*4+3]=h+.5}}return{width:n,height:r,albedo:i,normal:c,normalWidth:a,normalHeight:o}}function pe(e,t){let n=e.width;if(e.height!==n||t.width!==n||t.height!==n||n&n-1)throw Error(`foliage sheets must be square powers of two`);let r=0;for(let e=n;e>=1;e>>=1)r+=e*e;let i=new Uint8Array(r*4),a=e.data,o=t.data,s=n*n,c=0;for(let e=0;e<s;e++){i[e*4]=a[e*4],i[e*4+1]=a[e*4+1],i[e*4+2]=a[e*4+2];let t=o[e*4];i[e*4+3]=t,t>=128&&c++}let l=c/s,u=new Float32Array(s);for(let e=0;e<s;e++)u[e]=i[e*4+3];let d=0,f=n;for(;f>1;){let e=f>>1,t=d+f*f*4,n=new Float32Array(e*e);for(let r=0;r<e;r++)for(let a=0;a<e;a++){let o=d+(r*2*f+a*2)*4,s=o+4,c=o+f*4,l=c+4,p=t+(r*e+a)*4;i[p]=i[o]+i[s]+i[c]+i[l]+2>>2,i[p+1]=i[o+1]+i[s+1]+i[c+1]+i[l+1]+2>>2,i[p+2]=i[o+2]+i[s+2]+i[c+2]+i[l+2]+2>>2;let m=r*2*f+a*2;n[r*e+a]=(u[m]+u[m+1]+u[m+f]+u[m+f+1])*.25}let r=.5,a=8;for(let e=0;e<12;e++){let e=Math.sqrt(r*a),t=0;for(let r=0;r<n.length;r++)n[r]*e>=128&&t++;t/n.length<l?r=e:a=e}let o=Math.sqrt(r*a);for(let e=0;e<n.length;e++)i[t+e*4+3]=Math.min(255,Math.round(n[e]*o));u=n,d=t,f=e}return{size:n,data:i}}function me(e){let t=e<=.0031308?e*12.92:1.055*e**(1/2.4)-.055;return Math.max(0,Math.min(255,Math.round(t*255)))}async function he(e){let t=await R(e);if(!t.ok)throw Error(`HTTP ${t.status} ${e}`);let n=await createImageBitmap(await t.blob(),{premultiplyAlpha:`none`,colorSpaceConversion:`none`}),r=document.createElement(`canvas`);r.width=n.width,r.height=n.height;let i=r.getContext(`2d`,{willReadFrequently:!0});return i.drawImage(n,0,0),n.close(),i.getImageData(0,0,r.width,r.height)}var ge=class e{renderer;size;albedo;normal;info=[];byName=new Map;complete=Promise.resolve();pending=0;mipTimer=0;constructor(e,t,r,i){this.renderer=e,this.size=t;let a=(t,n,a)=>{let o=new O(null,t,t,r);return o.format=n,o.type=w,o.colorSpace=a,o.wrapS=C,o.wrapT=C,o.minFilter=g,o.magFilter=m,o.generateMipmaps=!0,o.anisotropy=i,o.unpackAlignment=1,o.source.dataReady=!1,o.needsUpdate=!0,e.initTexture(o),o};this.albedo=a(t,n,s),this.normal=a(t/2,S,``)}static async load(t,n,r,i,a,o){let s=new URL(r,document.baseURI).href,c=await R(`${s}materials.json`);if(!c.ok)throw Error(`materials manifest: HTTP ${c.status}`);let l=await c.json(),u=[...l.sizes].sort((e,t)=>t-e),d=u.find(e=>e<=a)??u[u.length-1],f=i.filter(e=>{let t=l.materials.some(t=>t.name===e);return t||console.warn(`material "${e}" is not in the library`),t}),p=new e(t,d,Math.max(1,f.length),o);f.forEach((e,t)=>{let n={...l.materials.find(t=>t.name===e),layer:t};p.info.push(n),p.byName.set(e,n)});let m=d*d,h=new Uint8Array(m*4),g=new Uint8Array(m/4*2).fill(128);for(let e of p.info){let t=me(e.mean[0]),n=me(e.mean[1]),r=me(e.mean[2]);for(let e=0;e<m*4;e+=4)h[e]=t,h[e+1]=n,h[e+2]=r,h[e+3]=128;p.write(p.albedo,e.layer,d,h),p.write(p.normal,e.layer,d/2,g)}return p.mips(),p.pending=p.info.length,p.complete=Promise.all(p.info.map(async e=>{let t=`${s}${e.name}_${d}_a.webp`,r=`${s}${e.name}_${d}_n.jpg`;try{let i=await n.request(t,`material`,()=>40+e.layer*25,void 0,void 0,r),a=i.data,o=i.data2;if(!i.ok||!a||!o){let e=fe(await he(t),await he(r));a=e.albedo,o=e.normal}if(a.length!==m*4||o.length!==m/4*2)throw Error(`unexpected image size`);p.write(p.albedo,e.layer,d,a),p.write(p.normal,e.layer,d/2,o),p.mipsSoon()}catch(t){console.warn(`material "${e.name}" failed to load`,t)}finally{p.pending--}})).then(()=>void 0),p}layer(e){let t=this.byName.get(e);return t?t.layer:(console.warn(`material "${e}" is not loaded`),0)}bind(e){let t=this.renderer.getContext(),n=this.renderer.properties.get(e).__webglTexture;return this.renderer.state.bindTexture(t.TEXTURE_2D_ARRAY,n),t}write(e,t,n,r){let i=this.bind(e);i.pixelStorei(i.UNPACK_FLIP_Y_WEBGL,!1),i.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),i.pixelStorei(i.UNPACK_ALIGNMENT,1),i.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL,i.NONE),i.texSubImage3D(i.TEXTURE_2D_ARRAY,0,0,0,t,n,n,1,e===this.albedo?i.RGBA:i.RG,i.UNSIGNED_BYTE,r)}mips(){for(let e of[this.albedo,this.normal]){let t=this.bind(e);t.generateMipmap(t.TEXTURE_2D_ARRAY)}}mipsSoon(){this.mipTimer||=window.setTimeout(()=>{this.mipTimer=0,this.mips()},120)}dispose(){this.mipTimer&&clearTimeout(this.mipTimer),this.albedo.dispose(),this.normal.dispose()}},_e=class{workers=[];idle=[];queue=[];running=new Map;nextId=1;constructor(e=Math.max(2,Math.min(4,(navigator.hardwareConcurrency||4)-2))){for(let t=0;t<e;t++){let e=new Worker(new URL(new URL(`terrain.worker-j4VfQWzC.js`,import.meta.url).href,``+import.meta.url),{type:`module`});e.onmessage=t=>{let n=this.running.get(t.data.id);this.running.delete(t.data.id),this.idle.push(e),n?.resolve(t.data),this.pump()},this.workers.push(e),this.idle.push(e)}}get pending(){return this.queue.length+this.running.size}request(e,t,n,r,i,a){return new Promise(o=>{this.queue.push({req:{id:this.nextId++,url:e,kind:t,spacing:r,apron:i,url2:a},priority:n,resolve:o}),this.pump()})}pump(){for(;this.idle.length&&this.queue.length;){let e=0,t=1/0;for(let n=0;n<this.queue.length;n++){let r=this.queue[n].priority();r<t&&(t=r,e=n)}let n=this.queue.splice(e,1)[0],r=this.idle.pop();this.running.set(n.req.id,n),r.postMessage(n.req)}}dispose(){for(let e of this.workers)e.terminate();this.workers=[],this.idle=[]}},V=oe.e0-k.e,H=k.n-(oe.n0+oe.size),U=oe.size,ve=8;function ye(e,t,n){return e*16777216+n*4096+t}var be=class e{baseUrl;meta;surface;tiles=new Map;workers=new _e;frame=0;maxTiles=220;anisotropy=4;camX=0;camZ=0;minClassLevel;exists=[];classExists=[];lastHit=null;constructor(e,t,n){this.baseUrl=e,this.meta=t,this.surface=n;let r=1/0;for(let e=0;e<=t.maxLevel;e++){let i=new Set;for(let[n,r]of t.tiles[String(e)]??[])i.add(r*4096+n);this.exists.push(i);let a=new Set;for(let[t,r]of n?.classTiles[String(e)]??[])a.add(r*4096+t);this.classExists.push(a),a.size&&e<r&&(r=e)}this.minClassLevel=r}static async load(t){let n=new URL(t,document.baseURI).href,r=await R(`${n}terrain/meta.json`);if(!r.ok)throw Error(`terrain meta: HTTP ${r.status}`);let i=await r.json(),a=await R(`${n}surface/meta.json`).catch(()=>null),o=a&&a.ok?await a.json():null,s=new e(n,i,o);if(await s.start(0,0,0).done,s.tiles.get(ye(0,0,0)).state!==`ready`)throw Error(`root terrain tile failed to load`);return s}get maxLevel(){return this.meta.maxLevel}has(e,t,n){return e<0||e>this.meta.maxLevel?!1:this.exists[e].has(n*4096+t)}get(e,t,n){let r=this.tiles.get(ye(e,t,n));if(!r){if(!this.has(e,t,n))return null;r=this.start(e,t,n)}return r.lastUsed=this.frame,r.state===`ready`?r:null}loading(e,t,n){let r=this.tiles.get(ye(e,t,n));return!!r&&r.state===`loading`}async preloadAt(e,t){let n=[];for(let r=0;r<=this.meta.maxLevel;r++){let i=U/2**r,a=Math.floor((e-V)/i),o=Math.floor((t-H)/i);if(!this.has(r,a,o))continue;let s=this.tiles.get(ye(r,a,o))??this.start(r,a,o);s.lastUsed=this.frame,n.push(s.done)}await Promise.all(n)}start(e,t,n){let r=U/2**e,a={level:e,tx:t,ty:n,x0:V+t*r,z0:H+n*r,size:r,state:`loading`,done:Promise.resolve(),data:null,heightTex:null,slopeTex:null,classData:null,classTex:null,minmax:null,min:-60,max:140,lastUsed:this.frame};this.tiles.set(ye(e,t,n),a);let o=a.x0+r/2,s=a.z0+r/2,c=()=>Math.max(Math.abs(o-this.camX),Math.abs(s-this.camZ))-r*.5+e*30,l=this.classExists[e].has(n*4096+t)?this.workers.request(`${this.baseUrl}surface/c/${e}/${t}_${n}.jrt`,`raw`,c).then(r=>{if(!r.ok||!r.data||r.width!==257||r.height!==257){console.warn(`surface tile failed`,e,t,n,r.error??`unexpected size`);return}a.classData=r.data;let i=new B(a.classData,257,257,x,w);i.internalFormat=`R8UI`,i.minFilter=f,i.magFilter=f,i.generateMipmaps=!1,i.unpackAlignment=1,i.needsUpdate=!0,a.classTex=i}):Promise.resolve(),u=this.workers.request(`${this.baseUrl}terrain/h/${e}/${t}_${n}.jrt`,`height`,c,r/256,this.meta.apron??0).then(r=>{if(!r.ok||!r.data||!r.slopes||!r.minmax||r.width!==257||r.height!==257)return console.warn(`terrain tile failed`,e,t,n,r.error??`unexpected size`),!1;a.data=r.data;let o=new B(a.data,257,257,x,E);o.internalFormat=`R16UI`,o.minFilter=f,o.magFilter=f,o.generateMipmaps=!1,o.unpackAlignment=2,o.needsUpdate=!0,a.heightTex=o;let s=new B(r.slopes,257,257,S,i);s.minFilter=g,s.magFilter=m,s.generateMipmaps=!0,s.anisotropy=this.anisotropy,s.wrapS=z,s.wrapT=z,s.colorSpace=``,s.needsUpdate=!0,a.slopeTex=s,a.minmax=r.minmax;let c=1/0,l=-1/0;for(let e=0;e<r.minmax.length;e+=2)r.minmax[e]<c&&(c=r.minmax[e]),r.minmax[e+1]>l&&(l=r.minmax[e+1]);return a.min=c,a.max=l,!0});return a.done=Promise.all([u,l]).then(([e])=>{a.state=e?`ready`:`error`}),a}async loadOverview(){let e=await this.workers.request(`${this.baseUrl}terrain/overview.jrt`,`half`,()=>-1e9);if(!e.ok||!e.data||!e.width||!e.height)throw Error(`terrain overview: ${e.error??`failed`}`);let t=new B(e.data,e.width,e.height,c,i);return t.minFilter=m,t.magFilter=m,t.wrapS=z,t.wrapT=z,t.generateMipmaps=!1,t.unpackAlignment=2,t.colorSpace=``,t.needsUpdate=!0,t}rangeIn(e,t,n,r,i){let a=e.minmax;if(!a){i.min=e.min,i.max=e.max;return}let o=e.size/ve,s=Math.max(0,Math.min(7,Math.floor((t-e.x0)/o))),c=Math.max(0,Math.min(7,Math.ceil((t+r-e.x0)/o)-1)),l=Math.max(0,Math.min(7,Math.floor((n-e.z0)/o))),u=Math.max(0,Math.min(7,Math.ceil((n+r-e.z0)/o)-1)),d=1/0,f=-1/0;for(let e=l;e<=u;e++)for(let t=s;t<=c;t++){let n=(e*ve+t)*2;a[n]<d&&(d=a[n]),a[n+1]>f&&(f=a[n+1])}i.min=d,i.max=f}tileAt(e,t){if(e<V||t<H||e>V+U||t>H+U)return null;let n=this.lastHit;if(n&&n.state===`ready`&&n.level===this.meta.maxLevel&&e>=n.x0&&t>=n.z0&&e<=n.x0+n.size&&t<=n.z0+n.size)return n;for(let n=this.meta.maxLevel;n>=0;n--){let r=2**n,i=U/r,a=Math.min(r-1,Math.floor((e-V)/i)),o=Math.min(r-1,Math.floor((t-H)/i)),s=this.tiles.get(ye(n,a,o));if(s&&s.state===`ready`)return this.lastHit=s,s}return null}heightAt(e,t){let n=this.tileAt(e,t);if(!n)return null;let r=n.data,i=(e-n.x0)/n.size*256,a=(t-n.z0)/n.size*256,o=Math.min(255,Math.max(0,Math.floor(i))),s=Math.min(255,Math.max(0,Math.floor(a))),c=i-o,l=a-s,u=s*257+o;return((r[u]*(1-c)+r[u+1]*c)*(1-l)+(r[u+257]*(1-c)+r[u+257+1]*c)*l)*this.meta.height.scale+this.meta.height.offset}classAt(e,t){let n=this.tileAt(e,t);if(!n||!n.classData)return 0;let r=Math.min(256,Math.max(0,Math.round((e-n.x0)/n.size*256))),i=Math.min(256,Math.max(0,Math.round((t-n.z0)/n.size*256)));return n.classData[i*257+r]}normalAt(e,t,n){let r=(this.heightAt(e+2,t)??0)-(this.heightAt(e-2,t)??0),i=(this.heightAt(e,t+2)??0)-(this.heightAt(e,t-2)??0);return n.set(-r/4,1,-i/4).normalize()}trim(){if(this.frame++,this.tiles.size<=this.maxTiles)return;let e=[...this.tiles.entries()].filter(([,e])=>e.state!==`loading`&&e.level>0&&this.frame-e.lastUsed>30);e.sort((e,t)=>e[1].lastUsed-t[1].lastUsed);let t=Math.min(e.length,this.tiles.size-this.maxTiles);for(let n=0;n<t;n++){let[t,r]=e[n];r.heightTex?.dispose(),r.slopeTex?.dispose(),r.classTex?.dispose(),this.lastHit===r&&(this.lastHit=null),this.tiles.delete(t)}}};function xe(e){let t=e>>>0;return()=>{t=t+0x6d2b79f5>>>0;let e=t;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}function Se(e,t,n){let r=new Float32Array(t*t);for(let e=0;e<r.length;e++)r[e]=n();let i=new Float32Array(e*e),a=t/e;for(let n=0;n<e;n++){let o=n*a,s=Math.floor(o),c=o-s,l=c*c*c*(c*(c*6-15)+10),u=s%t*t,d=(s+1)%t*t;for(let o=0;o<e;o++){let s=o*a,c=Math.floor(s),f=s-c,p=f*f*f*(f*(f*6-15)+10),m=c%t,h=(c+1)%t,g=r[u+m]+(r[u+h]-r[u+m])*p,_=r[d+m]+(r[d+h]-r[d+m])*p;i[n*e+o]=g+(_-g)*l}}return i}var Ce=null;function we(){if(Ce)return Ce;let e=new Uint8Array(262144),t=(e,t,n)=>{let r=xe(e),i=new Float32Array(65536),a=.5,o=0,s=t;for(let e=0;e<n&&s<=128;e++){let e=Se(256,s,r);for(let t=0;t<i.length;t++)i[t]+=e[t]*a;o+=a,a*=.5,s*=2}let c=1/0,l=-1/0;for(let e=0;e<i.length;e++)i[e]/=o,i[e]<c&&(c=i[e]),i[e]>l&&(l=i[e]);for(let e=0;e<i.length;e++)i[e]=(i[e]-c)/(l-c);return i},r=t(1234,4,5),i=t(9876,4,5),a=t(4242,32,3),o=xe(777);for(let t=0;t<65536;t++)e[t*4]=Math.round(r[t]*255),e[t*4+1]=Math.round(i[t]*255),e[t*4+2]=Math.round(a[t]*255),e[t*4+3]=Math.floor(o()*256);let s=new B(e,256,256,n,w);return s.wrapS=C,s.wrapT=C,s.minFilter=g,s.magFilter=m,s.generateMipmaps=!0,s.colorSpace=``,s.needsUpdate=!0,Ce=s,s}var Te=`
#ifndef DEPTH_PARS
#define DEPTH_PARS
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uReversedDepth;
float viewDistance(float depth) {
  if (uReversedDepth > 0.5) return uCameraFar * uCameraNear / (depth * (uCameraFar - uCameraNear) + uCameraNear);
  float ndc = depth * 2.0 - 1.0;
  return 2.0 * uCameraNear * uCameraFar / (uCameraFar + uCameraNear - ndc * (uCameraFar - uCameraNear));
}
#endif
`,Ee=`
#define N_WAVES 28
uniform vec4 uWave[N_WAVES]; // kx, kz, amplitude, phase now
uniform float uPatch;
uniform float uChop;
varying vec2 vUv;
layout(location = 0) out highp vec4 oDisp;
layout(location = 1) out highp vec4 oGrad;

void main() {
  vec2 x = vUv * uPatch;
  float h = 0.0;
  vec2 D = vec2(0.0);
  vec2 sl = vec2(0.0);
  float dxx = 0.0;
  float dzz = 0.0;
  float dxz = 0.0;
  for (int i = 0; i < N_WAVES; i++) {
    vec4 w = uWave[i];
    float th = dot(w.xy, x) + w.w;
    float c = cos(th);
    float s = sin(th);
    vec2 kn = w.xy * inversesqrt(dot(w.xy, w.xy));
    h += w.z * c;
    D -= kn * (w.z * s);
    sl -= w.xy * (w.z * s);
    dxx -= kn.x * w.x * w.z * c;
    dzz -= kn.y * w.y * w.z * c;
    dxz -= kn.x * w.y * w.z * c;
  }
  float jxx = 1.0 + uChop * dxx;
  float jzz = 1.0 + uChop * dzz;
  float jxz = uChop * dxz;
  float J = jxx * jzz - jxz * jxz;
  oDisp = vec4(uChop * D.x, h, uChop * D.y, J);
  oGrad = vec4(sl / max(vec2(jxx, jzz), vec2(0.35)), J, h);
}
`,De=`
uniform vec4 uCascInvL;  // 1 / patch length
uniform vec4 uCascTexel; // metres per texel
uniform vec4 uCascOffA;  // fract(camera.xz / L) of cascades 0 (xy) and 1 (zw): keeps UVs small and exact
uniform vec4 uCascOffB;  // cascades 2 and 3
uniform vec3 uCamW;      // camera position, world
uniform float uSeaLevel;
`,Oe=`
uniform sampler2D uDisp0;
uniform sampler2D uDisp1;
uniform sampler2D uDisp2;
uniform sampler2D uDisp3;
${De}
uniform vec4 uGrid;        // r0, K, max radius, radial step as a fraction of (r + r0)
uniform float uGridAng;    // angular step (rad)
uniform sampler2D uOverview;
uniform vec4 uOverviewMap; // world x0, z0, uv scale, uv bias
uniform float uShoal;      // water depth over which waves reach their open-sea height
uniform float uCurvature;

varying vec2 vBase; // undisplaced position relative to the camera (xz)
varying vec3 vRel;  // displaced position relative to the camera
varying float vAtt;

float lodFor(float cell, float texel) {
  return log2(max(2.0 * cell / texel, 1.0));
}

void main() {
  float r = min(uGrid.x * (pow(uGrid.y, position.z) - 1.0), uGrid.z);
  vec2 rel = position.xy * r;
  float cell = max(uGrid.w * (r + uGrid.x), r * uGridAng);
  float bed = texture2D(uOverview, (rel + uCamW.xz - uOverviewMap.xy) * uOverviewMap.z + uOverviewMap.w).r;
  float att = smoothstep(0.0, 1.0, (uSeaLevel - bed) / uShoal);
  vec3 d = textureLod(uDisp0, rel * uCascInvL.x + uCascOffA.xy, lodFor(cell, uCascTexel.x)).xyz;
  d += textureLod(uDisp1, rel * uCascInvL.y + uCascOffA.zw, lodFor(cell, uCascTexel.y)).xyz;
  d += textureLod(uDisp2, rel * uCascInvL.z + uCascOffB.xy, lodFor(cell, uCascTexel.z)).xyz;
  d += textureLod(uDisp3, rel * uCascInvL.w + uCascOffB.zw, lodFor(cell, uCascTexel.w)).xyz;
  d *= att;
  vec3 p = vec3(rel.x + d.x, uSeaLevel + d.y - uCamW.y, rel.y + d.z);
  p.y -= dot(p.xz, p.xz) * uCurvature;
  vBase = rel;
  vRel = p;
  vAtt = att;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
}
`,ke=`
uniform sampler2D uGrad0;
uniform sampler2D uGrad1;
uniform sampler2D uGrad2;
uniform sampler2D uGrad3;
${De}
uniform vec4 uCascMss;     // mean square slope carried by each cascade
uniform float uAniso;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform sampler2D uOpaqueColor;
uniform sampler2D uOpaqueDepth;
uniform vec2 uInvResolution;
uniform vec3 uAbsorb;      // diffuse attenuation of the water, 1/m
uniform vec3 uScatter;     // reflectance of optically deep water
uniform float uHs;         // significant wave height (m)
uniform float uFoamJ;      // Jacobian below which crests break
uniform sampler2D uNoise;
uniform vec4 uNoiseOff;
uniform float uTime;
uniform vec2 uWind;
${Te}
${P}

varying vec2 vBase;
varying vec3 vRel;
varying float vAtt;

const float PI = 3.14159265358979;

// mean Fresnel reflectance of a rough sea (Bruneton et al. 2010)
float meanFresnel(float cosV, float sigma) {
  return pow(1.0 - cosV, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
}

void main() {
  float dist = length(vRel);
  vec3 V = -vRel / dist;

  vec4 g0 = texture2D(uGrad0, vBase * uCascInvL.x + uCascOffA.xy);
  vec4 g1 = texture2D(uGrad1, vBase * uCascInvL.y + uCascOffA.zw);
  vec4 g2 = texture2D(uGrad2, vBase * uCascInvL.z + uCascOffB.xy);
  vec4 g3 = texture2D(uGrad3, vBase * uCascInvL.w + uCascOffB.zw);
  vec2 slope = (g0.xy + g1.xy + g2.xy + g3.xy) * vAtt;
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

  // slope variance of the waves the texture filter has averaged away at this distance
  vec2 fx = dFdx(vBase);
  vec2 fy = dFdy(vBase);
  float major = sqrt(max(dot(fx, fx), dot(fy, fy)));
  float minor = sqrt(min(dot(fx, fx), dot(fy, fy)));
  float foot = max(major / uAniso, minor);
  vec4 lost = smoothstep(vec4(1.0), vec4(6.0), log2(max(vec4(foot) / uCascTexel, vec4(1.0))));
  float mssU = dot(uCascMss, lost) * vAtt * vAtt + 0.0004;
  float sigma = sqrt(mssU);

  float ndv = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * meanFresnel(ndv, sigma);

  // sky reflection; unresolved waves tilt the mirror towards the viewer, lifting the reflection off the horizon
  vec3 R = reflect(-V, N);
  float lift = 1.6 * sigma * (1.0 - V.y) * (1.0 - V.y);
  R = normalize(vec3(R.x, max(R.y, 0.0) + lift, R.z));
  vec3 sky = skyViewRadiance(R);

  // glitter path of the Sun (or Moon)
  vec3 H = normalize(V + uKeyDir);
  float ndh = max(dot(N, H), 0.0);
  float vdh = max(dot(V, H), 0.0);
  float a2 = max(2.0 * mssU, 3.0e-4);
  float dn = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dn * dn);
  float Fh = 0.02 + 0.98 * pow(1.0 - vdh, 5.0);
  vec3 glint = min(uKeyColor * (D * Fh * 0.25 / max(ndv, 0.1)), vec3(48.0)) * step(0.0, uKeyDir.y);

  // what lies under the surface
  vec2 suv = gl_FragCoord.xy * uInvResolution;
  float zw = viewDistance(gl_FragCoord.z);
  float zs0 = viewDistance(texture2D(uOpaqueDepth, suv).r);
  float thick0 = max(zs0 - zw, 0.0);
  vec2 ruv = suv + N.xz * (0.045 * min(thick0, 3.0) / max(zw, 1.0)) * vec2(uInvResolution.y / uInvResolution.x, 1.0);
  float zs = viewDistance(texture2D(uOpaqueDepth, ruv).r);
  if (zs < zw) {
    ruv = suv;
    zs = zs0;
  }
  vec3 bed = texture2D(uOpaqueColor, ruv).rgb;
  float ratio = max(zs / zw - 1.0, 0.0);
  float ray = dist * ratio;                 // path through the water along the view ray
  float dv = max(-vRel.y, 0.0) * ratio;     // depth of the sea bed below the surface (camera above water)
  float dv0 = max(-vRel.y, 0.0) * max(zs0 / zw - 1.0, 0.0);
  float sunPath = dv / max(uKeyDir.y, 0.25);
  vec3 T = exp(-uAbsorb * (ray + sunPath));
  vec3 Ed = uKeyColor * max(uKeyDir.y, 0.0) + uAmbientSky * PI;
  vec3 body = bed * T * 0.82 + uScatter * Ed * (1.0 / PI) * (1.0 - T);

  vec3 col = body * (1.0 - F) + sky * F + glint;

  // foam: breaking crests offshore, surf and a lace edge along the shore
  vec2 nu = vBase + uWind * uTime * 0.035;
  float n1 = texture2D(uNoise, nu / 9.3 + uNoiseOff.xy).b;
  float n2 = texture2D(uNoise, nu / 2.1 + uNoiseOff.zw).r;
  float crest = smoothstep(uFoamJ, uFoamJ - 0.3, min(g0.z, g1.z)) * vAtt;
  float surf = 1.0 - smoothstep(0.0, 0.25 + 1.1 * uHs, dv0);
  float lace = 1.0 - smoothstep(0.0, 0.1, dv0);
  float foam = clamp(crest * (0.4 + n1) + surf * smoothstep(0.62 - 0.4 * surf, 0.95 - 0.4 * surf, n1 * 0.6 + n2 * 0.55) + lace * (0.35 + 0.65 * n2), 0.0, 1.0);
  vec3 foamCol = 0.82 * (uKeyColor * (max(uKeyDir.y, 0.0) / PI) + uAmbientSky);
  col = mix(col, foamCol, foam);

  // the water thins out to nothing at its edge
  float edge = smoothstep(0.0, 0.05, dv0);
  col = mix(texture2D(uOpaqueColor, suv).rgb, col, edge);

  col = applyAerial(col, vRel + vec3(0.0, uCamW.y, 0.0), vec3(0.0, uCamW.y, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`,W=9.81;function Ae(e){let t=e>>>0;return()=>{t=t+0x6d2b79f5>>>0;let e=t;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}function je(e){let t=[76.18009172947146,-86.50532032941678,24.01409824083091,-1.231739572450155,.001208650973866179,-5395239384953e-18],n=e,r=e+5.5;r-=(e+.5)*Math.log(r);let i=1.000000000190015;for(let e=0;e<6;e++)i+=t[e]/++n;return-r+Math.log(2.5066282746310007*i/e)}var Me=[397,59,9.7,1.57];function Ne(e){let t=Math.max(.5,Math.hypot(e.windX,e.windZ)),n=Math.atan2(e.windZ,e.windX),r=e.fetch??8e4,i=e.components??28,a=Math.min(e.cascades??4,Me.length),o=22*Math.cbrt(W*W/(t*r)),s=.877*W/t,c=o<=s,l=Math.max(o,s),u=c?.0081:Math.max(.0081,.076*(t*t/(r*W))**.22),d=c?1:3.3,f=e.swellHeight??0,p=e.swellPeriod??9,m=2*Math.PI/p,h=Math.atan2(e.swellZ??0,e.swellX??1),g=(f/4)**2,_=m*.07,v=(e,t)=>{let r=Math.hypot(e,t),i=Math.sqrt(W*r+74e-6*r*r*r),a=(W+3*74e-6*r*r)/(2*i),o=Math.atan2(t,e),s=i<=l?.07:.09,c=Math.exp(-((i-l)**2)/(2*s*s*l*l)),f=u*W*W/i**5*Math.exp(-1.25*(l/i)**4)*d**+c;f*=Math.exp(-((r/600)**2));let p=Math.max(1,i<=l?12*(i/l)**5:12*(i/l)**-2.5),v=Math.exp(je(p+1)-je(p+.5))/(2*Math.sqrt(Math.PI)),y=o-n;y=Math.atan2(Math.sin(y),Math.cos(y));let b=v*(Math.max(Math.cos(y/2),0)**2)**p,x=f*a*b/r;if(g>0){let e=g/(_*Math.sqrt(2*Math.PI))*Math.exp(-((i-m)**2)/(2*_*_)),t=Math.exp(je(61)-je(60.5))/(2*Math.sqrt(Math.PI)),n=o-h;n=Math.atan2(Math.sin(n),Math.cos(n)),x+=e*a*t*(Math.max(Math.cos(n/2),0)**2)**60/r}return x},y=Ae(20261214),b=[],x=0,S=0;for(let e=0;e<a;e++){let t=Me[e],n=2*Math.PI/t,r=e===0?2:4,a=e===0?0:2*Math.PI/(Me[e-1]/30),o=[],s=0,c=0;for(let e=-30;e<=30;e++)for(let t=-30;t<=30;t++){let i=e*n,l=t*n,u=Math.hypot(i,l);if(u<r*n||u>30*n||u<=a)continue;let d=v(i,l)*n*n;d>0&&(o.push({kx:i,kz:l,e:d}),s+=d,c+=d*u*u)}let l=[];if(s>0){let e=y(),t=0,n=0;for(let r of o)for(t+=r.e;n<i&&(n+e)/i*s<=t;){let e=Math.hypot(r.kx,r.kz);l.push({kx:r.kx,kz:r.kz,amp:Math.sqrt(2*s/i),omega:Math.sqrt(W*e+74e-6*e*e*e),phase:y()*2*Math.PI}),n++}}for(;l.length<i;)l.push({kx:n*r,kz:0,amp:0,omega:1,phase:0});let u=0;for(let e of l)u+=.5*e.amp*e.amp*(e.kx*e.kx+e.kz*e.kz);b.push({length:t,minLambda:t/30,maxLambda:t/r,waves:l,variance:s,slopeVariance:u,chop:e===3?.4:.85}),x+=s,S+=u}return{cascades:b,hs:4*Math.sqrt(x),slopeVariance:S,windSpeed:t}}var Pe=new v(-1,1,1,-1,0,1),Fe=new D;Fe.setAttribute(`position`,new M(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3)),Fe.setAttribute(`uv`,new M(new Float32Array([0,0,2,0,0,2]),2));function Ie(t,n){let r=new Float32Array((t+1)*n*3),i=0;for(let e=0;e<=t;e++)for(let a=0;a<n;a++){let o=a/n*Math.PI*2;r[i++]=Math.cos(o),r[i++]=Math.sin(o),r[i++]=e/t}let a=new Uint32Array(t*n*6),o=0;for(let e=0;e<t;e++)for(let t=0;t<n;t++){let r=(t+1)%n,i=e*n+t,s=e*n+r,c=(e+1)*n+t,l=(e+1)*n+r;a[o++]=i,a[o++]=s,a[o++]=c,a[o++]=s,a[o++]=l,a[o++]=c}let s=new D;return s.setAttribute(`position`,new M(r,3)),s.setIndex(new M(a,1)),s.boundingSphere=new u(new e,1/0),s}var Le=class{mesh;sea;levelOverride=null;swell={height:.35,period:9.5,heading:105};fetch=6e4;cascades=[];uniforms;size=256;rings=132;segs=192;windKey=``;constructor(t,n){let r=t.image.width;this.uniforms={uDisp0:{value:null},uDisp1:{value:null},uDisp2:{value:null},uDisp3:{value:null},uGrad0:{value:null},uGrad1:{value:null},uGrad2:{value:null},uGrad3:{value:null},uCascInvL:{value:new j},uCascTexel:{value:new j},uCascOffA:{value:new j},uCascOffB:{value:new j},uCascMss:{value:new j},uAniso:{value:4},uCamW:{value:new e},uGrid:{value:new j},uGridAng:{value:.03},uOverview:{value:t},uOverviewMap:{value:new j(V,H,1/U*((r-1)/r),.5/r)},uShoal:{value:1},uHs:{value:.5},uFoamJ:{value:.3},uAbsorb:{value:new e(.39,.088,.105)},uScatter:{value:new e(.0035,.024,.0235)},uNoise:{value:we()},uNoiseOff:{value:new j},uSeaLevel:F.uSeaLevel,uCurvature:F.uCurvature,uKeyDir:F.uKeyDir,uKeyColor:F.uKeyColor,uAmbientSky:F.uAmbientSky,uOpaqueColor:F.uOpaqueColor,uOpaqueDepth:F.uOpaqueDepth,uInvResolution:F.uInvResolution,uCameraNear:F.uCameraNear,uCameraFar:F.uCameraFar,uReversedDepth:F.uReversedDepth,uTime:F.uTime,uWind:F.uWind,uSkyLUT:F.uSkyLUT,uSkyLutSize:F.uSkyLutSize,uSkyScale:F.uSkyScale,uCameraHeightKm:F.uCameraHeightKm,uFogRayleigh:F.uFogRayleigh,uFogMie:F.uFogMie};let i=new L({vertexShader:Oe,fragmentShader:ke,uniforms:this.uniforms});this.mesh=new l(new D,i),this.mesh.name=`ocean`,this.mesh.frustumCulled=!1,this.mesh.matrixAutoUpdate=!1,this.mesh.layers.set(2),this.setQuality(n)}setQuality(e){let t=e.name===`low`?128:256,n=e.name===`low`?96:e.name===`medium`?132:176,r=e.name===`low`?128:e.name===`medium`?192:256;if(n===this.rings&&r===this.segs&&this.mesh.geometry.index||(this.mesh.geometry.dispose(),this.mesh.geometry=Ie(n,r),this.rings=n,this.segs=r),t!==this.size||this.cascades.length===0){this.size=t;for(let e of this.cascades)e.rt.dispose(),e.mesh.material.dispose();this.cascades=[],this.windKey=``}this.uniforms.uAniso.value=Math.max(1,e.anisotropy);for(let t of this.cascades)t.rt.textures[1].anisotropy=e.anisotropy;this.anisotropy=e.anisotropy}anisotropy=4;rebuild(){let e=F.uWind.value,t=this.swell.heading*Math.PI/180;this.sea=Ne({windX:e.x,windZ:e.y,fetch:this.fetch,swellHeight:this.swell.height,swellPeriod:this.swell.period,swellX:Math.sin(t),swellZ:-Math.cos(t),components:28,cascades:4});let r=this.uniforms,a=this.sea.cascades.map(e=>e.length);r.uCascInvL.value.set(1/a[0],1/a[1],1/a[2],1/a[3]),r.uCascTexel.value.set(a[0]/this.size,a[1]/this.size,a[2]/this.size,a[3]/this.size);let o=this.sea.cascades.map(e=>e.slopeVariance);r.uCascMss.value.set(o[0],o[1],o[2],o[3]),r.uHs.value=this.sea.hs,r.uShoal.value=Math.max(.5,1.4*this.sea.hs);let s=this.sea.windSpeed;r.uFoamJ.value=.12+.5*Math.min(1,Math.max(0,(s-4.5)/10));for(let e=0;e<this.sea.cascades.length;e++){let t=this.sea.cascades[e],a=this.cascades[e];if(!a){let o=new I(this.size,this.size,{count:2,type:i,format:n,minFilter:g,magFilter:m,wrapS:C,wrapT:C,generateMipmaps:!0,depthBuffer:!1,colorSpace:``});o.textures[1].anisotropy=this.anisotropy;let s=[];for(let e=0;e<28;e++)s.push(new j);let c=new L({vertexShader:A,fragmentShader:Ee,glslVersion:b,uniforms:{uWave:{value:s},uPatch:{value:t.length},uChop:{value:t.chop}},depthTest:!1,depthWrite:!1}),u=new l(Fe,c);u.frustumCulled=!1,a={rt:o,mesh:u,waves:s},this.cascades[e]=a,r[`uDisp${e}`].value=o.textures[0],r[`uGrad${e}`].value=o.textures[1]}let o=a.mesh.material.uniforms;o.uPatch.value=t.length,o.uChop.value=t.chop}}update(e){let t=F.uWind.value,n=`${t.x.toFixed(2)},${t.y.toFixed(2)},${this.swell.height},${this.swell.period},${this.swell.heading},${this.fetch},${this.size}`;n!==this.windKey&&(this.windKey=n,this.rebuild()),F.uSeaLevel.value=this.levelOverride??de(e.clock.ms);let r=performance.now()/1e3,i=e.renderer,a=i.getRenderTarget(),o=Math.PI*2;for(let e=0;e<this.cascades.length;e++){let t=this.cascades[e],n=this.sea.cascades[e].waves;for(let e=0;e<28;e++){let i=n[e];t.waves[e].set(i.kx,i.kz,i.amp,((i.phase-i.omega*r)%o+o)%o)}i.setRenderTarget(t.rt),i.render(t.mesh,Pe)}i.setRenderTarget(a);let s=e.camera.position,c=this.uniforms;c.uCamW.value.copy(s);let l=this.sea.cascades.map(e=>e.length),u=(e,t)=>e/t-Math.floor(e/t);c.uCascOffA.value.set(u(s.x,l[0]),u(s.z,l[0]),u(s.x,l[1]),u(s.z,l[1])),c.uCascOffB.value.set(u(s.x,l[2]),u(s.z,l[2]),u(s.x,l[3]),u(s.z,l[3])),c.uNoiseOff.value.set(u(s.x,9.3),u(s.z,9.3),u(s.x,2.1),u(s.z,2.1));let d=Math.max(0,s.y-F.uSeaLevel.value),f=.6*Math.max(1,d/3),p=1+1e5/.6;c.uGrid.value.set(f,p,e.camera.far*.95,Math.log(p)/this.rings),c.uGridAng.value=Math.PI*2/this.segs}},Re={uLampMap:{value:null},uLampNearRect:{value:new j(0,0,1,0)},uLampFarRect:{value:new j(0,0,1,0)},uLampAtlas:{value:new j(.5,.5,1,0)}},ze=`
#ifndef LAMP_PARS
#define LAMP_PARS
uniform sampler2D uLampMap;     // light of the street lamps on level ground (lux): fine cells around the viewer, and beside them coarse cells further out
uniform vec4 uLampNearRect;     // xy: fine map origin - camera (m), z: 1 / map size (m), w: gain (0 while the lamps are off)
uniform vec4 uLampFarRect;      // the same for the coarse map; w: gain of what shop windows spill (alpha of the map)
uniform vec4 uLampAtlas;        // x: width of the fine map, y: width of the coarse one, z: its height (shares of the texture)

// What the lamp map holds at a point (rel: relative to the camera): rgb the street lamps (lux), a the shop windows.
vec4 lampMap(vec3 rel) {
  vec2 uv = (rel.xz - uLampNearRect.xy) * uLampNearRect.z;
  vec2 e = min(uv, 1.0 - uv);
  float near = clamp(min(e.x, e.y) * 12.0, 0.0, 1.0);
  vec4 l = vec4(0.0);
  if (near < 1.0) {
    vec2 uvf = (rel.xz - uLampFarRect.xy) * uLampFarRect.z;
    vec2 ef = min(uvf, 1.0 - uvf);
    uvf = clamp(uvf, 0.004, 0.996);
    l = texture2D(uLampMap, vec2(uLampAtlas.x + uvf.x * uLampAtlas.y, uvf.y * uLampAtlas.z)) * clamp(min(ef.x, ef.y) * 12.0, 0.0, 1.0);
  }
  if (near > 0.0) {
    uv = clamp(uv, 0.002, 0.998);
    l = mix(l, texture2D(uLampMap, vec2(uv.x * uLampAtlas.x, uv.y)), near);
  }
  return l;
}

// Pre-exposed illuminance on level ground from the street lamps and from the shop windows.
vec3 lampLight(vec3 rel) {
  if (uLampNearRect.w <= 0.0) return vec3(0.0);
  vec4 l = lampMap(rel);
  return l.rgb * uLampNearRect.w + vec3(1.0, 0.9, 0.76) * (l.a * uLampFarRect.w);
}

// The same on an upright face at height h above the pavement, read a step out from it (out2:
// the way it faces, level). Lanterns throw nothing upwards and a shop window lights what is
// level with it, so the light dies away up the wall; a little comes back off the street.
vec3 lampLightWall(vec3 rel, vec2 out2, float h) {
  if (uLampNearRect.w <= 0.0) return vec3(0.0);
  vec4 l = lampMap(rel + vec3(out2.x, 0.0, out2.y) * 1.6);
  return l.rgb * (uLampNearRect.w * (0.05 + 0.5 * (1.0 - smoothstep(2.5, 7.5, h))))
       + vec3(1.0, 0.9, 0.76) * (l.a * uLampFarRect.w * (0.03 + 0.3 * (1.0 - smoothstep(1.0, 4.5, h))));
}

#endif
`,Be=`
attribute vec4 aLamp;           // x, z (world m), heading (rad, the way the arm points, clockwise from +z), type
attribute vec2 aLampB;          // the ground at its foot (m above datum); how far out its lantern stands (m)
uniform vec3 uField;            // centre of the map x, z (m); 1 / its half size
uniform float uCell;            // size of its cells (m)
uniform vec4 uTypeA[8];   // lantern height (m); spread along and across the road (in heights); throw towards the road (heights)
uniform vec4 uTypeB[8];   // rgb: colour x luminous flux / (2 pi height^2)  (lux); w: 1 for the light of a shop window (kept apart, in alpha)
varying vec2 vQ;
varying vec2 vP;
varying vec4 vE;
varying vec2 vUvField;          // this spot in the map
varying vec4 vLantern;          // the lantern in the map (xy), the ground under it and its height above that (m)
void main() {
  int t = int(aLamp.w + 0.5);
  vec4 A = uTypeA[t];
  float h = A.x;
  // in a coarse map the pool is spread over a cell or so; the light in it stays the same
  float blur = 0.8 * uCell / h;
  float a = sqrt(A.y * A.y + blur * blur);
  float b = sqrt(A.z * A.z + blur * blur);
  float reach = 2.8 * h * a + uCell;
  vec2 local = position.xy * reach;             // x: along the road, y: towards it
  vQ = vec2(local.x / (a * h), (local.y - A.w * h) / (b * h));
  vP = position.xy;
  vec4 B = uTypeB[t];
  vE = B.w > 0.5 ? vec4(0.0, 0.0, 0.0, B.r / (a * b)) : vec4(B.rgb / (a * b), 0.0);
  float s = sin(aLamp.z);
  float c = cos(aLamp.z);
  vec2 w = aLamp.xy + vec2(c, -s) * local.x + vec2(s, c) * local.y;
  gl_Position = vec4((w - uField.xy) * uField.z, 0.0, 1.0);
  vUvField = gl_Position.xy * 0.5 + 0.5;
  vLantern = vec4((aLamp.xy + vec2(s, c) * aLampB.y - uField.xy) * uField.z * 0.5 + 0.5, aLampB.x, h);
}
`,Ve=`
uniform sampler2D uRoofs;       // the tops of the buildings over the same ground (m above datum; -1000: none)
uniform float uRoofsOn;
uniform float uSpan;            // the map's size on the ground (m)
varying vec2 vQ;
varying vec2 vP;
varying vec4 vE;
varying vec2 vUvField;
varying vec4 vLantern;
void main() {
  // a small lantern over a plane lights it as cos^3 of the angle from straight down
  float f = pow(1.0 + dot(vQ, vQ), -1.5);
  float edge = 1.0 - smoothstep(0.7, 1.0, max(abs(vP.x), abs(vP.y)));
  float lit = 1.0;
  if (uRoofsOn > 0.5) {
    // a building between this spot and the lantern hides it: the way there is walked in a few
    // strides, looking each time whether a roof stands higher than the line of sight
    vec2 d = vLantern.xy - vUvField;
    float far = length(d) * uSpan;   // metres to the lantern
    const int N = 8;
    for (int i = 0; i < N; i++) {
      float k = (float(i) + 0.5) / float(N);
      // (not within a stride of the wall the lantern may hang on, nor of the one this spot may lie against)
      if (k * far < 1.6 || (1.0 - k) * far < 1.2) continue;
      float roof = texture2D(uRoofs, vUvField + d * k).r;
      float sight = vLantern.z + 0.2 + k * (vLantern.w - 0.2);
      lit = min(lit, 1.0 - smoothstep(0.3, 1.5, roof - sight));
    }
  }
  gl_FragColor = vE * (f * edge * lit);
}
`,He=`
attribute float aPart;          // 0 column, 1 lantern body, 2 the part that glows
attribute vec4 aInst;           // x, y, z of the foot (m; x and z from the origin of the set), heading
uniform vec3 uOriginRel;
uniform float uCurvature;
varying vec3 vRel;
varying vec3 vNormal;
varying float vPart;
varying float vHeight;
varying float vUp;
void main() {
  float s = sin(aInst.w);
  float c = cos(aInst.w);
  vec3 p = vec3(position.x * c + position.z * s, position.y, -position.x * s + position.z * c);
  vNormal = vec3(normal.x * c + normal.z * s, normal.y, -normal.x * s + normal.z * c);
  vec3 rel = uOriginRel + aInst.xyz + p;
  vHeight = aInst.y + position.y;
  vUp = position.y;
  vPart = aPart;
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  vRel = rel;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
}
`,Ue=e=>`
const float PI = 3.14159265358979;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform float uCamY;
uniform vec3 uSteel;            // the colour of the column
uniform vec4 uGlow;             // rgb: pre-exposed radiance of the lit lantern, w: 1 while the lamps are lit
uniform vec2 uRange;
varying vec3 vRel;
varying vec3 vNormal;
varying float vPart;
varying float vHeight;
varying float vUp;
${P}
${e}
float hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  float dist = length(vRel);
  float fade = 1.0 - clamp((dist - uRange.x) * uRange.y, 0.0, 1.0);
  if (fade < 1.0 && hash2(gl_FragCoord.xy) >= fade) discard;
  vec3 N = normalize(vNormal);
  vec3 V = -vRel / dist;
  float sun = sunVisibility(vRel, vHeight);
  vec3 albedo = vPart < 0.5 ? uSteel : vPart < 1.5 ? vec3(0.045, 0.047, 0.05) : vec3(0.55, 0.56, 0.54);
  float ndl = max(dot(N, uKeyDir), 0.0);
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5);
  // its own lantern lights the top of the column; its neighbours the rest
  vec3 lamp = lampLight(vRel) * (0.3 / PI);
  vec3 col = albedo * (uKeyColor * (ndl * sun / PI) + amb + lamp);
  // dull metal
  vec3 H = normalize(V + uKeyDir);
  col += uKeyColor * (pow(max(dot(N, H), 0.0), 24.0) * 0.06 * ndl * sun) * (vPart < 0.5 ? 1.0 : 0.4);
  if (vPart > 1.5) col = mix(col, uGlow.rgb, uGlow.w);
  col = applyAerial(col, vRel + vec3(0.0, uCamY, 0.0), vec3(0.0, uCamY, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`,We=`
attribute float aType;          // (position: the lantern, world m)
uniform vec3 uOriginRel;
uniform float uCurvature;
uniform float uCamY;
uniform float uPixel;           // pixels per radian
uniform float uGain;            // exposure per cd/m2 while the lamps are lit, else 0
uniform vec4 uTypeC[8];   // rgb: colour, w: luminous intensity towards the horizon (cd)
varying vec3 vColour;
${P}
void main() {
  vec3 rel = uOriginRel + position;
  float d = length(rel);
  if (uGain <= 0.0 || d < 45.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 1.0;
    return;
  }
  vec4 C = uTypeC[int(aType + 0.5)];
  // seen from below a lantern is far brighter than from level with it; from above only its spill shows
  float mu = rel.y / d;
  float I = C.w * mix(0.12, 1.0, smoothstep(-0.03, 0.02, mu)) * (1.0 + 16.0 * max(mu, 0.0));
  float size = clamp(uPixel * 0.55 / d, 1.6, 9.0);
  float omega = 0.785 * (size / uPixel) * (size / uPixel);
  vec3 T = aerialTransmittance(vec3(0.0, uCamY, 0.0), rel, d);
  vColour = C.rgb * T * (I / (d * d * omega) * uGain * smoothstep(45.0, 110.0, d));
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
  gl_PointSize = size;
}
`,Ge=`
varying vec3 vColour;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  // a soft disc: twice the mean at its centre, nothing at its rim
  float a = (1.0 - r2) * 2.0;
  gl_FragColor = vec4(min(vColour * a, vec3(48.0)), 1.0);
}
`,Ke=`
uniform sampler2D tPrev;
uniform sampler2D tFar;
uniform vec2 uStep;       // uv offset to the sample up-sun
uniform float uDrop;      // height the ray gains over that offset (m)
uniform vec4 uFarMap;     // near uv -> far uv: xy offset, z scale; w: 1 when the far map may be used
uniform float uBase;
varying vec2 vUv;
void main() {
  vec4 a = texture2D(tPrev, vUv);
  vec2 uv = vUv + uStep;
  vec2 b = vec2(-1.0e4, 0.0);
  if (uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0) {
    b = texture2D(tPrev, uv).rg;
  } else if (uFarMap.w > 0.5) {
    vec2 f = texture2D(tFar, uv * uFarMap.z + uFarMap.xy).rg;
    b = vec2(f.r - uBase, f.g);
  }
  b.x -= uDrop;
  gl_FragColor = b.x > a.x ? vec4(b, a.ba) : a;
}
`,qe=`
uniform sampler2D tHeight;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tHeight, vUv).r, 0.0, 0.0, 0.0);
}
`,Je=`
void main() {
  gl_FragColor = vec4(-1000.0, 0.0, 0.0, 0.0);
}
`,Ye=`
uniform vec3 uTileRect;   // x0, z0, size (m)
uniform vec3 uOcc;        // map centre x, z (m), 1 / half size
varying vec2 vT;
void main() {
  vT = position.xy;
  vec2 w = uTileRect.xy + position.xy * uTileRect.z;
  gl_Position = vec4((w - uOcc.xy) * uOcc.z, 0.0, 1.0);
}
`,Xe=`
uniform highp usampler2D uHeightTex;
uniform vec2 uHScale;
uniform float uOccBase;
varying vec2 vT;
void main() {
  vec2 f = clamp(vT, 0.0, 1.0) * ${256 .toFixed(1)};
  ivec2 i0 = ivec2(min(floor(f), ${255 .toFixed(1)}));
  vec2 a = f - vec2(i0);
  float h00 = float(texelFetch(uHeightTex, i0, 0).r);
  float h10 = float(texelFetch(uHeightTex, i0 + ivec2(1, 0), 0).r);
  float h01 = float(texelFetch(uHeightTex, i0 + ivec2(0, 1), 0).r);
  float h11 = float(texelFetch(uHeightTex, i0 + ivec2(1, 1), 0).r);
  float h = mix(mix(h00, h10, a.x), mix(h01, h11, a.x), a.y) * uHScale.x + uHScale.y - uOccBase;
  gl_FragColor = vec4(h, 0.0, h, 0.0);
}
`,Ze=new D;Ze.setAttribute(`position`,new M(new Float32Array([0,0,0,1,0,0,0,1,0,1,1,0]),3)),Ze.setIndex([0,1,2,2,1,3]);var Qe=new D;Qe.setAttribute(`position`,new M(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3)),Qe.setAttribute(`uv`,new M(new Float32Array([0,0,2,0,0,2]),2));function $e(){let e=new B(new Float32Array([-1e4,0,-1e4,0]),1,1,n,r);return e.needsUpdate=!0,e}var et=8,tt=512;function nt(e=256){let t=e*e,n=new Float32Array(t),r=20261214,i=()=>{r=r+0x6d2b79f5>>>0;let e=r;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296},a=(t,r)=>{let a=new Float32Array(t*t);for(let e=0;e<a.length;e++)a[e]=i();for(let i=0;i<e;i++){let o=i/e*t,s=Math.floor(o),c=o-s,l=c*c*(3-2*c),u=s%t*t,d=(s+1)%t*t;for(let o=0;o<e;o++){let s=o/e*t,c=Math.floor(s),f=s-c,p=f*f*(3-2*f),m=c%t,h=(c+1)%t,g=a[u+m]+(a[u+h]-a[u+m])*p,_=a[d+m]+(a[d+h]-a[d+m])*p;n[i*e+o]+=(g+(_-g)*l)*r}}};a(6,.42),a(17,.36),a(53,.22);let o=new Uint32Array(t);for(let e=0;e<t;e++)o[e]=e;o.sort((e,t)=>n[e]-n[t]);let s=new Uint8Array(t);for(let e=0;e<t;e++)s[o[e]]=Math.round(e/(t-1)*255);let l=new B(s,e,e,c,w);return l.wrapS=C,l.wrapT=C,l.minFilter=g,l.magFilter=m,l.generateMipmaps=!0,l.colorSpace=``,l.needsUpdate=!0,l}var rt=class{renderer;data;overview;uniforms={uShadowNear:{value:$e()},uShadowNearRect:{value:new j(0,0,1,0)},uShadowFar:{value:$e()},uShadowFarRect:{value:new j(0,0,1,0)},uShadowSun:{value:new j(0,1,1,0)},uShadowNoise:{value:nt()},uShadowCam:{value:new j(0,0,0,0)},uShadowSolid:{value:$e()},uShadowFine:{value:$e()},uShadowFineRect:{value:new j(0,0,1,0)},uShadowSolidInfo:{value:new j(1,1,1,0)},...Re};occluders=new d;solids=new d;occUniforms={uOcc:{value:new e(0,0,1)},uOccBase:{value:0},uOccSun:{value:new j(0,1,1,0)},uOccReach:{value:100}};span=2048;enabled=!0;size=1024;solidRT;fineRT;fineSize=0;fineCellBase=.25;fineCell=.25;fineLevel=0;fineCentre=new _(1e9,1e9);fillMat;occRT;ping;pong;farA;farB;farSize;farSpan;farOrigin=new _;cam=new v(-1,1,1,-1,0,1);pass;passMat;initMat;terrainScene=new d;patches=[];centre=new _(1e9,1e9);base=0;farDir=new e(0,-1,0);nearDir=new e(0,-1,0);dirty=!0;lastNear=-1e9;signature=-1;version=0;builtVersion=-1;frame=0;clear=new le;constructor(e,t,n,r){this.renderer=e,this.data=t,this.overview=n;let a=n.image.width;this.farSize=a;let o=U/(a-1);this.farSpan=a*o,this.farOrigin.set(V-o/2,H-o/2);let s={format:S,type:i,minFilter:m,magFilter:m,depthBuffer:!1,stencilBuffer:!1,generateMipmaps:!1,colorSpace:``};this.farA=new I(a,a,s),this.farB=new I(a,a,s),this.passMat=new L({vertexShader:A,fragmentShader:Ke,uniforms:{tPrev:{value:null},tFar:{value:null},uStep:{value:new _},uDrop:{value:0},uFarMap:{value:new j},uBase:{value:0}},depthTest:!1,depthWrite:!1,toneMapped:!1}),this.initMat=new L({vertexShader:A,fragmentShader:qe,uniforms:{tHeight:{value:n}},depthTest:!1,depthWrite:!1,toneMapped:!1}),this.fillMat=new L({vertexShader:A,fragmentShader:Je,depthTest:!1,depthWrite:!1,toneMapped:!1}),this.pass=new l(Qe,this.passMat),this.pass.frustumCulled=!1,this.setQuality(r)}setQuality(e){let t=e.name===`low`?512:1024,r=e.name===`low`?3:2;this.span=t*r;let a={format:c,type:i,minFilter:f,magFilter:f,depthBuffer:!1,stencilBuffer:!1,generateMipmaps:!1,colorSpace:``},o=e.name===`low`?512:e.name===`medium`?1024:2048;if(this.fineCellBase=e.name===`low`?.3125:e.name===`medium`?.25:.125,o!==this.fineSize&&(this.fineSize=o,this.fineRT?.dispose(),this.fineRT=new I(o,o,a),this.fineCentre.set(1e9,1e9)),t===this.size&&this.occRT){this.dirty=!0;return}this.size=t,this.occRT?.dispose(),this.ping?.dispose(),this.pong?.dispose(),this.solidRT?.dispose(),this.solidRT=new I(t,t,a);let s={format:n,type:i,minFilter:m,magFilter:m,depthBuffer:!1,stencilBuffer:!1,generateMipmaps:!1,colorSpace:``};this.occRT=new I(t,t,s),this.ping=new I(t,t,s),this.pong=new I(t,t,s),this.dirty=!0}touch(){this.version++}get changes(){return this.version}drawRoofs(e,t,n,r){let i=this.renderer,a=i.getRenderTarget(),o=r/2;this.occUniforms.uOcc.value.set(t,n,1/o),this.occUniforms.uOccBase.value=0;for(let e of this.solids.children){let r=e.userData.rect;e.visible=!e.userData.skirt&&(!r||!(r[0]>t+o||r[1]>n+o||r[2]<t-o||r[3]<n-o))}this.pass.material=this.fillMat,this.draw(e,this.pass),i.render(this.solids,this.cam),i.setRenderTarget(a)}idle(){return!this.dirty&&this.builtVersion===this.version}update(e){this.frame++;let t=F.uKeyDir.value,n=Math.hypot(t.x,t.z),r=F.uKeyColor.value,i=this.enabled&&t.y>.012&&r.x+r.y+r.z>0&&n>1e-4,a=this.uniforms.uShadowSun.value;if(!i){a.w=0,this.dirty=!1,this.builtVersion=this.version;return}let o=e.camera.position,s=performance.now(),c=!1;t.dot(this.farDir)<.999994&&(this.farDir.copy(t),this.computeFar(),c=!0);let l=this.span/16;if((Math.abs(o.x-this.centre.x)>this.span/8||Math.abs(o.z-this.centre.y)>this.span/8)&&(this.centre.set(Math.round(o.x/l)*l,Math.round(o.z/l)*l),this.base=Math.round(this.data.heightAt(o.x,o.z)??0),this.dirty=!0,c=!0),(c||t.dot(this.nearDir)<.999994)&&(this.dirty=!0),this.frame%12==0){let e=0,t=this.span/2;for(let n of this.data.tiles.values())n.state===`ready`&&(n.x0>this.centre.x+t||n.z0>this.centre.y+t||n.x0+n.size<this.centre.x-t||n.z0+n.size<this.centre.y-t||(e+=(n.level+1)*7919+n.tx*31+n.ty));e!==this.signature&&(this.signature=e,this.dirty=!0)}this.builtVersion!==this.version&&(this.dirty=!0);let u=o.y-(this.data.heightAt(o.x,o.z)??0);this.fineLevel<2&&u>[55,165][this.fineLevel]?this.fineLevel++:this.fineLevel>0&&u<[45,135][this.fineLevel-1]&&this.fineLevel--;let d=this.fineCellBase*2**this.fineLevel,f=this.fineSize*d,p=f/16,m=!1;(d!==this.fineCell||Math.abs(o.x-this.fineCentre.x)>f/8||Math.abs(o.z-this.fineCentre.y)>f/8)&&(this.fineCell=d,this.fineCentre.set(Math.round(o.x/p)*p,Math.round(o.z/p)*p),m=!0);let h=!1;this.dirty&&(c||s-this.lastNear>250)&&(this.nearDir.copy(t),this.computeNear(),this.lastNear=s,this.dirty=!1,this.builtVersion=this.version,h=!0),(h||m)&&this.computeFine(),this.uniforms.uShadowFineRect.value.set(this.fineCentre.x-f/2-o.x,this.fineCentre.y-f/2-o.z,1/f,0),this.uniforms.uShadowSolidInfo.value.set(this.size,this.fineSize,d,this.span/this.size),this.uniforms.uShadowNearRect.value.set(this.centre.x-this.span/2-o.x,this.centre.y-this.span/2-o.z,1/this.span,this.base),this.uniforms.uShadowFarRect.value.set(this.farOrigin.x-o.x,this.farOrigin.y-o.z,1/this.farSpan,0),a.set(this.nearDir.x/n,this.nearDir.z/n,Math.max(this.nearDir.y,.012)/n,1);let g=1-Math.max(.3,Math.min(1,this.nearDir.y)),_=o.x-Math.round(o.x/tt)*tt,v=o.z-Math.round(o.z/tt)*tt,y=(_*a.x+v*a.y)*g,b=e=>e-Math.floor(e/et)*et;this.uniforms.uShadowCam.value.set(b(_-a.x*y),b(v-a.y*y),F.uTime.value%3600,g)}draw(e,t){let n=this.renderer;n.setRenderTarget(e),n.render(t,this.cam)}propagate(e,t,n,r,i,a,o){let s=this.passMat.uniforms,c=Math.hypot(r.x,r.z),l=Math.max(r.y,.012)/c,u=r.x/c,d=r.z/c;this.pass.material=this.passMat;let f=e,p=t,m=Math.ceil(Math.log2(o));for(let e=0;e<m;e++){let r=2**e;s.tPrev.value=f.texture,s.uStep.value.set(u*r/i,d*r/i),s.uDrop.value=r*a*l,this.draw(p,this.pass),f=p,p=f===t?n:t}return f}computeFar(){let e=this.renderer,t=e.getRenderTarget(),n=this.farSpan/this.farSize;this.pass.material=this.initMat;let r=this.uniforms.uShadowFar.value===this.farA.texture?this.farB:this.farA,i=r===this.farA?this.farB:this.farA;this.draw(r,this.pass);let a=this.passMat.uniforms;a.uFarMap.value.set(0,0,1,0),a.uBase.value=0;let o=this.propagate(r,i,r,this.farDir,this.farSize,n,512);this.uniforms.uShadowFar.value=o.texture,e.setRenderTarget(t)}computeNear(){let e=this.renderer,t=e.getRenderTarget(),n=this.span/2;this.occUniforms.uOcc.value.set(this.centre.x,this.centre.y,1/n),this.occUniforms.uOccBase.value=this.base;let r=0;for(let e of this.data.tiles.values()){if(e.state!==`ready`||!e.heightTex||e.x0>this.centre.x+n||e.z0>this.centre.y+n||e.x0+e.size<this.centre.x-n||e.z0+e.size<this.centre.y-n)continue;let t=this.patches[r]??(this.patches[r]=this.makePatch());r++,t.u.uHeightTex.value=e.heightTex,t.u.uTileRect.value.set(e.x0,e.z0,e.size),t.mesh.renderOrder=e.level,t.mesh.visible=!0}for(let e=r;e<this.patches.length;e++)this.patches[e].mesh.visible=!1;e.setRenderTarget(this.occRT),e.getClearColor(this.clear);let i=e.getClearAlpha();e.setClearColor(0,0),e.clear(!0,!1,!1),e.render(this.terrainScene,this.cam);for(let e of this.occluders.children){let t=e.userData.rect;e.visible=!t||!(t[0]>this.centre.x+n||t[1]>this.centre.y+n||t[2]<this.centre.x-n||t[3]<this.centre.y-n)}e.render(this.occluders,this.cam),e.setClearColor(this.clear,i);let a=this.passMat.uniforms;a.tFar.value=this.uniforms.uShadowFar.value,a.uFarMap.value.set((this.centre.x-n-this.farOrigin.x)/this.farSpan,(this.centre.y-n-this.farOrigin.y)/this.farSpan,this.span/this.farSpan,1),a.uBase.value=this.base;let o=this.uniforms.uShadowNear.value===this.ping.texture?this.pong:this.ping,s=o===this.ping?this.pong:this.ping,c=this.propagate(this.occRT,o,s,this.nearDir,this.size,this.span/this.size,this.size);this.uniforms.uShadowNear.value=c.texture,this.drawSolids(this.solidRT,this.centre.x,this.centre.y,this.span,-150),this.uniforms.uShadowSolid.value=this.solidRT.texture,e.setRenderTarget(t)}computeFine(){let e=this.renderer,t=e.getRenderTarget();this.drawSolids(this.fineRT,this.fineCentre.x,this.fineCentre.y,this.fineSize*this.fineCell,-70),this.uniforms.uShadowFine.value=this.fineRT.texture,e.setRenderTarget(t)}drawSolids(e,t,n,r,i){let a=r/2,o=this.nearDir,s=Math.max(Math.hypot(o.x,o.z),1e-4),c=Math.max(o.y,.012)/s,l=Math.max(this.base+i,-8)-this.base;this.occUniforms.uOcc.value.set(t,n,1/a),this.occUniforms.uOccBase.value=this.base,this.occUniforms.uOccSun.value.set(o.x/s,o.z/s,c,l),this.occUniforms.uOccReach.value=r*1.5;let u=Math.min(r,150/c);for(let e of this.solids.children){let r=e.userData.rect;e.visible=!r||!(r[0]>t+a+u||r[1]>n+a+u||r[2]<t-a-u||r[3]<n-a-u)}this.pass.material=this.fillMat,this.draw(e,this.pass),this.renderer.render(this.solids,this.cam)}makePatch(){let t={uHeightTex:{value:null},uTileRect:{value:new e},uHScale:{value:new _(this.data.meta.height.scale,this.data.meta.height.offset)},uOcc:this.occUniforms.uOcc,uOccBase:this.occUniforms.uOccBase},n=new L({vertexShader:Ye,fragmentShader:Xe,uniforms:t,depthTest:!1,depthWrite:!1,toneMapped:!1}),r=new l(Ze,n);return r.frustumCulled=!1,this.terrainScene.add(r),{mesh:r,u:t}}},it=`
#ifndef SHADOW_PARS
#define SHADOW_PARS
uniform sampler2D uShadowNear;
uniform vec4 uShadowNearRect;   // xy: map origin - camera (m), z: 1 / map size (m), w: base height (m)
uniform sampler2D uShadowFar;
uniform vec4 uShadowFarRect;    // xy: map origin - camera (m), z: 1 / map size (m)
uniform vec4 uShadowSun;        // xy: horizontal unit vector towards the light, z: tan(its elevation), w: 1 while shadows are cast
uniform sampler2D uShadowNoise; // leaf-scale pattern, one repeat every 8 m
uniform vec4 uShadowCam;        // xy: where the camera is in that pattern (m), z: time (s), w: how far the pattern is squeezed along the light
uniform sampler2D uShadowSolid; // solid things: shadow height over the ground of the near map (-1000 where there is none)
uniform sampler2D uShadowFine;  // the same in fine cells around the viewer
uniform vec4 uShadowFineRect;   // xy: map origin - camera (m), z: 1 / map size (m)
uniform vec4 uShadowSolidInfo;  // x: cells across the coarse map, y: across the fine map, z: size of a fine cell (m), w: size of a coarse cell (m); 0 when unused

// One reading of a map of solid shadows. Each of the four cells around the point either holds a
// shadow or does not: where they do, their heights are blended and compared (exact along the
// line that the edge of a roof throws); where some do not, the four are blended (a soft edge one
// cell wide along the shadow of an upright corner).
float solidTap(sampler2D map, vec2 uv, float cells, float y, float lo, float hi) {
  vec2 p = uv * cells - 0.5;
  vec2 f = fract(p);
  ivec2 i = ivec2(floor(p));
  ivec2 top = ivec2(int(cells) - 1);
  vec4 s = vec4(
    texelFetch(map, clamp(i, ivec2(0), top), 0).r,
    texelFetch(map, clamp(i + ivec2(1, 0), ivec2(0), top), 0).r,
    texelFetch(map, clamp(i + ivec2(0, 1), ivec2(0), top), 0).r,
    texelFetch(map, clamp(i + ivec2(1, 1), ivec2(0), top), 0).r);
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  vec4 has = step(-500.0, s);
  float cov = dot(w, has);
  if (cov < 0.002) return 1.0;
  float h = dot(w * has, s) / cov + uShadowNearRect.w;
  return 1.0 - cov * smoothstep(lo, hi, h - y);
}

// The share of sunlight that gets past buildings and other solid things. slope: rise over run
// of the surface asked about, if it is itself one of them (a roof must not shade itself).
float solidVisibility(vec3 rel, float y, float slope) {
  if (uShadowSun.w < 0.5 || uShadowSolidInfo.w <= 0.0) return 1.0;
  vec2 uvf = (rel.xz - uShadowFineRect.xy) * uShadowFineRect.z;
  vec2 ef = min(uvf, 1.0 - uvf);
  float fine = clamp(min(ef.x, ef.y) * 12.0, 0.0, 1.0);
  float v = 1.0;
  if (fine < 1.0) {
    vec2 uv = (rel.xz - uShadowNearRect.xy) * uShadowNearRect.z;
    vec2 e = min(uv, 1.0 - uv);
    if (min(e.x, e.y) > 0.0) v = solidTap(uShadowSolid, uv, uShadowSolidInfo.x, y + 0.3 + slope * uShadowSolidInfo.w * 1.2, 0.2, 0.9);
  }
  if (fine > 0.0) v = mix(v, solidTap(uShadowFine, uvf, uShadowSolidInfo.y, y + 0.03 + slope * uShadowSolidInfo.z * 1.2, 0.05, 0.22), fine);
  return v;
}

// The same for a point on a wall that faces n: read a little way along the light, clear of
// the eaves of the wall's own roof.
float solidVisibilityWall(vec3 rel, float y, vec3 n) {
  if (uShadowSun.w < 0.5 || uShadowSolidInfo.w <= 0.0) return 1.0;
  float nh = max(dot(n.xz, uShadowSun.xy), 0.04);
  vec3 along = vec3(uShadowSun.x, 0.0, uShadowSun.y);
  vec2 uvf = (rel.xz - uShadowFineRect.xy) * uShadowFineRect.z;
  vec2 ef = min(uvf, 1.0 - uvf);
  float fine = clamp(min(ef.x, ef.y) * 12.0, 0.0, 1.0);
  float v = 1.0;
  if (fine < 1.0) {
    float skip = min((0.4 + 1.3 * uShadowSolidInfo.w) / nh, 16.0);
    vec2 uv = (rel.xz + along.xz * skip - uShadowNearRect.xy) * uShadowNearRect.z;
    vec2 e = min(uv, 1.0 - uv);
    if (min(e.x, e.y) > 0.0) v = solidTap(uShadowSolid, uv, uShadowSolidInfo.x, y + skip * uShadowSun.z + 0.3, 0.2, 0.9);
  }
  if (fine > 0.0) {
    float skip = min((0.4 + 1.3 * uShadowSolidInfo.z) / nh, 8.0);
    vec2 uv = (rel.xz + along.xz * skip - uShadowFineRect.xy) * uShadowFineRect.z;
    v = mix(v, solidTap(uShadowFine, uv, uShadowSolidInfo.y, y + skip * uShadowSun.z + 0.03, 0.05, 0.22), fine);
  }
  return v;
}

// rel: position relative to the camera; y: its height above datum.
// Returns x: the share of direct light that arrives; y: the share the caster lets through (0 = solid).
vec2 shadowSample(vec3 rel, float y) {
  if (uShadowSun.w < 0.5) return vec2(1.0, 0.0);
  vec2 uv = (rel.xz - uShadowNearRect.xy) * uShadowNearRect.z;
  vec2 e = min(uv, 1.0 - uv);
  float near = clamp(min(e.x, e.y) * 16.0, 0.0, 1.0);
  vec2 r = vec2(1.0, 0.0);
  if (near < 1.0) {
    vec2 uvf = (rel.xz - uShadowFarRect.xy) * uShadowFarRect.z;
    vec2 ef = min(uvf, 1.0 - uvf);
    if (min(ef.x, ef.y) > 0.0) {
      vec2 s = texture2D(uShadowFar, uvf).rg;
      r = vec2(1.0 - (1.0 - s.g) * smoothstep(1.5, 6.0, s.r - y), s.g);
    }
  }
  if (near > 0.0) {
    vec2 s = texture2D(uShadowNear, uv).rg;
    float v = 1.0 - (1.0 - s.g) * smoothstep(0.25, 0.9, s.r + uShadowNearRect.w - y);
    r = mix(r, vec2(v, s.g), near);
  }
  return r;
}

float sunVisibility(vec3 rel, float y) {
  return shadowSample(rel, y).x * solidVisibility(rel, y, 0.0);
}

// For a roof or another sloping face of something solid (slope: its rise over its run).
float sunVisibilitySloped(vec3 rel, float y, float slope) {
  return shadowSample(rel, y).x * solidVisibility(rel, y, slope);
}

// For a wall facing n.
float sunVisibilityWall(vec3 rel, float y, vec3 n) {
  return shadowSample(rel, y).x * solidVisibilityWall(rel, y, n);
}

// The shade of foliage is not even but broken into flecks of sun, and its outline is ragged at
// the scale of the boughs.
float dappled(vec3 rel, float y) {
  vec2 s = shadowSample(rel, y);
  if (s.y < 0.02 || s.x > 0.996) return s.x;
  float k = (1.0 - smoothstep(30.0, 90.0, length(rel))) * smoothstep(0.02, 0.08, s.y) * (1.0 - smoothstep(0.35, 0.6, s.y));
  if (k <= 0.0) return s.x;
  // flecks are drawn out away from a low sun
  vec2 q = rel.xz - uShadowSun.xy * (dot(rel.xz, uShadowSun.xy) * uShadowCam.w) + uShadowCam.xy;
  q += 0.035 * sin(uShadowCam.z * vec2(1.3, 1.7) + q.yx * 2.3562);   // (a whole number of waves in one repeat)
  float n1 = texture2D(uShadowNoise, q * 0.125).r;
  float n2 = texture2D(uShadowNoise, vec2(q.y, -q.x) * 0.375 + 0.37).r;
  // the outline: read the shade again a step to one side, a different step everywhere
  vec2 s2 = shadowSample(rel + vec3(n1 - 0.5, 0.0, n2 - 0.5) * (3.0 * k), y);
  float m = min(s.x, s2.x) * 0.35 + s2.x * 0.65;
  // two sizes of gap in the leaves; the sum of two even spreads is a tent, hence the threshold
  float n = 0.5 * (n1 + n2);
  float thr = m < 0.5 ? sqrt(0.5 * m) : 1.0 - sqrt(0.5 * (1.0 - m));
  float fleck = smoothstep(-0.085, 0.085, thr - n);
  return mix(s.x, fleck, 0.72 * k);
}

// For the ground and other fixed surfaces: dappled under trees, sharp beside buildings.
float sunVisibilityDappled(vec3 rel, float y) {
  float v = solidVisibility(rel, y, 0.0);
  return v > 0.004 ? v * dappled(rel, y) : 0.0;
}

// The same, for a point inside something that is itself in the maps (a tree crown): the ray
// towards the sun is picked up skip metres on, clear of the thing's own shadow.
float sunVisibilityFrom(vec3 rel, float y, float skip) {
  return sunVisibility(rel + vec3(uShadowSun.x, 0.0, uShadowSun.y) * skip, y + skip * uShadowSun.z);
}

// How much of the sky a point on the ground sees: less under a canopy.
float skyVisibility(vec3 rel, float y) {
  vec2 uv = (rel.xz - uShadowNearRect.xy) * uShadowNearRect.z;
  vec2 e = min(uv, 1.0 - uv);
  float near = clamp(min(e.x, e.y) * 16.0, 0.0, 1.0);
  if (near <= 0.0) return 1.0;
  vec4 s = texture2D(uShadowNear, uv);
  return 1.0 - near * s.a * 0.42 * smoothstep(1.0, 4.0, s.b + uShadowNearRect.w - y);
}
#endif
`+ze,at=`
uniform highp usampler2D uHeightTex;
uniform highp usampler2D uHeightTexB; // the next coarser level's tile (morph target)
uniform vec2 uNodeRel;   // node origin - camera, xz (m)
uniform float uSpacing;  // metres per grid unit
uniform vec4 uTex;       // xy: height texel of the node origin, z: texels per grid unit, w: skirt depth (m)
uniform vec4 uTexB;      // the same mapping into the coarser tile
uniform vec4 uLod;       // x: morph start distance, y: 1 / morph length
uniform vec3 uCam;       // x: (camera height above ground)^2, y: camera height above datum
uniform vec2 uHScale;    // metres = texel * x + y
uniform float uCurvature;

varying vec3 vRel;       // position relative to the camera, world axes
varying float vHeight;   // true height above datum (before the curvature drop)

float fetchH(vec2 g) {
  ivec2 t = ivec2(uTex.xy + g * uTex.z + 0.5);
  return float(texelFetch(uHeightTex, t, 0).r) * uHScale.x + uHScale.y;
}

float fetchCoarse(vec2 g) {
  ivec2 t = ivec2(uTexB.xy + g * uTexB.z + 0.5);
  return float(texelFetch(uHeightTexB, t, 0).r) * uHScale.x + uHScale.y;
}

void main() {
  vec2 g = position.xy;
  vec2 rel = uNodeRel + g * uSpacing;
  float k = clamp((sqrt(dot(rel, rel) + uCam.x) - uLod.x) * uLod.y, 0.0, 1.0);
  float h = fetchH(g);
  if (k > 0.0) {
    vec2 g1 = floor(g * 0.5) * 2.0;
    h = mix(h, fetchCoarse(g1), k);
    rel = uNodeRel + mix(g, g1, k) * uSpacing;
  }
  vHeight = h;
  h -= position.z * uTex.w + dot(rel, rel) * uCurvature;
  vRel = vec3(rel.x, h - uCam.y, rel.y);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vRel, 1.0);
}
`,ot=`
uniform sampler2D uSlopeA;  // slopes of the tile the geometry uses
uniform sampler2D uSlopeB;  // slopes of the next coarser tile (blended in over the morph range)
uniform vec4 uNrmA;         // xy: tile origin - camera (m), z: texels per metre
uniform vec4 uNrmB;
uniform vec4 uLod;
uniform vec3 uCam;
varying vec3 vRel;
varying float vHeight;

vec3 terrainNormal() {
  float d = sqrt(dot(vRel.xz, vRel.xz) + uCam.x);
  float k = clamp((d - uLod.x) * uLod.y, 0.0, 1.0);
  vec2 sa = texture2D(uSlopeA, ((vRel.xz - uNrmA.xy) * uNrmA.z + 0.5) / 257.0).rg;
  vec2 sb = texture2D(uSlopeB, ((vRel.xz - uNrmB.xy) * uNrmB.z + 0.5) / 257.0).rg;
  vec2 s = mix(sa, sb, k);
  return normalize(vec3(-s.x, 1.0, -s.y));
}
`,st=`
${ot}
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
${P}

void main() {
  vec3 N = terrainNormal();
  vec3 land = mix(vec3(0.06, 0.09, 0.03), vec3(0.25, 0.21, 0.18), smoothstep(0.16, 0.36, 1.0 - N.y));
  vec3 albedo = mix(vec3(0.42, 0.36, 0.26), land, smoothstep(4.9, 5.7, vHeight));
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5);
  vec3 col = albedo * (uKeyColor * (max(dot(N, uKeyDir), 0.0) * 0.3183099) + amb);
  col = applyAerial(col, vRel + vec3(0.0, uCam.y, 0.0), vec3(0.0, uCam.y, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`,ct=`
${ot}
#define NCLASS 32
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform float uSeaLevel;
uniform sampler2D uNoise;
uniform highp usampler2D uClassTex;
uniform vec4 uCls;         // xy: class tile origin - camera (m), z: texels per metre, w: last texel index (-1: no class data here)
uniform sampler2D uTintMap;
uniform vec4 uTintRect;    // xy: map origin - camera (m), zw: 1 / map size (m)
uniform sampler2DArray uMatA;   // albedo, height in alpha
uniform sampler2DArray uMatN;   // normal xy
uniform vec4 uClassA[NCLASS];   // x: material layer, y: 1 / repeat (m), z: share of colour taken from the satellite map, w: response to wetting
uniform vec4 uClassB[NCLASS];   // rgb: 1 / mean albedo of the material, a: roughness
uniform vec4 uClassC[NCLASS];   // rgb: multiplier on the material's own colour, a: 1 for open water
uniform vec2 uUvOff;       // camera xz modulo 640 m (keeps texture coordinates small and exact)
uniform vec4 uFade;        // x: start of the blend to the large repeat (m), y: 1 / its length, z: start of the fade to plain satellite colour, w: 1 / its length
uniform vec4 uWet;         // x: level of the last high water (m)
${P}
${it}

const float PI = 3.14159265358979;

// One material at a world position: colour, height and the tilt of its normal in world xz.
// Near the viewer it repeats at its true size; further out the same scan is laid eight times
// larger and turned by atan(4/3), which hides the repeat (both periods divide 640 m).
void readMaterial(vec4 ca, vec2 p, vec2 dpx, vec2 dpy, float farK, out vec4 col, out vec2 tilt) {
  col = vec4(0.0);
  tilt = vec2(0.0);
  vec4 c1 = vec4(0.0);
  vec2 t1 = vec2(0.0);
  if (farK < 1.0) {
    vec3 uv = vec3(p * ca.y, ca.x);
    c1 = textureGrad(uMatA, uv, dpx * ca.y, dpy * ca.y);
    vec2 n = textureGrad(uMatN, uv, dpx * ca.y, dpy * ca.y).rg * 2.0 - 1.0;
    t1 = vec2(n.x, -n.y);
  }
  vec4 c2 = c1;
  vec2 t2 = t1;
  if (farK > 0.0) {
    float s = ca.y * 0.125;
    const mat2 R = mat2(0.6, 0.8, -0.8, 0.6);
    vec2 gx = (R * dpx) * s;
    vec2 gy = (R * dpy) * s;
    vec3 uv = vec3((R * p) * s, ca.x);
    c2 = textureGrad(uMatA, uv, gx, gy);
    vec2 n = textureGrad(uMatN, uv, gx, gy).rg * 2.0 - 1.0;
    t2 = vec2(0.6 * n.x - 0.8 * n.y, -0.8 * n.x - 0.6 * n.y);
  }
  col = mix(c1, c2, farK);
  tilt = mix(t1, t2, farK);
}

void main() {
  vec3 Ng = terrainNormal();
  vec2 rel = vRel.xz;
  float dist = length(vRel);
  vec3 V = -vRel / dist;
  vec2 p = rel + uUvOff;
  vec2 dpx = dFdx(rel);
  vec2 dpy = dFdy(rel);
  vec4 nz = texture2D(uNoise, p / 20.0);
  vec4 nzFine = texture2D(uNoise, p / 5.0);

  // satellite ground colour
  vec2 tuv = (rel - uTintRect.xy) * uTintRect.zw;
  vec3 tint = texture2D(uTintMap, tuv).rgb;
  float inMap = step(0.0, min(min(tuv.x, tuv.y), min(1.0 - tuv.x, 1.0 - tuv.y)));
  tint = mix(vec3(0.30, 0.27, 0.21), tint, inMap);

  float h = vHeight;
  vec3 albedo = tint;
  vec2 tilt = vec2(0.0);
  float rough = 0.9;
  float shoreK = 1.0 - smoothstep(4.4, 5.4, h);
  float wetResp = 0.75 * shoreK;
  float water = 0.0;

  float detail = 1.0 - clamp((dist - uFade.z) * uFade.w, 0.0, 1.0);
  if (uCls.w >= 0.0 && detail > 0.0) {
    // class of the four cells around the point (the lookup wobbles a little so edges are not ruler-straight)
    vec2 ct = clamp((rel + (nz.rg - 0.5) * 3.0 - uCls.xy) * uCls.z, vec2(0.0), vec2(uCls.w));
    ivec2 i0 = ivec2(ct);
    vec2 f = ct - vec2(i0);
    ivec2 i1 = min(i0 + 1, ivec2(int(uCls.w)));
    ivec4 c = ivec4(
      int(texelFetch(uClassTex, i0, 0).r),
      int(texelFetch(uClassTex, ivec2(i1.x, i0.y), 0).r),
      int(texelFetch(uClassTex, ivec2(i0.x, i1.y), 0).r),
      int(texelFetch(uClassTex, i1, 0).r));
    vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
    int cA = c.x;
    int cB = c.x;
    float wA = 1.0;
    float wB = 0.0;
    if (c.y != c.x || c.z != c.x || c.w != c.x) {
      // total weight of each cell's class, then the two heaviest classes
      vec4 W = w;
      W.x += (c.y == c.x ? w.y : 0.0) + (c.z == c.x ? w.z : 0.0) + (c.w == c.x ? w.w : 0.0);
      W.y += (c.x == c.y ? w.x : 0.0) + (c.z == c.y ? w.z : 0.0) + (c.w == c.y ? w.w : 0.0);
      W.z += (c.x == c.z ? w.x : 0.0) + (c.y == c.z ? w.y : 0.0) + (c.w == c.z ? w.w : 0.0);
      W.w += (c.x == c.w ? w.x : 0.0) + (c.y == c.w ? w.y : 0.0) + (c.z == c.w ? w.z : 0.0);
      wA = W.x;
      if (W.y > wA) { cA = c.y; wA = W.y; }
      if (W.z > wA) { cA = c.z; wA = W.z; }
      if (W.w > wA) { cA = c.w; wA = W.w; }
      cB = cA;
      if (c.x != cA && W.x > wB) { cB = c.x; wB = W.x; }
      if (c.y != cA && W.y > wB) { cB = c.y; wB = W.y; }
      if (c.z != cA && W.z > wB) { cB = c.z; wB = W.z; }
      if (c.w != cA && W.w > wB) { cB = c.w; wB = W.w; }
    }
    cA = min(cA, NCLASS - 1);
    cB = min(cB, NCLASS - 1);

    float farK = clamp((dist - uFade.x) * uFade.y, 0.0, 1.0);
    float sat = 1.0 - detail;   // with distance every class hands over to the satellite colour
    vec4 A = uClassA[cA];
    vec4 mc;
    vec2 mt;
    readMaterial(A, p, dpx, dpy, farK, mc, mt);
    vec3 colA = mc.rgb * mix(uClassC[cA].rgb, clamp(tint * uClassB[cA].rgb, 0.2, 5.0), max(A.z, sat));
    vec3 col = colA;
    vec2 tl = mt;
    float rg = uClassB[cA].a;
    float wr = A.w;
    float wt = uClassC[cA].a;
    if (cB != cA) {
      vec4 B = uClassA[cB];
      vec4 mc2;
      vec2 mt2;
      readMaterial(B, p, dpx, dpy, farK, mc2, mt2);
      vec3 colB = mc2.rgb * mix(uClassC[cB].rgb, clamp(tint * uClassB[cB].rgb, 0.2, 5.0), max(B.z, sat));
      // the higher material wins near the edge: grass tufts over sand, stones through soil
      float e = (wB / (wA + wB) - 0.5) * 2.0;
      float k = clamp(0.5 + (e + (mc2.a - mc.a) * 0.5) * 2.5, 0.0, 1.0);
      col = mix(colA, colB, k);
      tl = mix(mt, mt2, k);
      rg = mix(rg, uClassB[cB].a, k);
      wr = mix(wr, B.w, k);
      wt = mix(wt, uClassC[cB].a, k);
    }
    col *= 0.9 + 0.2 * nzFine.g;
    albedo = mix(tint, col, detail);
    tilt = tl * detail;
    rough = mix(rough, rg, detail);
    wetResp = mix(wetResp, wr, detail);
    water = wt * detail;
  }

  // wetness: everything under the last high-water mark is damp; near the water's edge a film of water lies on it
  float damp = smoothstep(-0.3, 0.2, uWet.x - h + (nz.b - 0.5) * 0.5) * wetResp;
  float level = smoothstep(0.86, 0.985, Ng.y);
  float film = damp * level * (1.0 - smoothstep(0.05, 1.6, h - uSeaLevel + (nzFine.r - 0.5) * 0.3));
  film = max(film, water);
  albedo *= mix(1.0, 0.62, damp);
  albedo = mix(albedo, vec3(0.012, 0.022, 0.02), water);

  vec3 N = normalize(vec3(Ng.x + tilt.x * (1.0 - 0.85 * film), Ng.y, Ng.z + tilt.y * (1.0 - 0.85 * film)));
  float ndl = max(dot(N, uKeyDir), 0.0);
  float ndv = max(dot(N, V), 1e-3);
  float sun = sunVisibilityDappled(vRel, vHeight);
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5) * skyVisibility(vRel, vHeight);
  vec3 col = albedo * (uKeyColor * (ndl * sun / PI) + amb + lampLight(vRel) * (max(N.y, 0.0) / PI));

  // direct highlight (GGX), sharp on wet ground
  float r = mix(max(rough, 0.3), 0.09, film);
  float a2 = r * r * r * r;
  vec3 H = normalize(V + uKeyDir);
  float ndh = max(dot(N, H), 0.0);
  float vdh = max(dot(V, H), 0.0);
  float dn = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dn * dn);
  float kk = (r + 1.0) * (r + 1.0) * 0.125;
  float vis = 1.0 / ((ndl * (1.0 - kk) + kk) * (ndv * (1.0 - kk) + kk) * 4.0);
  float F0 = mix(0.035, 0.02, film);
  float Fh = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
  col += min(uKeyColor * (D * vis * Fh * ndl * sun), vec3(32.0)) * mix(0.35 + 0.65 * damp, 1.0, film);

  // the film mirrors the sky
  if (film > 0.001) {
    vec3 Rf = reflect(-V, N);
    Rf = normalize(vec3(Rf.x, max(Rf.y, 0.02), Rf.z));
    float Fs = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
    col = mix(col, skyViewRadiance(Rf), Fs * film);
  }

  col = applyAerial(col, vRel + vec3(0.0, uCam.y, 0.0), vec3(0.0, uCam.y, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`,lt={none:{mat:`grass_pasture`},pasture:{mat:`grass_pasture`},lawn:{mat:`grass_pasture`},meadow:{mat:`grass_meadow`},crop:{mat:`grass_meadow`},soil:{mat:`soil`},wood:{mat:`forest_floor`},scrub:{mat:`grass_leafy`},heath:{mat:`heath`},dune:{mat:`grass_dry`},marsh:{mat:`grass_meadow`,wet:.3},sand_dry:{mat:`sand_dry`},sand_wet:{mat:`sand_wet`,wet:1},shingle:{mat:`shingle`,wet:.45},rock:{mat:`rock_granite`,wet:.55},cliff:{mat:`rock_cliff`},mud:{mat:`mud`,wet:1},paved:{mat:`asphalt`,own:1,colour:[.105,.103,.1]},concrete:{mat:`concrete`,own:1,colour:[.24,.235,.22],wet:.4},urban:{mat:`concrete`,own:1,colour:[.175,.17,.16]},garden:{mat:`grass_pasture`,own:.75,colour:[.062,.088,.034]},water:{mat:`mud`,own:1,wet:1,water:!0},quarry:{mat:`rock_granite`,own:.3},track:{mat:`dirt`,own:.6,colour:[.19,.16,.12]},seabed_sand:{mat:`sand_flat`,wet:1},seabed_rock:{mat:`rock_coast`,wet:.55},building:{mat:`gravel`,own:1},farmyard:{mat:`gravel`,own:.8}},ut=640,dt=class e{data;library;uniforms;seaClass;tintRect=new j;tintOrigin=new _;uvOff=new _;fade=new j;wet=new j;wetAt=-1/0;constructor(e,t,n,r,i){this.data=e,this.library=t;let a=e.surface,o=[],s=[],c=[];for(let e=0;e<32;e++){let n=lt[a.classes[e]??`none`]??lt.none,r=t.byName.get(n.mat)??t.info[0],i=n.own??0,l=n.colour?n.colour.map((e,t)=>e/Math.max(r.mean[t],.001)):[1,1,1];o.push(new j(r.layer,1/r.size,1-i,n.wet??0)),s.push(new j(1/Math.max(r.mean[0],.001),1/Math.max(r.mean[1],.001),1/Math.max(r.mean[2],.001),r.rough)),c.push(new j(l[0],l[1],l[2],+!!n.water))}let l=Math.max(0,a.classes.indexOf(`seabed_sand`));this.seaClass=new B(new Uint8Array([l]),1,1,x,w),this.seaClass.internalFormat=`R8UI`,this.seaClass.minFilter=f,this.seaClass.magFilter=f,this.seaClass.unpackAlignment=1,this.seaClass.needsUpdate=!0;let u=a.albedo,d=u.width*u.metresPerPixel,p=u.height*u.metresPerPixel;this.tintOrigin.set(u.e0-k.e,k.n-u.n1),this.tintRect.set(0,0,1/d,1/p),this.uniforms={uTintMap:{value:n},uTintRect:{value:this.tintRect},uMatA:{value:t.albedo},uMatN:{value:t.normal},uClassA:{value:o},uClassB:{value:s},uClassC:{value:c},uUvOff:{value:this.uvOff},uFade:{value:this.fade},uWet:{value:this.wet},...i.uniforms},this.setQuality(r)}static materialNames(){return[...new Set(Object.values(lt).map(e=>e.mat))]}static async create(t,n,r,i){let a=n.surface;if(!a)return null;let o=t.quality,s=await ft(`${n.baseUrl}surface/${a.albedo.file}`,o.name===`low`?.5:1,o.anisotropy);return new e(n,r,s,o,i)}setQuality(e){let t=e.name===`low`?160:320*Math.max(1,e.terrainDetail);this.fade.set(9,1/30,t,1/t)}update(e){let t=e.camera.position;this.uvOff.set((t.x%ut+ut)%ut,(t.z%ut+ut)%ut),this.tintRect.x=this.tintOrigin.x-t.x,this.tintRect.y=this.tintOrigin.y-t.z;let n=e.clock.ms;if(Math.abs(n-this.wetAt)>6e4){this.wetAt=n;let e=-1/0;for(let t=0;t<=390;t+=15)e=Math.max(e,de(n-t*6e4));this.wet.x=e}}};async function ft(e,t,n){let r=await R(e);if(!r.ok)throw Error(`ground colour map: HTTP ${r.status}`);let i=await r.blob(),a=await createImageBitmap(i,{premultiplyAlpha:`none`,colorSpaceConversion:`none`});if(t<1){let e=await createImageBitmap(a,{resizeWidth:Math.round(a.width*t),resizeHeight:Math.round(a.height*t),resizeQuality:`high`});a.close(),a=e}let o=new T(a);return o.colorSpace=s,o.flipY=!1,o.wrapS=z,o.wrapT=z,o.minFilter=g,o.magFilter=m,o.generateMipmaps=!0,o.anisotropy=Math.max(4,n),o.needsUpdate=!0,o}var pt=1.85,mt=.9;function ht(t){let n=t+1,r=new Float32Array((n*n+4*n)*3),i=0;for(let e=0;e<=t;e++)for(let n=0;n<=t;n++)r[i++]=n,r[i++]=e,r[i++]=0;let a=[],o=(e,t)=>t*n+e;for(let e=0;e<t;e++)for(let n=0;n<t;n++){let t=o(n,e),r=o(n+1,e),i=o(n,e+1),s=o(n+1,e+1);a.push(t,i,r,r,i,s)}let s=n*n,c=(e,c)=>{for(let n=0;n<=t;n++){let[t,a]=e(n);r[i++]=t,r[i++]=a,r[i++]=1}for(let n=0;n<t;n++){let[t,r]=e(n),[i,l]=e(n+1),u=o(t,r),d=o(i,l),f=s+n,p=s+n+1;c?a.push(u,f,d,d,f,p):a.push(u,d,f,d,p,f)}s+=n};c(e=>[e,0],!1),c(e=>[e,t],!0),c(e=>[0,e],!0),c(e=>[t,e],!1);let l=new D;return l.setAttribute(`position`,new M(r,3)),l.setIndex(new M(new Uint16Array(a),1)),l.boundingSphere=new u(new e,1/0),l.boundingBox=new N(new e(-1/0,-1/0,-1/0),new e(1/0,1/0,1/0)),l}var gt={min:0,max:0},_t=class{data;surface;group=new a;stats={pieces:0,triangles:0,tiles:0,finest:0};n=32;shift=3;maxNodeLevel=8;detail=1;ranges=[];geoFull;geoHalf;poolFull=[];poolHalf=[];store=[];active=[];frustum=new ce;box=new N;pv=new o;waiting=!1;cx=0;cz=0;hagl2=0;shared={uCam:{value:new e},uHScale:{value:new _},uNoise:{value:we()}};constructor(e,t,n){this.data=e,this.surface=t,this.group.name=`terrain`,this.shared.uHScale.value.set(e.meta.height.scale,e.meta.height.offset),this.setQuality(n)}setQuality(e){let t=e.terrainGrid;if(t!==this.n||!this.geoFull){for(let e of[...this.poolFull,...this.poolHalf])this.group.remove(e.mesh),e.mesh.material.dispose();this.poolFull=[],this.poolHalf=[],this.geoFull?.dispose(),this.geoHalf?.dispose(),this.n=t,this.shift=Math.round(Math.log2(256/t)),this.geoFull=ht(t),this.geoHalf=ht(t/2)}this.detail=Math.max(1,e.terrainDetail),this.maxNodeLevel=Math.min(e.terrainMaxLevel,this.data.maxLevel+this.shift),this.ranges=[];for(let e=0;e<=this.maxNodeLevel;e++)this.ranges.push(pt*this.detail*U/2**e);this.surface?.setQuality(e),this.data.anisotropy=e.anisotropy,this.data.maxTiles=e.name===`low`?130:e.name===`medium`?180:240}idle(){return!this.waiting&&this.data.workers.pending===0}update(e){let t=e.camera,n=this.data;t.updateMatrixWorld(),this.cx=t.position.x,this.cz=t.position.z,n.camX=this.cx,n.camZ=this.cz;let r=n.heightAt(this.cx,this.cz)??0,i=Math.max(0,t.position.y-r);this.hagl2=i*i,this.shared.uCam.value.set(this.hagl2,t.position.y,0),this.surface?.update(e),this.pv.multiplyMatrices(t.projectionMatrix,t.matrixWorldInverse);let a=t.reversedDepth===!0;this.frustum.setFromProjectionMatrix(this.pv,se,a),this.active.length=0,this.waiting=!1;let o=n.get(0,0,0);o&&this.select(0,0,0,o,o),this.active.sort((e,t)=>e.d2-t.d2);let s=0,c=0,l=0,u=0;for(let e=0;e<this.active.length;e++){let t=this.active[e],r=t.half?this.poolHalf:this.poolFull,i=t.half?c++:s++,a=r[i]??(r[i]=this.makeMesh(t.half)),o=U/2**t.level/this.n,d=t.tile.size/256,f=a.u;f.uNodeRel.value.set(t.x0-this.cx,t.z0-this.cz),f.uSpacing.value=o,f.uTex.value.set((t.x0-t.tile.x0)/d,(t.z0-t.tile.z0)/d,o/d,Math.min(Math.max(o*2.5,3),150));let p=this.ranges[t.level];t.level>0?f.uLod.value.set(p*mt,1/(p*.08499999999999996),0,0):f.uLod.value.set(1e20,0,0,0);let m=t.coarse.size/256;if(f.uTexB.value.set((t.x0-t.coarse.x0)/m,(t.z0-t.coarse.z0)/m,o/m,0),f.uHeightTex.value=t.tile.heightTex,f.uHeightTexB.value=t.coarse.heightTex,f.uSlopeA.value=t.tile.slopeTex,f.uSlopeB.value=t.coarse.slopeTex,f.uNrmA.value.set(t.tile.x0-this.cx,t.tile.z0-this.cz,256/t.tile.size,0),f.uNrmB.value.set(t.coarse.x0-this.cx,t.coarse.z0-this.cz,256/t.coarse.size,0),this.surface){let e=t.tile.classTex;f.uClassTex.value=e??this.surface.seaClass,e?f.uCls.value.set(t.tile.x0-this.cx,t.tile.z0-this.cz,256/t.tile.size,256):f.uCls.value.set(0,0,0,t.tile.level>=n.minClassLevel?0:-1)}a.mesh.visible=!0,a.mesh.renderOrder=e*.001;let h=t.half?this.n/2:this.n;l+=h*h*2+h*8,t.level>u&&(u=t.level)}for(let e=s;e<this.poolFull.length;e++)this.poolFull[e].mesh.visible=!1;for(let e=c;e<this.poolHalf.length;e++)this.poolHalf[e].mesh.visible=!1;this.stats.pieces=this.active.length,this.stats.triangles=l,this.stats.tiles=n.tiles.size,this.stats.finest=u,n.trim()}makeMesh(e){let t={uHeightTex:{value:null},uHeightTexB:{value:null},uTexB:{value:new j},uSlopeA:{value:null},uSlopeB:{value:null},uNodeRel:{value:new _},uSpacing:{value:1},uTex:{value:new j},uLod:{value:new j},uNrmA:{value:new j},uNrmB:{value:new j},uCam:this.shared.uCam,uHScale:this.shared.uHScale,uNoise:this.shared.uNoise,uKeyDir:F.uKeyDir,uKeyColor:F.uKeyColor,uAmbientSky:F.uAmbientSky,uAmbientGround:F.uAmbientGround,uSeaLevel:F.uSeaLevel,uCurvature:F.uCurvature,uTime:F.uTime,uSkyLUT:F.uSkyLUT,uSkyLutSize:F.uSkyLutSize,uSkyScale:F.uSkyScale,uCameraHeightKm:F.uCameraHeightKm,uFogRayleigh:F.uFogRayleigh,uFogMie:F.uFogMie,uExposure:F.uExposure};this.surface&&(Object.assign(t,this.surface.uniforms),t.uClassTex={value:this.surface.seaClass},t.uCls={value:new j(0,0,0,-1)});let n=new L({vertexShader:at,fragmentShader:this.surface?ct:st,uniforms:t}),r=new l(e?this.geoHalf:this.geoFull,n);return r.frustumCulled=!1,r.matrixAutoUpdate=!1,this.group.add(r),{mesh:r,u:t}}select(e,t,n,r,i){let a=U/2**e,o=V+t*a,s=H+n*a,c=Math.max(o-this.cx,0,this.cx-(o+a)),l=Math.max(s-this.cz,0,this.cz-(s+a)),u=c*c+l*l+this.hagl2,d=this.ranges[e];if(e>0&&u>d*d)return!1;if(!this.visible(r,o,s,a))return!0;if(e<this.maxNodeLevel){let c=this.ranges[e+1];if(u<=c*c){let c=Math.max(0,e+1-this.shift),l=e+1-c,u=t*2>>l,d=n*2>>l,f=this.data.get(c,u,d);if(f){let c=a/2;for(let a=0;a<4;a++){let l=a&1,u=a>>1;if(!this.select(e+1,t*2+l,n*2+u,f,r)){let t=o+l*c,n=s+u*c;this.visible(r,t,n,c)&&this.emit(e,t,n,c,!0,r,i)}}return!0}this.data.loading(c,u,d)&&(this.waiting=!0)}}return this.emit(e,o,s,a,!1,r,i),!0}visible(e,t,n,r){return this.data.rangeIn(e,t,n,r,gt),this.box.min.set(t,gt.min-1,n),this.box.max.set(t+r,gt.max+1,n+r),this.frustum.intersectsBox(this.box)}emit(e,t,n,r,i,a,o){let s=this.active.length,c=this.store[s]??(this.store[s]={x0:0,z0:0,size:0,level:0,half:!1,tile:a,coarse:o,d2:0}),l=Math.max(t-this.cx,0,this.cx-(t+r)),u=Math.max(n-this.cz,0,this.cz-(n+r));c.x0=t,c.z0=n,c.size=r,c.level=e,c.half=i,c.tile=a,c.coarse=o,c.d2=l*l+u*u,a.lastUsed=this.data.frame,o.lastUsed=this.data.frame,this.active.push(c)}},vt=`
const float PI = 3.14159265358979;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform float uCamY;

float hash1(float n) {
  return fract(sin(n) * 43758.5453123);
}
float hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// coverage of a band lo..hi by a pixel px wide at x
float band(float x, float lo, float hi, float px) {
  return clamp((x - lo) / px + 0.5, 0.0, 1.0) * clamp((hi - x) / px + 0.5, 0.0, 1.0);
}
// coverage of a line of half width w at distance d from the pixel; a line thinner than the pixel fades instead of flickering
float line(float d, float w, float px) {
  return clamp((w - abs(d)) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / px);
}
// direct highlight (GGX) for a rough surface
float ggx(vec3 N, vec3 V, vec3 L, float rough, float f0) {
  vec3 H = normalize(V + L);
  float ndl = max(dot(N, L), 0.0);
  float ndv = max(dot(N, V), 1e-3);
  float ndh = max(dot(N, H), 0.0);
  float vdh = max(dot(V, H), 0.0);
  float a2 = rough * rough * rough * rough;
  float dn = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dn * dn);
  float k = (rough + 1.0) * (rough + 1.0) * 0.125;
  float vis = 1.0 / ((ndl * (1.0 - k) + k) * (ndv * (1.0 - k) + k) * 4.0);
  float F = f0 + (1.0 - f0) * pow(1.0 - vdh, 5.0);
  return min(D * vis * F * ndl, 32.0);
}
`,yt=`
attribute vec4 aA;          // x, z (tile-local codes), height code, distance along the road (cm, wrapped)
attribute vec4 aB;          // distance across (cm + 32768), half width (cm), surface, flags
attribute vec4 aN;
uniform vec3 uOriginRel;    // tile origin - camera (y: -camera height)
uniform vec4 uQuant;        // x: metres per code, y: margin (m), z: metres per height code, w: height offset
uniform vec2 uRange;        // x: where the fade out starts (m), y: 1 / its length
uniform float uCurvature;
varying vec3 vRel;
varying float vHeight;
varying vec3 vNormal;
varying vec3 vRoad;         // across, along (m), half width (m)
varying float vFade;
flat varying vec2 vKind;    // surface, flags

void main() {
  vec3 local = vec3(aA.x * uQuant.x - uQuant.y, aA.z * uQuant.z + uQuant.w, aA.y * uQuant.x - uQuant.y);
  vec3 rel = uOriginRel + local;
  vHeight = local.y;
  float dist = length(rel);
  vFade = 1.0 - clamp((dist - uRange.x) * uRange.y, 0.0, 1.0);
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  vRel = rel;
  vNormal = aN.xyz;
  vRoad = vec3((aB.x - 32768.0) * 0.01, aA.w * 0.01, aB.y * 0.01);
  vKind = aB.zw;
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
#ifndef SOLID
  // test the depth of a point nearer the eye: as if the road lay "tol" higher than it does
  float tol = 0.05 + dist * 0.0016;
  float slant = max(abs(rel.y) / max(dist, 1e-3), 0.02);
  float b = min(tol / slant, dist * 0.6);
  vec4 near = projectionMatrix * vec4(mat3(viewMatrix) * (rel * (1.0 - b / max(dist, 1e-3))), 1.0);
  clip.z = near.z / near.w * clip.w;
#endif
  gl_Position = clip;
}
`,bt=`
#define NSURF 12
uniform sampler2DArray uMatA;
uniform sampler2DArray uMatN;
uniform sampler2D uNoise;
uniform vec4 uSurfA[NSURF];   // x: material layer, y: 1 / repeat (m), z: roughness, w: 1 when the pattern runs with the road
uniform vec4 uSurfB[NSURF];   // rgb: colour multiplier (moves the material's mean to the colour wanted)
uniform vec2 uUvOff;          // camera xz modulo 640 m
varying vec3 vRel;
varying float vHeight;
varying vec3 vNormal;
varying vec3 vRoad;
varying float vFade;
flat varying vec2 vKind;
${vt}
${P}
${it}

void main() {
  int kind = int(vKind.x + 0.5);
  int flags = int(vKind.y + 0.5);
  float u = vRoad.x;
  float v = vRoad.y;
  float halfW = vRoad.z;
  float dist = length(vRel);
  vec3 V = -vRel / dist;
  vec2 pw = vRel.xz + uUvOff;
  vec4 sa = uSurfA[kind];
  bool along = sa.w > 0.5;
  vec2 tuv = (along ? vec2(u, v) : pw) * sa.y;
  vec2 gx = dFdx(tuv);
  vec2 gy = dFdy(tuv);
  float pu = fwidth(u) + 1e-4;
  float pv = fwidth(v) + 1e-4;
  vec4 nz = texture2D(uNoise, pw / 37.0);
  vec4 nf = texture2D(uNoise, pw / 4.3);

  vec4 mc = textureGrad(uMatA, vec3(tuv, sa.x), gx, gy);
  vec2 mn = textureGrad(uMatN, vec3(tuv, sa.x), gx, gy).rg * 2.0 - 1.0;
  float farK = along ? 0.0 : clamp((dist - 14.0) / 40.0, 0.0, 1.0);
  if (farK > 0.0) {
    // further off, the same scan laid larger and turned: the repeat of the first does not show
    const mat2 R = mat2(0.6, 0.8, -0.8, 0.6);
    vec4 m2 = textureGrad(uMatA, vec3((R * tuv) * 0.125, sa.x), (R * gx) * 0.125, (R * gy) * 0.125);
    mc = mix(mc, m2, farK);
    mn *= 1.0 - farK;
  }
  vec3 albedo = mc.rgb * uSurfB[kind].rgb;
  float rough = sa.z;

  bool bridge = (flags & 16) != 0;
  bool junction = (flags & 32) != 0;
  bool pavement = (flags & 256) != 0;
  bool carriage = !pavement && kind <= 5;
  bool tarmac = carriage && kind <= 1;
  float au = abs(u);
  float edge = halfW - au;          // metres in from the edge of the ribbon

  float alpha = vFade;
  if (tarmac) {
    // laid in patches, of different ages
    albedo *= 0.84 + 0.3 * nz.r;
    albedo *= 0.93 + 0.14 * nf.g;
    // where the wheels run the stone is polished: a little lighter, a little smoother
    float lane = halfW >= 2.3 ? au - halfW * 0.5 : u;
    float track = 1.0 - smoothstep(0.12, 0.5, abs(abs(lane) - 0.82));
    track *= step(1.7, halfW) * (0.5 + 0.5 * nz.g);
    albedo *= 1.0 + 0.09 * track;
    rough -= 0.1 * track;

    // paint
    if (!junction && pu < 0.6) {
      float wear = 0.55 + 0.45 * smoothstep(0.2, 0.75, nf.b + (mc.a - 0.5) * 0.5);
      float white = 0.0;
      float yellow = 0.0;
      if ((flags & 1) != 0) {
        // centre line: 2 m marks, 4 m gaps
        float ph = mod(v + 1.0, 6.0);
        white = line(u, 0.05, pu) * band(ph, 1.0, 3.0, pv);
      }
      if ((flags & 8) != 0) {
        float ph = mod(v + 1.0, 6.0);
        white = max(white, line(u, 0.05, pu) * band(ph, 1.0, 2.0, pv));
      }
      if ((flags & 2) != 0) white = max(white, line(edge - 0.28, 0.05, pu));
      if ((flags & 4) != 0) yellow = line(edge - 0.24, 0.04, pu);
      float fadeP = 1.0 - smoothstep(0.3, 0.6, pu);
      albedo = mix(albedo, vec3(0.58, 0.58, 0.55) * (0.8 + 0.3 * mc.a), white * wear * fadeP);
      albedo = mix(albedo, vec3(0.56, 0.38, 0.045) * (0.8 + 0.3 * mc.a), yellow * wear * fadeP);
      rough = mix(rough, 0.6, max(white, yellow) * wear * fadeP);
    }
  } else if (kind == 7 || kind == 8) {
    // a painted line across the road
    albedo = mix(mc.rgb * uSurfB[0].rgb, albedo * (0.8 + 0.3 * mc.a), 0.6 + 0.4 * smoothstep(0.2, 0.75, nf.b + (mc.a - 0.5) * 0.5));
    alpha *= band(v, 0.0, 0.2, pv);
  } else if (kind == 6) {
    // kerb stones, about a yard long
    float joint = line(abs(fract(v / 0.9) - 0.5) * 0.9 - 0.45, 0.008, pv);
    albedo *= (0.85 + 0.3 * nf.r) * (1.0 - 0.5 * joint);
  } else {
    albedo *= 0.86 + 0.28 * nz.r;
  }

  if (kind <= 5) {
    // the edges gather dirt, moss and leaves
    float rag = (nf.r - 0.5) * 0.5 + (nz.g - 0.5) * 0.35;
    float grime = 1.0 - smoothstep(0.02, 0.5, edge + rag * 0.4);
    albedo = mix(albedo, albedo * vec3(0.62, 0.6, 0.5), grime * 0.55);
    rough = mix(rough, 0.95, grime * 0.5);
    if (!bridge) {
      bool kerbed = pavement || (u > 0.0 ? (flags & 64) != 0 : (flags & 128) != 0);
      if (kerbed) {
        if (pavement) alpha *= clamp(edge / pu + 0.5, 0.0, 1.0);
      } else {
        // no kerb: the verge creeps over the edge, here more and there less
        float amp = min(0.42, halfW * 0.28);
        float lip = edge - amp * (0.35 + rag * 1.3);
        alpha *= smoothstep(-0.02, 0.1 + pu, lip);
      }
    }
  }
  if (alpha <= 0.003) discard;

  vec3 Ng = normalize(vNormal);
#ifdef SOLID
  if (!gl_FrontFacing) Ng = -Ng;
#endif
  // the relief of the surface, in a frame built from how the texture lies on screen
  vec3 dp1 = dFdx(vRel);
  vec3 dp2 = dFdy(vRel);
  vec3 dp2perp = cross(dp2, Ng);
  vec3 dp1perp = cross(Ng, dp1);
  vec3 T = dp2perp * gx.x + dp1perp * gy.x;
  vec3 B = dp2perp * gx.y + dp1perp * gy.y;
  float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  vec3 N = normalize(Ng + (T * mn.x - B * mn.y) * (inv * 0.9));

  float ndl = max(dot(N, uKeyDir), 0.0);
  float sun = sunVisibilityDappled(vRel, vHeight);
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5) * skyVisibility(vRel, vHeight);
  vec3 col = albedo * (uKeyColor * (ndl * sun / PI) + amb + lampLight(vRel) * ((0.35 + 0.65 * max(N.y, 0.0)) / PI));
  col += uKeyColor * (ggx(N, V, uKeyDir, clamp(rough, 0.3, 1.0), 0.035) * sun * 0.6);
  col = applyAerial(col, vRel + vec3(0.0, uCamY, 0.0), vec3(0.0, uCamY, 0.0));
#ifdef SOLID
  gl_FragColor = vec4(col, 1.0);
#else
  gl_FragColor = vec4(col, alpha);
#endif
}
`,xt=`
attribute vec4 aP;          // x, z (tile-local codes), height code, normal (octahedral, 2 x 8 bit)
attribute vec4 aQ;          // u, v (cm + 32768), material | flags << 8, wall length (0.25 m) | storeys << 8
attribute vec2 aR;          // storey height (5 cm steps from 2 m) | seed << 8, colour (5-6-5, square roots)
uniform vec3 uOriginRel;
uniform vec4 uQuant;
uniform vec2 uRange;
uniform float uCurvature;
uniform float uShowInferred;
varying vec3 vRel;
varying float vHeight;
varying vec3 vNormal;
varying vec2 vUv;
varying float vFade;
flat varying vec2 vMat;     // material, flags
flat varying vec4 vWall;    // length (m), storeys, storey height (m), seed
flat varying vec3 vColour;

void main() {
  float flags = floor(aQ.z / 256.0);
  if (uShowInferred < 0.5 && mod(floor(flags * 0.5), 2.0) > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 local = vec3(aP.x * uQuant.x - uQuant.y, aP.z * uQuant.z + uQuant.w, aP.y * uQuant.x - uQuant.y);
  vec3 rel = uOriginRel + local;
  vHeight = local.y;
  float dist = length(rel);
  vFade = 1.0 - clamp((dist - uRange.x) * uRange.y, 0.0, 1.0);
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  vRel = rel;

  float nb = floor(aP.w / 256.0);
  vec2 e = vec2(aP.w - nb * 256.0, nb) / 255.0 * 2.0 - 1.0;
  vec3 n = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
  float t = max(-n.y, 0.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.z += n.z >= 0.0 ? -t : t;
  vNormal = normalize(n);

  vUv = (aQ.xy - 32768.0) * 0.01;
  vMat = vec2(aQ.z - flags * 256.0, flags);
  float storeys = floor(aQ.w / 256.0);
  float seed = floor(aR.x / 256.0);
  vWall = vec4((aQ.w - storeys * 256.0) * 0.25, storeys, 2.0 + (aR.x - seed * 256.0) * 0.05, seed);
  float r5 = floor(aR.y / 2048.0);
  float g6 = floor((aR.y - r5 * 2048.0) / 32.0);
  float b5 = aR.y - r5 * 2048.0 - g6 * 32.0;
  vec3 c = vec3(r5 / 31.0, g6 / 63.0, b5 / 31.0);
  vColour = c * c;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
}
`,St=`
#define NWALL 12
#define NROOF 8
#define NPAINT 16
uniform sampler2DArray uMatA;
uniform sampler2DArray uMatN;
uniform sampler2D uNoise;
uniform vec4 uWallA[NWALL];   // x: material layer, y: 1 / repeat (m), z: roughness, w: 1 when the wall is painted the building's colour
uniform vec4 uWallB[NWALL];   // rgb: colour multiplier
uniform vec4 uRoofA[NROOF];
uniform vec4 uRoofB[NROOF];
uniform vec3 uPaint[NPAINT];  // the colours houses are painted
uniform vec4 uNight;          // x: share of windows with a light on, y: their radiance, z: share of shop windows lit, w: their radiance
varying vec3 vRel;
varying float vHeight;
varying vec3 vNormal;
varying vec2 vUv;
varying float vFade;
flat varying vec2 vMat;
flat varying vec4 vWall;
flat varying vec3 vColour;
${vt}
${P}
${it}

const vec3 UP = vec3(0.0, 1.0, 0.0);
// street lamps: what they throw on the street in front of this face, and on the face itself (both / pi)
vec3 gStreet = vec3(0.0);
vec3 gLamp = vec3(0.0);

vec3 lit(vec3 albedo, vec3 N, float sun, float ao) {
  float ndl = max(dot(N, uKeyDir), 0.0);
  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5) * ao;
  return albedo * (uKeyColor * (ndl * sun / PI) + amb + gLamp);
}

// What a pane of glass shows of the world in front of it: sky above, and below it the roofs
// and trees across the way and the street.
vec3 mirrored(vec3 R, float seed) {
  vec3 sky = skyViewRadiance(normalize(vec3(R.x, max(R.y, 0.03), R.z)));
  float az = atan(R.x, R.z);
  vec2 nz = textureLod(uNoise, vec2(az * 0.31 + seed * 0.013, 0.37), 0.0).rg;
  // the skyline across the way
  float roofs = 0.06 + 0.42 * nz.r;
  // the fronts over there face back this way: sunlit if the sun is behind the glass
  vec3 n2 = normalize(vec3(-R.x, 0.0, -R.z) + vec3(1.0e-4, 0.0, 0.0));
  vec3 amb = 0.5 * (uAmbientSky + uAmbientGround);
  vec3 across = vec3(0.46, 0.44, 0.4) * (0.55 + 0.6 * nz.g) * (amb + uKeyColor * (max(dot(n2, uKeyDir), 0.0) * 0.55 / PI) + gStreet * 0.45);
  vec3 street = vec3(0.17, 0.165, 0.16) * (uAmbientSky + uKeyColor * (max(uKeyDir.y, 0.0) * 0.6 / PI) + gStreet);
  vec3 low = mix(street, across, smoothstep(-0.07, 0.01, R.y));
  return mix(low, sky, smoothstep(roofs - 0.015, roofs + 0.015, R.y));
}

// Shelves of goods along a wall of a shop. x: along the wall, y: up from the floor (m).
vec3 shelves(vec3 wall, float x, float y, float h) {
  if (y > 2.15 || y < 0.12) return wall;
  vec2 c = floor(vec2(x / 0.17, y / 0.34));
  vec2 f = fract(vec2(x / 0.17, y / 0.34));
  float g = hash2(c + h);
  // (most things on a shelf are no great colour; some are)
  vec3 goods = mix(vec3(0.26, 0.25, 0.23) * (0.4 + g), 0.04 + 0.42 * vec3(fract(g * 7.3), fract(g * 13.7), fract(g * 3.1)), step(0.5, fract(g * 5.9)) * 0.7);
  // each thing stands by itself, some taller than others, the dark of the shelf behind and above it
  float thing = step(abs(f.x - 0.5), 0.3 + 0.17 * fract(g * 3.3)) * step(f.y, 0.5 + 0.42 * fract(g * 11.1)) * step(0.09, f.y);
  vec3 col = mix(vec3(0.045), goods * (0.6 + 0.4 * f.y), thing);
  col = mix(col, vec3(0.36, 0.35, 0.33), step(f.y, 0.09));
  return mix(col, vec3(0.08), step(abs(fract(x / 0.9) - 0.5) * 0.9, 0.02));
}

// What is seen through a pane: the room behind it, as a box that the eye's ray is followed into.
// o: where the ray comes through the glass - across from the middle of the room, up from its
// floor (m); d: the way it goes (x along the wall, y up, z into the room); size: the room's
// width, height and depth; h: a number of the room's own; shop: a shop, with shelves and a
// counter, rather than a room of a house; day: the daylight on the wall outside (/ pi); lamp:
// what the room's own light gives a white wall (radiance; nothing when it is off).
vec3 room(vec2 o, vec3 d, vec3 size, float h, bool shop, vec3 day, vec3 lamp) {
  o = vec2(clamp(o.x, -size.x * 0.5 + 0.02, size.x * 0.5 - 0.02), clamp(o.y, 0.02, size.y - 0.02));
  d.z = max(d.z, 0.02);
  float tz = size.z / d.z;
  float tx = d.x > 0.0 ? (size.x * 0.5 - o.x) / max(d.x, 1e-4) : (-size.x * 0.5 - o.x) / min(d.x, -1e-4);
  float ty = d.y > 0.0 ? (size.y - o.y) / max(d.y, 1e-4) : -o.y / min(d.y, -1e-4);
  float t = min(tz, min(tx, ty));
  vec3 q = vec3(o, 0.0) + d * t;
  vec3 n;
  vec3 alb;
  float glow = 0.0;
  vec3 tint = 0.35 + 0.45 * vec3(fract(h * 7.13), fract(h * 3.31), fract(h * 5.77));
  vec3 wallC = shop ? vec3(0.62, 0.61, 0.58) : mix(vec3(0.66, 0.63, 0.57), tint, 0.3);
  if (t == tz) {
    // the wall at the back
    n = vec3(0.0, 0.0, -1.0);
    alb = wallC;
    if (shop) {
      alb = shelves(alb, q.x + h * 9.0, q.y, h * 3.0);
    } else {
      // a door in it, and a picture
      float dx = (fract(h * 4.7) - 0.5) * (size.x - 1.2);
      float door = step(abs(q.x - dx), 0.4) * step(q.y, 2.0);
      alb = mix(alb, mix(vec3(0.6, 0.6, 0.58), vec3(0.2, 0.12, 0.06), step(0.5, fract(h * 2.9))) * (1.0 - 0.3 * step(abs(abs(q.x - dx) - 0.37), 0.03)), door);
      float px = dx + (dx > 0.0 ? -1.0 : 1.0) * 1.1;
      float pic = step(abs(q.x - px), 0.32) * step(abs(q.y - 1.55), 0.24);
      alb = mix(alb, mix(vec3(0.08, 0.06, 0.04), 0.15 + 0.4 * tint.zxy, step(abs(q.x - px), 0.27) * step(abs(q.y - 1.55), 0.19)), pic);
    }
  } else if (t == tx) {
    n = vec3(d.x > 0.0 ? -1.0 : 1.0, 0.0, 0.0);
    alb = wallC * 0.96;
    if (shop && q.z > 0.6) alb = shelves(alb, q.z + h * 5.0, q.y, h * 7.0 + n.x);
  } else if (d.y > 0.0) {
    n = vec3(0.0, -1.0, 0.0);
    alb = vec3(0.7);
    if (shop) {
      // a ceiling of tiles, with lights let into it
      vec2 g = abs(fract(q.xz / 1.2 + 0.5) - 0.5) * 1.2;
      glow = 1.0 - smoothstep(0.06, 0.1, length(g));
      alb *= 1.0 - 0.25 * step(0.285, max(abs(fract(q.x / 0.6) - 0.5), abs(fract(q.z / 0.6) - 0.5)) * 0.6);
    }
  } else {
    n = vec3(0.0, 1.0, 0.0);
    if (shop) {
      // a floor of large tiles: their joints are what shows how deep the shop is
      alb = mix(vec3(0.3, 0.27, 0.23), vec3(0.2, 0.2, 0.21), step(0.5, fract(h * 9.7)));
      alb *= 1.0 - 0.4 * step(0.288, max(abs(fract(q.x / 0.6) - 0.5), abs(fract(q.z / 0.6) - 0.5)) * 0.6);
    } else {
      // boards, or a carpet
      alb = mix(vec3(0.2, 0.125, 0.07) * (0.85 + 0.15 * step(0.5, fract(q.x / 0.14))), vec3(0.2, 0.2, 0.22), step(0.5, fract(h * 9.7)));
    }
  }
  // things standing in the room between the glass and its walls
  if (shop) {
    // what is on show, just inside the window: a low stand, and on it things of some height
    float td = 0.45 / d.z;
    vec2 s = o + d.xy * td;
    float cell = floor(s.x / 0.9 + h * 3.0);
    float k = hash1(cell * 12.9898 + h * 78.233);
    float ax = abs(fract(s.x / 0.9 + h * 3.0) - 0.5) * 0.9;
    float tall = 0.3 + 1.05 * fract(k * 5.3);
    float w = 0.07 + 0.13 * fract(k * 9.1);
    float m = step(0.5, k) * step(ax, w) * step(s.y, 0.55 + tall) * step(0.55, s.y);
    m = max(m, step(s.y, 0.55) * step(0.08, s.y)) * step(td, t);
    if (m > 0.5) {
      q = vec3(s, 0.45);
      n = vec3(0.0, 0.3, -0.95);
      alb = s.y < 0.55 ? vec3(0.4, 0.39, 0.37) : mix(vec3(0.3), 0.04 + 0.5 * vec3(fract(k * 7.3), fract(k * 13.7), fract(k * 3.1)), 0.45);
      glow = 0.0;
    } else {
      // the counter, towards the back
      float tc = (size.z - 1.3) / d.z;
      vec2 c2 = o + d.xy * tc;
      float side = fract(h * 6.1) < 0.5 ? -1.0 : 1.0;
      if (tc < t && c2.y < 0.95 && (c2.x - side * size.x * 0.12) * side > -size.x * 0.25 && (c2.x - side * size.x * 0.12) * side < size.x * 0.3) {
        q = vec3(c2, size.z - 1.3);
        n = vec3(0.0, 0.0, -1.0);
        alb = mix(vec3(0.17, 0.11, 0.065), vec3(0.5, 0.5, 0.48), step(0.9, c2.y));
        glow = 0.0;
      }
    }
  } else {
    // something low along the back of the room: a sofa, a sideboard, a bed
    float tf = (size.z - 0.9) / d.z;
    vec2 f = o + d.xy * tf;
    float fx = (fract(h * 8.3) - 0.5) * (size.x - 1.8);
    float fh2 = 0.55 + 0.4 * fract(h * 6.7);
    if (tf < t && f.y < fh2 && abs(f.x - fx) < 0.85) {
      q = vec3(f, size.z - 0.9);
      n = vec3(0.0, 0.25, -0.97);
      alb = 0.1 + 0.3 * tint.yzx;
      glow = 0.0;
    }
  }
  // daylight falls in through the window and dies away into the room
  vec3 light = day * ((0.5 * exp(-q.z * 0.55) + 0.04) * (0.6 + 0.4 * max(n.y, -n.z)));
  float bulb = 0.0;
  if (lamp.r + lamp.g + lamp.b > 0.0) {
    if (shop) {
      light += lamp * (0.55 + 0.3 * max(n.y, 0.0) + 0.15 * q.y / size.y);
    } else {
      // one light, hanging from the middle of the ceiling
      vec3 lp = vec3((fract(h * 3.7) - 0.5) * 0.6, size.y - 0.42, size.z * 0.46);
      vec3 r = lp - q;
      float r2 = dot(r, r);
      light += lamp * (2.2 * max(dot(n, r), 0.0) / (sqrt(r2) * max(r2, 0.35)) + 0.16);
      // and the shade itself
      vec3 lo = lp - vec3(o, 0.0);
      float s = clamp(dot(lo, d) / dot(d, d), 0.0, t);
      vec3 e = vec3(o, 0.0) + d * s - lp;
      bulb = 1.0 - smoothstep(0.012, 0.03, dot(e, e) + 0.6 * e.y * e.y);
    }
  }
  vec3 col = alb * light + lamp * (glow * 3.0);
  return mix(col, lamp * 3.5, bulb);
}

float fresnelGlass(vec3 N, vec3 V) {
  // (a pane has two faces)
  return min(1.0, (0.045 + 0.955 * pow(1.0 - max(dot(N, V), 0.0), 5.0)) * 1.7);
}

// A pane of a glasshouse: plants behind it, whitened in places against the sun.
vec3 glasshouse(vec3 N, vec3 V, vec4 nz, float sun, float seed, float bar) {
  vec3 R = reflect(-V, N);
  float F = fresnelGlass(N, V);
  vec3 irr = uKeyColor * (max(dot(N, uKeyDir), 0.0) * sun / PI) + mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5);
  float wash = smoothstep(0.35, 0.75, nz.r + 0.3 * nz.b);
  vec3 inside = irr * mix(vec3(0.05, 0.085, 0.03) * (0.5 + nz.g), vec3(0.42, 0.44, 0.42), wash * 0.65);
  vec3 pane = mix(inside, mirrored(R, seed), F) + uKeyColor * (pow(max(dot(R, uKeyDir), 0.0), 1800.0) * 120.0 * sun * F);
  return mix(pane, lit(vec3(0.5, 0.52, 0.52), N, sun, 1.0), bar);
}

void main() {
  if (vFade < 1.0 && hash2(gl_FragCoord.xy) >= vFade) discard;
  float dist = length(vRel);
  vec3 V = -vRel / dist;
  vec3 Ng = normalize(vNormal);
  bool back = !gl_FrontFacing;
  if (back) Ng = -Ng;
  int mat = int(vMat.x + 0.5);
  int flags = int(vMat.y + 0.5);
  int style = (flags >> 2) & 7;
  bool isRoof = (flags & 1) != 0;
  float seed = vWall.w;
  if (uLampNearRect.w > 0.0) {
    if (isRoof) {
      gLamp = lampLight(vRel) * (0.05 / PI);
    } else {
      vec2 o = Ng.xz / max(length(Ng.xz), 1e-4);
      gStreet = lampLight(vRel + vec3(o.x, 0.0, o.y) * 1.6) / PI;
      gLamp = lampLightWall(vRel, o, vUv.y) / PI;
    }
  }

  vec4 look = isRoof ? uRoofA[mat] : uWallA[mat];
  vec3 lookB = isRoof ? uRoofB[mat].rgb : uWallB[mat].rgb;
  // (the pictures have their top at v = 0: turned over, so that courses and laps lie the right way up)
  vec2 muv = vec2(vUv.x, -vUv.y) * look.y + vec2(fract(seed * 0.137), fract(seed * 0.291));
  vec2 gx = dFdx(muv);
  vec2 gy = dFdy(muv);
  vec4 tex = textureGrad(uMatA, vec3(muv, look.x), gx, gy);
  vec2 tn = textureGrad(uMatN, vec3(muv, look.x), gx, gy).rg * 2.0 - 1.0;
  vec4 nz = texture2D(uNoise, vUv * 0.043 + seed * 0.61);
  vec4 nf = texture2D(uNoise, vUv * 0.31 + seed * 0.27);
  float pu = fwidth(vUv.x) + 1e-4;
  float pv = fwidth(vUv.y) + 1e-4;
  vec3 detail = tex.rgb * lookB;
  bool glassy = style == 4 && (isRoof || vUv.y > 0.32);

  vec3 col;
  if (isRoof) {
    // ----------------------------------------------------------------------------------- roofs
    vec3 albedo = detail * (0.84 + 0.3 * fract(seed * 0.618)) * (0.92 + 0.16 * nz.r);
    float rough = look.z;
    float nk = 0.9;
    if (mat == 4) {
      // a flat roof: felt and chippings, darker where water stands
      albedo *= (0.86 + 0.2 * nf.g) * (1.0 - 0.22 * smoothstep(0.55, 0.8, nz.g));
      nk = 0.4;
    } else if (mat != 5) {
      // lichen, more on some roofs than others
      float lichen = smoothstep(0.62, 0.9, nf.g * 0.7 + nz.b * 0.5) * fract(seed * 0.377);
      albedo = mix(albedo, vec3(0.2, 0.19, 0.1) * (0.6 + 0.8 * tex.a), lichen * 0.45);
    }
    vec3 N = Ng;
    if (back) {
      // seen from below: the boards under the eaves
      albedo = vec3(0.5, 0.5, 0.48);
      rough = 0.9;
    } else {
      vec3 dp1 = dFdx(vRel);
      vec3 dp2 = dFdy(vRel);
      vec3 dp2perp = cross(dp2, Ng);
      vec3 dp1perp = cross(Ng, dp1);
      vec3 T = dp2perp * gx.x + dp1perp * gy.x;
      vec3 B = dp2perp * gx.y + dp1perp * gy.y;
      float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
      N = normalize(Ng + (T * tn.x - B * tn.y) * (inv * nk));
    }
    float sun = back ? 0.0 : sunVisibilitySloped(vRel, vHeight, sqrt(max(1.0 - Ng.y * Ng.y, 0.0)) / max(Ng.y, 0.2));
    if (glassy) {
      float bar = max(line(abs(fract(vUv.x / 0.74) - 0.5) * 0.74 - 0.37, 0.022, pu), line(abs(fract(vUv.y / 1.9) - 0.5) * 1.9 - 0.95, 0.03, pv));
      col = glasshouse(Ng, V, nz, sun, seed, bar);
    } else {
      col = lit(albedo, N, sun, back ? 0.6 : 1.0);
      col += uKeyColor * (ggx(N, V, uKeyDir, clamp(rough, 0.3, 1.0), 0.04) * sun * 0.5);
    }
  } else {
    // ----------------------------------------------------------------------------------- walls
    float v = vUv.y;
    float storeys = vWall.y;
    float fh = vWall.z;
    vec3 T = normalize(cross(UP, Ng));          // along the wall, to the right as seen from outside
    bool painted = look.w > 0.5;

    // A long painted front is a row of houses: each its own colour, its own windows and door.
    float u = vUv.x;
    float L = vWall.x;
    float sp = seed;                             // the number the house goes by
    vec3 paint = vColour;
    float pipe = 0.0;
    if (painted && style <= 1 && mat <= 1 && L > 11.0) {
      float n = max(1.0, floor(L / (5.4 + 2.6 * fract(seed * 0.377)) + 0.5));
      float w = L / n;
      float k = clamp(floor(u / w), 0.0, n - 1.0);
      sp = seed + k * 17.0 + 3.0;
      paint = uPaint[int(hash2(vec2(k * 3.3 + 1.7, seed)) * float(NPAINT - 1) + 0.5)];
      u -= k * w;
      L = w;
      // a rainwater pipe down the join
      pipe = line(u - 0.14, 0.035, pu) * step(0.5, k) * (1.0 - smoothstep(0.05, 0.2, pu));
    }
    float lq = L * 4.0 + sp;

    vec3 wall = painted ? detail * paint * 0.9 : detail * (0.86 + 0.28 * fract(seed * 0.7548)) * mix(vec3(1.0), vec3(0.95, 1.0, 1.05), fract(seed * 0.5698));
    wall *= 0.9 + 0.2 * nz.r;
    // the foot of the wall: splashed by the rain, damp
    wall *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.55, v + (nz.b - 0.5) * 0.3));
    // and streaks where the rain runs off the roof
    wall *= 1.0 - 0.1 * smoothstep(0.55, 0.9, textureLod(uNoise, vec2(vUv.x * 0.9, v * 0.035) + seed * 0.19, 0.0).g);
    vec3 Nw = normalize(Ng + (T * tn.x + UP * tn.y) * 0.8);
    float roughW = look.z;
    float specW = 0.0;

    if (mat == 7) {
      // profiled steel sheet on a low wall of blocks
      float base = 1.0 - smoothstep(0.72, 0.74 + pv, v);
      float rib = cos(u * 31.416);
      Nw = normalize(Ng + T * (rib * 0.3 * (1.0 - base) * (1.0 - smoothstep(0.02, 0.12, pu))));
      wall = mix(wall * (0.95 + 0.05 * rib), vec3(0.27, 0.26, 0.24) * (0.8 + 0.4 * nz.g), base);
      roughW = mix(0.45, 0.9, base);
      specW = 0.5 * (1.0 - base);
    } else if (style == 7) {
      // a bunker: board-marked concrete, streaked by eighty winters
      float streak = textureLod(uNoise, vec2(u * 0.31, v * 0.017) + seed * 0.17, 0.0).r;
      float boards = line(abs(fract(v / 0.32) - 0.5) * 0.32 - 0.16, 0.012, pv);
      wall = detail * vec3(0.85, 0.8, 0.72) * (0.62 + 0.6 * streak) * (0.85 + 0.3 * nz.g) * (1.0 - 0.18 * boards);
      wall = mix(wall, vec3(0.1, 0.12, 0.05), smoothstep(0.62, 0.9, nz.b + 0.3 * streak) * 0.5);
    } else if (painted && style <= 1 && fract(sp * 0.911) < 0.4) {
      // a painted plinth
      float pl = 1.0 - smoothstep(0.42, 0.42 + pv, v);
      wall = mix(wall, detail * mix(vec3(0.1, 0.1, 0.105), paint * 0.45, fract(sp * 0.353)), pl);
    }
    wall = mix(wall, vec3(0.03, 0.03, 0.032), pipe);

    // sunlight on the wall: followed towards the sun from a point clear of the building itself
    float ndlW = dot(Ng, uKeyDir);
    float sunW = ndlW > 0.0 ? sunVisibilityWall(vRel, vHeight, Ng) : 0.0;
    // less of the sky is seen from the foot of a wall than from its top
    float ao = mix(0.72, 1.0, smoothstep(0.0, 3.0, v));

    // --- openings --------------------------------------------------------------------------
    float bay = 3.1;
    float ww = 1.15;
    float wh = 1.3;
    float sill = 0.95;
    float blank = 0.2;
    float doorP = 0.42;
    if (style == 1) { bay = 2.6; ww = 1.0; wh = 1.65; sill = 0.8; blank = 0.07; doorP = 0.75; }
    else if (style == 2) { bay = 3.2; ww = 2.3; wh = 1.5; sill = 0.95; blank = 0.04; doorP = 0.3; }
    else if (style == 5) { bay = 4.4; ww = 1.1; wh = max(storeys * fh - 2.8, 1.4); sill = 1.7; blank = 0.08; doorP = 0.25; }
    bool windowed = style <= 2 || style == 5;
    float sh = style == 5 ? storeys * fh : fh;
    float nst = style == 5 ? 1.0 : storeys;
    bay *= 0.9 + 0.22 * fract(sp * 0.3183);
    ww *= 0.92 + 0.18 * fract(sp * 0.7071);
    float nb = max(1.0, floor(L / bay + 0.5));
    float bw = L / nb;
    float bi = floor(u / bw);
    float bu = u - (bi + 0.5) * bw;
    float si = floor(v / sh);
    float sv = v - si * sh;
    ww = min(ww, bw - 0.8);

    int otype = 0;        // 1 window, 2 door, 3 shop window, 4 a wide door (garage, shed)
    float cx = 0.0;       // across, from the middle of the opening
    float cy = 0.0;       // up, from its foot
    float hw = 0.0;
    float oh = 0.0;
    float depth = 0.1;
    float wHash = hash2(vec2(bi * 7.13 + sp, si * 3.7 + lq));
    // (a shopping street has shops in every house; elsewhere in town, in some)
    bool shop = style == 1 && ((flags & 32) != 0 || hash1(sp * 0.4142) < 0.3) && L > 3.5;
    bool ground = si > -0.5 && si < 0.5;
    if (windowed && L > 1.7 && si > -0.5 && si < nst - 0.5 && hash2(vec2(sp, lq)) > (style == 0 ? 0.16 : 0.05)) {
      float doorBay = floor(hash2(vec2(lq, sp * 1.31)) * nb);
      bool door = ground && L > 2.6 && abs(bi - doorBay) < 0.5 && hash2(vec2(sp * 0.77, lq * 1.9)) < doorP;
      float y0 = sill;
      if (shop && ground) {
        otype = 3;
        hw = bw * 0.5 - 0.22;
        y0 = door ? 0.08 : 0.5;
        oh = sh - y0 - 0.8;
        depth = 0.06;
      } else if (door) {
        otype = 2;
        hw = 0.47;
        y0 = 0.14;
        oh = 2.06;
        depth = 0.13;
      } else if (wHash > blank && ww > 0.55) {
        otype = 1;
        hw = ww * 0.5;
        oh = min(wh, sh - sill - 0.3);
        depth = painted ? 0.09 : 0.17;
        if (style == 0 && ground && wHash > 0.8 && bw > 3.0) hw = min(hw * 1.6, bw * 0.5 - 0.45);
      }
      cx = bu;
      cy = sv - y0;
    } else if (style == 3 && L >= 6.0 && v < fh && hash2(vec2(seed * 1.9, lq)) < 0.45) {
      otype = 4;
      hw = L < 9.0 ? 1.6 : 2.2;
      oh = min(4.2, fh - 0.5);
      cx = u - L * 0.5;
      cy = v - 0.02;
      depth = 0.1;
    } else if (style == 6 && storeys < 1.5 && L > 2.7 && L < 6.6 && v < fh && hash2(vec2(seed * 2.3, lq)) < 0.3) {
      otype = 4;
      hw = min(1.15, L * 0.5 - 0.25);
      oh = 2.0;
      cx = u - L * 0.5;
      cy = v - 0.02;
      depth = 0.08;
    }
    // far away the openings stop being drawn one by one and tint the wall instead
    float lodK = smoothstep(0.35, 0.9, 2.0 * max(pu / bw, pv / sh));
    depth *= 1.0 - smoothstep(70.0, 140.0, dist);

    float mOpen = 0.0;
    if (otype != 0) mOpen = band(cx, -hw, hw, pu) * band(cy, 0.0, oh, pv);

    if (shop && ground) {
      // the fascia over a shop front, with its name
      float fy = sv - (sh - 0.46);
      float fm = band(fy, -0.3, 0.3, pv) * band(u, 0.12, L - 0.12, pu);
      int fc = int(hash1(sp * 0.9173) * 6.0);
      vec3 board = fc == 0 ? vec3(0.02, 0.07, 0.045) : fc == 1 ? vec3(0.015, 0.03, 0.09) : fc == 2 ? vec3(0.13, 0.015, 0.02) : fc == 3 ? vec3(0.02, 0.02, 0.022) : fc == 4 ? vec3(0.55, 0.5, 0.38) : vec3(0.03, 0.11, 0.12);
      vec3 ink = fc == 4 ? vec3(0.04, 0.03, 0.03) : vec3(0.72, 0.62, 0.36);
      float fx = u - L * 0.5;
      float len = min(L * 0.5 - 0.5, 0.7 + 2.0 * hash1(sp * 0.2931));
      float cw = 0.16;
      float cell = floor((fx + len) / cw);
      vec2 sub = floor(vec2(fract((fx + len) / cw) * 4.0, (fy + 0.1) / 0.2 * 5.0));
      float glyph = step(0.3, hash2(vec2(cell, sp))) * step(sub.x, 2.5) * step(0.4, hash2(sub + vec2(cell * 7.1, sp)));
      glyph *= band(fx, -len, len, pu) * band(fy, -0.1, 0.1, pv) * (1.0 - smoothstep(0.02, 0.06, pu));
      wall = mix(wall, mix(board * (0.8 + 0.4 * tex.a), ink, glyph), fm);
      // and the riser under the window
      wall = mix(wall, board * (0.8 + 0.4 * tex.a), band(sv, 0.0, 0.5, pv) * band(abs(bu), 0.0, bw * 0.5 - 0.22, pu) * 0.85);
    } else if (style == 1 && painted && storeys > 1.5) {
      // a moulded band under the eaves of a town house
      float y = v - storeys * fh;
      wall = mix(wall, wall * 1.12, band(y, -0.22, -0.04, pv));
      wall *= 1.0 - 0.3 * band(y, -0.3, -0.22, pv);
    }
    if (otype == 1) {
      float inX = band(cx, -hw - 0.11, hw + 0.11, pu);
      bool stone = !painted && mat <= 5;
      if (stone) {
        // a dressed stone lintel and sill
        float m = inX * max(band(cy, oh, oh + 0.2, pv), band(cy, -0.1, 0.0, pv));
        wall = mix(wall, vec3(0.4, 0.36, 0.32) * (0.75 + 0.5 * tex.a), m * 0.85);
      } else if (fract(sp * 0.4409) < 0.45) {
        // a raised band round the opening, picked out in white
        float m = inX * band(cy, -0.08, oh + 0.11, pv);
        wall = mix(wall, vec3(0.74, 0.74, 0.71) * (0.9 + 0.2 * tex.a), m);
      }
      float ms = band(cx, -hw - 0.07, hw + 0.07, pu) * band(cy, -0.075, 0.0, pv);
      wall = mix(wall, (stone ? vec3(0.42, 0.38, 0.34) : vec3(0.7, 0.7, 0.67)) * (0.85 + 0.3 * tex.a), ms);
      Nw = normalize(mix(Nw, normalize(Ng + UP * 1.2), ms));
      // the sill throws a line of shade, and sheds its dirt down the wall
      wall *= 1.0 - 0.4 * band(cx, -hw - 0.07, hw + 0.07, pu) * band(cy, -0.14, -0.075, pv);
      wall *= 1.0 - 0.1 * band(abs(cx), hw - 0.12, hw + 0.1, pu) * (1.0 - smoothstep(-0.9, -0.1, cy)) * step(cy, -0.075) * nf.r * 2.0;
    }

    col = lit(wall, Nw, sunW, ao);
    if (specW > 0.0) col += uKeyColor * (ggx(Nw, V, uKeyDir, roughW, 0.04) * sunW * specW);

    if (glassy) {
      float bar = max(line(abs(fract(u / 0.74) - 0.5) * 0.74 - 0.37, 0.022, pu), max(line(v - 1.25, 0.025, pv), line(v - 0.34, 0.03, pv)));
      col = glasshouse(Ng, V, nz, sunW, seed, bar);
    } else if (mOpen > 0.0) {
      // what is seen in the opening: the glass stands back from the face of the wall
      vec3 Vt = vec3(dot(V, T), dot(V, UP), max(dot(V, Ng), 0.08));
      vec2 p = vec2(cx, cy) - Vt.xy / Vt.z * depth;
      float pe = max(pu, pv);
      float ex = abs(p.x) - hw;
      float e0 = -p.y;
      float e1 = p.y - oh;
      float mReveal = clamp(max(ex, max(e0, e1)) / pe + 0.5, 0.0, 1.0);
      vec3 nR = ex > max(e0, e1) ? T * -sign(p.x) : (e0 > e1 ? UP : -UP);
      vec3 reveal = lit(wall, nR, sunW, 0.6);
      p = vec2(clamp(p.x, -hw, hw), clamp(p.y, 0.0, oh));

      // the head and the jambs shade the glass
      vec3 Lt = vec3(dot(uKeyDir, T), dot(uKeyDir, UP), ndlW);
      float open = 1.0;
      if (Lt.z > 0.0) {
        vec2 q = p + Lt.xy / max(Lt.z, 0.05) * depth;
        open = 1.0 - clamp(max(abs(q.x) - hw, max(-q.y, q.y - oh)) / (pe * 1.5) + 0.5, 0.0, 1.0);
      }
      float sunG = sunW * open;
      vec3 irr = uKeyColor * (max(ndlW, 0.0) * sunG / PI) + mix(uAmbientGround, uAmbientSky, 0.5) * ao + gLamp;
      // the way the eye looks into the room behind the glass
      vec3 dIn = vec3(-Vt.x, -Vt.y, Vt.z);
      // no two panes lie quite in one plane: each shows a slightly different piece of sky
      vec3 Ngl = normalize(Ng + T * ((fract(wHash * 13.7) - 0.5) * 0.07) + UP * ((fract(wHash * 29.3) - 0.5) * 0.07));
      vec3 R = reflect(-V, Ngl);
      float F = fresnelGlass(Ng, V);
      vec3 mirror = mirrored(R, sp + bi);
      vec3 glint = uKeyColor * (pow(max(dot(R, uKeyDir), 0.0), 2200.0) * 160.0 * sunW * F);
      float edgeD = min(hw - abs(p.x), min(p.y, oh - p.y));
      vec3 content;

      if (otype == 1) {
        bool sash = style == 1 || style == 5 || fract(sp * 0.2718) < 0.45;
        float fb = style == 2 ? 0.045 : 0.06;
        float mFrame = 1.0 - clamp((edgeD - fb) / pe + 0.5, 0.0, 1.0);
        if (pe < 0.08) {
          float bars = 0.0;
          if (style == 2) {
            bars = line(abs(fract(p.x / 1.15) - 0.5) * 1.15 - 0.575, 0.025, pu);
          } else if (sash) {
            bars = line(p.y - oh * 0.5, 0.022, pv);
            if (fract(sp * 0.8414) < 0.55) {
              bars = max(bars, line(p.x, 0.012, pu));
              if (style != 0) bars = max(bars, max(line(p.y - oh * 0.25, 0.012, pv), line(p.y - oh * 0.75, 0.012, pv)));
            }
          } else {
            if (hw > 0.5) bars = line(p.x, 0.028, pu);
            if (fract(sp * 0.5772) < 0.5) bars = max(bars, line(p.y - oh * 0.72, 0.022, pv));
          }
          mFrame = max(mFrame, bars);
        }
        float fk = fract(sp * 0.1234);
        vec3 frame = style == 2 ? (fk < 0.7 ? vec3(0.05, 0.055, 0.06) : vec3(0.45)) : (fk < 0.72 ? vec3(0.72, 0.72, 0.7) : fk < 0.86 ? vec3(0.05, 0.055, 0.06) : vec3(0.15, 0.09, 0.05));

        // what stands behind the glass: a room, with a light on in it or not (no two are lit alike)
        float kindW = hash2(vec2(wHash * 91.7, sp));
        float litK = step(hash2(vec2(wHash * 37.1, sp * 0.33)), uNight.x);
        vec3 lamp = mix(vec3(1.0, 0.66, 0.36), vec3(1.0, 0.8, 0.58), fract(wHash * 3.1)) * (uNight.y * litK * (0.5 + 1.0 * fract(wHash * 17.3)));
        vec3 inside = room(vec2(p.x + bu - cx, p.y + sill), dIn, vec3(bw, sh - 0.32, 3.4 + 1.6 * fract(wHash * 5.1)), wHash + bi * 0.37 + si * 0.61, false, irr, lamp);
        vec3 cloth = mix(vec3(0.3, 0.26, 0.2), vec3(0.2, 0.08, 0.07), step(0.5, fract(wHash * 13.3)));
        if (kindW < 0.32) {
          // net curtains: they take the light of the street by day, of the room by night
          vec3 net = (irr * 0.5 + lamp * 0.3) * vec3(1.0, 1.0, 0.94) * (0.85 + 0.15 * sin(p.x * 55.0 + wHash * 20.0));
          inside = mix(inside, net, 0.82);
        } else if (kindW < 0.55) {
          // curtains drawn back to the sides
          float dr = smoothstep(0.55, 0.62, abs(p.x) / hw + 0.06 * sin(p.y * 9.0));
          inside = mix(inside, (irr + lamp * 0.2) * cloth * (0.7 + 0.3 * sin(p.x * 40.0)), dr);
        } else if (kindW < 0.7) {
          // a blind part of the way down
          float bl = step(oh * (0.35 + 0.5 * fract(wHash * 5.7)), p.y);
          inside = mix(inside, (irr * 0.9 + lamp * 0.28) * vec3(0.46, 0.44, 0.38), bl);
        }
        // after dark most people draw their curtains, and those glow with the light behind them
        if (litK > 0.0 && kindW >= 0.32 && fract(wHash * 7.9) > 0.42) {
          vec3 drawnC = mix(mix(cloth * 2.0, vec3(0.5, 0.42, 0.33), 0.55), vec3(0.62, 0.58, 0.5), step(0.4, fract(wHash * 23.1)));
          inside = lamp * drawnC * (0.34 + 0.07 * sin(p.x * 50.0 + wHash * 9.0)) + irr * drawnC * 0.3;
        }
        vec3 glass = mix(inside, mirror, F) + glint;
        content = mix(glass, lit(frame, Ng, sunG, 0.85), mFrame);
      } else if (otype == 2) {
        // a front door
        float mFrame = 1.0 - clamp((min(hw - abs(p.x), oh - p.y) - 0.055) / pe + 0.5, 0.0, 1.0);
        int di = int(fract(sp * 0.6391) * 7.0);
        vec3 leaf = di == 0 ? vec3(0.02, 0.035, 0.1) : di == 1 ? vec3(0.02, 0.02, 0.022) : di == 2 ? vec3(0.2, 0.02, 0.02) : di == 3 ? vec3(0.03, 0.09, 0.045) : di == 4 ? vec3(0.66, 0.66, 0.63) : di == 5 ? vec3(0.19, 0.1, 0.045) : vec3(0.2, 0.22, 0.24);
        // panels: two across, three up
        vec2 g = vec2(abs(p.x) / hw, p.y / oh);
        float px = abs(g.x - 0.52) * hw;
        float row = g.y < 0.34 ? abs(g.y - 0.19) * oh - 0.24 : g.y < 0.66 ? abs(g.y - 0.5) * oh - 0.26 : abs(g.y - 0.81) * oh - 0.2;
        float groove = line(max(px - 0.14, row), 0.012, pe) * step(pe, 0.03);
        vec3 door = lit(leaf * (1.0 - 0.45 * groove), Ng, sunG, 0.8) + uKeyColor * (ggx(Ng, V, uKeyDir, 0.35, 0.04) * sunG * 0.5);
        if (style == 1 && fract(sp * 0.2817) < 0.6) {
          // a fanlight over it
          float fan = band(p.y, oh - 0.3, oh - 0.06, pv) * band(abs(p.x), 0.0, hw - 0.06, pu);
          door = mix(door, mix(irr * 0.04, mirror, F), fan);
        }
        content = mix(door, lit(vec3(0.72, 0.72, 0.7), Ng, sunG, 0.85), mFrame);
      } else if (otype == 3) {
        // a shop window: the shop behind it, the whole width of the house, lit or not
        float mFrame = 1.0 - clamp((edgeD - 0.05) / pe + 0.5, 0.0, 1.0);
        float litS = step(hash1(sp * 0.557), uNight.z);
        vec3 shopLamp = mix(vec3(1.0, 0.93, 0.82), vec3(0.92, 0.97, 1.0), step(0.6, hash1(sp * 0.811))) * (uNight.w * litS);
        vec3 inside = room(vec2(p.x - cx + u - L * 0.5, p.y + (sv - cy)), dIn, vec3(L - 0.3, sh - 0.34, 5.5 + 3.0 * hash1(sp * 0.731)), sp * 0.173, true, irr, shopLamp);
        vec3 glass = mix(inside, mirror, F) + glint;
        content = mix(glass, lit(vec3(0.04, 0.04, 0.045), Ng, sunG, 0.85), mFrame);
      } else {
        // a roller or an up-and-over door
        float slat = style == 3 ? cos(p.y * 62.83) : cos(p.y * 12.566);
        float fk = fract(seed * 0.3371);
        vec3 leaf = style == 3 ? vColour * 0.8 : (fk < 0.45 ? vec3(0.66, 0.66, 0.63) : fk < 0.7 ? vec3(0.03, 0.08, 0.04) : fk < 0.85 ? vec3(0.17, 0.09, 0.04) : vec3(0.1, 0.11, 0.12));
        vec3 Nd = normalize(Ng + UP * (slat * 0.25 * (1.0 - smoothstep(0.01, 0.06, pv))));
        content = lit(leaf * (0.9 + 0.2 * nz.g), Nd, sunG, 0.8) + uKeyColor * (ggx(Nd, V, uKeyDir, 0.5, 0.04) * sunG * 0.4);
      }
      content = mix(content, reveal, mReveal);
      col = mix(col, content, mOpen * (1.0 - lodK));
      if (lodK > 0.0 && otype == 1) {
        // the same wall from afar: its windows as a darker, glossier tint
        float cover = clamp((2.0 * hw * oh) / (bw * sh), 0.0, 0.6) * (1.0 - blank);
        // (the lights that are on in them, spread over them all)
        vec3 lights = vec3(1.0, 0.73, 0.47) * (uNight.x * uNight.y * 0.4);
        col = mix(col, mix(col, mix(irr * 0.1 + lights, mirror, F), cover), lodK);
      }
    } else if (lodK > 0.0 && windowed && otype == 0 && si > -0.5 && si < nst - 0.5) {
      float cover = clamp((ww * wh) / (bw * sh), 0.0, 0.6) * (1.0 - blank);
      vec3 R = reflect(-V, Ng);
      col = mix(col, mix(col, mix(col * 0.2, mirrored(R, seed), fresnelGlass(Ng, V)), cover), lodK);
    }
  }
  col = applyAerial(col, vRel + vec3(0.0, uCamY, 0.0), vec3(0.0, uCamY, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`,Ct=`
attribute vec4 aP;
attribute vec4 aQ;
uniform vec2 uTileOrigin;
uniform vec4 uQuant;
uniform vec3 uOcc;
uniform float uOccBase;
uniform float uShowInferred;
varying float vH;
void main() {
  float flags = floor(aQ.z / 256.0);
  if (uShowInferred < 0.5 && mod(floor(flags * 0.5), 2.0) > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 w = uTileOrigin + vec2(aP.x, aP.y) * uQuant.x - uQuant.y;
  vH = aP.z * uQuant.z + uQuant.w - uOccBase;
  gl_Position = vec4((w - uOcc.xy) * uOcc.z, 0.0, 1.0);
}
`,wt=`
varying float vH;
void main() {
  gl_FragColor = vec4(vH, 0.0, 0.0, 0.0);
}
`,Tt=`
attribute vec4 aE0;          // one end of the edge: x, z, height (codes), 1 if the building is an inferred one
attribute vec4 aE1;          // the other
uniform vec2 uTileOrigin;
uniform vec4 uQuant;
uniform vec3 uOcc;
uniform float uOccBase;
uniform vec4 uOccSun;
uniform float uOccReach;
uniform float uShowInferred;
varying float vH;
void main() {
  if (uShowInferred < 0.5 && aE0.w > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 e = position.x < 0.5 ? aE0 : aE1;
  vec2 w = uTileOrigin + e.xy * uQuant.x - uQuant.y;
  float h = e.z * uQuant.z + uQuant.w - uOccBase;
  if (position.y > 0.5) {
    float d = clamp((h - uOccSun.w) / uOccSun.z, 0.0, uOccReach);
    w -= uOccSun.xy * d;
    h -= d * uOccSun.z;
  }
  vH = h;
  gl_Position = vec4((w - uOcc.xy) * uOcc.z, 0.0, 1.0);
}
`,Et={render:{mat:`wall_render`,painted:!0},roughcast:{mat:`wall_roughcast`,painted:!0},granite_rubble:{mat:`wall_granite_rubble`,colour:[.33,.275,.225]},granite_coursed:{mat:`wall_granite_coursed`,colour:[.36,.295,.245]},ashlar:{mat:`wall_ashlar`,colour:[.41,.365,.31]},brick:{mat:`wall_brick`,colour:[.3,.155,.105]},concrete:{mat:`concrete`,colour:[.3,.29,.27]},metal:{mat:`metal_painted`,painted:!0},glass:{mat:`concrete`,colour:[.3,.29,.27]},wood:{mat:`wood_planks`,painted:!0}},Dt={slate:{mat:`roof_slate`,colour:[.098,.103,.114]},pantile:{mat:`roof_pantile`,colour:[.33,.14,.075]},concrete_tile:{mat:`roof_concrete_tile`,colour:[.2,.125,.09]},corrugated:{mat:`roof_corrugated`,colour:[.25,.255,.25]},flat:{mat:`concrete`,colour:[.17,.17,.165]},glass:{mat:`concrete`,colour:[.3,.3,.3]}},Ot=[[.8,.79,.74],[.86,.85,.8],[.78,.74,.62],[.82,.76,.6],[.74,.7,.62],[.7,.72,.72],[.84,.72,.62],[.66,.74,.78],[.8,.8,.8],[.72,.66,.54],[.85,.8,.66],[.62,.68,.6],[.76,.56,.5],[.5,.6,.68],[.86,.8,.52],[.56,.56,.58]],G=(e,t,n)=>{let r=Math.min(1,Math.max(0,(n-e)/(t-e)));return r*r*(3-2*r)},kt=class n{data;meta;shadows;group=new a;stats={tiles:0,triangles:0};credit;count;inferredCount;tiles=new Map;index=new Map;tileSize;range=3e3;frame=0;loading=0;shared;occShared;uRange={value:new _};uCamY={value:0};uNight={value:new j};uShowInferred={value:1};sphere=new u;frustum=new ce;pv=new o;near=[];nearAt=new _(1e9,1e9);nearDirty=!0;constructor(t,n,r,i,a){this.data=n,this.meta=r,this.shadows=a,this.group.name=`buildings`,this.credit=r.credit,this.count=r.count,this.inferredCount=r.inferred,this.tileSize=U/2**r.level;for(let[e,t,,n]of r.tiles)this.index.set(t*4096+e,n);let o=(e,t,n,r)=>{let a=[],o=[];for(let s=0;s<n;s++){let n=t[e[s]??r]??t[r],c=i.byName.get(n.mat)??i.info[0],l=n.colour??[1,1,1];a.push(new j(c.layer,1/c.size,c.rough,+!!n.painted)),o.push(new j(l[0]/Math.max(c.mean[0],.001),l[1]/Math.max(c.mean[1],.001),l[2]/Math.max(c.mean[2],.001),0))}return[a,o]},[s,c]=o(r.walls,Et,12,`render`),[l,u]=o(r.roofs,Dt,8,`slate`),d=this.tileSize+2*r.pad,f={value:new j(d/65535,r.pad,r.height.scale,r.height.offset)};this.shared={uKeyDir:F.uKeyDir,uKeyColor:F.uKeyColor,uAmbientSky:F.uAmbientSky,uAmbientGround:F.uAmbientGround,uCurvature:F.uCurvature,uSkyLUT:F.uSkyLUT,uSkyLutSize:F.uSkyLutSize,uSkyScale:F.uSkyScale,uCameraHeightKm:F.uCameraHeightKm,uFogRayleigh:F.uFogRayleigh,uFogMie:F.uFogMie,uCamY:this.uCamY,uMatA:{value:i.albedo},uMatN:{value:i.normal},uNoise:{value:we()},uWallA:{value:s},uWallB:{value:c},uRoofA:{value:l},uRoofB:{value:u},uPaint:{value:Array.from({length:16},(t,n)=>new e(...Ot[n%Ot.length]))},uNight:this.uNight,uRange:this.uRange,uQuant:f,uShowInferred:this.uShowInferred,...a.uniforms},this.occShared={...a.occUniforms,uQuant:f,uShowInferred:this.uShowInferred},this.setQuality(t.quality)}static materialNames(){return[...new Set([...Object.values(Et),...Object.values(Dt)].map(e=>e.mat))]}static async create(e,t,r,i){let a=await R(`${t.baseUrl}buildings/meta.json`).catch(()=>null);if(!a||!a.ok)return null;let o=await a.json();return new n(e,t,o,r,i)}get showInferred(){return this.uShowInferred.value>.5}set showInferred(e){e!==this.showInferred&&(this.uShowInferred.value=+!!e,this.nearDirty=!0,this.shadows.touch())}setQuality(e){this.range=e.name===`low`?1500:e.name===`medium`?2600:e.name===`high`?4e3:6e3,this.uRange.value.set(this.range*.85,1/(this.range*.15))}idle(){return this.loading===0}preloadAt(e,t){let n=this.tileSize,r=[],i=Math.floor((e-V)/n),a=Math.floor((t-H)/n);for(let e=a-1;e<=a+1;e++)for(let t=i-1;t<=i+1;t++){let n=this.want(t,e);n&&n.state===`loading`&&r.push(new Promise(e=>n.waiters.push(e)))}return Promise.all(r).then(()=>void 0)}inside(e,t){let n=0,r=this.tileSize,i=this.meta.pad;for(let a of this.tiles.values()){if(!a.walls||e<a.x0-i||t<a.z0-i||t>a.z0+r+i||e>a.x0+r+i)continue;let o=a.walls,s=(this.showInferred?o.length/4:a.mappedWalls)*4;for(let r=0;r<s;r+=4){let i=o[r+1],a=o[r+3];i>t!=a>t&&o[r]+(t-i)/(a-i)*(o[r+2]-o[r])>e&&n++}}return(n&1)==1}outside(e,t,n){if(n.set(e,t),!this.inside(e,t))return!0;for(let r=2;r<=80;r+=2){let i=Math.max(8,Math.round(Math.PI*2*r/3));for(let a=0;a<i;a++){let o=a/i*Math.PI*2,s=e+Math.sin(o)*r,c=t+Math.cos(o)*r;if(!this.inside(s,c)&&!this.inside(s+Math.sin(o)*.8,c+Math.cos(o)*.8))return n.set(s+Math.sin(o)*.8,c+Math.cos(o)*.8),!0}}return!1}collide(e,t,n,r,i){(this.nearDirty||Math.abs(e-this.nearAt.x)>3||Math.abs(t-this.nearAt.y)>3)&&this.gather(e,t);let a=this.near;for(let n=0;n<2;n++)for(let n=0;n<a.length;n+=4){let i=a[n],o=a[n+1],s=a[n+2]-i,c=a[n+3]-o,l=s*s+c*c,u=l>1e-9?Math.min(1,Math.max(0,((e-i)*s+(t-o)*c)/l)):0,d=e-(i+s*u),f=t-(o+c*u),p=d*d+f*f;if(p<r*r&&p>1e-10){let n=Math.sqrt(p);e+=d/n*(r-n),t+=f/n*(r-n)}}i.set(e,t)}update(e){this.frame++;let t=e.camera.position;this.uCamY.value=t.y,this.frame%6==4&&this.stream(t),this.pv.multiplyMatrices(e.camera.projectionMatrix,e.camera.matrixWorldInverse);let n=e.camera.reversedDepth===!0;this.frustum.setFromProjectionMatrix(this.pv,se,n);let r=this.tileSize,i=this.meta.pad,a=0;for(let e of this.tiles.values()){if(!e.mesh)continue;let n=Math.max(e.x0-t.x,0,t.x-(e.x0+r)),o=Math.max(e.z0-t.z,0,t.z-(e.z0+r));this.sphere.center.set(e.x0+r/2,60,e.z0+r/2),this.sphere.radius=r*.75+i+100;let s=Math.hypot(n,o)<this.range+i&&this.frustum.intersectsSphere(this.sphere);e.mesh.visible=s,s&&(e.origin.set(e.x0-t.x,-t.y,e.z0-t.z),a+=this.index.get(e.key)??0)}this.stats.tiles=this.tiles.size,this.stats.triangles=a;let o=1-G(-5,3,Math.asin(Math.min(1,Math.max(-1,F.uSunDir.value.y)))*180/Math.PI),s=e.clock.localParts(),c=s.hour+s.minute/60,l=c>=12?.5-.42*G(22,24.5,c):.08-.05*G(0,2,c)+.3*G(5.5,7.5,c),u=c>=12?.75-.5*G(18.5,23,c):.25+.5*G(7,9,c),d=F.uExposure.value/re,f=o*u+(1-o)*.85*G(8,9,c)*(1-G(17.5,18.5,c));F.uShopsLit.value=f,this.uNight.value.set(o*l,15*d,f,24*d)}want(t,n){let r=n*4096+t;if(!this.index.has(r))return null;let i=this.tiles.get(r);if(!i){let a=this.tileSize;i={key:r,x0:V+t*a,z0:H+n*a,state:`loading`,mesh:null,occluder:null,skirts:null,origin:new e,walls:null,mappedWalls:0,lastWanted:this.frame,waiters:[]},this.tiles.set(r,i),this.load(i,t,n)}return i.lastWanted=this.frame,i}stream(e){let t=this.tileSize,n=this.range+this.meta.pad,r=Math.floor((e.x-n-V)/t),i=Math.floor((e.x+n-V)/t),a=Math.floor((e.z-n-H)/t),o=Math.floor((e.z+n-H)/t);for(let s=a;s<=o;s++)for(let a=r;a<=i;a++){let r=V+a*t,i=H+s*t,o=Math.max(r-e.x,0,e.x-(r+t)),c=Math.max(i-e.z,0,e.z-(i+t));Math.hypot(o,c)<=n&&this.want(a,s)}for(let[e,t]of this.tiles)t.state===`loading`||this.frame-t.lastWanted<300||(t.mesh&&(this.group.remove(t.mesh),t.mesh.geometry.dispose(),t.mesh.material.dispose()),t.occluder&&(this.shadows.solids.remove(t.occluder),t.occluder.material.dispose(),this.shadows.touch()),t.skirts&&(this.shadows.solids.remove(t.skirts),t.skirts.geometry.dispose(),t.skirts.material.dispose()),this.tiles.delete(e),this.nearDirty=!0)}load(e,t,n){this.loading++;let r=this.tileSize,i=e.x0+r/2,a=e.z0+r/2;this.data.workers.request(`${this.data.baseUrl}buildings/${t}_${n}.bin`,`building`,()=>Math.hypot(i-this.data.camX,a-this.data.camZ)*.5+30).then(t=>{let n=t.data;if(!t.ok||!n||n.length<20||String.fromCharCode(n[0],n[1],n[2],n[3])!==`JBD1`)throw Error(t.error??`not a building tile`);this.install(e,n,t.edges)}).catch(r=>{console.warn(`building tile failed`,t,n,r),e.state=`error`}).finally(()=>{this.loading--;for(let t of e.waiters)t();e.waiters.length=0})}install(n,r,i){let a=new DataView(r.buffer,r.byteOffset,r.byteLength),o=a.getUint32(4,!0),s=a.getUint32(8,!0),c=a.getUint32(12,!0),d=a.getUint32(16,!0),f=20+o*20,m=f+s*4;if(o===0||r.length<m+c*8)throw Error(`short building tile`);let h=r.byteOffset,g=h%4==0,v=g?r.buffer:r.slice().buffer,y=g?h:0,b=new Uint16Array(v,y+20,o*10),x=new Uint32Array(v,y+f,s),S=o<=65535?Uint16Array.from(x):x,C=new Uint16Array(v,y+m,c*4),w=this.tileSize,T=this.meta.pad,E=(w+2*T)/65535,O=new Float32Array(c*4);for(let e=0;e<c*4;e+=2)O[e]=n.x0+C[e]*E-T,O[e+1]=n.z0+C[e+1]*E-T;n.walls=O,n.mappedWalls=c-d;let k=new ee(b,10),A=new D;A.setAttribute(`aP`,new p(k,4,0)),A.setAttribute(`aQ`,new p(k,4,4)),A.setAttribute(`aR`,new p(k,2,8)),A.setIndex(new M(S,1)),A.boundingSphere=new u(new e(n.x0+w/2,50,n.z0+w/2),w);let j=new L({vertexShader:xt,fragmentShader:St,uniforms:{...this.shared,uOriginRel:{value:n.origin}},side:2}),N=new l(A,j);N.frustumCulled=!1,N.matrixAutoUpdate=!1,N.visible=!1,this.group.add(N),n.mesh=N;let P={...this.occShared,uTileOrigin:{value:new _(n.x0,n.z0)}},ne=e=>new L({vertexShader:e,fragmentShader:wt,uniforms:P,depthTest:!1,depthWrite:!1,side:2,blending:5,blendEquation:104,blendSrc:201,blendDst:201,toneMapped:!1}),F=[n.x0-T,n.z0-T,n.x0+w+T,n.z0+w+T],re=new l(A,ne(Ct));if(re.frustumCulled=!1,re.matrixAutoUpdate=!1,re.userData.rect=F,this.shadows.solids.add(re),n.occluder=re,i&&i.length>=8){let e=new te;e.setAttribute(`position`,new M(new Float32Array([0,0,0,1,0,0,0,1,0,1,1,0]),3)),e.setIndex([0,1,2,2,1,3]);let r=new t(i,8);e.setAttribute(`aE0`,new p(r,4,0)),e.setAttribute(`aE1`,new p(r,4,4)),e.instanceCount=i.length/8;let a=new l(e,ne(Tt));a.frustumCulled=!1,a.matrixAutoUpdate=!1,a.userData.rect=F,a.userData.skirt=!0,this.shadows.solids.add(a),n.skirts=a}n.state=`ready`,this.nearDirty=!0,this.shadows.touch()}gather(e,t){this.nearDirty=!1,this.nearAt.set(e,t);let n=this.near;n.length=0;let r=this.tileSize,i=this.meta.pad;for(let a of this.tiles.values()){if(!a.walls||e<a.x0-i||t<a.z0-i||e>a.x0+r+i||t>a.z0+r+i)continue;let o=a.walls,s=(this.showInferred?o.length/4:a.mappedWalls)*4;for(let r=0;r<s;r+=4)Math.min(o[r],o[r+2])>e+9||Math.max(o[r],o[r+2])<e-9||Math.min(o[r+1],o[r+3])>t+9||Math.max(o[r+1],o[r+3])<t-9||n.push(o[r],o[r+1],o[r+2],o[r+3])}}},At={asphalt:{mat:`asphalt`,colour:[.105,.103,.1],rough:.82},concrete:{mat:`concrete`,colour:[.3,.29,.27],rough:.8},paving:{mat:`paving`,colour:[.27,.255,.235],along:!0,rough:.85},setts:{mat:`setts`,colour:[.24,.215,.19],along:!0,rough:.7},gravel:{mat:`gravel`,colour:[.27,.24,.2],rough:.9},dirt:{mat:`dirt`,colour:[.19,.15,.105],rough:.95},kerb:{mat:`concrete`,colour:[.36,.33,.31],along:!0,rough:.75},paint_white:{mat:`asphalt`,colour:[.58,.58,.55],rough:.6},paint_yellow:{mat:`asphalt`,colour:[.56,.38,.045],rough:.6},deck:{mat:`wood_planks`,colour:[.23,.2,.16],along:!0,rough:.85}},jt=640,Mt=class t{data;meta;group=new a;stats={tiles:0,quads:0};credit;decals=new a;solids=new a;tiles=new Map;index=new Map;tileSize;range=1600;frame=0;loading=0;shared;uRange={value:new _};uUvOff={value:new _};uCamY={value:0};sphere=new u;frustum=new ce;pv=new o;constructor(e,t,n,r,i){this.data=t,this.meta=n,this.group.name=`roads`,this.credit=n.credit,this.decals.renderOrder=-2,this.group.add(this.decals,this.solids),this.tileSize=U/2**n.level;for(let[e,t,r]of n.tiles)this.index.set(t*4096+e,r);let a=[],o=[];for(let e=0;e<12;e++){let t=At[n.surfaces[e]??`asphalt`]??At.asphalt,i=r.byName.get(t.mat)??r.info[0];a.push(new j(i.layer,1/i.size,t.rough??i.rough,+!!t.along)),o.push(new j(t.colour[0]/Math.max(i.mean[0],.001),t.colour[1]/Math.max(i.mean[1],.001),t.colour[2]/Math.max(i.mean[2],.001),0))}let s=this.tileSize+2*n.pad;this.shared={uKeyDir:F.uKeyDir,uKeyColor:F.uKeyColor,uAmbientSky:F.uAmbientSky,uAmbientGround:F.uAmbientGround,uCurvature:F.uCurvature,uSkyLUT:F.uSkyLUT,uSkyLutSize:F.uSkyLutSize,uSkyScale:F.uSkyScale,uCameraHeightKm:F.uCameraHeightKm,uFogRayleigh:F.uFogRayleigh,uFogMie:F.uFogMie,uCamY:this.uCamY,uMatA:{value:r.albedo},uMatN:{value:r.normal},uNoise:{value:we()},uSurfA:{value:a},uSurfB:{value:o},uUvOff:this.uUvOff,uRange:this.uRange,uQuant:{value:new j(s/65535,n.pad,n.height.scale,n.height.offset)},...i.uniforms},this.setQuality(e.quality)}static materialNames(){return[...new Set(Object.values(At).map(e=>e.mat))]}static async create(e,n,r,i){let a=await R(`${n.baseUrl}roads/meta.json`).catch(()=>null);if(!a||!a.ok)return null;let o=await a.json();return new t(e,n,o,r,i)}setQuality(e){this.range=e.name===`low`?900:e.name===`medium`?1500:e.name===`high`?2200:3e3,this.uRange.value.set(this.range*.8,1/(this.range*.2))}idle(){return this.loading===0}update(e){this.frame++;let t=e.camera.position;this.uCamY.value=t.y,this.uUvOff.value.set((t.x%jt+jt)%jt,(t.z%jt+jt)%jt),this.frame%6==2&&this.stream(t),this.pv.multiplyMatrices(e.camera.projectionMatrix,e.camera.matrixWorldInverse);let n=e.camera.reversedDepth===!0;this.frustum.setFromProjectionMatrix(this.pv,se,n);let r=this.tileSize,i=this.meta.pad,a=0;for(let e of this.tiles.values()){if(!e.flat)continue;let n=Math.max(e.x0-i-t.x,0,t.x-(e.x0+r+i)),o=Math.max(e.z0-i-t.z,0,t.z-(e.z0+r+i));this.sphere.center.set(e.x0+r/2,t.y<400?60:0,e.z0+r/2),this.sphere.radius=r*.75+i+160;let s=Math.hypot(n,o)<this.range&&this.frustum.intersectsSphere(this.sphere);e.flat.visible=s,e.solid&&(e.solid.visible=s),s&&(e.origin.set(e.x0-t.x,-t.y,e.z0-t.z),a+=this.index.get(e.key)??0)}this.stats.tiles=this.tiles.size,this.stats.quads=a}stream(t){let n=this.tileSize,r=this.range+this.meta.pad,i=Math.floor((t.x-r-V)/n),a=Math.floor((t.x+r-V)/n),o=Math.floor((t.z-r-H)/n),s=Math.floor((t.z+r-H)/n);for(let t=o;t<=s;t++)for(let r=i;r<=a;r++){let i=t*4096+r;if(!this.index.has(i))continue;let a=this.tiles.get(i);a||(a={key:i,x0:V+r*n,z0:H+t*n,state:`loading`,flat:null,solid:null,origin:new e,lastWanted:this.frame},this.tiles.set(i,a),this.load(a,r,t)),a.lastWanted=this.frame}for(let[e,t]of this.tiles)if(!(t.state===`loading`||this.frame-t.lastWanted<300)){for(let e of[t.flat,t.solid])e&&(e.parent?.remove(e),e.geometry.dispose(),e.material.dispose());this.tiles.delete(e)}}load(e,t,n){this.loading++;let r=this.tileSize,i=e.x0+r/2,a=e.z0+r/2;this.data.workers.request(`${this.data.baseUrl}roads/${t}_${n}.bin`,`bytes`,()=>Math.hypot(i-this.data.camX,a-this.data.camZ)*.5+20).then(t=>{let n=t.data;if(!t.ok||!n||n.length<12||String.fromCharCode(n[0],n[1],n[2],n[3])!==`JRD2`)throw Error(t.error??`not a road tile`);this.install(e,n)}).catch(r=>{console.warn(`road tile failed`,t,n,r),e.state=`error`}).finally(()=>{this.loading--})}install(t,n){let r=new DataView(n.buffer,n.byteOffset,n.byteLength),i=r.getUint32(4,!0),a=Math.min(i,r.getUint32(8,!0));if(i===0||n.length<12+i*64)throw Error(`short road tile`);let o=n.byteOffset+12,s=o%2==0?new Uint16Array(n.buffer,o,i*32):new Uint16Array(n.slice(12,12+i*64).buffer),c=this.tileSize,d=(c+2*this.meta.pad)/65535,f=this.meta.height.scale,m=new Int8Array(i*16);for(let e=0;e<i;e++){let t=e*32,n=(s[t+8]-s[t])*d,r=(s[t+9]-s[t+1])*d,i=(s[t+10]-s[t+2])*f,a=(s[t+16]-s[t])*d,o=(s[t+17]-s[t+1])*d,c=(s[t+18]-s[t+2])*f,l=i*o-r*c,u=r*a-n*o,p=n*c-i*a,h=Math.hypot(l,u,p);h>1e-9?(l/=h,u/=h,p/=h):(l=0,u=1,p=0);for(let t=0;t<4;t++)m[e*16+t*4]=Math.round(l*127),m[e*16+t*4+1]=Math.round(u*127),m[e*16+t*4+2]=Math.round(p*127)}let h=i*4>65535?new Uint32Array(i*6):new Uint16Array(i*6);for(let e=0;e<i;e++){let t=e*4;h.set([t,t+1,t+2,t+1,t+3,t+2],e*6)}let g=new ee(s,8),_=new p(g,4,0),v=new p(g,4,4),y=new M(m,4,!0),b=new M(h,1),x=new e(t.x0+c/2,50,t.z0+c/2),S=(e,n,r)=>{let i=new D;i.setAttribute(`aA`,_),i.setAttribute(`aB`,v),i.setAttribute(`aN`,y),i.setIndex(b),i.setDrawRange(e*6,n*6),i.boundingSphere=new u(x,c);let a=new L({vertexShader:yt,fragmentShader:bt,uniforms:{...this.shared,uOriginRel:{value:t.origin}},defines:r?{SOLID:1}:{},side:r?2:0});r||(a.depthWrite=!1,a.blending=5,a.blendEquation=100,a.blendSrc=204,a.blendDst=205,a.blendSrcAlpha=200,a.blendDstAlpha=201);let o=new l(i,a);return o.frustumCulled=!1,o.matrixAutoUpdate=!1,o.visible=!1,o};t.flat=S(0,i-a,!1),this.decals.add(t.flat),a>0&&(t.solid=S(i-a,a,!0),this.solids.add(t.solid)),t.state=`ready`}},Nt=[1.2,.96,.77],Pt=[1.38,.92,.64],Ft=[.3,.31,.32],K=[{name:`road`,height:8,arm:1,flux:6500,along:1.7,across:1,throw:.35,colour:Nt,horizon:35,steel:Ft,lens:.09},{name:`main`,height:10,arm:1.5,flux:12500,along:1.7,across:1.05,throw:.4,colour:Nt,horizon:60,steel:Ft,lens:.14},{name:`estate`,height:6,arm:.5,flux:3200,along:1.6,across:1,throw:.3,colour:Pt,horizon:20,steel:Ft,lens:.06},{name:`wall`,height:6,arm:.9,flux:4200,along:1.5,across:1,throw:.35,colour:Pt,horizon:25,steel:[.06,.065,.07],lens:.06},{name:`post`,height:4.5,arm:0,flux:2600,along:1.3,across:1.3,throw:0,colour:Pt,horizon:55,steel:[.02,.024,.022],lens:.35},{name:`shop`,height:2.6,arm:0,flux:1400,along:1.2,across:1.2,throw:.7,colour:[1,1,1],horizon:0,steel:Ft,lens:1}],It=class{pos=[];nrm=[];part=[];idx=[];tube(t,n,r,i,a,o=8){let s=new e(n[0]-t[0],n[1]-t[1],n[2]-t[2]).normalize(),c=new e(1,0,0);Math.abs(s.x)>.9&&c.set(0,0,1),c.addScaledVector(s,-c.dot(s)).normalize();let l=new e().crossVectors(s,c),u=this.pos.length/3;for(let e=0;e<=o;e++){let s=e/o*Math.PI*2,u=c.x*Math.cos(s)+l.x*Math.sin(s),d=c.y*Math.cos(s)+l.y*Math.sin(s),f=c.z*Math.cos(s)+l.z*Math.sin(s);this.pos.push(t[0]+u*r,t[1]+d*r,t[2]+f*r,n[0]+u*i,n[1]+d*i,n[2]+f*i),this.nrm.push(u,d,f,u,d,f),this.part.push(a,a)}for(let e=0;e<o;e++){let t=u+e*2;this.idx.push(t,t+1,t+2,t+1,t+3,t+2)}}face(e,t,n,r,i,a){let o=this.pos.length/3;for(let o of[e,t,n,r])this.pos.push(o[0],o[1],o[2]),this.nrm.push(i[0],i[1],i[2]),this.part.push(a);this.idx.push(o,o+1,o+2,o,o+2,o+3)}box(e,t,n,r,i,a,o){let s=e-r/2,c=e+r/2,l=t-i/2,u=t+i/2,d=n-a/2,f=n+a/2;this.face([s,u,d],[s,u,f],[c,u,f],[c,u,d],[0,1,0],o),this.face([s,l,d],[c,l,d],[c,l,f],[s,l,f],[0,-1,0],o),this.face([s,l,d],[s,l,f],[s,u,f],[s,u,d],[-1,0,0],o),this.face([c,l,d],[c,u,d],[c,u,f],[c,l,f],[1,0,0],o),this.face([s,l,d],[s,u,d],[c,u,d],[c,l,d],[0,0,-1],o),this.face([s,l,f],[c,l,f],[c,u,f],[s,u,f],[0,0,1],o)}geometry(){let e=new te;return e.setAttribute(`position`,new M(new Float32Array(this.pos),3)),e.setAttribute(`normal`,new M(new Float32Array(this.nrm),3)),e.setAttribute(`aPart`,new M(new Float32Array(this.part),1)),e.setIndex(this.idx),e}};function Lt(e){if(e.name===`shop`)return null;let t=new It,n=e.height;if(e.name===`post`)return t.tube([0,0,0],[0,.9,0],.075,.075,0),t.tube([0,.9,0],[0,n-.4,0],.052,.045,0),t.tube([0,n-.4,0],[0,n-.25,0],.05,.17,1),t.tube([0,n-.25,0],[0,n+.1,0],.17,.2,2,10),t.tube([0,n+.1,0],[0,n+.28,0],.25,.03,1,10),t;let r=e.name===`main`?.32:.25,i=e.name===`main`?.75:e.name===`road`?.62:.5,a=e.arm;e.name===`wall`?(t.tube([0,n-.35,-.45],[0,n-.05,e.arm*.5],.028,.028,0,6),t.tube([0,n-.02,-.45],[0,n-.02,e.arm],.03,.03,0,6),t.box(0,n-.18,-.42,.14,.5,.03,0)):(t.tube([0,0,0],[0,1.25,0],.085,.085,0),t.tube([0,1.25,0],[0,n-.3,0],.07,.042,0),t.tube([0,n-.3,0],[0,n-.08,e.arm*.22+.04],.04,.036,0,6),t.tube([0,n-.08,e.arm*.22+.04],[0,n-.01,e.arm*.6],.036,.034,0,6),t.tube([0,n-.01,e.arm*.6],[0,n,e.arm],.034,.034,0,6),a=e.arm);let o=a+i/2-.08;t.box(0,n,o,r,.085,i,1);let s=n-.047,c=r/2-.035,l=i/2-.07;return t.face([-c,s,o-l],[c,s,o-l],[c,s,o+l],[-c,s,o+l],[0,-1,0],2),t}var Rt=class t{app;shadows;group=new a;stats={lamps:0,posts:0};on=0;lampLux=0;enabled=!0;n;lamps;kinds;headings;rt;roofRT;builtChanges=-1;lastNear=-1e9;nearSize=0;nearCell=1;farSize=0;farCell=16;nearCentre=new _(1e9,1e9);farCentre=new _(1e9,1e9);splatScene=new d;splatU;cam=new v(-1,1,1,-1,0,1);clear=new le;posts=[];postOrigin=new e(1e9,0,1e9);postOriginRel={value:new e};postRange={value:new _(400,1/60)};range=420;points;pointU;frame=0;constructor(t,n,r){this.app=t,this.shadows=r,this.group.name=`street lights`;let i=new DataView(n),a=i.getUint32(4,!0);this.n=a,this.stats.lamps=a,this.lamps=new Float32Array(a*3),this.kinds=new Uint8Array(a),this.headings=new Float32Array(a);let o=new Float32Array(a*4),s=new Float32Array(a*2),c=new Float32Array(a*3),u=new Float32Array(a);for(let e=0;e<a;e++){let t=8+e*16,n=i.getFloat32(t,!0),r=i.getFloat32(t+4,!0),a=i.getFloat32(t+8,!0),l=Math.min(i.getUint8(t+12),K.length-1),d=i.getUint8(t+13)/256*Math.PI*2;this.lamps.set([n,a,r],e*3),this.kinds[e]=l,this.headings[e]=d,o.set([n,r,d,l],e*4);let f=K[l];s.set([a,f.arm>0?f.arm+.2:0],e*2),c.set([n+Math.sin(d)*f.arm,a+f.height,r+Math.cos(d)*f.arm],e*3),u[e]=l}let d=[],f=[],p=[];for(let e=0;e<8;e++){let t=K[Math.min(e,K.length-1)],n=t.flux/(2*Math.PI*t.height*t.height);d.push(new j(t.height,t.along,t.across,t.throw)),f.push(new j(t.colour[0]*n,t.colour[1]*n,t.colour[2]*n,+(t.name===`shop`))),p.push(new j(t.colour[0],t.colour[1],t.colour[2],t.horizon))}this.splatU={uField:{value:new e},uCell:{value:1},uSpan:{value:1},uTypeA:{value:d},uTypeB:{value:f},uRoofs:{value:null},uRoofsOn:{value:0}};let m=new te;m.setAttribute(`position`,new M(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3)),m.setIndex([0,1,2,0,2,3]),m.setAttribute(`aLamp`,new h(o,4)),m.setAttribute(`aLampB`,new h(s,2)),m.instanceCount=a;let g=new L({vertexShader:Be,fragmentShader:Ve,uniforms:this.splatU,depthTest:!1,depthWrite:!1,side:2,blending:5,blendEquation:100,blendSrc:201,blendDst:201,toneMapped:!1}),_=new l(m,g);_.frustumCulled=!1,this.splatScene.add(_);let v=Ue(it);for(let t=0;t<K.length;t++){let n=K[t],i=Lt(n);if(!i)continue;let a=i.geometry(),o=new h(new Float32Array(256),4);o.setUsage(y),a.setAttribute(`aInst`,o),a.instanceCount=0;let s=new j,c=new L({vertexShader:He,fragmentShader:v,uniforms:{uKeyDir:F.uKeyDir,uKeyColor:F.uKeyColor,uAmbientSky:F.uAmbientSky,uAmbientGround:F.uAmbientGround,uCurvature:F.uCurvature,uSkyLUT:F.uSkyLUT,uSkyLutSize:F.uSkyLutSize,uSkyScale:F.uSkyScale,uCameraHeightKm:F.uCameraHeightKm,uFogRayleigh:F.uFogRayleigh,uFogMie:F.uFogMie,uCamY:{value:0},uOriginRel:this.postOriginRel,uRange:this.postRange,uSteel:{value:new e(...n.steel)},uGlow:{value:s},...r.uniforms},side:2}),u=new l(a,c);u.frustumCulled=!1,u.matrixAutoUpdate=!1,u.visible=!1,this.group.add(u),this.posts.push({type:t,mesh:u,inst:o,glow:s})}let b=new D;b.setAttribute(`position`,new M(c,3)),b.setAttribute(`aType`,new M(u,1)),this.pointU={uOriginRel:{value:new e},uCurvature:F.uCurvature,uCamY:{value:0},uPixel:{value:800},uGain:{value:0},uTypeC:{value:p},uSkyLUT:F.uSkyLUT,uSkyLutSize:F.uSkyLutSize,uSkyScale:F.uSkyScale,uCameraHeightKm:F.uCameraHeightKm,uFogRayleigh:F.uFogRayleigh,uFogMie:F.uFogMie};let x=new L({vertexShader:We,fragmentShader:Ge,uniforms:this.pointU,transparent:!0,depthWrite:!1,blending:2});this.points=new ue(b,x),this.points.frustumCulled=!1,this.points.matrixAutoUpdate=!1,this.points.layers.set(2),this.points.renderOrder=10,this.points.visible=!1,this.group.add(this.points),this.setQuality(t.quality)}static async create(e,n,r){let i=await R(`${n}lights.bin`).catch(()=>null);if(!i||!i.ok)return null;let a=await i.arrayBuffer();if(a.byteLength<8||new TextDecoder().decode(a.slice(0,4))!==`JLT1`)return null;let o=new DataView(a).getUint32(4,!0);return a.byteLength<8+o*16?null:new t(e,a,r)}setQuality(e){let t=e.name===`low`,r=t?512:1024;this.nearCell=t?1.5:1;let a=t?256:512;this.farCell=t?24:16,this.range=t?260:e.name===`medium`?420:e.name===`high`?600:800,this.postRange.value.set(this.range*.85,1/(this.range*.15)),this.postOrigin.set(1e9,0,1e9);let o={format:n,type:i,minFilter:m,magFilter:m,depthBuffer:!1,stencilBuffer:!1,generateMipmaps:!1,colorSpace:``};(r!==this.nearSize||a!==this.farSize)&&(this.nearSize=r,this.farSize=a,this.rt?.dispose(),this.rt=new I(r+a,r,o),this.rt.scissorTest=!0,this.roofRT?.dispose(),this.roofRT=new I(r,r,{...o,format:c,minFilter:f,magFilter:f})),this.nearCentre.set(1e9,1e9),this.farCentre.set(1e9,1e9),Re.uLampMap.value=this.rt.texture,Re.uLampAtlas.value.set(r/(r+a),a/(r+a),a/r,0)}update(e){this.frame++;let t=e.camera.position,n=this.enabled?ae(e.sky.state.sun.altitude):0;this.on=n;let r=e.exposure/re,i=this.nearSize*this.nearCell,a=this.farSize*this.farCell;if(n>0){let e=performance.now(),n=Math.abs(t.x-this.nearCentre.x)>i/8||Math.abs(t.z-this.nearCentre.y)>i/8;if(n||this.builtChanges!==this.shadows.changes&&e-this.lastNear>300){if(n){let e=i/16;this.nearCentre.set(Math.round(t.x/e)*e,Math.round(t.z/e)*e)}this.shadows.drawRoofs(this.roofRT,this.nearCentre.x,this.nearCentre.y,i),this.splatU.uRoofs.value=this.roofRT.texture,this.splatU.uRoofsOn.value=1,this.drawField(0,this.nearSize,this.nearCentre,i,this.nearCell),this.splatU.uRoofsOn.value=0,this.builtChanges=this.shadows.changes,this.lastNear=e}if(Math.abs(t.x-this.farCentre.x)>a/8||Math.abs(t.z-this.farCentre.y)>a/8){let e=a/16;this.farCentre.set(Math.round(t.x/e)*e,Math.round(t.z/e)*e),this.drawField(this.nearSize,this.farSize,this.farCentre,a,this.farCell)}}Re.uLampNearRect.value.set(this.nearCentre.x-i/2-t.x,this.nearCentre.y-i/2-t.z,1/i,n*r),Re.uLampFarRect.value.set(this.farCentre.x-a/2-t.x,this.farCentre.y-a/2-t.z,1/a,F.uShopsLit.value*r),Math.hypot(t.x-this.postOrigin.x,t.z-this.postOrigin.z)>60&&this.choosePosts(t),this.postOriginRel.value.set(this.postOrigin.x-t.x,-t.y,this.postOrigin.z-t.z);for(let e of this.posts){let i=K[e.type];e.mesh.material.uniforms.uCamY.value=t.y;let a=Math.min(i.flux/(Math.PI*i.lens)*r,40);e.glow.set(i.colour[0]*a,i.colour[1]*a,i.colour[2]*a,n)}if(this.points.visible=n>0,n>0){this.pointU.uOriginRel.value.set(-t.x,-t.y,-t.z),this.pointU.uCamY.value=t.y;let i=e.post.sceneRT?e.post.sceneRT.height:720;this.pointU.uPixel.value=i/(2*Math.tan(e.camera.fov*Math.PI/360)),this.pointU.uGain.value=n*r}if(this.frame%20==1){let n=0;for(let e=0;e<9;e++){let r=e*Math.PI/4,i=e===8?0:9;n+=this.luxAt(t.x+Math.sin(r)*i,t.z+Math.cos(r)*i)}this.lampLux=n/9,e.sky.lampLux=this.enabled?this.lampLux:0}}luxAt(e,t){let n=0,r=this.lamps;for(let i=0;i<this.n;i++){let a=e-r[i*3],o=t-r[i*3+2];if(a>45||a<-45||o>45||o<-45)continue;let s=K[this.kinds[i]];if(s.horizon<=0)continue;let c=Math.sin(this.headings[i]),l=Math.cos(this.headings[i]),u=(a*l-o*c)/(s.along*s.height),d=(a*c+o*l-s.throw*s.height)/(s.across*s.height);n+=s.flux/(2*Math.PI*s.height*s.height*s.along*s.across)*(1+u*u+d*d)**-1.5}return n}drawField(e,t,n,r,i){let a=this.app.renderer,o=a.getRenderTarget();this.splatU.uField.value.set(n.x,n.y,2/r),this.splatU.uCell.value=i,this.splatU.uSpan.value=r,a.getClearColor(this.clear);let s=a.getClearAlpha(),c=this.rt;c.viewport.set(e,0,t,t),c.scissor.set(e,0,t,t),a.setRenderTarget(c),a.setClearColor(0,0),a.clear(!0,!1,!1),a.render(this.splatScene,this.cam),a.setClearColor(this.clear,s),a.setRenderTarget(o)}choosePosts(e){this.postOrigin.set(Math.round(e.x),0,Math.round(e.z));let t=this.range+60,n=K.map(()=>[]),r=this.lamps;for(let i=0;i<this.n;i++){let a=r[i*3]-e.x,o=r[i*3+2]-e.z;a*a+o*o>t*t||n[this.kinds[i]].push(i)}let i=0;for(let e of this.posts){let t=n[e.type],a=e.mesh.geometry;if(t.length*4>e.inst.array.length){let n=new h(new Float32Array(Math.max(t.length,64)*8),4);n.setUsage(y),a.setAttribute(`aInst`,n),e.inst=n}let o=e.inst.array;for(let e=0;e<t.length;e++){let n=t[e];o[e*4]=r[n*3]-this.postOrigin.x,o[e*4+1]=r[n*3+1],o[e*4+2]=r[n*3+2]-this.postOrigin.z,o[e*4+3]=this.headings[n]}e.inst.needsUpdate=!0,a.instanceCount=t.length,e.mesh.visible=t.length>0,i+=t.length}this.stats.posts=i}},zt=class e{renderer;size;texture;kinds=new Map;complete=Promise.resolve();pending=0;constructor(e,t,r,i){this.renderer=e,this.size=t;let a=new O(null,t,t,r);a.format=n,a.type=w,a.colorSpace=s,a.wrapS=z,a.wrapT=z,a.minFilter=g,a.magFilter=m,a.generateMipmaps=!0,a.anisotropy=i,a.unpackAlignment=1,a.source.dataReady=!1,a.needsUpdate=!0,e.initTexture(a),this.texture=a}static async load(t,n,r,i,a){let o=new URL(r,document.baseURI).href,s=await R(`${o}foliage.json`);if(!s.ok)throw Error(`foliage manifest: HTTP ${s.status}`);let c=await s.json(),l=[...c.sizes].sort((e,t)=>t-e),u=l.find(e=>e<=i)??l[l.length-1],d=new e(t,u,c.kinds.length,a);return c.kinds.forEach((e,t)=>d.kinds.set(e.name,{...e,layer:t})),d.pending=c.kinds.length,d.complete=Promise.all([...d.kinds.values()].map(async e=>{let t=`${o}${e.name}_${u}_c.webp`,r=`${o}${e.name}_${u}_a.webp`;try{let i=await n.request(t,`foliage`,()=>20+e.layer,void 0,void 0,r),a=i.data;i.ok&&a||(a=pe(await he(t),await he(r)).data),d.write(e.layer,a)}catch(t){console.warn(`foliage "${e.name}" failed to load`,t)}finally{d.pending--}})).then(()=>void 0),d}layer(e){let t=this.kinds.get(e);return t?t.layer:(console.warn(`foliage "${e}" is not in the library`),0)}write(e,t){let n=this.renderer.getContext(),r=this.renderer.properties.get(this.texture).__webglTexture;this.renderer.state.bindTexture(n.TEXTURE_2D_ARRAY,r),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),n.pixelStorei(n.UNPACK_ALIGNMENT,1),n.pixelStorei(n.UNPACK_COLORSPACE_CONVERSION_WEBGL,n.NONE);let i=0,a=0;for(let r=this.size;r>=1;r>>=1)n.texSubImage3D(n.TEXTURE_2D_ARRAY,a++,0,0,e,r,r,1,n.RGBA,n.UNSIGNED_BYTE,t.subarray(i,i+r*r*4)),i+=r*r*4}dispose(){this.texture.dispose()}},Bt=Math.PI/6,Vt=`
const float PI = 3.14159265358979;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;

// the screen-door pattern of the cross-fades: unstructured, so that it reads as grain rather than hatching
float ditherNoise(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// what the street lamps throw on this part of the tree (/ pi)
vec3 gTreeLamp = vec3(0.0);

// N: the direction in which this part of the tree sees out of its crown; occ: how shut in it is.
vec3 shadeTree(vec3 albedo, vec3 N, vec3 V, float occ, float leaf, float sun) {
  float ndl = dot(N, uKeyDir);
  float open = 1.0 - 0.9 * occ;
  // light wraps round a mass of leaves
  float wrap = 0.35 * leaf;
  float diff = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  vec3 light = uKeyColor * (diff * open * sun / PI);
  // sunlight coming through the leaves, strongest when looking towards the sun
  float toSun = clamp(dot(-V, uKeyDir), 0.0, 1.0);
  float through = leaf * sun * open * clamp(0.4 - ndl * 0.6, 0.0, 1.0) * (0.25 + 0.75 * toSun * toSun);
  light += uKeyColor * (through * 0.5 / PI) * vec3(1.0, 0.95, 0.35);
  // wood stands under the crown: it sees more of the ground and the leaves than of the sky
  float up = (N.y * 0.5 + 0.5) * mix(0.45, 1.0, leaf);
  vec3 amb = mix(uAmbientGround, uAmbientSky, up) * (0.12 + 0.88 * open);
  vec3 col = albedo * (light + amb + gTreeLamp * (0.3 + 0.7 * open));
  // leaves are glossy: they give back a little of the sky, and glint towards the sun
  vec3 H = normalize(V + uKeyDir);
  float glint = pow(clamp(dot(N, H), 0.0, 1.0), 12.0) * 0.007 * sun;
  col += (uAmbientSky * (0.022 * (0.4 + 0.6 * max(N.y, 0.0))) + uKeyColor * glint) * (leaf * open);
  return col;
}
`,Ht=`
attribute vec4 aData;       // x: foliage, y: sway, z: sway phase, w: depth in crown
varying vec3 vNormal;
varying vec2 vUv;
varying vec2 vLeafOcc;
#ifdef BAKE
varying vec3 vView;
void main() {
  vNormal = normal;
  vUv = uv;
  vLeafOcc = aData.xw;
  vec4 v = viewMatrix * vec4(position, 1.0);
  vView = v.xyz;
  gl_Position = projectionMatrix * v;
}
#else
attribute vec4 aInst0;      // xyz: foot of the tree relative to the batch origin, w: turn about the vertical
attribute vec4 aInst1;      // x: horizontal scale, y: vertical scale, z: seed 0..1, w: crown radius (m)
uniform vec3 uOriginRel;    // batch origin - camera
uniform vec4 uLod;          // fade in from x over 1/y (y = 0: no fade in), fade out from z over 1/w
uniform vec2 uWind;
uniform float uTime;
uniform float uCurvature;
uniform float uCamY;
uniform vec3 uKeyDir;
varying vec3 vRel;
varying vec2 vFade;
varying vec3 vTint;
varying float vSun;
varying vec3 vLamp;
${it}

void main() {
  vec3 foot = uOriginRel + aInst0.xyz;
  float dist = length(foot);
  float fadeOut = clamp((dist - uLod.z) * uLod.w, 0.0, 1.0);
  float fadeIn = uLod.y > 0.0 ? clamp((dist - uLod.x) * uLod.y, 0.0, 1.0) : 1.0;
  if (fadeOut >= 1.0 || fadeIn <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vFade = vec2(fadeOut, fadeIn);

  float c = cos(aInst0.w);
  float s = sin(aInst0.w);
  vec3 p = position * vec3(aInst1.x, aInst1.y, aInst1.x);
  p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  vec3 n = normal / vec3(aInst1.x, aInst1.y, aInst1.x);
  n = normalize(vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z));

  // wind: limbs sway with the gusts, leaves tremble
  float sway = aData.y;
  float phase = aData.z * 6.2832 + aInst1.z * 40.0;
  float gust = 0.5 + 0.5 * sin(uTime * 0.6 + aInst1.z * 30.0 + dot(aInst0.xz, vec2(0.031, 0.017)));
  p.xz += uWind * (sway * sway * (0.010 + 0.022 * gust) * (1.0 + 0.6 * sin(uTime * 1.7 + phase)));
  p += n * (aData.x * 0.004 * length(uWind) * sin(uTime * 5.1 + phase * 3.0 + p.y * 2.3));

  vec3 rel = foot + p;
  vRel = rel;
  vNormal = n;
  vUv = uv;
  vLeafOcc = aData.xw;
  // every tree a little different in colour
  float h1 = fract(aInst1.z * 7.31);
  float h2 = fract(aInst1.z * 13.77);
  vTint = vec3(0.90 + 0.22 * h1, 0.92 + 0.14 * h2, 0.82 + 0.3 * h1) * (0.88 + 0.24 * h2);
  // and every bough of it: some a little yellower, some darker
  float h3 = fract(aData.z * 5.37 + aInst1.z * 3.1);
  vTint *= mix(vec3(1.0), vec3(0.86 + 0.3 * h3, 0.9 + 0.2 * h3, 0.8 + 0.25 * fract(h3 * 7.7)), aData.x);
  // sunlight reaching this part past everything but the tree's own crown
  vSun = sunVisibilityFrom(rel, rel.y + uCamY, aInst1.w * 1.15 + 0.5);
  // street lamps light a tree from the side and below, as far up as their lanterns
  vLamp = lampLight(rel) * (0.159155 * (1.0 - smoothstep(4.0, 11.0, p.y)));
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
}
#endif
`,Ut=`
uniform sampler2DArray uFoliage;
uniform sampler2DArray uMatA;
uniform sampler2DArray uMatN;
uniform float uLeafLayer;
uniform float uBarkLayer;
uniform vec3 uBarkTint;
uniform vec3 uLeafTint;
varying vec3 vNormal;
varying vec2 vUv;
varying vec2 vLeafOcc;
#ifdef BAKE
uniform float uBake;
varying vec3 vView;
#else
uniform float uCamY;
varying vec3 vRel;
varying vec2 vFade;
varying vec3 vTint;
varying float vSun;
varying vec3 vLamp;
${Vt}
${P}
#endif

void main() {
#ifndef BAKE
  float dth = ditherNoise(gl_FragCoord.xy);
  if (dth < vFade.x || dth >= vFade.y) discard;
  vec3 pos = vRel;
  vec3 toEye = -normalize(vRel);
#else
  vec3 pos = vView;
  vec3 toEye = vec3(0.0, 0.0, 1.0);
#endif
  float leaf = step(0.5, vLeafOcc.x);
  vec3 albedo;
  vec3 N = normalize(vNormal);
  if (leaf > 0.5) {
    vec4 t = texture(uFoliage, vec3(vUv, uLeafLayer));
    if (t.a < 0.5) discard;
    // a spray seen edge on is a streak, not foliage: leave it out (the pattern is fixed to the leaves)
    vec3 face = normalize(cross(dFdx(pos), dFdy(pos)));
    vec2 cell = floor(vUv * 192.0);
    float grain = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    if (abs(dot(face, toEye)) < 0.07 + 0.13 * grain) discard;
    albedo = t.rgb * uLeafTint;
  } else {
    vec4 t = texture(uMatA, vec3(vUv, uBarkLayer));
    albedo = t.rgb * uBarkTint * mix(0.7, 1.15, t.a);
#ifndef BAKE
    if (!gl_FrontFacing) N = -N;
    // the relief of the bark, in a frame built from how the texture lies on screen
    vec2 nt = texture(uMatN, vec3(vUv, uBarkLayer)).rg * 2.0 - 1.0;
    vec3 dp1 = dFdx(vRel);
    vec3 dp2 = dFdy(vRel);
    vec2 du1 = dFdx(vUv);
    vec2 du2 = dFdy(vUv);
    vec3 dp2perp = cross(dp2, N);
    vec3 dp1perp = cross(N, dp1);
    vec3 T = dp2perp * du1.x + dp1perp * du2.x;
    vec3 B = dp2perp * du1.y + dp1perp * du2.y;
    float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
    N = normalize(N * sqrt(max(0.0, 1.0 - dot(nt, nt))) + (T * nt.x + B * nt.y) * (inv * 0.9));
#endif
  }
#ifdef BAKE
  if (uBake < 0.5) gl_FragColor = vec4(sqrt(albedo), 1.0);
  // alpha: 1 .. 0.5 on foliage from the outside of the crown inwards, below 0.5 on bark
  else gl_FragColor = vec4(N * 0.5 + 0.5, leaf > 0.5 ? 1.0 - 0.5 * vLeafOcc.y : 0.49 * (1.0 - vLeafOcc.y));
#else
  if (leaf > 0.5) albedo *= vTint;
  gTreeLamp = vLamp;
  vec3 col = shadeTree(albedo, N, toEye, vLeafOcc.y, leaf, vSun);
  col = applyAerial(col, vRel + vec3(0.0, uCamY, 0.0), vec3(0.0, uCamY, 0.0));
  gl_FragColor = vec4(col, 1.0);
#endif
}
`,Wt=`
uniform sampler2D tSrc;
uniform sampler2D tCover;
uniform vec2 uTexel;
uniform vec4 uFill;
uniform float uBake;
uniform int uTaps;
varying vec2 vUv;
void main() {
  vec4 sum = vec4(0.0);
  float wsum = 0.0;
  float half_ = float(uTaps - 1) * 0.5;
  for (int j = 0; j < uTaps; j++) {
    for (int i = 0; i < uTaps; i++) {
      vec2 uv = vUv + (vec2(float(i), float(j)) - half_) * uTexel;
      float w = texture2D(tCover, uv).a;
      sum += texture2D(tSrc, uv) * w;
      wsum += w;
    }
  }
  float n = float(uTaps * uTaps);
  if (uBake < 0.5) gl_FragColor = vec4(wsum > 0.0 ? sum.rgb / wsum : uFill.rgb, wsum / n);
  else gl_FragColor = wsum > 0.0 ? sum / wsum : uFill;
}
`,Gt=`
#define NMODEL 16
attribute vec4 aInst0;      // xyz: foot of the tree relative to the tile origin (y above datum), w: turn
attribute vec4 aInst1;      // x: horizontal scale, y: vertical scale, z: seed, w: model
uniform vec3 uOriginRel;    // tile origin - camera (y: -camera height)
uniform vec4 uLod;          // fade in from x over 1/y, fade out from z over 1/w
uniform vec4 uFrame[NMODEL];  // x: half width of the pictures (m), y z w: half height at each elevation
uniform vec4 uFrameB[NMODEL]; // x: height of the picture centre (m), y: crown radius (m)
uniform float uCurvature;
uniform float uCamY;
varying vec3 vRel;
varying vec3 vUvl;          // atlas uv, layer
varying vec2 vFade;
varying vec3 vTint;
varying vec2 vTurn;         // cos, sin of the tree's turn
varying float vSun;
varying vec3 vLamp;
${it}

void main() {
  vec3 foot = uOriginRel + aInst0.xyz;
  float dist = length(foot);
  float fadeIn = clamp((dist - uLod.x) * uLod.y, 0.0, 1.0);
  float fadeOut = clamp((dist - uLod.z) * uLod.w, 0.0, 1.0);
  if (fadeIn <= 0.0 || fadeOut >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vFade = vec2(fadeOut, fadeIn);
  int m = int(aInst1.w + 0.5);
  vec4 fr = uFrame[m];
  vec4 fb = uFrameB[m];
  vec3 centre = foot + vec3(0.0, fb.x * aInst1.y, 0.0);
  vec3 toCam = -normalize(centre);
  // nearest picture: its compass direction (in the tree's own frame) and height
  float az = atan(toCam.x, toCam.z) - aInst0.w;
  float ai = floor(az / 6.2831853 * 8.0 + 0.5 + (fract(aInst1.z * 91.7) - 0.5) * 0.3);
  float el = asin(clamp(toCam.y, -1.0, 1.0));
  float ei = clamp(floor(el / ${Bt.toFixed(6)} + 0.5), 0.0, 2.0);
  float A = ai * (6.2831853 / 8.0) + aInst0.w;
  float E = ei * ${Bt.toFixed(6)};
  vec3 d = vec3(sin(A) * cos(E), sin(E), cos(A) * cos(E));
  vec3 right = vec3(cos(A), 0.0, -sin(A));
  vec3 up = cross(d, right);
  float halfH = ei < 0.5 ? fr.y : (ei < 1.5 ? fr.z : fr.w);
  vec3 offs = right * (position.x * fr.x * aInst1.x) + up * vec3(aInst1.x, aInst1.y, aInst1.x) * (position.y * halfH);
  vec3 rel = centre + offs;
  vRel = rel;
  float col = mod(ai, 8.0);
  // stay a texel inside the picture: its neighbours in the atlas are other views
  vUvl = vec3((col + 0.5 + position.x * 0.492) / 8.0, (ei + 0.5 + position.y * 0.492) / 3.0, aInst1.w);
  vTurn = vec2(cos(aInst0.w), sin(aInst0.w));
  float h1 = fract(aInst1.z * 7.31);
  float h2 = fract(aInst1.z * 13.77);
  vTint = vec3(0.90 + 0.22 * h1, 0.92 + 0.14 * h2, 0.82 + 0.3 * h1) * (0.88 + 0.24 * h2);
  vSun = sunVisibilityFrom(rel, rel.y + uCamY, fb.y * aInst1.x * 1.15 + 0.5);
  vLamp = lampLight(rel) * (0.159155 * (1.0 - smoothstep(4.0, 11.0, rel.y - foot.y)));
  rel.y -= dot(rel.xz, rel.xz) * uCurvature;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.0);
}
`,Kt=`
uniform sampler2DArray uImpA;   // sqrt(albedo), coverage
uniform sampler2DArray uImpN;   // normal, depth in crown (and foliage or bark)
uniform vec2 uImpSize;          // atlas size in pixels
uniform float uCamY;
varying vec3 vRel;
varying vec3 vUvl;
varying vec2 vFade;
varying vec3 vTint;
varying vec2 vTurn;
varying float vSun;
varying vec3 vLamp;
${Vt}
${P}

void main() {
  float dth = ditherNoise(gl_FragCoord.xy);
  if (dth < vFade.x || dth >= vFade.y) discard;
  vec4 a = texture(uImpA, vUvl);
  // thin parts fade from the small mip levels: make up for it, or far trees lose their crowns
  vec2 px = vUvl.xy * uImpSize;
  vec2 dx = dFdx(px);
  vec2 dy = dFdy(px);
  float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
  if (a.a * (1.0 + 0.35 * lod) < 0.5) discard;
  vec4 nb = texture(uImpN, vUvl);
  vec3 n = nb.xyz * 2.0 - 1.0;
  vec3 N = normalize(vec3(vTurn.x * n.x + vTurn.y * n.z, n.y, -vTurn.y * n.x + vTurn.x * n.z));
  // alpha of the normal atlas: 1 .. 0.5 foliage from the outside inwards, 0.5 .. 0 bark
  float leaf = step(0.5, nb.a);
  float occ = leaf > 0.5 ? (1.0 - nb.a) * 2.0 : 1.0 - nb.a * 2.0;
  vec3 albedo = a.rgb * a.rgb * mix(vec3(1.0), vTint, leaf);
  vec3 V = -normalize(vRel);
  gTreeLamp = vLamp;
  vec3 col = shadeTree(albedo, N, V, clamp(occ, 0.0, 1.0), leaf, vSun);
  col = applyAerial(col, vRel + vec3(0.0, uCamY, 0.0), vec3(0.0, uCamY, 0.0));
  gl_FragColor = vec4(col, 1.0);
}
`;function qt(e){let t=e>>>0;return()=>{t=t+0x6d2b79f5>>>0;let e=t;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}var q=(e,t)=>[e[0]+t[0],e[1]+t[1],e[2]+t[2]],J=(e,t)=>[e[0]-t[0],e[1]-t[1],e[2]-t[2]],Y=(e,t)=>[e[0]*t,e[1]*t,e[2]*t],Jt=(e,t)=>e[0]*t[0]+e[1]*t[1]+e[2]*t[2],X=(e,t)=>[e[1]*t[2]-e[2]*t[1],e[2]*t[0]-e[0]*t[2],e[0]*t[1]-e[1]*t[0]],Yt=e=>Math.hypot(e[0],e[1],e[2]),Z=e=>{let t=Yt(e)||1;return[e[0]/t,e[1]/t,e[2]/t]},Xt=(e,t,n)=>[e[0]+(t[0]-e[0])*n,e[1]+(t[1]-e[1])*n,e[2]+(t[2]-e[2])*n],Q=e=>Math.min(1,Math.max(0,e)),Zt=1,Qt=class{pos=[];nrm=[];uv=[];data=[];idx=[];get count(){return this.pos.length/3}vertex(e,t,n,r,i,a,o,s){let c=this.count;return this.pos.push(e[0],e[1],e[2]),this.nrm.push(t[0],t[1],t[2]),this.uv.push(n,r),this.data.push(i*255,Q(a)*255,Q(o)*255,Q(s)*255),c}tube(e,t,n,r,i,a,o=0){let s=e.length;if(s<2)return;let c=Z(J(e[1],e[0])),l=Math.abs(c[1])<.9?Z(X(c,[0,1,0])):Z(X(c,[1,0,0])),u=Math.max(1,Math.round(2*Math.PI*t[0]/Zt)),d=o,f=this.count;for(let o=0;o<s;o++){let f=Z(o===0?J(e[1],e[0]):o===s-1?J(e[s-1],e[s-2]):J(e[o+1],e[o-1])),p=X(c,f),m=Yt(p);if(m>1e-5){let e=Jt(c,f),t=Z(p),n=Jt(t,l),r=X(t,l);l=Z([l[0]*e+r[0]*m+t[0]*n*(1-e),l[1]*e+r[1]*m+t[1]*n*(1-e),l[2]*e+r[2]*m+t[2]*n*(1-e)])}c=f;let h=X(f,l);o>0&&(d+=Yt(J(e[o],e[o-1]))/Zt);for(let s=0;s<=n;s++){let c=s/n*Math.PI*2,f=Math.cos(c),p=Math.sin(c),m=[l[0]*f+h[0]*p,l[1]*f+h[1]*p,l[2]*f+h[2]*p];this.vertex(q(e[o],Y(m,t[o])),m,s/n*u,d,0,r[o],a,i[o])}}let p=n+1;for(let e=0;e<s-1;e++)for(let t=0;t<n;t++){let n=f+e*p+t,r=n+1,i=n+p,a=i+1;this.idx.push(n,r,i,r,a,i)}}card(e,t,n,r,i,a,o,s,c,l,u,d=0){let f=Y(n,r*.5),p=i&1,m=i>>1,h=.004,g=p*.5+h,_=p*.5+.5-h,v=m*.5+h,y=m*.5+.5-h,b=this.vertex(J(e,f),a,g,y,1,s,c,l),x=this.vertex(q(e,f),a,_,y,1,s,c,l);if(d===0){let n=q(e,Y(t,r)),i=this.vertex(q(n,f),o,_,v,1,s+.08,c,u),a=this.vertex(J(n,f),o,g,v,1,s+.08,c,u);this.idx.push(b,x,i,b,i,a);return}let S=Z(X(n,t)),C=q(e,Y(t,r*.5)),w=q(C,q(Y(t,r*.5*Math.cos(d)),Y(S,r*.5*Math.sin(d)))),T=(v+y)*.5,E=Z(q(a,o)),D=(l+u)*.5,O=this.vertex(q(C,f),E,_,T,1,s+.04,c,D),k=this.vertex(J(C,f),E,g,T,1,s+.04,c,D),A=this.vertex(q(w,f),o,_,v,1,s+.1,c,u),j=this.vertex(J(w,f),o,g,v,1,s+.1,c,u);this.idx.push(b,x,O,b,O,k,k,O,A,k,A,j)}finish(){return{position:new Float32Array(this.pos),normal:new Float32Array(this.nrm),uv:new Float32Array(this.uv),data:new Uint8Array(this.data.map(e=>Math.round(e))),index:new Uint32Array(this.idx),triangles:this.idx.length/3}}};function $t(e,t,n,r){let i=[];for(let a=0;a<=r;a++){let o=a/r;i.push(Xt(Xt(e,t,o),Xt(t,n,o),o))}return i}function en(e){let t=e()*2-1,n=e()*Math.PI*2,r=Math.sqrt(Math.max(0,1-t*t));return[Math.cos(n)*r,t,Math.sin(n)*r]}var tn=(()=>{let e=[];for(let t=0;t<20;t++){let n=1-2*(t+.5)/20,r=Math.sqrt(1-n*n),i=t*2.39996323;e.push({d:[Math.cos(i)*r,n,Math.sin(i)*r],w:n>0?.55+.45*n:.3})}return e})();function nn(e,t){let n=qt(e.seed*7919+13),r=qt(e.seed*104729+71+t),i=new Qt,a=e.height,o=e.radius,s=e.crownBase*a,c=a-s,l=[0,s+c*.5,0],u=[],d=e.leader?a*.97:s+c*(e.stems>1?.45:.5),f=e.trunk*1.25;for(let t=0;t<e.stems;t++){let r=e.stems>1?.25+.2*n():.02+.03*n(),i=e.stems>1?t/e.stems*Math.PI*2+n():n()*Math.PI*2,o=[],s=[],c=[0,0,0],l=e.stems>1?.12:0;for(let t=0;t<=9;t++){let u=-.5+t/9*(d+.5);t>0&&(c=q(Y(c,.7),[(n()-.5)*.02*a,0,(n()-.5)*.02*a]));let p=l+r*Math.max(0,u)*.6;o.push([Math.cos(i)*p+c[0],u,Math.sin(i)*p+c[2]]);let m=1+.55*Math.exp(-Math.max(0,u)/.5),h=e.leader?1-.92*Math.max(0,u/a):1-.55*Q(u/d);s.push(f/(e.stems>1?1.6:1)*m*h)}u.push({path:o,radii:s})}let p=(e,t)=>{let n=u[e%u.length],r=Q((t+.5)/(d+.5))*(n.path.length-1),i=Math.min(n.path.length-2,Math.floor(r));return{p:Xt(n.path[i],n.path[i+1],r-i),rad:n.radii[i]+(n.radii[i+1]-n.radii[i])*(r-i)}},m=[],h=e.clumps,g=n()*Math.PI*2;for(let t=0;t<h;t++){let r=.07+.93*((t+.5)/h)**.85,i=o*(e.clumpSize[0]+(e.clumpSize[1]-e.clumpSize[0])*n())*(1.08-.2*r),l=e.profile(r)*o,u=g+t*2.39996+(n()-.5)*.7,d=Math.max(0,l-i*.72)*(.88+.12*n()),f=s+r*Math.max(c-i*e.clumpFlat*.85,c*.5)+(n()-.5)*.06*c,p=[Math.cos(u)*d,f,Math.sin(u)*d],_=m.length;m.push({c:p,r:i,ry:i*e.clumpFlat,phase:n(),parent:_});let v=n()<.55?1:2;for(let t=0;t<v;t++){let t=en(n),r=d>.01?[p[0]/d,0,p[2]/d]:[t[0],0,t[2]],o=Z([r[0]*.75+t[0]*.7,.15+t[1]*.5*e.clumpFlat,r[2]*.75+t[2]*.7]),s=i*(.46+.18*n()),c=e.leader?.6:.76,l=[p[0]+o[0]*i*c,p[1]+o[1]*i*e.clumpFlat*c,p[2]+o[2]*i*c];l[1]=Math.min(l[1],a-s*e.clumpFlat*.8),m.push({c:l,r:s,ry:s*e.clumpFlat,phase:n(),parent:_})}}let _=o*.42*e.profile(.5),v=[...m,{c:l,r:_,ry:c*.3}],y=2.1/(2*(m.reduce((e,t)=>e+t.r,0)/m.length)),b=(e,t)=>{let n=0;for(let r of v){let i=(e[0]-r.c[0])/r.r,a=(e[1]-r.c[1])/r.ry,o=(e[2]-r.c[2])/r.r,s=t[0]/r.r,c=t[1]/r.ry,l=t[2]/r.r,u=s*s+c*c+l*l,d=i*s+a*c+o*l,f=i*i+a*a+o*o-1,p=d*d-u*f;if(p<=0)continue;let m=Math.sqrt(p),h=(-d+m)/u;h<=0||(n+=h-Math.max(0,(-d-m)/u))}return Math.exp(-y*n)},x=e=>{let t=0,n=0,r=0,i=0,a=0;for(let o of tn){let s=b(e,o.d)*o.w;t+=o.d[0]*s,n+=o.d[1]*s,r+=o.d[2]*s,i+=s,a+=o.w}return{n:Z([t,n+1e-4,r]),occ:1-Q(i/a*1.9)}},S=e=>.2*Q(e[1]/a)+.6*Q(Math.hypot(e[0],e[2])/o),C=e=>x(e).occ;u.forEach(n=>{let r=t?e.stems>1?6:10:e.stems>1?4:6,o=t?n.path:n.path.filter((e,t)=>t%2==0||t===n.path.length-1),c=t?n.radii:n.radii.filter((e,t)=>t%2==0||t===n.radii.length-1);i.tube(o,c,r,o.map(e=>.25*Q(e[1]/a)**2),o.map(e=>e[1]<s*.8?0:C(e)),0)});let w=e.card*(t?1:1.7),T=e.cover*(t?1:.9),E=Math.round(e.clumps*(t?2.2:.9));for(let n=0;n<E;n++){let n=en(r),a=.35+.75*r(),o=[n[0]*_*a,l[1]+n[1]*c*.3*a,n[2]*_*a],s=Z([n[0]+(r()-.5)*.8,Math.abs(n[1])*.6+.3,n[2]+(r()-.5)*.8]),u=Z(X(s,en(r))),d=e.card*(t?1.9:2.6),f=x(o),p=Math.max(f.occ,.8);i.card(J(o,Y(s,d*.5)),s,u,d,Math.floor(r()*4),f.n,f.n,.3,r(),p,p)}let D=[];return m.forEach((a,c)=>{let l=a.parent===c,f=t?6:3,m,h;if(l){let r=c%u.length,l=Math.max(s*.9,.4),g=e.leader?Math.min(d-.2,a.c[1]-Math.hypot(a.c[0],a.c[2])*(.1+e.lift*.3)):l+(a.c[1]-l)*(.12+.3*n());g=Math.max(l*.8,Math.min(d,g));let _=p(r,g),v=J(a.c,_.p),y=[v[0],0,v[2]],b=q(_.p,q(Y(y,.55),[0,v[1]*(.25-e.lift*.5),0]));m=$t(_.p,b,a.c,f),h=Math.max(.03,Math.min(_.rad*.7,_.rad*.5*Math.sqrt(a.r/(o*e.clumpSize[1]))+.01)),D[c]=m,i.tube(m,m.map((e,t)=>h*(1-t/f*.8)+.012),t?6:4,m.map(S),m.map(C),a.phase)}else{let e=D[a.parent],n=e[e.length-2];m=$t(n,q(Xt(n,a.c,.5),[0,a.r*.15,0]),a.c,t?4:2),h=.05+a.r*.012,t&&i.tube(m,m.map((e,t)=>h*(1-.7*(t/(m.length-1)))+.008),4,m.map(S),m.map(C),a.phase)}let g=(e,t)=>[a.c[0]+e[0]*a.r*t,a.c[1]+e[1]*a.ry*t,a.c[2]+e[2]*a.r*t];if(t){let e=l?4+Math.floor(r()*3):2,t=m.length;for(let n=0;n<e;n++){let e=en(r);e[1]<-.3&&(e[1]=-e[1]);let o=m[Math.max(1,t-2-n%3)],s=g(e,.74),c=$t(o,q(Xt(o,s,.5),[0,a.r*.12,0]),s,3);i.tube(c,[h*.3+.012,h*.22+.01,.012,.007],3,c.map(S),c.map(C),a.phase)}}let _=4*Math.PI*a.r*a.r*(.5+.5*e.clumpFlat),v=Math.max(t?6:3,Math.round(T*_/(w*w)));for(let n=0;n<v;n++){let n=en(r);n[1]<-.45&&r()<.65&&(n[1]=-n[1]*.6);let o=w*(.85+.3*r()),s,c,l,u;if(r()<.5){u=g(n,.78+.2*r());let t=Z([n[0]*.5+(r()-.5)*.9,.75+(r()-.5)*.6+e.lift,n[2]*.5+(r()-.5)*.9]);c=Z(J(t,Y(n,Jt(t,n)*.8))),l=Z(X(c,n)),s=J(u,Y(c,o*.5))}else{let t=g(n,.82+.3*r());c=Z([n[0]+(r()-.5)*.7,n[1]*.7+.3+e.lift*.5+(r()-.5)*.4,n[2]+(r()-.5)*.7]),l=Z(X(c,en(r))),s=J(t,Y(c,o)),u=J(t,Y(c,o*.4))}let d=[.12,.88].map(e=>{let t=q(s,Y(c,o*e)),n=x(t),r=Z([(t[0]-a.c[0])/a.r,(t[1]-a.c[1])/a.ry,(t[2]-a.c[2])/a.r]);return{n:Z([n.n[0]*.65+r[0]*.35,n.n[1]*.65+r[1]*.35,n.n[2]*.65+r[2]*.35]),occ:n.occ}});i.card(s,c,l,o,Math.floor(r()*4),d[0].n,d[1].n,S(u),a.phase,d[0].occ,d[1].occ,t?(r()-.25)*.9:0)}}),{mesh:i.finish(),trunkRadius:f*1.3}}function rn(e){let t=nn(e,1),n=nn(e,0),r=0,i=0,a=t.mesh.position;for(let e=0;e<a.length;e+=3){a[e+1]>r&&(r=a[e+1]);let t=Math.hypot(a[e],a[e+2]);t>i&&(i=t)}return{spec:e,near:t.mesh,mid:n.mesh,height:r,radius:i,trunkRadius:t.trunkRadius}}var an=e=>Math.sqrt(Math.max(0,1-(2*e**.85-1)**2))*.92+.08*(1-e),on=e=>Math.sqrt(Math.max(0,1-(2*e**1.1-1)**2)),sn=e=>Math.min(1,.35+1.1*e)*Math.sqrt(Math.max(0,1-e**5)),cn=e=>Math.min(1,e/.12)*Math.max(0,1-e)**.6*.95+.05,ln=e=>Math.sqrt(Math.max(0,1-(2*e**.7-1)**2))*.85+.15*(1-e),un=[{name:`oak`,kind:0,foliage:`oak`,foliageBare:`oak_bare`,height:15,radius:6.6,trunk:.38,crownBase:.2,profile:an,leader:!1,stems:1,clumps:14,clumpSize:[.36,.48],clumpFlat:.85,card:1.15,cover:1.3,bark:[1.7,1.75,2],tint:[1,1,1],lift:0,seed:11},{name:`oak_tall`,kind:0,foliage:`oak`,foliageBare:`oak_bare`,height:17,radius:5,trunk:.32,crownBase:.36,profile:on,leader:!1,stems:1,clumps:12,clumpSize:[.38,.52],clumpFlat:.9,card:1.1,cover:1.3,bark:[1.7,1.75,2],tint:[.96,1,.95],lift:.1,seed:23},{name:`sycamore`,kind:0,foliage:`sycamore`,foliageBare:`sycamore_bare`,height:16,radius:6,trunk:.35,crownBase:.22,profile:on,leader:!1,stems:1,clumps:14,clumpSize:[.38,.5],clumpFlat:.95,card:1.4,cover:1.35,bark:[2.3,2.5,3.1],tint:[.95,1,1],lift:.05,seed:37},{name:`elm`,kind:0,foliage:`elm`,foliageBare:`elm_bare`,height:18,radius:4.8,trunk:.3,crownBase:.3,profile:on,leader:!1,stems:1,clumps:13,clumpSize:[.36,.5],clumpFlat:1.05,card:1.1,cover:1.25,bark:[1.6,1.7,2],tint:[1.04,1.02,.95],lift:.2,seed:41},{name:`thorn`,kind:1,foliage:`shrub`,foliageBare:`shrub_bare`,height:5,radius:2.7,trunk:.09,crownBase:.1,profile:ln,leader:!1,stems:3,clumps:8,clumpSize:[.42,.58],clumpFlat:.9,card:.9,cover:1.3,bark:[1.15,1.2,1.45],tint:[1,1,1],lift:.1,seed:53},{name:`thorn_tall`,kind:1,foliage:`shrub`,foliageBare:`shrub_bare`,height:6,radius:2.4,trunk:.1,crownBase:.16,profile:ln,leader:!1,stems:2,clumps:7,clumpSize:[.44,.6],clumpFlat:1,card:.9,cover:1.25,bark:[1.15,1.2,1.45],tint:[.95,1.02,.92],lift:.2,seed:67},{name:`holm`,kind:2,foliage:`holm`,height:13,radius:5.8,trunk:.34,crownBase:.16,profile:an,leader:!1,stems:1,clumps:15,clumpSize:[.36,.5],clumpFlat:.9,card:1,cover:1.5,bark:[1,1.05,1.3],tint:[1,1,1],lift:.05,seed:71},{name:`holm_tall`,kind:2,foliage:`holm`,height:15,radius:5,trunk:.32,crownBase:.26,profile:on,leader:!1,stems:1,clumps:13,clumpSize:[.38,.52],clumpFlat:.95,card:1,cover:1.5,bark:[1,1.05,1.3],tint:[.95,1,1],lift:.1,seed:83},{name:`pine`,kind:3,foliage:`pine`,height:19,radius:5.4,trunk:.3,crownBase:.52,profile:sn,leader:!0,stems:1,clumps:10,clumpSize:[.36,.5],clumpFlat:.42,card:1.3,cover:1.35,bark:[1.9,1.5,1.65],tint:[1,1,1],lift:-.05,seed:97},{name:`pine_broad`,kind:3,foliage:`pine`,height:16,radius:6.4,trunk:.34,crownBase:.45,profile:sn,leader:!0,stems:1,clumps:11,clumpSize:[.34,.48],clumpFlat:.4,card:1.3,cover:1.35,bark:[1.9,1.5,1.65],tint:[.96,1,.94],lift:-.1,seed:101},{name:`cypress`,kind:4,foliage:`cypress`,height:16,radius:5,trunk:.34,crownBase:.1,profile:cn,leader:!0,stems:1,clumps:16,clumpSize:[.34,.46],clumpFlat:.8,card:1.2,cover:1.5,bark:[1.5,1.35,1.65],tint:[1,1,1],lift:.15,seed:113}],$=8;function dn(e){let t=ie(e),n=Math.floor((Date.UTC(t.year,t.month-1,t.day)-Date.UTC(t.year,0,1))/864e5)+1;if(n<98||n>=340)return{bare:!0,tint:[1,1,1]};let r=(e,t,n)=>[e[0]+(t[0]-e[0])*n,e[1]+(t[1]-e[1])*n,e[2]+(t[2]-e[2])*n],i=[1,1,1];return n<150?{bare:!1,tint:r([1.35,1.3,.75],i,(n-98)/52)}:n<285?{bare:!1,tint:[1,1,1]}:n<318?{bare:!1,tint:r(i,[2.3,1.25,.5],(n-285)/33)}:{bare:!1,tint:r([2.3,1.25,.5],[2,.95,.45],(n-318)/22)}}var fn=class r{app;data;meta;library;foliage;shadows;group=new a;stats={tiles:0,near:0,mid:0,far:0};seasonMode=`date`;tiles=new Map;index=new Map;tileSize;models=[];byKind=[];near=[];mid=[];impA;impN;frameSize=128;frames=[];framesB=[];crowns=[];leafTint=new e(1,1,1);season={bare:!1,tint:[1,1,1]};bakedSeason=``;seasonCheck=-1e9;dNear=30;dMid=100;range=3e3;frame=0;loading=0;selAt=new e(1e9,0,1e9);selDirty=!0;trunks=[];shared;nearOrigin=new e;uNearOrigin={value:new e};uLodNear={value:new j};uLodMid={value:new j};uLodFar={value:new j};uCamY={value:0};impostorMat;occluderMat;quad;sphere=new u;frustum=new ce;pv=new o;constructor(t,r,i,a,o,s){this.app=t,this.data=r,this.meta=i,this.library=a,this.foliage=o,this.shadows=s,this.group.name=`trees`,this.tileSize=U/2**i.level;for(let[e,t,n]of i.tiles)this.index.set(t*4096+e,n);this.models=un.slice(0,16).map(rn),this.byKind=i.species.map(()=>[]),this.models.forEach((e,t)=>this.byKind[e.spec.kind]?.push(t)),this.byKind.forEach(e=>e.sort((e,t)=>this.models[e].radius/this.models[e].height-this.models[t].radius/this.models[t].height));for(let e=0;e<16;e++)this.frames.push(new j(1,1,1,1)),this.framesB.push(new j(1,1,0,0)),this.crowns.push(new j(1,1,.5,1));this.models.forEach((e,t)=>{let n=e.height/2,r=e.near.position,i=[0,0,0];for(let e=0;e<r.length;e+=3){let t=Math.hypot(r[e],r[e+2]),a=Math.abs(Math.max(r[e+1],0)-n);for(let e=0;e<3;e++){let n=e*Bt;i[e]=Math.max(i[e],a*Math.cos(n)+t*Math.sin(n))}}this.frames[t].set(e.radius*1.02,i[0]*1.02,i[1]*1.02,i[2]*1.02),this.framesB[t].set(n,e.spec.radius,0,0)}),this.shared={uKeyDir:F.uKeyDir,uKeyColor:F.uKeyColor,uAmbientSky:F.uAmbientSky,uAmbientGround:F.uAmbientGround,uCurvature:F.uCurvature,uTime:F.uTime,uWind:F.uWind,uSkyLUT:F.uSkyLUT,uSkyLutSize:F.uSkyLutSize,uSkyScale:F.uSkyScale,uCameraHeightKm:F.uCameraHeightKm,uFogRayleigh:F.uFogRayleigh,uFogMie:F.uFogMie,uCamY:this.uCamY,uFoliage:{value:o.texture},uMatA:{value:a.albedo},uMatN:{value:a.normal},uBarkLayer:{value:a.layer(`bark`)},...s.uniforms};let c=()=>{let e=new O(null,this.frameSize*8,this.frameSize*3,this.models.length);return e.format=n,e.type=w,e.colorSpace=``,e.wrapS=z,e.wrapT=z,e.minFilter=g,e.magFilter=m,e.generateMipmaps=!0,e.source.dataReady=!1,e.needsUpdate=!0,t.renderer.initTexture(e),e};this.impA=c(),this.impN=c(),this.quad=new D,this.quad.setAttribute(`position`,new M(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3)),this.quad.setIndex([0,1,2,0,2,3]),this.impostorMat=new L({vertexShader:Gt,fragmentShader:Kt,uniforms:{...this.shared,uOriginRel:{value:new e},uLod:this.uLodFar,uFrame:{value:this.frames},uFrameB:{value:this.framesB},uImpA:{value:this.impA},uImpN:{value:this.impN},uImpSize:{value:new _(this.frameSize*8,this.frameSize*3)}},side:2}),this.occluderMat=new L({vertexShader:pn,fragmentShader:mn,uniforms:{...s.occUniforms,uTileOrigin:{value:new _},uCrown:{value:this.crowns},uMinRadius:{value:2.6}},depthTest:!1,depthWrite:!1,side:2,blending:5,blendEquation:104,blendSrc:201,blendDst:201,toneMapped:!1}),this.models.forEach((e,t)=>{this.near.push(this.makeBatch(e,t,e.near,96,this.uLodNear)),this.mid.push(this.makeBatch(e,t,e.mid,1400,this.uLodMid))}),this.setQuality(t.quality)}static async create(e,t,n,i){let a=await R(`${t.baseUrl}trees/meta.json`).catch(()=>null);if(!a||!a.ok)return null;let o=await a.json(),s=e.quality,c=await zt.load(e.renderer,t.workers,`./assets/gen/foliage/`,s.name===`high`||s.name===`ultra`?1024:512,Math.min(4,s.anisotropy));return new r(e,t,o,n,c,i)}setQuality(e){let t=e.treeDistance;this.dNear=38*t,this.dMid=125*t,this.range=3800*t;let n=this.dNear*.16,r=this.dMid*.14;this.uLodNear.value.set(0,0,this.dNear-n,1/n),this.uLodMid.value.set(this.dNear-n,1/n,this.dMid-r,1/r),this.uLodFar.value.set(this.dMid-r,1/r,this.range*.85,1/(this.range*.15)),this.selDirty=!0}idle(){return this.loading===0&&this.foliage.pending===0&&this.bakedSeason!==``}collide(e,t,n,r,i){let a=this.trunks;for(let n=0;n<a.length;n+=3){let i=e-a[n],o=t-a[n+1],s=a[n+2]+r,c=i*i+o*o;if(c<s*s&&c>1e-8){let r=Math.sqrt(c);e=a[n]+i/r*s,t=a[n+1]+o/r*s}}i.set(e,t)}update(e){this.frame++;let t=e.camera.position;this.uCamY.value=t.y;let n=performance.now();if(n-this.seasonCheck>1e3&&this.foliage.pending===0){this.seasonCheck=n;let t=this.seasonMode===`summer`?{bare:!1,tint:[1,1,1]}:dn(e.clock.ms),r=`${t.bare}|${t.tint.map(e=>e.toFixed(2)).join(`,`)}`;r!==this.bakedSeason&&(this.season=t,this.applySeason(),this.bake(),this.bakedSeason=r,this.shadows.touch())}this.frame%6==1&&this.stream(t),this.pv.multiplyMatrices(e.camera.projectionMatrix,e.camera.matrixWorldInverse);let r=e.camera.reversedDepth===!0;this.frustum.setFromProjectionMatrix(this.pv,se,r);let i=0,a=this.tileSize;for(let e of this.tiles.values()){if(!e.mesh||!e.origin)continue;let n=Math.max(e.x0-t.x,0,t.x-(e.x0+a)),r=Math.max(e.z0-t.z,0,t.z-(e.z0+a)),o=Math.hypot(n,r);this.sphere.center.set(e.x0+a/2,60,e.z0+a/2),this.sphere.radius=a*.75+80;let s=o<this.range&&this.bakedSeason!==``&&this.frustum.intersectsSphere(this.sphere);if(e.mesh.visible=s,!s)continue;e.origin.set(e.x0-t.x,-t.y,e.z0-t.z);let c=o<1200?1:1-.45*Math.min(1,(o-1200)/Math.max(1,this.range-1200)),l=Math.max(1,Math.round(e.count*c));e.mesh.geometry.instanceCount=l,i+=l}this.stats.far=i,this.stats.tiles=this.tiles.size,(this.selDirty||this.selAt.distanceToSquared(t)>4)&&this.select(t),this.uNearOrigin.value.set(this.nearOrigin.x-t.x,-t.y,this.nearOrigin.z-t.z)}makeBatch(n,r,i,a,o){let s=new te;s.setAttribute(`position`,new M(i.position,3)),s.setAttribute(`normal`,new M(i.normal,3)),s.setAttribute(`uv`,new M(i.uv,2)),s.setAttribute(`aData`,new M(i.data,4,!0)),s.setIndex(new M(i.index,1));let c=new Float32Array(a*$),u=new t(c,$);u.setUsage(y),s.setAttribute(`aInst0`,new p(u,4,0)),s.setAttribute(`aInst1`,new p(u,4,4)),s.instanceCount=0;let d=new L({vertexShader:Ht,fragmentShader:Ut,uniforms:{...this.shared,uOriginRel:this.uNearOrigin,uLod:o,uLeafLayer:{value:this.foliage.layer(n.spec.foliage)},uLeafTint:{value:new e(...n.spec.tint)},uBarkTint:{value:new e(...n.spec.bark)}},side:2}),f=new l(s,d);return f.frustumCulled=!1,f.name=`tree:${n.spec.name}:${r}`,this.group.add(f),{mesh:f,buffer:u,array:c,capacity:a,count:0}}applySeason(){let e=this.season;this.models.forEach((t,n)=>{let r=!!t.spec.foliageBare,i=r&&e.bare,a=this.foliage.layer(i?t.spec.foliageBare:t.spec.foliage),o=r&&!i?e.tint:[1,1,1];for(let e of[this.near[n],this.mid[n]]){let n=e.mesh.material.uniforms;n.uLeafLayer.value=a,n.uLeafTint.value.set(t.spec.tint[0]*o[0],t.spec.tint[1]*o[1],t.spec.tint[2]*o[2])}let s=t.spec.crownBase+(1-t.spec.crownBase)*.35;this.crowns[n].set(t.height,t.spec.radius,s,i?.36:t.spec.kind===3?.72:.8)})}bake(){let e=this.app.renderer,t=e.getContext(),r=this.frameSize,i=this.app.quality.name===`low`?2:3,a=r*8,o=r*3,s=e=>new I(a*i,o*i,{format:n,type:w,minFilter:f,magFilter:f,depthBuffer:e,stencilBuffer:!1,generateMipmaps:!1,colorSpace:``}),c=s(!0),u=s(!0),p=new I(a,o,{format:n,type:w,minFilter:f,magFilter:f,depthBuffer:!1,stencilBuffer:!1,generateMipmaps:!1,colorSpace:``}),m=new v(-1,1,1,-1,.1,400),h=new d,g=new L({vertexShader:A,fragmentShader:Wt,uniforms:{tSrc:{value:null},tCover:{value:c.texture},uTexel:{value:new _(1/(a*i),1/(o*i))},uFill:{value:new j},uBake:{value:0},uTaps:{value:i}},depthTest:!1,depthWrite:!1,toneMapped:!1}),y=new D;y.setAttribute(`position`,new M(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3)),y.setAttribute(`uv`,new M(new Float32Array([0,0,2,0,0,2]),2));let b=new l(y,g);b.frustumCulled=!1;let x=new v(-1,1,1,-1,0,1),S=e.getRenderTarget(),C=new le;e.getClearColor(C);let T=e.getClearAlpha();this.models.forEach((n,s)=>{let d=this.near[s],f=d.mesh.material.uniforms,_=new D,v=d.mesh.geometry;for(let e of[`position`,`normal`,`uv`,`aData`])_.setAttribute(e,v.getAttribute(e));_.setIndex(v.getIndex());let y=new L({vertexShader:Ht,fragmentShader:Ut,defines:{BAKE:1},uniforms:{uFoliage:this.shared.uFoliage,uMatA:this.shared.uMatA,uMatN:this.shared.uMatN,uBarkLayer:this.shared.uBarkLayer,uLeafLayer:f.uLeafLayer,uLeafTint:f.uLeafTint,uBarkTint:f.uBarkTint,uBake:{value:0}},side:2}),S=new l(_,y);S.frustumCulled=!1,h.add(S);let C=this.frames[s],w=this.framesB[s].x,T=this.foliage.kinds.get(n.spec.foliageBare&&this.season.bare?n.spec.foliageBare:n.spec.foliage),E=f.uLeafTint.value,O=T?[T.mean[0]*E.x,T.mean[1]*E.y,T.mean[2]*E.z]:[.05,.08,.03];for(let n=0;n<2;n++){let l=n?u:c;y.uniforms.uBake.value=n,l.scissorTest=!1,l.viewport.set(0,0,a*i,o*i),e.setRenderTarget(l),e.setClearColor(0,0),e.clear(!0,!0,!1);for(let t=0;t<3;t++){let n=t===0?C.y:t===1?C.z:C.w,a=t*Bt;for(let o=0;o<8;o++){let s=o*Math.PI*2/8;m.left=-C.x,m.right=C.x,m.top=n,m.bottom=-n,m.position.set(Math.sin(s)*Math.cos(a)*150,w+Math.sin(a)*150,Math.cos(s)*Math.cos(a)*150),m.up.set(0,1,0),m.lookAt(0,w,0),m.updateProjectionMatrix(),m.updateMatrixWorld(!0),l.viewport.set(o*r*i,t*r*i,r*i,r*i),l.scissor.set(o*r*i,t*r*i,r*i,r*i),l.scissorTest=!0,e.setRenderTarget(l),e.render(h,m)}}g.uniforms.tSrc.value=l.texture,g.uniforms.uBake.value=n,n===0?g.uniforms.uFill.value.set(Math.sqrt(O[0]),Math.sqrt(O[1]),Math.sqrt(O[2]),0):g.uniforms.uFill.value.set(.5,1,.5,1),e.setRenderTarget(p),e.render(b,x);let d=n?this.impN:this.impA,f=e.properties.get(d).__webglTexture;e.state.bindTexture(t.TEXTURE_2D_ARRAY,f),t.copyTexSubImage3D(t.TEXTURE_2D_ARRAY,0,0,0,s,0,0,a,o)}h.remove(S),_.dispose(),y.dispose()});for(let n of[this.impA,this.impN]){let r=e.properties.get(n).__webglTexture;e.state.bindTexture(t.TEXTURE_2D_ARRAY,r),t.generateMipmap(t.TEXTURE_2D_ARRAY)}e.setRenderTarget(S),e.setClearColor(C,T),c.dispose(),u.dispose(),p.dispose(),g.dispose(),y.dispose()}stream(e){let t=this.tileSize,n=this.range+t*.5,r=Math.floor((e.x-n-V)/t),i=Math.floor((e.x+n-V)/t),a=Math.floor((e.z-n-H)/t),o=Math.floor((e.z+n-H)/t);for(let n=a;n<=o;n++)for(let a=r;a<=i;a++){let r=n*4096+a;if(!this.index.get(r))continue;let i=V+a*t,o=H+n*t,s=Math.max(i-e.x,0,e.x-(i+t)),c=Math.max(o-e.z,0,e.z-(o+t));if(Math.hypot(s,c)>this.range)continue;let l=this.tiles.get(r);l||(l={key:r,x0:i,z0:o,count:0,state:`loading`,inst:null,mesh:null,origin:null,occluder:null,lastWanted:this.frame},this.tiles.set(r,l),this.load(l,a,n)),l.lastWanted=this.frame}for(let[e,t]of this.tiles)t.state===`loading`||this.frame-t.lastWanted<240||(t.mesh&&(this.group.remove(t.mesh),t.mesh.geometry.dispose(),t.mesh.material.dispose()),t.occluder&&(this.shadows.occluders.remove(t.occluder),t.occluder.material.dispose()),this.tiles.delete(e),this.selDirty=!0)}load(e,t,n){this.loading++;let r=this.tileSize,i=e.x0+r/2,a=e.z0+r/2;this.data.workers.request(`${this.data.baseUrl}trees/${t}_${n}.bin`,`bytes`,()=>Math.hypot(i-this.data.camX,a-this.data.camZ)*.5+60).then(t=>{let n=t.data;if(!t.ok||!n||n.length<8||String.fromCharCode(n[0],n[1],n[2],n[3])!==`JTR2`)throw Error(t.error??`not a tree tile`);let i=new DataView(n.buffer,n.byteOffset,n.byteLength),a=i.getUint32(4,!0),o=this.meta,s=8,c=s;s+=a*2;let l=s;s+=a*2;let u=s;s+=a*2;let d=s;s+=a;let f=s;s+=a;let p=s;s+=a;let m=s,h=new Float32Array(a*$);for(let e=0;e<a;e++){let t=n[d+e]*o.heightUnit,a=n[f+e]*o.radiusUnit,s=Math.min(n[p+e],this.byKind.length-1),g=n[m+e]/255,_=this.byKind[s].length?this.byKind[s]:this.byKind[0],v=a/t,y=0;for(let e=1;e<_.length;e++){let t=this.models[_[e]],n=this.models[_[y]];Math.abs(t.radius/t.height-v)<Math.abs(n.radius/n.height-v)&&(y=e)}let b=_[Math.min(_.length-1,Math.max(0,y+(g*3.999<2?0:g*3.999<3?1:-1)))],x=this.models[b],S=t/x.height,C=Math.min(S*1.45,Math.max(S*.7,a/x.radius)),w=e*$;h[w]=i.getUint16(c+e*2,!0)/65535*r,h[w+1]=i.getUint16(u+e*2,!0)*o.ground.scale+o.ground.offset,h[w+2]=i.getUint16(l+e*2,!0)/65535*r,h[w+3]=g*97.13,h[w+4]=C,h[w+5]=S,h[w+6]=g,h[w+7]=b}this.install(e,h,a)}).catch(r=>{console.warn(`tree tile failed`,t,n,r),e.state=`error`}).finally(()=>{this.loading--})}showcase(e,t,n=16){let r=this.models.length,i=new Float32Array(r*$);for(let a=0;a<r;a++){let r=a*$;i[r]=0,i[r+2]=a*n,i[r+1]=this.data.heightAt(e,t+a*n)??0,i[r+3]=.6,i[r+4]=1,i[r+5]=1,i[r+6]=.37,i[r+7]=a}let a={key:-1-this.tiles.size,x0:e,z0:t,count:0,state:`loading`,inst:null,mesh:null,origin:null,occluder:null,lastWanted:1e12};this.tiles.set(a.key,a),this.install(a,i,r)}install(n,r,i){let a=this.tileSize;n.inst=r,n.count=i;let o=new te;o.setAttribute(`position`,this.quad.getAttribute(`position`)),o.setIndex(this.quad.getIndex());let s=new t(r,$);o.setAttribute(`aInst0`,new p(s,4,0)),o.setAttribute(`aInst1`,new p(s,4,4)),o.instanceCount=i,n.origin=new e;let c=new L({vertexShader:Gt,fragmentShader:Kt,uniforms:{...this.impostorMat.uniforms,uOriginRel:{value:n.origin}},side:2}),u=new l(o,c);u.frustumCulled=!1,u.visible=!1,this.group.add(u),n.mesh=u;let d=new L({vertexShader:pn,fragmentShader:mn,uniforms:{...this.occluderMat.uniforms,uTileOrigin:{value:new _(n.x0,n.z0)}},depthTest:!1,depthWrite:!1,side:2,blending:5,blendEquation:104,blendSrc:201,blendDst:201,toneMapped:!1}),f=new l(o,d);f.frustumCulled=!1,f.userData.rect=[n.x0-12,n.z0-12,n.x0+a+12,n.z0+a+12],this.shadows.occluders.add(f),n.occluder=f,n.state=`ready`,this.selDirty=!0,this.shadows.touch()}put(e,t,n,r,i,a){if(e.count>=e.capacity)return;let o=e.count++*$;e.array[o]=r,e.array[o+1]=t[n+1],e.array[o+2]=i,e.array[o+3]=t[n+3],e.array[o+4]=t[n+4],e.array[o+5]=t[n+5],e.array[o+6]=t[n+6],e.array[o+7]=a}select(e){this.selDirty=!1,this.selAt.copy(e);let t=Math.floor(e.x),n=Math.floor(e.z);this.nearOrigin.set(t,0,n);for(let e of this.near)e.count=0;for(let e of this.mid)e.count=0;this.trunks.length=0;let r=this.tileSize,i=this.dMid+6,a=this.dNear+6,o=this.uLodMid.value.x-6;for(let s of this.tiles.values()){if(!s.inst)continue;let c=Math.max(s.x0-e.x,0,e.x-(s.x0+r)),l=Math.max(s.z0-e.z,0,e.z-(s.z0+r));if(c*c+l*l>i*i)continue;let u=s.inst;for(let r=0;r<s.count;r++){let c=r*$,l=s.x0+u[c],d=s.z0+u[c+2],f=l-e.x,p=u[c+1]-e.y,m=d-e.z,h=f*f+p*p+m*m;if(h>i*i)continue;let g=Math.sqrt(h),_=u[c+7],v=this.models[_];g<a&&this.put(this.near[_],u,c,l-t,d-n,v.spec.radius*u[c+4]),g>o&&this.put(this.mid[_],u,c,l-t,d-n,v.spec.radius*u[c+4]),f*f+m*m<225&&this.trunks.push(l,d,v.trunkRadius*u[c+4])}}let s=0,c=0;for(let e of[this.near,this.mid])for(let t of e)t.mesh.geometry.instanceCount=t.count,t.mesh.visible=t.count>0&&this.bakedSeason!==``,t.count&&(t.buffer.clearUpdateRanges(),t.buffer.addUpdateRange(0,t.count*$),t.buffer.needsUpdate=!0),e===this.near?s+=t.count:c+=t.count;this.stats.near=s,this.stats.mid=c}},pn=`
#define NMODEL 16
attribute vec4 aInst0;
attribute vec4 aInst1;
uniform vec2 uTileOrigin;
uniform vec3 uOcc;
uniform float uOccBase;
uniform float uMinRadius;
uniform vec4 uCrown[NMODEL];   // x: model height, y: model crown radius, z: height of the crown's widest part (0..1), w: share of light stopped
varying vec2 vP;
varying vec4 vH;                // x: foot, y: top (both relative to the base), z: widest part 0..1, w: light stopped
varying float vSeed;
void main() {
  vec4 cr = uCrown[int(aInst1.w + 0.5)];
  float R = max(cr.y * aInst1.x, uMinRadius);
  vP = position.xy;
  vec2 w = uTileOrigin + aInst0.xz + position.xy * R * 1.15;
  vH = vec4(aInst0.y - uOccBase, aInst0.y + cr.x * aInst1.y - uOccBase, cr.z, cr.w);
  vSeed = aInst1.z;
  gl_Position = vec4((w - uOcc.xy) * uOcc.z, 0.0, 1.0);
}
`,mn=`
varying vec2 vP;
varying vec4 vH;
varying float vSeed;
void main() {
  // a lobed outline, so shadows are not discs
  float ang = atan(vP.y, vP.x);
  float rim = 1.0 + 0.13 * sin(ang * 3.0 + vSeed * 40.0) + 0.08 * sin(ang * 7.0 + vSeed * 91.0);
  float rho = length(vP) * 1.15 / rim;
  if (rho > 1.0) discard;
  float y = vH.x + (vH.y - vH.x) * (vH.z + (1.0 - vH.z) * sqrt(1.0 - rho * rho));
  gl_FragColor = vec4(y, 1.0 - vH.w, y, vH.w);
}
`;async function hn(e,t){t(.15,`Loading terrain`);let n=e.quality,r=await be.load(`./data/`),i=await r.loadOverview(),a=new rt(e.renderer,r,i,n),o=`./assets/gen/materials/`,s=await ge.load(e.renderer,r.workers,o,[...new Set([...dt.materialNames(),...Mt.materialNames(),`bark`])],Math.min(n.textureSize,1024),n.anisotropy),c=new _t(r,await dt.create(e,r,s,a),n);c.group.renderOrder=-3,e.scene.add(c.group),e.modules.push(c),t(.4,`Raising the tide`);let l=new Le(i,n);e.scene.add(l.mesh),e.modules.unshift(l),e.seeThrough=!0,t(.5,`Planting trees`);let u=await fn.create(e,r,s,a);u&&(e.scene.add(u.group),e.modules.push(u)),t(.55,`Laying roads`);let d=await Mt.create(e,r,s,a);d&&(e.scene.add(d.group),e.modules.push(d));let f=await ge.load(e.renderer,r.workers,o,kt.materialNames(),n.name===`high`||n.name===`ultra`?1024:512,n.anisotropy),p=await kt.create(e,r,f,a);p&&(e.scene.add(p.group),e.modules.push(p));let m=await Rt.create(e,r.baseUrl,a);return m&&(e.scene.add(m.group),e.modules.push(m)),e.modules.push(a),e.ground={height:(e,t)=>r.heightAt(e,t),seaLevel:()=>F.uSeaLevel.value,collide:(e,t,n,r,i)=>{i.set(e,t),p&&p.collide(i.x,i.y,n,r,i),u&&u.collide(i.x,i.y,n,r,i)},outside:p?(e,t,n)=>p.outside(e,t,n):void 0},{data:r,terrain:c,ocean:l,shadows:a,trees:u,roads:d,buildings:p,lights:m,prepare:async(e,t)=>{let n=ne(e,t);await Promise.all([r.preloadAt(n.x,n.z),p?.preloadAt(n.x,n.z)])}}}export{hn as attachWorld};