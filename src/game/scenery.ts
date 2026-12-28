import * as THREE from 'three';
import { addPart, getSharedMat, mergeStaticParts } from './models';
import { randomRange } from './physics';

export interface SceneryProp {
  group: THREE.Group;
  zones?: string;
  beam?: THREE.Mesh;
  lampBulb?: THREE.Mesh;
  walk?: boolean;
  lastZone?: number;
}

export interface WeatherParticles {
  rainGroup: THREE.Group;
  snowGroup: THREE.Group;
  weeds: THREE.Group[];
}

export interface RoadblockUnit {
  group: THREE.Group;
  redBeacon: THREE.Mesh;
  blueBeacon: THREE.Mesh;
}

export interface SceneryBundle {
  world: THREE.Group;
  groundMat: THREE.MeshStandardMaterial;
  roadMat: THREE.MeshStandardMaterial;
  cityWindowMat: THREE.MeshStandardMaterial;
  billboardMat: THREE.MeshBasicMaterial;
  props: SceneryProp[];
  weatherParticles: WeatherParticles;
  heliGroup: THREE.Group;
  heliRotor: THREE.Group;
  rampMesh: THREE.Group;
  roadblockMesh: THREE.Group;
  roadblockUnits: RoadblockUnit[];
  finishGate: THREE.Group;
  setNightMode: (night: boolean) => void;
  dispose: () => void;
}

export interface SceneryTextures {
  roadColorMap: THREE.Texture;
  roadBumpMap: THREE.Texture;
  cityWindowMap: THREE.Texture;
  cityWindowNightMap: THREE.Texture;
  neonBillboardMap: THREE.Texture;
}

export function buildScenery(
  scene: THREE.Scene,
  textures: SceneryTextures,
  beamMat: THREE.MeshBasicMaterial,
  enableBump: boolean,
): SceneryBundle {
  const world = new THREE.Group();
  scene.add(world);

  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xc9a56b,
    roughness: 0.92,
    metalness: 0.02,
  });
  const groundGeo = new THREE.PlaneGeometry(100, 300, 1, 44);
  for (const x of [-61.5, 61.5]) {
    const g = new THREE.Mesh(groundGeo, groundMat);
    g.rotation.x = -Math.PI / 2;
    g.position.set(x, -0.08, 0);
    g.receiveShadow = false;
    world.add(g);
  }

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.roadColorMap,
    bumpMap: enableBump ? textures.roadBumpMap : null,
    bumpScale: enableBump ? 0.03 : 0,
    roughness: 0.78,
    metalness: 0.05,
  });
  const roadGeo = new THREE.PlaneGeometry(23, 300, 4, 48);
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.y = -0.04;
  road.receiveShadow = true;
  world.add(road);

  // Sidewalk curbs & concrete highway barriers on both sides
  for (const x of [-11.6, 11.6]) {
    addPart(world, 0.35, 0.56, 300, 0xb9bec5, x, 0.55, 0, { roughness: 0.85, segZ: 44 });
  }
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0x5c6270,
    roughness: 0.9,
    metalness: 0.02,
  });
  const sidewalkGeo = new THREE.PlaneGeometry(5.5, 300, 1, 44);
  for (const sx of [-14.6, 14.6]) {
    const sw = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    sw.rotation.x = -Math.PI / 2;
    sw.position.set(sx, -0.03, 0);
    sw.receiveShadow = false;
    world.add(sw);
  }

  const cityWindowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.cityWindowMap,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: textures.cityWindowNightMap,
    emissiveIntensity: 0.08,
    roughness: 0.32,
    metalness: 0.48,
  });

  const billboardMat = new THREE.MeshBasicMaterial({
    map: textures.neonBillboardMap,
    color: 0xffffff,
  });

  const props: SceneryProp[] = [];
  const registerProp = (
    group: THREE.Group,
    z: number,
    zones?: string,
    beam?: THREE.Mesh,
    walk = false,
    skipList: THREE.Object3D[] = [],
  ) => {
    const skip = beam ? [beam, ...skipList] : skipList;
    mergeStaticParts(group, { skip, castShadow: false, glossy: false });
    group.position.z = z;
    scene.add(group);
    props.push({ group, zones, beam, walk, lastZone: -1 });
  };

  // Highway reflectors & guardrail posts (all zones)
  for (let i = 0; i < 20; i++) {
    const g = new THREE.Group();
    for (const x of [-9.8, 9.8]) addPart(g, 0.18, 0.08, 0.3, 0xffb020, x, 0.02, 2, { emissive: true });
    for (const x of [-11.6, 11.6]) addPart(g, 0.3, 0.9, 0.3, 0x777d85, x, 0.4, 0);
    registerProp(g, -i * 12 + 24);
  }

  // --- DENSE MULTI-TIER CITY SKYLINE & LIT WINDOWS (Zones 1 & 3 + Street Mode) ---
  const buildingPalette = [0x3b4252, 0x4c566a, 0x525d73, 0x6b5b73, 0x3e5063, 0x70635a];
  const buildingTrim = [0x1e293b, 0x334155, 0x0f172a];
  const billboardGeo = new THREE.PlaneGeometry(5.6, 2.8);

  for (let i = 0; i < 24; i++) {
    const g = new THREE.Group();
    const side = i % 2 ? 1 : -1;
    const isBackRow = i >= 12;
    const w = isBackRow ? randomRange(7.5, 11.5) : randomRange(5.2, 8.2);
    const d = isBackRow ? randomRange(7.5, 10.5) : randomRange(5.8, 8.8);
    const h = isBackRow ? randomRange(16, 32) : randomRange(9, 21);
    const skipMeshes: THREE.Object3D[] = [];

    // Main lit window tower (uses shared cityWindowMat — glows beautifully at night!)
    const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cityWindowMat);
    tower.position.set(0, h / 2, 0);
    tower.geometry.userData.own = true;
    g.add(tower);
    skipMeshes.push(tower);

    // Lower concrete base & parapet crown
    addPart(g, w + 0.35, 1.4, d + 0.35, buildingPalette[i % buildingPalette.length], 0, 0.7, 0);
    addPart(g, w + 0.45, 0.55, d + 0.45, buildingTrim[i % buildingTrim.length], 0, h + 0.15, 0);

    // Architectural upper setback / penthouse + AC units + antenna mast
    if (i % 2 === 0) {
      const topW = w * 0.62;
      const topH = randomRange(1.8, 3.6);
      addPart(g, topW, topH, d * 0.62, buildingPalette[(i + 1) % buildingPalette.length], 0, h + topH / 2, 0);
      addPart(g, 0.16, 3.6, 0.16, 0x94a3b8, 0, h + topH + 1.8, 0);
      addPart(g, 0.34, 0.34, 0.34, 0xff2a4b, 0, h + topH + 3.6, 0, { emissive: true });
    } else {
      addPart(g, 1.4, 0.9, 1.2, 0x64748b, -w * 0.2, h + 0.7, 0);
      addPart(g, 1.2, 0.8, 1.1, 0x475569, w * 0.2, h + 0.65, 0.4);
    }

    // Glowing Neon Billboard mounted on select front-row skyscrapers facing the highway!
    if (!isBackRow && i % 3 === 0) {
      const sign = new THREE.Mesh(billboardGeo, billboardMat);
      sign.position.set(-side * (w / 2 + 0.15), Math.min(h - 2.6, 7.8), 0);
      sign.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(sign);
      skipMeshes.push(sign);
    }

    const baseX = isBackRow ? randomRange(29, 39) : randomRange(19.5, 25);
    g.position.x = side * baseX;
    registerProp(g, -(i % 12) * 20 + 24, '13', undefined, false, skipMeshes);
  }

  // --- ROADSIDE URBAN STREET FURNITURE (trash cans, speed signs, planters, bus stops, utility boxes) ---
  for (let i = 0; i < 16; i++) {
    const g = new THREE.Group();
    const s = i % 2 ? 1 : -1;
    const xBase = s * 13.4;
    const kind = i % 4;

    if (kind === 0) {
      // Green & blue city trash cans + bollard post
      addPart(g, 0.55, 0.85, 0.55, 0x15803d, xBase, 0.42, 0);
      addPart(g, 0.62, 0.12, 0.62, 0x0f172a, xBase, 0.9, 0);
      addPart(g, 0.52, 0.8, 0.52, 0x1d4ed8, xBase, 0.4, 0.9);
      addPart(g, 0.58, 0.12, 0.58, 0x0f172a, xBase, 0.85, 0.9);
      addPart(g, 0.18, 0.75, 0.18, 0xfbbf24, s * 12.4, 0.38, -1.2);
    } else if (kind === 1) {
      // Crisp traffic / speed limit roadside sign
      addPart(g, 0.14, 3.8, 0.14, 0x94a3b8, xBase, 1.9, 0);
      addPart(g, 1.1, 1.1, 0.12, 0xdc2626, xBase, 3.6, 0);
      addPart(g, 0.84, 0.84, 0.14, 0xf8fafc, xBase, 3.6, 0, { emissive: true });
      addPart(g, 0.46, 0.14, 0.16, 0x111827, xBase, 3.6, 0);
    } else if (kind === 2) {
      // Compact urban tree in concrete planter + bench
      addPart(g, 1.6, 0.55, 1.6, 0x64748b, xBase + s * 0.4, 0.28, 0);
      addPart(g, 0.36, 2.2, 0.36, 0x6b4423, xBase + s * 0.4, 1.5, 0);
      addPart(g, 1.8, 1.4, 1.8, 0x16a34a, xBase + s * 0.4, 2.9, 0);
      addPart(g, 1.2, 0.9, 1.2, 0x22c55e, xBase + s * 0.4, 3.7, 0);
      addPart(g, 0.5, 0.42, 1.5, 0x92400e, xBase - s * 0.3, 0.22, 2.2);
    } else {
      // Bus shelter / electrical utility cabinet + directional arrow sign
      addPart(g, 0.16, 2.8, 2.8, 0x334155, xBase + s * 0.6, 1.4, 0);
      addPart(g, 1.6, 0.14, 3.2, 0x1e293b, xBase + s * 0.2, 2.85, 0);
      addPart(g, 0.08, 2.1, 2.4, 0x38bdf8, xBase + s * 0.48, 1.35, 0, { emissive: true });
      addPart(g, 0.7, 1.2, 0.5, 0x475569, xBase, 0.6, 2.6);
    }

    registerProp(g, -i * 15 + 20, '13');
  }

  // Overhead highway gantries with cyberpunk neon under-pools at night (Zones 1, 2, 3, 4)
  const neonPoolCanvas = document.createElement('canvas');
  neonPoolCanvas.width = 128;
  neonPoolCanvas.height = 128;
  const npCtx = neonPoolCanvas.getContext('2d');
  if (npCtx) {
    const grad = npCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.52)');
    grad.addColorStop(0.8, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    npCtx.fillStyle = grad;
    npCtx.fillRect(0, 0, 128, 128);
  }
  const gantryPoolAlphaMap = new THREE.CanvasTexture(neonPoolCanvas);

  const gantryNeonGeo = new THREE.PlaneGeometry(22.5, 11.5);
  gantryNeonGeo.rotateX(-Math.PI / 2);
  const gantryNeonColors = [0x06b6d4, 0xd946ef, 0x8b5cf6];
  const gantryNeonMats = gantryNeonColors.map(
    (hex) =>
      new THREE.MeshBasicMaterial({
        color: hex,
        alphaMap: gantryPoolAlphaMap,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
  );
  const gantryPools: THREE.Mesh[] = [];

  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const neonHex = gantryNeonColors[i % gantryNeonColors.length];
    for (const x of [-12, 12]) addPart(g, 0.45, 7.6, 0.45, 0x889099, x, 3.8, 0);
    addPart(g, 24.4, 0.45, 0.45, 0x889099, 0, 7.6, 0);
    addPart(g, 9.6, 2.0, 0.22, 0x0f6d3c, 0, 7.7, 0);
    addPart(g, 7.8, 0.42, 0.26, 0xffffff, 0, 7.8, 0, { emissive: true });
    addPart(g, 4.4, 0.28, 0.26, 0xfbbf24, 0, 7.15, 0, { emissive: true });
    // Glowing neon light strip hanging beneath gantry bridge
    addPart(g, 20.5, 0.16, 0.22, neonHex, 0, 7.3, 0, { emissive: true });

    const neonPool = new THREE.Mesh(gantryNeonGeo, gantryNeonMats[i % gantryNeonMats.length]);
    neonPool.position.set(0, 0.04, 0);
    neonPool.visible = false;
    g.add(neonPool);
    gantryPools.push(neonPool);

    registerProp(g, -i * 80 + 24, '1234', undefined, false, [neonPool]);
  }

  // Coastal palms (Zone 5)
  for (let i = 0; i < 20; i++) {
    const g = new THREE.Group();
    const h = randomRange(2.5, 4.6);
    addPart(g, 0.35, h, 0.35, 0x7a5230, 0, h / 2, 0);
    for (let a = 0; a < 4; a++) {
      const leaf = addPart(g, 3.1, 0.15, 0.7, 0x2f7d32, 0, h, 0);
      leaf.rotation.y = a * 0.785;
    }
    g.position.x = (i % 2 ? 1 : -1) * randomRange(13.5, 16.5);
    registerProp(g, -i * 12 + 24, '5');
  }

  // --- BRIGHT HIGHWAY STREETLIGHTS (12 closer-spaced lamps lining BOTH sides!) ---
  const poolGeo = new THREE.CircleGeometry(4.8, 12);
  const coneGeo = new THREE.ConeGeometry(4.1, 6.2, 12, 1, true);
  coneGeo.rotateX(Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xffe9a8,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const bulbGeo = new THREE.BoxGeometry(0.95, 0.18, 0.65);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0x9ca3af });

  for (let i = 0; i < 12; i++) {
    const g = new THREE.Group();
    const s = i % 2 ? 1 : -1;
    addPart(g, 0.24, 6.2, 0.24, 0x64748b, s * 12.3, 3.1, 0);
    addPart(g, 2.3, 0.22, 0.36, 0x64748b, s * 11.2, 6.2, 0);

    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(s * 10.3, 6.08, 0);
    g.add(bulb);

    const pool = new THREE.Mesh(poolGeo, beamMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(s * 8.2, 0.025, 0);
    g.add(pool);

    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(s * 1.4, 0, 3.05);
    pool.add(cone);

    registerProp(g, -i * 20 + 24, undefined, pool, false, [bulb]);
    props[props.length - 1].lampBulb = bulb;
  }

  // Desert cacti, sandstone mesas & rocks (Zone 0)
  for (let i = 0; i < 14; i++) {
    const s = i % 2 ? 1 : -1;
    const g = new THREE.Group();
    const h = randomRange(2.1, 4.2);
    addPart(g, 0.6, h, 0.6, 0x3f7a3a, 0, h / 2, 0);
    addPart(g, 1.6, 0.4, 0.4, 0x3f7a3a, 0, h * 0.6, 0);
    addPart(g, 0.4, 1, 0.4, 0x3f7a3a, 0.8, h * 0.6 + 0.5, 0);
    addPart(g, randomRange(1.2, 3.2), randomRange(0.7, 1.8), 2.1, 0xa8784a, randomRange(2, 5), 0.4, 3);
    g.position.x = s * randomRange(14, 24);
    registerProp(g, -i * 17 + 24, '0');
  }

  // Snow-capped mountains, pines & mountain goats (Zones 2, 3, 4)
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    const h = randomRange(18, 36);
    const m = new THREE.Mesh(new THREE.ConeGeometry(h * 0.8, h, 6), getSharedMat(0x6f6a66, { roughness: 0.9 }));
    m.position.y = h / 2;
    g.add(m);
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(h * 0.25, h * 0.32, 6),
      getSharedMat(0xf2f4f8, { roughness: 0.7 }),
    );
    cap.position.y = h * 0.85;
    g.add(cap);
    g.position.x = (i % 2 ? 1 : -1) * randomRange(36, 55);
    registerProp(g, -i * 30 + 24, '23');
  }
  for (let i = 0; i < 16; i++) {
    const g = new THREE.Group();
    const s = i % 2 ? 1 : -1;
    const h = randomRange(3.2, 6.2);
    for (let k = 0; k < 3; k++) {
      const c = new THREE.Mesh(
        new THREE.ConeGeometry(1.85 - k * 0.45, h * 0.5, 6),
        getSharedMat(0x1f5c38, { roughness: 0.85 }),
      );
      c.position.y = 1 + k * h * 0.25;
      g.add(c);
    }
    g.position.x = s * randomRange(17, 28);
    registerProp(g, -i * 15 + 24, '234');
  }
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    const c = i % 3 ? 0xf1ede4 : 0x8a5a36;
    addPart(g, 0.9, 0.8, 1.6, c, 0, 0.9, 0);
    addPart(g, 0.55, 0.55, 0.6, i % 3 ? 0x333333 : c, 0, 1.25, -1);
    for (const x of [-0.3, 0.3]) {
      for (const z of [-0.5, 0.5]) addPart(g, 0.18, 0.6, 0.18, 0x3a2b20, x, 0.3, z);
    }
    g.position.x = (i % 2 ? 1 : -1) * randomRange(13, 16);
    registerProp(g, -i * 30 + 24, '2');
  }

  // City Pedestrians on sidewalks (Zone 1)
  const pedPalette = [0xd7362f, 0x2456d6, 0xf2c230, 0x7a3fa0];
  for (let i = 0; i < 16; i++) {
    const g = new THREE.Group();
    addPart(g, 0.55, 0.8, 0.35, pedPalette[i % 4], 0, 1.2, 0);
    addPart(g, 0.35, 0.35, 0.35, 0xe8b48c, 0, 1.85, 0);
    for (const x of [-0.15, 0.15]) addPart(g, 0.18, 0.8, 0.2, 0x222233, x, 0.4, 0);
    g.position.x = (i % 2 ? 1 : -1) * randomRange(12.6, 15.8);
    registerProp(g, -i * 15 + 24, '1', undefined, true);
  }

  // Coastal Ocean Tiles (Zone 5)
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    addPart(g, 45, 0.06, 40, 0x1f6fb2, 37, -0.08, 0, { roughness: 0.2, metalness: 0.3 });
    for (let k = 0; k < 5; k++) {
      addPart(g, 4, 0.04, 0.3, 0xffffff, randomRange(18, 52), -0.02, randomRange(-18, 18), {
        emissive: true,
      });
    }
    registerProp(g, -i * 40 + 24, '5');
  }

  // City Crosswalks
  for (const d of [2000, 2600]) {
    const cw = new THREE.Group();
    addPart(cw, 80, 0.02, 14, 0x45474c, 0, -0.035, 0);
    for (let x = -10; x <= 10; x += 2) {
      addPart(cw, 1, 0.02, 3, 0xffffff, x, 0.01, 9);
      addPart(cw, 1, 0.02, 3, 0xffffff, x, 0.01, -9);
    }
    for (const x of [-12.5, 12.5]) {
      addPart(cw, 0.3, 6, 0.3, 0x333333, x, 3, 8);
      addPart(cw, 0.6, 1.4, 0.5, 0x111111, x, 6, 8);
      addPart(cw, 0.35, 0.35, 0.55, 0x22ff55, x, 5.6, 8, { emissive: true });
    }
    mergeStaticParts(cw, { castShadow: false });
    cw.position.z = -d;
    scene.add(cw);
  }

  // Finish Checkered Arch at 9km
  const finishGate = new THREE.Group();
  for (const x of [-11, 11]) addPart(finishGate, 0.6, 9, 0.6, 0xffffff, x, 4.5, 0);
  for (let i = 0; i < 22; i++) {
    addPart(finishGate, 1, 1.4, 0.4, i % 2 ? 0x111111 : 0xffffff, i - 10.5, 8.5, 0);
  }
  mergeStaticParts(finishGate, { castShadow: false });
  finishGate.position.z = -9000;
  scene.add(finishGate);

  // Tumbleweeds (Desert)
  const weeds = [0, 1, 2, 3].map((i) => {
    const g = new THREE.Group();
    for (let k = 0; k < 6; k++) {
      const m = addPart(g, 1.3, 0.09, 0.09, 0x9a7440, 0, 0, 0);
      m.rotation.set(k * 0.9, k * 1.7, k * 0.5);
    }
    mergeStaticParts(g, { castShadow: false });
    g.position.z = -40 - i * 35;
    scene.add(g);
    return g;
  });

  // Storm Rain Streaks
  const rainGroup = new THREE.Group();
  for (let i = 0; i < 120; i++) {
    addPart(rainGroup, 0.045, 1.35, 0.045, 0xbfd8ff, randomRange(-18, 18), randomRange(0, 28), randomRange(-50, 8), {
      emissive: true,
    });
  }
  mergeStaticParts(rainGroup, { castShadow: false });
  rainGroup.visible = false;
  scene.add(rainGroup);

  // Mountain Snowfall Flakes
  const snowGroup = new THREE.Group();
  for (let i = 0; i < 110; i++) {
    addPart(snowGroup, 0.16, 0.16, 0.16, 0xf8fafc, randomRange(-18, 18), randomRange(0, 24), randomRange(-50, 8), {
      emissive: true,
    });
  }
  mergeStaticParts(snowGroup, { castShadow: false });
  snowGroup.visible = false;
  scene.add(snowGroup);

  // Police Helicopter
  const heliGroup = new THREE.Group();
  addPart(heliGroup, 1.6, 1.2, 3.6, 0x10182b, 0, 0, 0);
  addPart(heliGroup, 1.64, 0.5, 1.2, 0x38d9ff, 0, 0.2, -1.1, { emissive: true });
  addPart(heliGroup, 0.3, 0.3, 3.2, 0x10182b, 0, 0.2, 2.8);
  addPart(heliGroup, 0.25, 0.6, 0.25, 0xff1111, -0.6, -0.5, 0, { emissive: true });
  addPart(heliGroup, 0.25, 0.6, 0.25, 0x1144ff, 0.6, -0.5, 0, { emissive: true });
  mergeStaticParts(heliGroup, { castShadow: false });
  const heliRotor = new THREE.Group();
  addPart(heliRotor, 7, 0.06, 0.3, 0x222222, 0, 0, 0);
  addPart(heliRotor, 0.3, 0.06, 7, 0x222222, 0, 0, 0);
  mergeStaticParts(heliRotor, { castShadow: false });
  heliRotor.position.y = 0.75;
  heliGroup.add(heliRotor);
  const hLightGeo = new THREE.ConeGeometry(4.5, 24, 14, 1, true);
  const hLightMat = new THREE.MeshBasicMaterial({
    color: 0xd8ecff,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const hLight = new THREE.Mesh(hLightGeo, hLightMat);
  hLight.position.y = -12;
  heliGroup.add(hLight);
  heliGroup.visible = false;
  scene.add(heliGroup);

  // Jump Ramp
  const rampMesh = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    addPart(rampMesh, 3.5, 0.28, 0.9, i % 2 ? 0xffa500 : 0x222222, 0, 0.14 + i * 0.26, 2 - i * 0.9, {
      emissive: i % 2 === 1,
    });
  }
  addPart(rampMesh, 3.6, 0.2, 0.2, 0xffea00, 0, 1.45, -2.1, { emissive: true });
  mergeStaticParts(rampMesh, { castShadow: false });
  rampMesh.visible = false;
  scene.add(rampMesh);

  // Multi-Lane Police Roadblock (up to 3 lane blockade units with flashing emergency beacons)
  const roadblockMesh = new THREE.Group();
  const roadblockUnits: RoadblockUnit[] = [];
  for (let u = 0; u < 3; u++) {
    const unitGroup = new THREE.Group();
    // Striped police steel barricade
    addPart(unitGroup, 3.6, 0.92, 0.34, 0xdc2626, 0, 0.56, 0);
    addPart(unitGroup, 3.64, 0.28, 0.36, 0xf8fafc, 0, 0.62, 0, { emissive: true });
    // Support legs & warning cones
    for (const cx of [-1.55, 1.55]) {
      addPart(unitGroup, 0.22, 0.45, 0.55, 0x1e293b, cx, 0.22, 0);
      addPart(unitGroup, 0.42, 0.58, 0.42, 0xff7a00, cx * 0.88, 0.29, 0.72);
    }
    // Center unit gets an angled police cruiser silhouette behind the barricade
    if (u === 1) {
      const squadCar = new THREE.Group();
      addPart(squadCar, 2.0, 0.55, 3.85, 0x101828, 0, 0.68, 0);
      addPart(squadCar, 1.7, 0.45, 1.75, 0xf8fafc, 0, 1.18, 0.15);
      addPart(squadCar, 1.74, 0.28, 1.4, 0x14222e, 0, 1.18, 0.15);
      squadCar.position.set(0, 0, -1.65);
      squadCar.rotation.y = 0.22;
      unitGroup.add(squadCar);
    }
    const redBeacon = addPart(unitGroup, 0.45, 0.26, 0.36, 0xff1111, -0.75, 1.15, 0, { emissive: true });
    const blueBeacon = addPart(unitGroup, 0.45, 0.26, 0.36, 0x1166ff, 0.75, 1.15, 0, { emissive: true });
    mergeStaticParts(unitGroup, { skip: [redBeacon, blueBeacon], castShadow: false });
    unitGroup.visible = false;
    roadblockMesh.add(unitGroup);
    roadblockUnits.push({ group: unitGroup, redBeacon, blueBeacon });
  }
  roadblockMesh.visible = false;
  scene.add(roadblockMesh);

  const setNightMode = (night: boolean) => {
    cityWindowMat.emissiveIntensity = night ? 1.35 : 0.08;
    bulbMat.color.setHex(night ? 0xfff3b0 : 0x8b94a3);
    coneMat.opacity = night ? 0.075 : 0;
    for (let i = 0; i < props.length; i++) {
      if (props[i].beam) props[i].beam!.visible = night;
    }
    for (let i = 0; i < gantryNeonMats.length; i++) {
      gantryNeonMats[i].opacity = night ? 0.36 : 0;
    }
    for (let i = 0; i < gantryPools.length; i++) {
      gantryPools[i].visible = night;
    }
  };

  return {
    world,
    groundMat,
    roadMat,
    cityWindowMat,
    billboardMat,
    props,
    weatherParticles: { rainGroup, snowGroup, weeds },
    heliGroup,
    heliRotor,
    rampMesh,
    roadblockMesh,
    roadblockUnits,
    finishGate,
    setNightMode,
    dispose: () => {
      groundGeo.dispose();
      roadGeo.dispose();
      sidewalkGeo.dispose();
      sidewalkMat.dispose();
      billboardGeo.dispose();
      billboardMat.dispose();
      cityWindowMat.dispose();
      poolGeo.dispose();
      coneGeo.dispose();
      coneMat.dispose();
      bulbGeo.dispose();
      bulbMat.dispose();
      hLightGeo.dispose();
      hLightMat.dispose();
      groundMat.dispose();
      roadMat.dispose();
      gantryNeonGeo.dispose();
      gantryPoolAlphaMap.dispose();
      for (const m of gantryNeonMats) m.dispose();
    },
  };
}
