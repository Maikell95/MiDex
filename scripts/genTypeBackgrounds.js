// Genera fondos pixel-art personalizados por tipo (PNG vertical que encaja en la casilla).
// Uso: node genbg.js <dir-salida>
const zlib = require('zlib'), fs = require('fs'), path = require('path');

const W = 64, H = 72, SCALE = 4;
const CARD = [26, 29, 39];
const MUTE = 0.4;

const lerp = (a, b, t) => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
// tonos para añadir detalle (sombra / luz) conservando el color base
const dk = (c, t = 0.22) => lerp(c, [0, 0, 0], t);
const lt = (c, t = 0.22) => lerp(c, [255, 255, 255], t);
const nse = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };

function Canvas() {
  const buf = new Uint8ClampedArray(W * H * 4);
  const put = (x, y, c, a = 1) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    if (a >= 1) { buf[i]=c[0]; buf[i+1]=c[1]; buf[i+2]=c[2]; buf[i+3]=255; }
    else { buf[i]=buf[i]*(1-a)+c[0]*a; buf[i+1]=buf[i+1]*(1-a)+c[1]*a; buf[i+2]=buf[i+2]*(1-a)+c[2]*a; buf[i+3]=255; }
  };
  const rect = (x,y,w,h,c,a) => { for (let j=0;j<h;j++) for (let i=0;i<w;i++) put(x+i,y+j,c,a); };
  const circle = (cx,cy,r,c,a) => { for (let y=Math.floor(cy-r);y<=cy+r;y++) for (let x=Math.floor(cx-r);x<=cx+r;x++){ const dx=x-cx,dy=y-cy; if(dx*dx+dy*dy<=r*r) put(x,y,c,a);} };
  const ring = (cx,cy,r,w,c) => { for (let y=Math.floor(cy-r);y<=cy+r;y++) for (let x=Math.floor(cx-r);x<=cx+r;x++){ const d=Math.hypot(x-cx,y-cy); if(d<=r&&d>=r-w) put(x,y,c);} };
  const poly = (pts,c,a) => {
    let minY=H,maxY=0; for(let k=1;k<pts.length;k+=2){minY=Math.min(minY,pts[k]);maxY=Math.max(maxY,pts[k]);}
    minY=Math.max(0,Math.floor(minY)); maxY=Math.min(H-1,Math.ceil(maxY)); const n=pts.length/2;
    for(let y=minY;y<=maxY;y++){ const yc=y+0.5,xs=[];
      for(let e=0;e<n;e++){ const ax=pts[2*e],ay=pts[2*e+1],bx=pts[2*((e+1)%n)],by=pts[2*((e+1)%n)+1];
        if((ay<=yc&&by>yc)||(by<=yc&&ay>yc)) xs.push(ax+(yc-ay)/(by-ay)*(bx-ax)); }
      xs.sort((p,q)=>p-q);
      for(let s=0;s+1<xs.length;s+=2) for(let x=Math.round(xs[s]);x<xs[s+1];x++) put(x,y,c,a); }
  };
  const grad = (y0,h,top,bot,steps=6) => { for(let k=0;k<steps;k++){ const c=lerp(top,bot,k/(steps-1)); rect(0, Math.round(y0+k*h/steps), W, Math.ceil(h/steps)+1, c); } };
  const speck = (list) => list.forEach(([x,y,c,s]) => rect(x,y,s||1,s||1,c));
  return { buf, put, rect, circle, ring, poly, grad, speck };
}

// Paletas ricas por tipo
const P = {
  normal:{s1:[188,210,232],s2:[224,232,240],sun:[255,244,205],cloud:[245,249,255],h2:[124,131,145],h1:[150,166,140],path:[196,180,142],flowerA:[240,120,120],flowerB:[250,222,120]},
  fire:{s1:[54,20,26],s2:[150,52,28],glow:[255,196,92],mountain:[30,16,22],mount2:[52,28,34],lava:[255,96,44],lava2:[255,170,60],ember:[255,180,90]},
  water:{s1:[255,180,120],s2:[120,190,238],sun:[255,238,170],ref:[255,224,150],sea1:[74,158,220],sea2:[46,110,178],sea3:[30,78,140],foam:[214,238,255],isle:[38,74,96]},
  grass:{s1:[150,205,232],s2:[206,236,214],sun:[255,236,150],cloud:[246,252,246],b:[53,107,40],a:[86,158,62],trunk:[92,61,34],leaf:[64,132,48],flowerA:[245,120,120],flowerB:[250,222,120]},
  bug:{s1:[120,150,90],s2:[176,200,128],trunk:[86,58,32],leaf1:[86,150,50],leaf2:[54,102,34],leaf3:[38,74,26],fly:[224,240,140],ground:[58,44,26]},
  flying:{s1:[96,168,224],s2:[186,220,244],cloud:[246,251,255],cloud2:[210,230,246],sun:[255,244,200],bird:[70,90,120]},
  rock:{bg:[52,46,38],wall:[74,66,54],strata:[92,82,66],rock1:[120,108,88],rock2:[86,76,60],glow:[120,180,190],pool:[70,120,130]},
  ground:{s1:[246,196,120],s2:[252,224,168],sun:[255,242,180],dune1:[214,150,82],dune2:[178,112,58],dune3:[150,90,44],cactus:[80,132,66],ripple:[196,132,70]},
  electric:{s1:[38,38,60],s2:[70,66,104],tower:[150,158,178],wire:[90,96,120],bolt:[255,230,72],win:[255,214,90],spark:[255,244,170]},
  poison:{s1:[46,26,64],s2:[96,58,128],bog1:[126,72,164],bog2:[80,44,108],bog3:[56,30,76],tree:[70,44,94],bubble:[206,166,230],gas:[150,110,180]},
  psychic:{s1:[30,16,52],s2:[92,44,120],neb1:[126,64,168],neb2:[204,100,184],neb3:[250,150,210],planet:[120,90,200],ring:[220,180,255],star:[255,236,255]},
  ice:{s1:[150,214,232],s2:[214,240,248],aur1:[120,224,190],aur2:[130,180,240],peak1:[236,248,252],peak2:[176,216,232],shadow:[128,178,206],floe:[200,230,240],snow:[255,255,255]},
  fighting:{s1:[122,52,52],s2:[168,74,66],ray:[214,98,64],rayb:[236,150,96],floor:[150,86,58],floor2:[120,66,42],post:[232,216,182],knot:[70,32,24]},
  steel:{s1:[52,64,76],s2:[92,108,122],gear:[150,166,180],gear2:[110,128,142],beam:[132,150,164],beam2:[90,106,120],rivet:[210,222,230],stack:[78,92,104]},
  ghost:{s1:[30,24,48],s2:[62,48,90],moon:[214,206,232],tree:[54,44,78],ground:[46,36,66],tomb:[100,88,126],fence:[78,68,102],bat:[48,40,66],mist:[128,112,156]},
  dragon:{bg:[16,28,48],wall:[30,52,82],strata:[42,68,104],crystal:[64,168,230],crystal2:[136,214,255],crystal3:[40,120,200],glow:[90,200,240]},
  dark:{s1:[18,16,34],s2:[46,40,78],moon:[224,218,238],star:[196,190,220],hill:[14,12,26],hill2:[28,24,46],tree:[10,8,18],shoot:[255,250,230]},
  fairy:{s1:[120,90,150],s2:[236,190,232],moon:[255,244,250],tree1:[210,120,196],tree2:[168,88,160],trunk:[110,70,110],mush:[240,140,170],mushcap:[250,196,214],spark:[255,246,252],fly:[255,238,180]},
};

const SCENES = {
  normal(g,p){ g.rect(0,0,64,72,p.s2); g.grad(0,30,p.s1,p.s2); g.circle(52,12,6,p.sun);
    g.rect(10,12,10,4,p.cloud); g.circle(12,12,4,p.cloud); g.circle(18,11,4,p.cloud);
    g.poly([0,46,22,39,44,44,64,38,64,72,0,72],p.h2);
    g.poly([0,56,24,51,46,55,64,50,64,72,0,72],p.h1);
    g.poly([28,72,31,56,35,56,38,72],p.path);
    g.speck([[14,60,p.flowerA],[40,62,p.flowerB],[52,58,p.flowerA],[8,64,p.flowerB],[48,66,p.flowerA]]); },

  fire(g,p){ g.grad(0,34,p.s1,p.s2,7);
    // halo del cráter suave (anillos tenues) + sol
    for(const ra of [[18,0.14],[14,0.26],[10,0.46]]) g.circle(32,20,ra[0],p.glow,ra[1]);
    g.circle(32,20,9,p.glow);
    // montaña (misma silueta) con caras luz/sombra
    g.poly([2,72,20,28,32,20,44,28,62,72],p.mountain);
    g.poly([44,28,50,44,56,72,62,72],p.mount2);
    g.poly([2,72,20,28,32,20,32,72], lt(p.mountain,0.12));
    g.poly([32,72,32,20,44,28,56,72], dk(p.mountain,0.16));
    // rim-light del borde izq + textura de roca, clipeado a la silueta
    const xl=y=>2+30*(72-y)/52, xr=y=>32+30*(y-20)/52;
    for(let y=21;y<72;y++){ const a=Math.round(xl(y)), b=Math.round(xr(y));
      g.put(a,y, lt(p.mountain,0.38));
      for(let x=a+1;x<b;x++){ const n=nse(x,y);
        if(n>0.5) g.put(x,y, lt(p.mountain, x<32?0.2:0.09), 0.55);
        else if(n<-0.5) g.put(x,y, dk(p.mountain,0.24), 0.55); } }
    // lava: cauce + bordes oscuros + núcleo brillante
    g.poly([32,21,29,34,25,52,23,72,41,72,39,52,35,34],p.lava);
    g.poly([32,22,34,34,37,52,39,72,33,72,31,52,30,34],p.lava2);
    g.poly([32,21,29,34,25,52,23,72,26,72,28,52,31,34], dk(p.lava,0.28),0.5);
    for(let y=24;y<72;y++) g.put(32,y, lt(p.lava2,0.4));
    g.poly([28,24,32,20,36,24,34,32,30,32],p.lava2);
    // base de lava con brillo y burbujas
    g.rect(0,64,64,8,p.lava);
    for(let x=0;x<64;x++) g.put(x,64, lt(p.lava2,0.22));
    g.circle(14,68,2,lt(p.lava2,0.3)); g.circle(40,69,2,lt(p.lava2,0.3)); g.circle(52,67,1,lt(p.lava2,0.35));
    g.speck([[14,16,p.ember],[48,12,p.ember],[9,30,p.ember],[54,26,p.ember,2],[20,8,p.ember],[44,40,p.ember],[22,48,p.ember],[52,52,p.ember]]); },

  water(g,p){ g.grad(0,32,p.s1,p.s2,7); g.circle(46,12,6,p.sun);
    g.rect(0,32,64,10,p.sea1); g.rect(0,42,64,12,p.sea2); g.rect(0,54,64,18,p.sea3);
    for(let y=34;y<58;y+=2) g.rect(44,y,4,1,p.ref);
    g.rect(6,36,16,1,p.foam); g.rect(30,40,20,1,p.foam); g.rect(12,48,26,1,p.foam); g.rect(40,58,20,1,p.foam);
    g.poly([2,42,10,34,18,42],p.isle); },

  grass(g,p){ g.rect(0,0,64,72,p.s2); g.grad(0,30,p.s1,p.s2); g.circle(52,11,6,p.sun);
    g.rect(9,10,10,4,p.cloud); g.circle(11,10,4,p.cloud); g.circle(17,9,4,p.cloud);
    g.poly([0,44,22,37,44,42,64,36,64,72,0,72],p.b);
    g.poly([0,55,24,50,46,54,64,49,64,72,0,72],p.a);
    g.rect(14,40,3,12,p.trunk); g.circle(15,36,7,p.leaf); g.circle(21,38,5,p.leaf); g.circle(10,39,5,p.leaf);
    g.speck([[34,60,p.flowerA],[44,58,p.flowerB],[52,62,p.flowerA],[30,66,p.flowerB],[8,64,p.flowerA]]); },

  bug(g,p){ g.grad(0,72,p.s1,p.s2,7);
    g.rect(0,58,64,14,p.ground);
    g.rect(10,34,5,26,p.trunk); g.rect(30,38,5,22,p.trunk); g.rect(50,34,5,26,p.trunk);
    g.circle(6,22,11,p.leaf2); g.circle(24,18,13,p.leaf1); g.circle(42,16,14,p.leaf1); g.circle(58,22,11,p.leaf2);
    g.circle(12,34,8,p.leaf3); g.circle(32,36,7,p.leaf3); g.circle(52,34,8,p.leaf3);
    g.speck([[20,44,p.fly],[38,40,p.fly],[46,50,p.fly],[16,52,p.fly],[54,46,p.fly]]); },

  flying(g,p){ g.grad(0,72,p.s1,p.s2,8); g.circle(50,14,7,p.sun);
    g.rect(10,24,20,6,p.cloud); g.circle(12,24,6,p.cloud); g.circle(21,22,8,p.cloud); g.circle(30,25,6,p.cloud);
    g.rect(36,44,18,5,p.cloud2); g.circle(38,44,5,p.cloud2); g.circle(46,43,6,p.cloud2); g.circle(53,45,4,p.cloud2);
    g.poly([14,12,17,15,20,12,17,14],p.bird); g.poly([24,9,27,12,30,9,27,11],p.bird); g.poly([6,16,9,19,12,16,9,18],p.bird); },

  rock(g,p){ g.rect(0,0,64,72,p.bg);
    g.rect(0,0,64,72,p.wall,0); // (marcador; ignorado)
    g.poly([0,0,64,0,64,20,0,26],p.wall); g.rect(0,10,64,2,p.strata); g.rect(0,18,64,2,p.strata);
    g.poly([0,0,10,0,5,18],p.rock1); g.poly([18,0,28,0,23,20],p.rock1); g.poly([40,0,52,0,46,16],p.rock1); g.poly([56,0,64,0,60,14],p.rock1);
    g.poly([2,72,12,46,22,72],p.rock2); g.poly([26,72,36,42,48,72],p.rock2); g.poly([48,72,58,48,64,72],p.rock2);
    g.circle(32,66,7,p.pool); g.circle(32,66,7,p.glow,0.4); g.rect(26,64,12,1,p.glow); },

  ground(g,p){ g.grad(0,40,p.s1,p.s2,6); g.circle(16,14,7,p.sun);
    g.poly([0,42,22,36,42,41,64,35,64,72,0,72],p.dune3);
    g.poly([0,50,24,45,46,50,64,44,64,72,0,72],p.dune2);
    g.poly([0,60,28,56,64,58,64,72,0,72],p.dune1);
    for(let x=4;x<60;x+=8) g.rect(x,64,4,1,p.ripple);
    g.rect(44,44,4,14,p.cactus); g.rect(40,48,4,3,p.cactus); g.rect(48,46,4,3,p.cactus); g.rect(40,48,3,6,p.cactus); g.rect(49,46,3,7,p.cactus); },

  electric(g,p){ g.grad(0,72,p.s1,p.s2,7);
    g.poly([22,72,32,10,42,72],p.tower); g.rect(18,22,28,2,p.tower); g.rect(21,36,22,2,p.tower); g.rect(24,50,16,2,p.tower);
    g.poly([26,72,32,18,38,72],p.s1); // hueco interior
    g.rect(0,24,64,1,p.wire); g.rect(0,25,64,1,p.wire,0.5);
    g.poly([48,14,42,36,49,36,44,58,56,30,50,30,55,14],p.bolt);
    g.speck([[10,44,p.win],[12,46,p.win],[52,52,p.win],[54,54,p.win],[8,58,p.spark],[56,40,p.spark]]); },

  poison(g,p){ g.rect(0,0,64,72,p.s2); g.grad(0,40,p.s1,p.s2,6);
    g.poly([0,42,16,37,34,43,50,37,64,42,64,72,0,72],p.bog1); g.rect(0,52,64,20,p.bog2); g.rect(0,64,64,8,p.bog3);
    g.rect(12,26,3,18,p.tree); g.rect(12,30,7,2,p.tree); g.rect(6,26,3,3,p.tree); g.rect(15,24,3,4,p.tree);
    g.rect(50,28,3,16,p.tree); g.rect(46,32,4,2,p.tree); g.rect(52,30,4,2,p.tree);
    g.circle(24,50,3,p.bubble); g.circle(34,46,2,p.bubble); g.circle(42,52,3,p.bubble); g.circle(16,54,2,p.bubble);
    g.speck([[22,40,p.gas],[40,38,p.gas],[30,34,p.gas]]); },

  psychic(g,p){ g.grad(0,72,p.s1,p.s2,8);
    g.circle(22,32,17,p.neb1,0.9); g.circle(38,40,14,p.neb2,0.85); g.circle(14,46,10,p.neb3,0.7); g.circle(30,30,7,p.neb3,0.6);
    g.circle(48,18,6,p.planet); g.poly([38,20,58,14,60,17,40,23],p.ring);
    g.speck([[8,10,p.star,2],[52,44,p.star],[58,30,p.star],[26,12,p.star],[44,54,p.star,2],[16,20,p.star],[34,60,p.star]]); },

  ice(g,p){ g.rect(0,0,64,72,p.s2); g.grad(0,30,p.s1,p.s2,5);
    g.poly([0,4,20,10,40,4,64,9,64,18,0,16],p.aur1,0.5); g.poly([0,12,24,7,48,13,64,8,64,20,0,22],p.aur2,0.4);
    g.poly([0,54,14,30,28,54],p.peak2); g.poly([44,55,56,34,64,55],p.peak2);
    g.poly([18,56,34,22,50,56],p.peak1); g.poly([34,22,50,56,41,56],p.shadow);
    g.poly([30,30,34,22,38,30,34,36],p.snow); g.rect(0,56,64,16,p.peak1);
    g.rect(6,64,12,3,p.floe); g.rect(40,66,14,3,p.floe);
    g.speck([[10,14,p.snow],[30,10,p.snow],[50,16,p.snow],[20,24,p.snow],[44,20,p.snow],[14,40,p.snow]]); },

  fighting(g,p){ g.rect(0,0,64,72,p.s1);
    const ax=32,ay=30; const N=12;
    for(let i=0;i<N;i++){ const x0=(i/N)*88-12, x1=((i+1)/N)*88-12; g.poly([ax,ay,x0,-4,x1,-4], i%2?p.ray:p.rayb); }
    g.circle(ax,ay,6,p.rayb);
    g.rect(0,46,64,26,p.floor); for(let x=0;x<64;x+=12) g.rect(x,46,1,26,p.floor2); g.rect(0,46,64,1,p.floor2);
    g.rect(8,30,3,18,p.post); g.rect(53,30,3,18,p.post); g.rect(7,30,5,2,p.knot); g.rect(52,30,5,2,p.knot); },

  steel(g,p){ g.grad(0,72,p.s1,p.s2,6);
    g.rect(2,20,64,3,p.beam); g.rect(2,20,3,52,p.beam2); g.rect(58,20,3,52,p.beam2);
    g.poly([5,23,30,54,35,54,10,23],p.beam); g.poly([58,23,33,54,28,54,53,23],p.beam);
    g.rect(10,60,44,12,p.stack); g.rect(14,52,6,20,p.stack); g.rect(44,52,6,20,p.stack);
    g.circle(40,16,10,p.gear); g.circle(40,16,4,p.gear2);
    for(let i=0;i<8;i++){ const a=i/8*Math.PI*2; g.rect(40+Math.cos(a)*10-1,16+Math.sin(a)*10-1,3,3,p.gear); }
    g.circle(16,14,6,p.gear2); for(let i=0;i<6;i++){ const a=i/6*Math.PI*2; g.rect(16+Math.cos(a)*6-1,14+Math.sin(a)*6-1,2,2,p.gear2); }
    g.speck([[8,24,p.rivet],[57,24,p.rivet],[8,50,p.rivet],[57,50,p.rivet]]); },

  ghost(g,p){ g.grad(0,72,p.s1,p.s2,6); g.circle(48,15,9,p.moon);
    g.rect(0,44,64,28,p.ground);
    g.rect(12,24,3,20,p.tree); g.rect(6,30,7,2,p.tree); g.rect(13,26,6,2,p.tree); g.rect(5,28,3,3,p.tree); g.rect(18,24,3,4,p.tree);
    for(let x=2;x<62;x+=6) g.rect(x,50,2,10,p.fence); g.rect(2,52,60,2,p.fence);
    g.rect(26,40,8,14,p.tomb); g.circle(30,40,4,p.tomb);
    g.rect(42,44,3,12,p.tomb); g.rect(39,48,9,3,p.tomb);
    g.poly([40,12,44,15,48,12,44,14],p.bat); g.poly([50,8,54,11,58,8,54,10,58,8],p.bat);
    g.rect(0,54,64,3,p.mist,0.45); },

  dragon(g,p){ g.rect(0,0,64,72,p.bg);
    g.poly([0,0,0,72,14,72,8,40,12,0],p.wall); g.poly([64,0,64,72,50,72,55,42,52,0],p.wall);
    g.rect(0,20,14,2,p.strata); g.rect(50,26,14,2,p.strata);
    g.circle(32,60,10,p.glow,0.35);
    g.poly([32,26,37,50,32,66,27,50],p.crystal); g.poly([32,27,35,50,32,64,30,50],p.crystal2);
    g.poly([20,38,25,54,20,66,15,54],p.crystal3); g.poly([42,40,47,54,42,64,37,54],p.crystal3);
    g.poly([25,46,28,56,25,64,22,56],p.crystal2); },

  dark(g,p){ g.grad(0,52,p.s1,p.s2,7);
    g.circle(46,16,9,p.moon); g.circle(42,13,9,p.s1);
    g.speck([[10,10,p.star],[24,18,p.star],[16,28,p.star],[54,34,p.star],[8,40,p.star],[30,8,p.star,2],[58,20,p.star]]);
    g.poly([6,20,10,16,20,22],p.shoot||p.star); g.rect(7,19,10,1,p.shoot);
    g.poly([0,52,20,44,40,50,64,43,64,72,0,72],p.hill2);
    g.poly([0,60,24,55,48,60,64,54,64,72,0,72],p.hill);
    g.rect(30,48,2,10,p.tree); g.poly([31,40,36,52,26,52],p.tree); },

  fairy(g,p){ g.grad(0,44,p.s1,p.s2,7); g.circle(50,13,6,p.moon);
    g.rect(12,40,3,20,p.trunk); g.poly([13,18,23,44,3,44],p.tree1);
    g.rect(46,42,3,18,p.trunk); g.poly([47,22,56,46,38,46],p.tree2);
    g.rect(0,58,64,14,p.tree2,0.25);
    g.rect(26,58,4,6,p.trunk); g.circle(28,57,5,p.mushcap); g.rect(38,60,3,5,p.trunk); g.circle(39,59,4,p.mush);
    g.speck([[20,26,p.spark,2],[40,30,p.spark],[10,34,p.spark],[54,34,p.spark,2],[32,20,p.fly],[16,48,p.fly],[50,50,p.fly],[44,38,p.spark]]); },
};

function postprocess(buf) {
  for (let y=0;y<H;y++) for (let x=0;x<W;x++) {
    const i=(y*W+x)*4;
    for (let c=0;c<3;c++) buf[i+c] = buf[i+c]*(1-MUTE) + CARD[c]*MUTE;
    if (y < 14) { const a=0.4*(1-y/14); for (let c=0;c<3;c++) buf[i+c]=buf[i+c]*(1-a)+CARD[c]*a; }
    if (y > H-26) { const t=(y-(H-26))/26, a=0.85*t*t; for (let c=0;c<3;c++) buf[i+c]=buf[i+c]*(1-a)+CARD[c]*a; }
    buf[i+3]=255;
  }
}

function crc32(b){ let c=~0; for(const x of b){ c^=x; for(let i=0;i<8;i++) c=(c>>>1)^(0xEDB88320&-(c&1)); } return (~c)>>>0; }
function chunk(type,data){ const len=Buffer.alloc(4); len.writeUInt32BE(data.length); const t=Buffer.from(type);
  const crc=Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t,data]))); return Buffer.concat([len,t,data,crc]); }
function encodePng(buf) {
  const w=W*SCALE, h=H*SCALE, raw=Buffer.alloc((w*4+1)*h); let o=0;
  for (let y=0;y<h;y++){ raw[o++]=0; const sy=(y/SCALE)|0;
    for (let x=0;x<w;x++){ const si=(sy*W+((x/SCALE)|0))*4; raw[o++]=buf[si]; raw[o++]=buf[si+1]; raw[o++]=buf[si+2]; raw[o++]=255; } }
  const sig=Buffer.from([137,80,78,71,13,10,26,10]);
  const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(w,0); ihdr.writeUInt32BE(h,4); ihdr[8]=8; ihdr[9]=6;
  return Buffer.concat([sig, chunk('IHDR',ihdr), chunk('IDAT',zlib.deflateSync(raw,{level:9})), chunk('IEND',Buffer.alloc(0))]);
}

const outDir = process.argv[2] || '.';
fs.mkdirSync(outDir, { recursive: true });
for (const type of Object.keys(SCENES)) {
  const g = Canvas(); SCENES[type](g, P[type]); postprocess(g.buf);
  fs.writeFileSync(path.join(outDir, type + '.png'), encodePng(g.buf));
}
console.log('Generados ' + Object.keys(SCENES).length + ' fondos en ' + outDir + ' (' + (W*SCALE) + 'x' + (H*SCALE) + ')');
