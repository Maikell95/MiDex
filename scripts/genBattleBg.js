// Genera un fondo de combate pixel-art estilo 4.ª/5.ª gen (cielo + colinas + campo de hierba).
// Uso: node scripts/genBattleBg.js assets/battlebg
const zlib = require('zlib'), fs = require('fs'), path = require('path');
const W = 200, H = 120, SCALE = 4;
const lerp = (a, b, t) => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];

function Canvas() {
  const buf = new Uint8ClampedArray(W * H * 4);
  const put = (x, y, c) => { x=Math.round(x); y=Math.round(y); if (x<0||y<0||x>=W||y>=H) return; const i=(y*W+x)*4; buf[i]=c[0]; buf[i+1]=c[1]; buf[i+2]=c[2]; buf[i+3]=255; };
  const rect = (x,y,w,h,c) => { for (let j=0;j<h;j++) for (let i=0;i<w;i++) put(x+i,y+j,c); };
  const circle = (cx,cy,r,c) => { for (let y=Math.floor(cy-r);y<=cy+r;y++) for (let x=Math.floor(cx-r);x<=cx+r;x++){ const dx=x-cx,dy=y-cy; if (dx*dx+dy*dy<=r*r) put(x,y,c);} };
  const ellipse = (cx,cy,rx,ry,c) => { for (let y=Math.floor(cy-ry);y<=cy+ry;y++) for (let x=Math.floor(cx-rx);x<=cx+rx;x++){ const dx=(x-cx)/rx,dy=(y-cy)/ry; if (dx*dx+dy*dy<=1) put(x,y,c);} };
  const grad = (y0,h,top,bot,steps=8) => { for (let k=0;k<steps;k++){ const c=lerp(top,bot,k/(steps-1)); rect(0, Math.round(y0+k*h/steps), W, Math.ceil(h/steps)+1, c); } };
  return { buf, put, rect, circle, ellipse, grad };
}

const g = Canvas();
const HORIZON = 66;
// Cielo
g.grad(0, HORIZON, [140, 202, 236], [206, 232, 240], 9);
// Sol suave
g.circle(30, 22, 13, [255, 244, 190]);
g.circle(30, 22, 9, [255, 250, 214]);
// Nubes (grupos de círculos blancos)
const cloud = (x, y, s) => { const c=[248,251,255]; g.circle(x, y, 5*s, c); g.circle(x+6*s, y-1, 6*s, c); g.circle(x+13*s, y, 5*s, c); g.rect(x-2, y, 17*s, 5*s, c); };
cloud(120, 18, 1.1); cloud(60, 34, 0.8); cloud(158, 40, 0.9);
// Colinas lejanas
g.ellipse(40, HORIZON, 55, 20, [150, 196, 132]);
g.ellipse(150, HORIZON, 70, 24, [138, 186, 120]);
g.ellipse(100, HORIZON + 2, 60, 18, [128, 178, 110]);
// Campo de hierba (degradado hacia el frente)
g.grad(HORIZON, H - HORIZON, [150, 202, 120], [92, 166, 84], 8);
// Línea de horizonte + textura de hierba (motas)
g.rect(0, HORIZON, W, 1, [120, 172, 104]);
for (let i = 0; i < 260; i++) {
  const x = Math.random() * W, y = HORIZON + 4 + Math.random() * (H - HORIZON - 4);
  const t = (y - HORIZON) / (H - HORIZON);
  const base = lerp([150,202,120],[92,166,84], t);
  const c = Math.random() < 0.5 ? base.map((v,i)=>v-14) : base.map((v,i)=>v+12);
  g.put(x, y, c);
}

// ---- PNG encoder (RGBA) ----
function crc32(b){ let c=~0; for(const x of b){ c^=x; for(let i=0;i<8;i++) c=(c>>>1)^(0xEDB88320&-(c&1)); } return (~c)>>>0; }
function chunk(type,data){ const len=Buffer.alloc(4); len.writeUInt32BE(data.length); const t=Buffer.from(type); const crc=Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t,data]))); return Buffer.concat([len,t,data,crc]); }
function encodePng(buf){
  const w=W*SCALE, h=H*SCALE, raw=Buffer.alloc((w*4+1)*h); let o=0;
  for (let y=0;y<h;y++){ raw[o++]=0; const sy=(y/SCALE)|0; for (let x=0;x<w;x++){ const si=(sy*W+((x/SCALE)|0))*4; raw[o++]=buf[si]; raw[o++]=buf[si+1]; raw[o++]=buf[si+2]; raw[o++]=255; } }
  const sig=Buffer.from([137,80,78,71,13,10,26,10]);
  const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(w,0); ihdr.writeUInt32BE(h,4); ihdr[8]=8; ihdr[9]=6;
  return Buffer.concat([sig, chunk('IHDR',ihdr), chunk('IDAT',zlib.deflateSync(raw,{level:9})), chunk('IEND',Buffer.alloc(0))]);
}

const outDir = process.argv[2] || 'assets/battlebg';
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'field.png'), encodePng(g.buf));
console.log('Fondo de combate generado en ' + outDir + '/field.png (' + (W*SCALE) + 'x' + (H*SCALE) + ')');
