import * as THREE from 'three';
import { POWERUP_ICONS } from './constants';

export interface GameTextureSet {
  roadColorMap: THREE.CanvasTexture;
  roadBumpMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  mirrorMap: THREE.CanvasTexture;
  garageFloorMap: THREE.CanvasTexture;
  underglowMap: THREE.CanvasTexture;
  panelDetailMap: THREE.CanvasTexture;
  cityWindowMap: THREE.CanvasTexture;
  cityWindowNightMap: THREE.CanvasTexture;
  neonBillboardMap: THREE.CanvasTexture;
  headlightBeamMap: THREE.CanvasTexture;
  tailGlowMap: THREE.CanvasTexture;
  smokePuffMap: THREE.CanvasTexture;
  powerupMaps: THREE.CanvasTexture[];
  dispose: () => void;
}

export function createGameTextures(maxAnisotropy: number): GameTextureSet {
  // 1. Sharp Multi-lane Highway Color Map
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 512;
  roadCanvas.height = 512;
  const rx = roadCanvas.getContext('2d')!;
  rx.fillStyle = '#383d46';
  rx.fillRect(0, 0, 512, 512);

  // Fine high-contrast asphalt grain
  for (let i = 0; i < 16000; i++) {
    const v = 46 + Math.random() * 44;
    rx.fillStyle = `rgb(${v},${v + 1},${v + 6})`;
    rx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // Subtle micro cracks / tar seams for realism
  rx.strokeStyle = 'rgba(20,22,28,0.35)';
  rx.lineWidth = 1.5;
  for (let s = 0; s < 5; s++) {
    rx.beginPath();
    const sy = 50 + s * 98;
    rx.moveTo(20, sy);
    rx.lineTo(180, sy + (s % 2 ? 6 : -5));
    rx.lineTo(360, sy + (s % 2 ? -4 : 7));
    rx.lineTo(492, sy);
    rx.stroke();
  }
  // Tire wear tracks across all 5 lanes
  for (const lx of [60, 150, 256, 362, 452]) {
    rx.fillStyle = 'rgba(12, 14, 20, 0.28)';
    rx.fillRect(lx - 18, 0, 11, 512);
    rx.fillRect(lx + 7, 0, 11, 512);
  }
  // Outer yellow highway shoulder lines
  rx.fillStyle = '#f8c832';
  rx.fillRect(22, 0, 6, 512);
  rx.fillRect(484, 0, 6, 512);

  // Crisp red & white shoulder rumble strips with bevel shadow
  for (let y = 0; y < 512; y += 32) {
    rx.fillStyle = (y / 32) % 2 ? '#e03128' : '#f4f7fb';
    rx.fillRect(4, y, 11, 32);
    rx.fillRect(497, y, 11, 32);
    rx.fillStyle = 'rgba(0,0,0,0.22)';
    rx.fillRect(15, y, 2, 32);
    rx.fillRect(495, y, 2, 32);
  }

  // Sharp dashed white lane dividers
  rx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  for (const lx of [109, 207, 305, 403]) {
    rx.fillRect(lx - 2.5, 24, 5, 174);
    rx.fillRect(lx - 2.5, 280, 5, 174);
  }

  const roadColorMap = new THREE.CanvasTexture(roadCanvas);
  roadColorMap.colorSpace = THREE.SRGBColorSpace;
  roadColorMap.wrapS = roadColorMap.wrapT = THREE.RepeatWrapping;
  roadColorMap.repeat.set(1, 25);
  roadColorMap.anisotropy = maxAnisotropy;

  // 2. Grayscale Asphalt Micro-Relief Bump Map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bx = bumpCanvas.getContext('2d')!;
  bx.fillStyle = '#808080';
  bx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8000; i++) {
    const v = 80 + Math.random() * 100;
    bx.fillStyle = `rgb(${v},${v},${v})`;
    bx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const roadBumpMap = new THREE.CanvasTexture(bumpCanvas);
  roadBumpMap.wrapS = roadBumpMap.wrapT = THREE.RepeatWrapping;
  roadBumpMap.repeat.set(2, 50);
  roadBumpMap.anisotropy = maxAnisotropy;

  // 3. Deep Soft Contact Shadow Disc Map (anchors cars firmly onto asphalt)
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = aoCanvas.height = 128;
  const ax = aoCanvas.getContext('2d')!;
  const grad = ax.createRadialGradient(64, 64, 14, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.96)');
  grad.addColorStop(0.54, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.8, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ax.fillStyle = grad;
  ax.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(aoCanvas);
  contactShadowMap.colorSpace = THREE.SRGBColorSpace;

  // 4. Crisp Carbon Fiber Weave Texture
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 64;
  cCanvas.height = 64;
  const cx = cCanvas.getContext('2d')!;
  cx.fillStyle = '#14171d';
  cx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const alt = ((x + y) / 8) % 2 === 0;
      cx.fillStyle = alt ? '#282e3a' : '#1b2029';
      cx.fillRect(x, y, 4, 4);
      cx.fillStyle = alt ? '#181c24' : '#323947';
      cx.fillRect(x + 4, y + 4, 4, 4);
    }
  }
  const carbonMap = new THREE.CanvasTexture(cCanvas);
  carbonMap.colorSpace = THREE.SRGBColorSpace;
  carbonMap.wrapS = carbonMap.wrapT = THREE.RepeatWrapping;
  carbonMap.repeat.set(6, 6);

  // 5. Tire Tread Texture
  const tCanvas = document.createElement('canvas');
  tCanvas.width = 64;
  tCanvas.height = 64;
  const tx = tCanvas.getContext('2d')!;
  tx.fillStyle = '#14161a';
  tx.fillRect(0, 0, 64, 64);
  tx.fillStyle = '#090a0d';
  for (let y = 0; y < 64; y += 8) {
    tx.fillRect(0, y, 22, 3);
    tx.fillRect(42, y, 22, 3);
    tx.fillRect(28, y + 4, 8, 3);
  }
  const tireTreadMap = new THREE.CanvasTexture(tCanvas);
  tireTreadMap.colorSpace = THREE.SRGBColorSpace;
  tireTreadMap.wrapS = tireTreadMap.wrapT = THREE.RepeatWrapping;
  tireTreadMap.repeat.set(1, 3);

  // 6. Side-Mirror Rear Horizon & Highway Reflection Texture
  const mCanvas = document.createElement('canvas');
  mCanvas.width = 128;
  mCanvas.height = 64;
  const mx = mCanvas.getContext('2d')!;
  const skyGrad = mx.createLinearGradient(0, 0, 0, 34);
  skyGrad.addColorStop(0, '#5a94d6');
  skyGrad.addColorStop(1, '#dcebff');
  mx.fillStyle = skyGrad;
  mx.fillRect(0, 0, 128, 34);
  const roadGrad = mx.createLinearGradient(0, 34, 0, 64);
  roadGrad.addColorStop(0, '#525866');
  roadGrad.addColorStop(1, '#232730');
  mx.fillStyle = roadGrad;
  mx.fillRect(0, 34, 128, 30);
  // Perspective lane lines receding to mirror horizon
  mx.strokeStyle = 'rgba(255,255,255,0.75)';
  mx.lineWidth = 2;
  mx.beginPath();
  mx.moveTo(64, 34);
  mx.lineTo(18, 64);
  mx.moveTo(64, 34);
  mx.lineTo(110, 64);
  mx.stroke();
  // Distant headlight dots in reflection
  mx.fillStyle = 'rgba(255,244,195,0.9)';
  mx.fillRect(42, 41, 6, 3);
  mx.fillRect(80, 41, 6, 3);
  // Specular diagonal glass sheen
  const sheen = mx.createLinearGradient(0, 0, 128, 64);
  sheen.addColorStop(0, 'rgba(255,255,255,0.35)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.7, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  mx.fillStyle = sheen;
  mx.fillRect(0, 0, 128, 64);

  const mirrorMap = new THREE.CanvasTexture(mCanvas);
  mirrorMap.colorSpace = THREE.SRGBColorSpace;
  mirrorMap.wrapS = THREE.RepeatWrapping;

  // 7. Garage Studio Turntable Floor Texture
  const gCanvas = document.createElement('canvas');
  gCanvas.width = 512;
  gCanvas.height = 512;
  const gx = gCanvas.getContext('2d')!;
  const fg = gx.createRadialGradient(256, 256, 24, 256, 256, 256);
  fg.addColorStop(0, '#2a3245');
  fg.addColorStop(0.6, '#151a26');
  fg.addColorStop(1, '#0b0e16');
  gx.fillStyle = fg;
  gx.fillRect(0, 0, 512, 512);
  // Subtle brushed radial rings
  for (let r = 80; r <= 240; r += 40) {
    gx.beginPath();
    gx.arc(256, 256, r, 0, Math.PI * 2);
    gx.strokeStyle = r === 200 ? 'rgba(56,217,255,0.65)' : 'rgba(255,255,255,0.08)';
    gx.lineWidth = r === 200 ? 4 : 2;
    gx.stroke();
  }
  // Technical degree ticks on turntable rim
  gx.strokeStyle = 'rgba(255,255,255,0.16)';
  gx.lineWidth = 2;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    gx.beginPath();
    gx.moveTo(256 + Math.cos(a) * 190, 256 + Math.sin(a) * 190);
    gx.lineTo(256 + Math.cos(a) * 204, 256 + Math.sin(a) * 204);
    gx.stroke();
  }
  const garageFloorMap = new THREE.CanvasTexture(gCanvas);
  garageFloorMap.colorSpace = THREE.SRGBColorSpace;
  garageFloorMap.anisotropy = maxAnisotropy;

  // 8. Soft Underglow Pool Texture
  const uCanvas = document.createElement('canvas');
  uCanvas.width = 128;
  uCanvas.height = 128;
  const ux = uCanvas.getContext('2d')!;
  const ug = ux.createRadialGradient(64, 64, 14, 64, 64, 62);
  ug.addColorStop(0, 'rgba(255,255,255,0.95)');
  ug.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  ug.addColorStop(1, 'rgba(255,255,255,0)');
  ux.fillStyle = ug;
  ux.fillRect(0, 0, 128, 128);
  const underglowMap = new THREE.CanvasTexture(uCanvas);
  underglowMap.colorSpace = THREE.SRGBColorSpace;

  // 9. Subtle Lego/Precision Panel Seam & Rivet Micro-Detail Bump/Color Texture
  const pCanvas = document.createElement('canvas');
  pCanvas.width = 128;
  pCanvas.height = 128;
  const px = pCanvas.getContext('2d')!;
  px.fillStyle = '#f8f8f8';
  px.fillRect(0, 0, 128, 128);
  px.strokeStyle = 'rgba(0,0,0,0.16)';
  px.lineWidth = 2;
  px.strokeRect(2, 2, 124, 124);
  px.beginPath();
  px.moveTo(0, 64);
  px.lineTo(128, 64);
  px.moveTo(64, 0);
  px.lineTo(64, 128);
  px.stroke();
  px.fillStyle = 'rgba(255,255,255,0.18)';
  px.fillRect(0, 0, 128, 8);
  const panelDetailMap = new THREE.CanvasTexture(pCanvas);
  panelDetailMap.colorSpace = THREE.SRGBColorSpace;
  panelDetailMap.wrapS = panelDetailMap.wrapT = THREE.RepeatWrapping;
  panelDetailMap.repeat.set(2, 2);

  // 10. Crisp Urban Skyscraper Window Facades (Day & Glowing Night!)
  const wDayCanvas = document.createElement('canvas');
  wDayCanvas.width = 128;
  wDayCanvas.height = 256;
  const wdx = wDayCanvas.getContext('2d')!;
  wdx.fillStyle = '#384152';
  wdx.fillRect(0, 0, 128, 256);

  const wNightCanvas = document.createElement('canvas');
  wNightCanvas.width = 128;
  wNightCanvas.height = 256;
  const wnx = wNightCanvas.getContext('2d')!;
  wnx.fillStyle = '#070a12';
  wnx.fillRect(0, 0, 128, 256);

  const cols = 6;
  const rows = 14;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = 8 + c * 19;
      const wy = 10 + r * 17;
      // Day glass pane
      wdx.fillStyle = (r + c) % 3 === 0 ? '#5e88b0' : '#406080';
      wdx.fillRect(wx, wy, 12, 10);
      // Night lit windows (warm amber, cool cyan, bright lobby on bottom floors)
      const lit = r === rows - 1 ? Math.random() < 0.85 : Math.random() < 0.48;
      if (lit) {
        const pick = Math.random();
        wnx.fillStyle =
          pick < 0.62 ? '#ffd384' : pick < 0.82 ? '#fff4cc' : pick < 0.94 ? '#67e8f9' : '#c084fc';
        wnx.fillRect(wx, wy, 12, 10);
      } else {
        wnx.fillStyle = '#141a29';
        wnx.fillRect(wx, wy, 12, 10);
      }
    }
  }
  const cityWindowMap = new THREE.CanvasTexture(wDayCanvas);
  cityWindowMap.colorSpace = THREE.SRGBColorSpace;
  cityWindowMap.wrapS = cityWindowMap.wrapT = THREE.RepeatWrapping;

  const cityWindowNightMap = new THREE.CanvasTexture(wNightCanvas);
  cityWindowNightMap.colorSpace = THREE.SRGBColorSpace;
  cityWindowNightMap.wrapS = cityWindowNightMap.wrapT = THREE.RepeatWrapping;

  // 11. Stylized Neon Billboard Texture for Night Street Racing
  const nbCanvas = document.createElement('canvas');
  nbCanvas.width = 256;
  nbCanvas.height = 128;
  const nbx = nbCanvas.getContext('2d')!;
  const nbGrad = nbx.createLinearGradient(0, 0, 256, 128);
  nbGrad.addColorStop(0, '#0c1230');
  nbGrad.addColorStop(1, '#2d0c4e');
  nbx.fillStyle = nbGrad;
  nbx.fillRect(0, 0, 256, 128);
  nbx.strokeStyle = '#38d9ff';
  nbx.lineWidth = 8;
  nbx.strokeRect(8, 8, 240, 112);
  nbx.strokeStyle = '#f43f5e';
  nbx.lineWidth = 4;
  nbx.beginPath();
  nbx.moveTo(28, 92);
  nbx.lineTo(100, 36);
  nbx.lineTo(156, 86);
  nbx.lineTo(228, 30);
  nbx.stroke();
  nbx.fillStyle = '#e0f2fe';
  nbx.font = 'bold 34px sans-serif';
  nbx.textAlign = 'center';
  nbx.fillText('NITRO GT', 128, 74);
  const neonBillboardMap = new THREE.CanvasTexture(nbCanvas);
  neonBillboardMap.colorSpace = THREE.SRGBColorSpace;

  // 12. Powerup Icon Textures
  const powerupMaps = POWERUP_ICONS.map((emoji) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#0f172aee';
    x.beginPath();
    x.arc(64, 64, 56, 0, Math.PI * 2);
    x.fill();
    x.lineWidth = 6;
    x.strokeStyle = '#f5c542';
    x.stroke();
    x.font = '62px sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(emoji, 64, 67);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });

  // 12. Dual-Cone Feathered Headlight Beam AlphaMap (origin bottom y=256 -> bumper, top y=0 -> far forward)
  const hbCanvas = document.createElement('canvas');
  hbCanvas.width = 128;
  hbCanvas.height = 256;
  const hbx = hbCanvas.getContext('2d')!;
  hbx.fillStyle = '#000';
  hbx.fillRect(0, 0, 128, 256);
  const drawBeamCone = (ox: number, spreadX: number) => {
    hbx.save();
    hbx.beginPath();
    hbx.moveTo(ox - 6, 254);
    hbx.lineTo(ox - spreadX, 4);
    hbx.lineTo(ox + spreadX, 4);
    hbx.lineTo(ox + 6, 254);
    hbx.closePath();
    const lg = hbx.createLinearGradient(ox, 254, ox, 6);
    lg.addColorStop(0, 'rgba(255,255,255,0.95)');
    lg.addColorStop(0.18, 'rgba(255,255,255,0.72)');
    lg.addColorStop(0.55, 'rgba(255,255,255,0.28)');
    lg.addColorStop(0.88, 'rgba(255,255,255,0.06)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    hbx.fillStyle = lg;
    hbx.filter = 'blur(6px)';
    hbx.fill();
    hbx.restore();
  };
  drawBeamCone(40, 36);
  drawBeamCone(88, 36);
  // Subtle hot center spill right ahead of front grille
  const coreG = hbx.createRadialGradient(64, 240, 4, 64, 215, 44);
  coreG.addColorStop(0, 'rgba(255,255,255,0.65)');
  coreG.addColorStop(1, 'rgba(255,255,255,0)');
  hbx.fillStyle = coreG;
  hbx.fillRect(0, 170, 128, 86);
  const headlightBeamMap = new THREE.CanvasTexture(hbCanvas);

  // 13. Soft Taillight Wet-Asphalt Reflection Pool Map
  const tgCanvas = document.createElement('canvas');
  tgCanvas.width = 64;
  tgCanvas.height = 64;
  const tgx = tgCanvas.getContext('2d')!;
  const tg = tgx.createRadialGradient(32, 32, 2, 32, 32, 30);
  tg.addColorStop(0, 'rgba(255,36,56,0.95)');
  tg.addColorStop(0.45, 'rgba(255,24,44,0.42)');
  tg.addColorStop(1, 'rgba(255,10,30,0)');
  tgx.fillStyle = tg;
  tgx.fillRect(0, 0, 64, 64);
  const tailGlowMap = new THREE.CanvasTexture(tgCanvas);
  tailGlowMap.colorSpace = THREE.SRGBColorSpace;

  // 14. Soft Billowing Smoke / Vapor Puff Map (replaces ugly blocky smoke cubes!)
  const spCanvas = document.createElement('canvas');
  spCanvas.width = 128;
  spCanvas.height = 128;
  const spx = spCanvas.getContext('2d')!;
  const drawPuff = (cx: number, cy: number, r: number, a: number) => {
    const pg = spx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    pg.addColorStop(0, `rgba(255,255,255,${a})`);
    pg.addColorStop(0.48, `rgba(255,255,255,${a * 0.52})`);
    pg.addColorStop(1, 'rgba(255,255,255,0)');
    spx.fillStyle = pg;
    spx.beginPath();
    spx.arc(cx, cy, r, 0, Math.PI * 2);
    spx.fill();
  };
  drawPuff(64, 64, 46, 0.85);
  drawPuff(46, 68, 34, 0.58);
  drawPuff(82, 58, 34, 0.58);
  const smokePuffMap = new THREE.CanvasTexture(spCanvas);
  smokePuffMap.colorSpace = THREE.SRGBColorSpace;

  return {
    roadColorMap,
    roadBumpMap,
    contactShadowMap,
    carbonMap,
    tireTreadMap,
    mirrorMap,
    garageFloorMap,
    underglowMap,
    panelDetailMap,
    cityWindowMap,
    cityWindowNightMap,
    neonBillboardMap,
    headlightBeamMap,
    tailGlowMap,
    smokePuffMap,
    powerupMaps,
    dispose: () => {
      roadColorMap.dispose();
      roadBumpMap.dispose();
      contactShadowMap.dispose();
      carbonMap.dispose();
      tireTreadMap.dispose();
      mirrorMap.dispose();
      garageFloorMap.dispose();
      underglowMap.dispose();
      panelDetailMap.dispose();
      cityWindowMap.dispose();
      cityWindowNightMap.dispose();
      neonBillboardMap.dispose();
      headlightBeamMap.dispose();
      tailGlowMap.dispose();
      smokePuffMap.dispose();
      powerupMaps.forEach((t) => t.dispose());
    },
  };
}
