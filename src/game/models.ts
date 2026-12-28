import * as THREE from 'three';
import { FLAME_HEX, HEADLIGHT_HEX, UNDERGLOW_HEX } from './constants';
import { GameTextureSet } from './textures';
import { VehicleEffectiveSpec, VehicleTuning } from './types';

export interface WheelCornerRig {
  wheel: THREE.Mesh;
  spring: THREE.Group;
  baseX: number;
  baseZ: number;
  baseWheelY: number;
}

export interface VehicleRig {
  group: THREE.Group;
  body?: THREE.Group;
  wheels?: THREE.Mesh[];
  corners?: WheelCornerRig[];
  mirrorGlasses?: THREE.Mesh[];
  ao?: THREE.Mesh;
  beam?: THREE.Mesh;
  tailGlow?: THREE.Mesh;
  underglow?: THREE.Mesh;
  flame?: THREE.Object3D;
  sigL?: THREE.Mesh;
  sigR?: THREE.Mesh;
  brake?: THREE.Mesh;
  strobes?: [THREE.Mesh, THREE.Mesh];
  baseBodyY?: number;
  rideHeight?: number;
  roll: number;
  rollVel: number;
  pitch: number;
  pitchVel: number;
  heave: number;
  heaveVel: number;
  lastSpeed?: number;
}

const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.38, 16);
wheelGeo.rotateZ(Math.PI / 2);
wheelGeo.userData.shared = true;

const springRingGeo = new THREE.TorusGeometry(0.115, 0.028, 6, 12);
springRingGeo.rotateX(Math.PI / 2);
springRingGeo.userData.shared = true;

const strutShaftGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.56, 8);
strutShaftGeo.userData.shared = true;

const matCache = new Map<string, THREE.Material>();

const sharedLitVehicleMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.28,
  metalness: 0.36,
});
const sharedLitPropMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.72,
  metalness: 0.08,
});
const sharedGlowMat = new THREE.MeshBasicMaterial({
  vertexColors: true,
});
const sharedSpringMat = new THREE.MeshStandardMaterial({
  color: 0xf43f5e,
  metalness: 0.55,
  roughness: 0.25,
});
const sharedStrutMat = new THREE.MeshStandardMaterial({
  color: 0xd0d7e2,
  metalness: 0.85,
  roughness: 0.2,
});

export function getSharedMat(
  colorHex: number,
  options: { emissive?: boolean; roughness?: number; metalness?: number; clearcoat?: number } = {},
): THREE.Material {
  const { emissive = false, roughness = 0.6, metalness = 0.12, clearcoat = 0 } = options;
  const key = `${colorHex}_${emissive ? 1 : 0}_${roughness}_${metalness}_${clearcoat}`;
  let m = matCache.get(key);
  if (!m) {
    if (emissive) {
      m = new THREE.MeshBasicMaterial({ color: colorHex });
    } else if (clearcoat > 0) {
      m = new THREE.MeshPhysicalMaterial({
        color: colorHex,
        roughness,
        metalness,
        clearcoat,
        clearcoatRoughness: 0.12,
      });
    } else {
      m = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness,
        metalness,
      });
    }
    matCache.set(key, m);
  }
  return m;
}

export function addPart(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  colorHex: number,
  x: number,
  y: number,
  z: number,
  opts: {
    emissive?: boolean;
    roughness?: number;
    metalness?: number;
    clearcoat?: number;
    segZ?: number;
  } = {},
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d, 1, 1, opts.segZ ?? (d > 50 ? 44 : 1));
  const mesh = new THREE.Mesh(geo, getSharedMat(colorHex, opts));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function taperCabin(mesh: THREE.Mesh, tx = 0.82, tz = 0.64): THREE.Mesh {
  const pos = mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) {
      pos.setX(i, pos.getX(i) * tx);
      pos.setZ(i, pos.getZ(i) * tz);
    }
  }
  mesh.geometry.computeVertexNormals();
  return mesh;
}

export interface MergeOptions {
  skip?: THREE.Object3D[];
  castShadow?: boolean;
  glossy?: boolean;
  litMap?: THREE.Texture;
}

export function mergeStaticParts(group: THREE.Group, options: MergeOptions = {}): void {
  const { skip = [], castShadow = false, glossy = false } = options;
  const buckets: ({ pos: number[]; norm: number[]; col: number[]; uv: number[] } | undefined)[] = [];
  const children = [...group.children];

  for (const child of children) {
    if (!(child instanceof THREE.Mesh) || skip.includes(child)) continue;
    child.updateMatrix();
    const geom = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    geom.applyMatrix4(child.matrix);

    const mat = child.material as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
    const isEmissive = mat instanceof THREE.MeshBasicMaterial;
    const bIdx = isEmissive ? 1 : 0;
    let bucket = buckets[bIdx];
    if (!bucket) {
      bucket = { pos: [], norm: [], col: [], uv: [] };
      buckets[bIdx] = bucket;
    }

    const pArr = geom.attributes.position.array;
    const nArr = geom.attributes.normal.array;
    const uvAttr = geom.attributes.uv;
    const c = mat.color;
    const vertCount = pArr.length / 3;
    for (let i = 0; i < vertCount; i++) {
      const pi = i * 3;
      bucket.pos.push(pArr[pi], pArr[pi + 1], pArr[pi + 2]);
      bucket.norm.push(nArr[pi], nArr[pi + 1], nArr[pi + 2]);
      bucket.col.push(c.r, c.g, c.b);
      if (uvAttr) {
        bucket.uv.push(uvAttr.getX(i), uvAttr.getY(i));
      } else {
        bucket.uv.push(0, 0);
      }
    }
    geom.dispose();
    if (!child.geometry.userData.shared) child.geometry.dispose();
    group.remove(child);
  }

  const litMat = glossy ? sharedLitVehicleMat : sharedLitPropMat;
  for (let idx = 0; idx < buckets.length; idx++) {
    const b = buckets[idx];
    if (!b) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.userData.own = true;
    const mesh = new THREE.Mesh(geo, idx === 1 ? sharedGlowMat : litMat);
    mesh.castShadow = castShadow && idx === 0;
    group.add(mesh);
  }
}

export function createBeamMaterial(beamAlphaMap?: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: 0xfff3c4,
    alphaMap: beamAlphaMap ?? null,
    transparent: true,
    opacity: beamAlphaMap ? 0.62 : 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function addRimStyle(wheel: THREE.Mesh, rim: VehicleTuning['rim'], sideSign: number): void {
  const rimCol =
    rim === 'mesh_gt'
      ? 0xd4a843
      : rim === 'turbo_fan'
        ? 0x262c38
        : rim === 'deep_dish'
          ? 0xf4f7fb
          : rim === 'five_spoke'
            ? 0xe2e8f0
            : 0xc2c9d4;
  const xOff = sideSign * 0.212;
  const rimMat = getSharedMat(rimCol, { metalness: 0.85, roughness: rim === 'turbo_fan' ? 0.35 : 0.18 });
  const lipMat = getSharedMat(rim === 'deep_dish' ? 0xffffff : rimCol, {
    metalness: 0.9,
    roughness: 0.12,
  });

  // Hollow outer rim lip ring so spokes, brake rotor & red caliper stay crisp and visible!
  const lipGeo = new THREE.TorusGeometry(0.3, 0.036, 8, 18);
  lipGeo.rotateY(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, lipMat);
  lip.position.x = sideSign * 0.202;
  lip.geometry.userData.own = true;
  wheel.add(lip);

  // Dark inner brake rotor cleanly outside tire sidewall face
  const discGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.02, 16);
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, getSharedMat(0x28303d, { metalness: 0.78, roughness: 0.38 }));
  disc.position.x = sideSign * 0.192;
  disc.geometry.userData.own = true;
  wheel.add(disc);

  // Bright red brake caliper peeking through the spokes
  const cal = new THREE.Mesh(
    new THREE.BoxGeometry(0.035, 0.17, 0.12),
    getSharedMat(0xef4444, { roughness: 0.28, metalness: 0.3 }),
  );
  cal.position.set(sideSign * 0.205, 0.1, -0.14);
  cal.geometry.userData.own = true;
  wheel.add(cal);

  if (rim === 'turbo_fan') {
    const discFaceGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.028, 16);
    discFaceGeo.rotateZ(Math.PI / 2);
    const face = new THREE.Mesh(discFaceGeo, rimMat);
    face.position.x = xOff;
    face.geometry.userData.own = true;
    wheel.add(face);
    for (let i = 0; i < 6; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.52, 0.035), getSharedMat(0xf8fafc));
      fin.position.x = sideSign * 0.228;
      fin.rotation.x = (i / 6) * Math.PI;
      fin.geometry.userData.own = true;
      wheel.add(fin);
    }
  } else if (rim === 'mesh_gt') {
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.56, 0.055), rimMat);
      spoke.position.x = xOff;
      spoke.rotation.x = (i / 5) * Math.PI;
      spoke.geometry.userData.own = true;
      wheel.add(spoke);
    }
  } else if (rim === 'deep_dish') {
    const dishRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 8, 16), lipMat);
    dishRing.rotation.y = Math.PI / 2;
    dishRing.position.x = sideSign * 0.225;
    dishRing.geometry.userData.own = true;
    wheel.add(dishRing);
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.44, 0.08), rimMat);
      spoke.position.x = xOff;
      spoke.rotation.x = (i / 3) * Math.PI;
      spoke.geometry.userData.own = true;
      wheel.add(spoke);
    }
  } else if (rim === 'five_spoke') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.28, 0.072), rimMat);
      spoke.position.set(xOff, Math.sin(a) * 0.14, Math.cos(a) * 0.14);
      spoke.rotation.x = -a;
      spoke.geometry.userData.own = true;
      wheel.add(spoke);
    }
  } else {
    for (let i = 0; i < 2; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.52, 0.1), rimMat);
      spoke.position.x = xOff;
      spoke.rotation.x = (i * Math.PI) / 2;
      spoke.geometry.userData.own = true;
      wheel.add(spoke);
    }
  }

  // Center lug nut cap
  const capGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.045, 10);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, getSharedMat(0x1e293b, { metalness: 0.85 }));
  cap.position.x = sideSign * 0.228;
  cap.geometry.userData.own = true;
  wheel.add(cap);
}

function buildCoilSpring(): THREE.Group {
  const springGroup = new THREE.Group();
  const shaft = new THREE.Mesh(strutShaftGeo, sharedStrutMat);
  springGroup.add(shaft);
  for (let k = -2; k <= 2; k++) {
    const coil = new THREE.Mesh(springRingGeo, sharedSpringMat);
    coil.position.y = k * 0.09;
    coil.rotation.z = k % 2 ? 0.14 : -0.14;
    springGroup.add(coil);
  }
  return springGroup;
}

/**
 * Precision-detailed player vehicle with:
 * - Panel-seamed Lego/craftsmanship geometry (splitters, intake grilles, diffusers, pillars, quad exhaust)
 * - Carbon fiber accents & optional carbon hood
 * - Visible undercarriage + 4 animated coil-spring struts
 * - Sculpted side mirrors with rear-facing reflective mirror planes
 * - Dynamic body kits, spoilers, sport rims, underglow & ride height
 */
export function createDetailedPlayerCar(
  spec: VehicleEffectiveSpec,
  aoMat: THREE.MeshBasicMaterial,
  beamMat: THREE.MeshBasicMaterial,
  textures: GameTextureSet,
  castShadow: boolean,
): VehicleRig {
  const g = new THREE.Group();
  const { color, tuning, handling } = spec;
  const rideOffset = handling.rideHeight;
  const isWide = tuning.bodyKit === 'widebody';
  const isSport = tuning.bodyKit === 'sport' || isWide;
  const trackX = isWide ? 1.15 : 1.04;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color,
    map: textures.panelDetailMap,
    roughness: 0.22,
    metalness: 0.45,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.carbonMap,
    roughness: 0.32,
    metalness: 0.45,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e1d2e,
    roughness: 0.08,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const mirrorGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.mirrorMap,
    metalness: 0.92,
    roughness: 0.06,
    clearcoat: 1.0,
  });

  // Track owned dynamic materials via userData so disposeGroup cleans them up safely
  const tagOwnedMat = (m: THREE.Mesh) => {
    m.geometry.userData.own = true;
    m.userData.ownMat = true;
    return m;
  };

  // --- Body (sprung mass, moves with suspension pitch/roll/heave & rideHeight) ---
  const body = new THREE.Group();
  const baseBodyY = rideOffset;
  body.position.y = baseBodyY;

  const archetype = spec.archetype ?? 'sedan';
  const isOffroad = archetype === 'offroad';
  const isSupercar = archetype === 'supercar';
  const isMuscle = archetype === 'muscle';
  const hlHex = HEADLIGHT_HEX[tuning.headlightTint];
  const flameHex = FLAME_HEX[tuning.flameColor];

  // Main painted chassis shell with crisp panel seams
  const chassisH = isSupercar ? 0.44 : isOffroad ? 0.64 : 0.56;
  const chassisY = isSupercar ? 0.68 : isOffroad ? 0.84 : 0.76;
  const mainBody = tagOwnedMat(new THREE.Mesh(new THREE.BoxGeometry(2.04, chassisH, 4.18), paintMat));
  mainBody.position.set(0, chassisY, 0);
  mainBody.castShadow = castShadow;
  body.add(mainBody);

  // Hood section (optional carbon weave hood!)
  const hoodY = isSupercar ? 0.92 : isOffroad ? 1.18 : 1.06;
  const hoodLen = isMuscle ? 1.56 : isOffroad ? 1.24 : 1.38;
  const hoodZ = isMuscle ? -1.24 : isOffroad ? -1.44 : -1.28;
  const hood = new THREE.Mesh(
    new THREE.BoxGeometry(isOffroad ? 1.92 : 1.78, 0.08, hoodLen),
    tuning.carbonHood ? carbonMat : paintMat,
  );
  hood.geometry.userData.own = true;
  if (tuning.carbonHood) hood.userData.ownMat = true;
  hood.position.set(0, hoodY, hoodZ);
  hood.castShadow = castShadow;
  body.add(hood);

  // Distinct Archetype Signature Geometry
  if (isMuscle) {
    // Exposed chrome V8 supercharger blower & triple red scoop vents!
    addPart(body, 0.58, 0.24, 0.62, 0xcbd5e1, 0, hoodY + 0.14, -1.26, {
      metalness: 0.92,
      roughness: 0.14,
    });
    addPart(body, 0.48, 0.14, 0.36, 0x1e2430, 0, hoodY + 0.27, -1.32, {
      metalness: 0.6,
      roughness: 0.35,
    });
    for (const bx of [-0.14, 0, 0.14]) {
      addPart(body, 0.09, 0.1, 0.06, 0xff2a3b, bx, hoodY + 0.27, -1.5, { emissive: true });
    }
    addPart(body, 0.64, 0.05, 0.48, 0x11151d, 0, hoodY + 0.05, -1.26);
    // Aggressive front chin spoiler & rear ducktail
    addPart(body, 2.08, 0.08, 0.26, 0x11151d, 0, 0.44, -2.12);
    addPart(body, 2.0, 0.12, 0.2, 0x11151d, 0, 1.09, 2.02);
  } else if (isOffroad) {
    // Heavy front bull-bar winch bumper
    addPart(body, 2.06, 0.34, 0.2, 0x181d26, 0, 0.72, -2.2, { metalness: 0.65, roughness: 0.4 });
    addPart(body, 1.32, 0.28, 0.09, 0x334155, 0, 1.02, -2.26, { metalness: 0.75, roughness: 0.3 });
    for (const fx of [-0.62, 0.62]) {
      addPart(body, 0.12, 0.48, 0.1, 0x181d26, fx, 0.94, -2.22);
      addPart(body, 0.22, 0.22, 0.08, 0xfff3a8, fx * 0.65, 1.12, -2.26, { emissive: true });
    }
    // Open pickup rear bed walls + dark bed liner + roll bar!
    addPart(body, 1.8, 0.08, 1.35, 0x141820, 0, 1.14, 1.38);
    for (const sx of [-0.94, 0.94]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 1.44), paintMat);
      sideWall.geometry.userData.own = true;
      sideWall.position.set(sx, 1.3, 1.36);
      sideWall.castShadow = castShadow;
      body.add(sideWall);
      // Roll-bar diagonal tubes
      const bar = addPart(body, 0.09, 0.64, 0.09, 0x181d26, sx * 0.84, 1.56, 0.95);
      bar.rotation.x = 0.35;
    }
    addPart(body, 1.72, 0.09, 0.09, 0x181d26, 0, 1.82, 0.76);
    addPart(body, 1.66, 0.06, 0.92, 0x1e2430, 0, 1.88, -0.02); // roof rack
    addPart(body, 0.42, 0.32, 0.36, 0x92400e, -0.35, 1.32, 1.28); // cargo crate
    addPart(body, 0.38, 0.26, 0.34, 0x334155, 0.38, 1.28, 1.52); // toolbox
  } else if (isSupercar) {
    // Low-slung wedge nose, dramatic side intake blades & engine louvers
    const wedge = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.22, 1.18), paintMat);
    wedge.geometry.userData.own = true;
    wedge.position.set(0, 0.78, -1.62);
    wedge.rotation.x = 0.22;
    body.add(wedge);
    for (const sx of [-1, 1]) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.98), carbonMat);
      intake.geometry.userData.own = true;
      intake.position.set(sx * 1.03, 0.7, 0.45);
      body.add(intake);
    }
    // Exposed glass rear engine cover louvers
    for (let lv = 0; lv < 4; lv++) {
      addPart(body, 1.16, 0.04, 0.14, 0x0f172a, 0, 1.04 - lv * 0.03, 1.08 + lv * 0.22, {
        metalness: 0.75,
        roughness: 0.2,
      });
    }
  } else {
    // Standard sporty sculpted hood vent
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.62), carbonMat);
    scoop.geometry.userData.own = true;
    scoop.position.set(0, hoodY + 0.06, -1.32);
    body.add(scoop);
  }

  // --- Customizable Livery Decals ---
  if (tuning.livery === 'stripes') {
    const sy = hoodY + 0.03;
    addPart(body, 0.24, 0.035, isOffroad ? 2.55 : 4.18, 0xf8fafc, 0.36, sy, isOffroad ? -0.75 : 0, {
      roughness: 0.25,
    });
    addPart(body, 0.09, 0.035, isOffroad ? 2.55 : 4.18, 0xf8fafc, 0.14, sy, isOffroad ? -0.75 : 0, {
      roughness: 0.25,
    });
  } else if (tuning.livery === 'side_band') {
    for (const sx of [-1.03, 1.03]) {
      addPart(body, 0.035, 0.16, 3.85, 0xfacc15, sx, chassisY + 0.02, 0, { roughness: 0.25 });
      addPart(body, 0.038, 0.06, 3.85, 0xf8fafc, sx, chassisY + 0.12, 0, { roughness: 0.25 });
    }
  } else if (tuning.livery === 'rally_grid') {
    for (let k = -1; k <= 1; k++) {
      addPart(body, 0.26, 0.04, 0.26, k % 2 === 0 ? 0xf8fafc : 0x111827, k * 0.26, hoodY + 0.04, -1.48);
    }
    for (const sx of [-1.03, 1.03]) {
      addPart(body, 0.04, 0.36, 0.68, 0xf8fafc, sx, chassisY + 0.04, 0.05);
      addPart(body, 0.042, 0.22, 0.42, 0xef4444, sx, chassisY + 0.04, 0.05);
    }
  }

  // Lower dark aero apron / sill
  addPart(body, 2.08, 0.2, 4.2, 0x141820, 0, 0.48, 0, { roughness: 0.8 });

  // Visible Undercarriage (frame rails, axle beams, differential, dual exhaust pipes!)
  addPart(body, 0.22, 0.16, 3.6, 0x2a313e, -0.58, 0.38, 0, { metalness: 0.65, roughness: 0.4 });
  addPart(body, 0.22, 0.16, 3.6, 0x2a313e, 0.58, 0.38, 0, { metalness: 0.65, roughness: 0.4 });
  addPart(body, 1.85, 0.1, 0.18, 0x3b4454, 0, 0.36, -1.32, { metalness: 0.75, roughness: 0.35 });
  addPart(body, 1.85, 0.1, 0.18, 0x3b4454, 0, 0.36, 1.32, { metalness: 0.75, roughness: 0.35 });
  addPart(body, 0.42, 0.26, 0.38, 0x4b5563, 0, 0.35, 1.32, { metalness: 0.8, roughness: 0.3 });
  for (const ex of [-0.42, 0.42]) {
    addPart(body, 0.11, 0.11, 3.55, 0x94a3b8, ex, 0.33, 0.25, { metalness: 0.88, roughness: 0.22 });
  }

  // Sculpted Cabin with glossy glass & dark A/B/C pillars (adjusted per archetype)
  const roofY = isSupercar ? 1.38 : isOffroad ? 1.8 : 1.62;
  const roofZ = isOffroad ? -0.02 : isSupercar ? 0.18 : 0.28;
  const roofLen = isOffroad ? 1.24 : isSupercar ? 1.32 : 1.48;
  const cabH = isSupercar ? 0.36 : isOffroad ? 0.56 : 0.48;
  const cabY = isSupercar ? 1.16 : isOffroad ? 1.48 : 1.32;

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(isOffroad ? 1.72 : 1.66, 0.12, roofLen),
    paintMat,
  );
  roof.geometry.userData.own = true;
  roof.position.set(0, roofY, roofZ);
  roof.castShadow = castShadow;
  body.add(roof);

  const glassMesh = new THREE.Mesh(
    new THREE.BoxGeometry(isOffroad ? 1.78 : 1.74, cabH, roofLen + 0.38),
    glassMat,
  );
  taperCabin(glassMesh, isOffroad ? 0.92 : 0.86, isSupercar ? 0.62 : isOffroad ? 0.84 : 0.72);
  glassMesh.geometry.userData.own = true;
  glassMesh.userData.ownMat = true;
  glassMesh.position.set(0, cabY, roofZ - 0.04);
  body.add(glassMesh);

  // Crisp roof edge pillars (Lego-precision framing flush with tapered cabin glass)
  if (!isOffroad && !isSupercar) {
    for (const sx of [-1, 1]) {
      const aPillar = addPart(body, 0.075, 0.56, 0.085, 0x11151d, sx * 0.805, 1.32, -0.568);
      aPillar.rotation.x = 0.5;
      aPillar.rotation.z = sx > 0 ? 0.24 : -0.24;
      const bPillar = addPart(body, 0.065, 0.49, 0.09, 0x11151d, sx * 0.815, 1.32, 0.22);
      bPillar.rotation.z = sx > 0 ? 0.24 : -0.24;
      const cPillar = addPart(body, 0.11, 0.56, 0.13, color, sx * 0.805, 1.32, 1.04);
      cPillar.rotation.x = -0.5;
      cPillar.rotation.z = sx > 0 ? 0.24 : -0.24;
    }
  }

  // Body-kit enhancements: front splitter, side skirts, fender flares, rear diffuser
  if (isSport) {
    const frontSplit = new THREE.Mesh(new THREE.BoxGeometry(isWide ? 2.42 : 2.18, 0.08, 0.52), carbonMat);
    frontSplit.geometry.userData.own = true;
    frontSplit.position.set(0, 0.36, -2.08);
    body.add(frontSplit);

    for (const sx of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(isWide ? 0.28 : 0.16, 0.12, 2.38), carbonMat);
      skirt.geometry.userData.own = true;
      skirt.position.set(sx * (isWide ? 1.15 : 1.05), 0.38, 0);
      body.add(skirt);
    }

    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(isWide ? 2.3 : 2.02, 0.22, 0.28), carbonMat);
    diffuser.geometry.userData.own = true;
    diffuser.position.set(0, 0.42, 2.14);
    body.add(diffuser);
  }

  // Widebody fender flares & front aero canards
  if (isWide) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1.32, 1.32]) {
        const arch = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 1.18), paintMat);
        arch.geometry.userData.own = true;
        arch.position.set(sx * 1.13, 0.68, sz);
        arch.castShadow = castShadow;
        body.add(arch);
      }
      // Aggressive corner canards
      const canard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.28), carbonMat);
      canard.geometry.userData.own = true;
      canard.position.set(sx * 1.18, 0.56, -1.96);
      canard.rotation.z = sx * -0.25;
      body.add(canard);
    }
  } else {
    // Sculpted wheel arch flares wrapping snugly over each tire
    for (const sx of [-1, 1]) {
      for (const sz of [-1.32, 1.32]) {
        const capArch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 1.08), paintMat);
        capArch.geometry.userData.own = true;
        capArch.position.set(sx * 1.04, 0.96, sz);
        capArch.castShadow = castShadow;
        body.add(capArch);
        addPart(body, 0.28, 0.08, 1.02, 0x141820, sx * 1.04, 0.87, sz);
      }
    }
  }

  // --- Spoilers ---
  if (tuning.spoiler === 'lip') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.12, 0.28), carbonMat);
    lip.geometry.userData.own = true;
    lip.position.set(0, 1.12, 2.02);
    lip.rotation.x = 0.25;
    body.add(lip);
  } else if (tuning.spoiler === 'gt_wing') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.09, 0.52), carbonMat);
    blade.geometry.userData.own = true;
    blade.position.set(0, 1.62, 1.96);
    blade.rotation.x = 0.14;
    blade.castShadow = castShadow;
    body.add(blade);
    for (const sx of [-0.74, 0.74]) {
      addPart(body, 0.09, 0.58, 0.2, 0x11151d, sx, 1.32, 1.92);
      const endPlate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.62), paintMat);
      endPlate.geometry.userData.own = true;
      endPlate.position.set(sx * 1.54, 1.62, 1.96);
      body.add(endPlate);
    }
  } else if (tuning.spoiler === 'dual_race') {
    for (const [wy, wz, ang] of [
      [1.56, 1.94, 0.12],
      [1.82, 2.08, 0.2],
    ]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.08, 0.44), carbonMat);
      blade.geometry.userData.own = true;
      blade.position.set(0, wy, wz);
      blade.rotation.x = ang;
      blade.castShadow = castShadow;
      body.add(blade);
    }
    for (const sx of [-0.82, 0.82]) {
      addPart(body, 0.1, 0.8, 0.22, 0x141822, sx, 1.44, 1.96);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.66), paintMat);
      plate.geometry.userData.own = true;
      plate.position.set(sx * 1.44, 1.7, 2.0);
      body.add(plate);
    }
  }

  // Front grille, LED DRL headlights, rear license plate, quad titanium exhausts
  addPart(body, 1.18, 0.26, 0.08, 0x0f131a, 0, 0.58, -2.11);
  for (let gx = -0.45; gx <= 0.45; gx += 0.3) {
    addPart(body, 0.06, 0.22, 0.09, 0x334155, gx, 0.58, -2.12);
  }
  addPart(body, 0.62, 0.18, 0.05, 0xf8fafc, 0, 0.68, 2.12);
  addPart(body, 0.14, 0.14, 0.06, 0x2563eb, -0.24, 0.68, 2.13);

  // Quad chrome/titanium exhaust tips
  for (const ex of [-0.66, -0.44, 0.44, 0.66]) {
    addPart(body, 0.14, 0.13, 0.34, 0xcbd5e1, ex, 0.4, 2.18, { metalness: 0.9, roughness: 0.18 });
  }
  // Roof rally light bar
  for (const rx of [-0.52, -0.17, 0.17, 0.52]) {
    addPart(body, 0.2, 0.14, 0.16, hlHex, rx, roofY + 0.1, roofZ - 0.52, { emissive: true });
  }
  // Front (customized tint!) & bright rear lamps
  for (const ex of [-0.68, 0.68]) {
    addPart(body, 0.46, 0.16, 0.1, hlHex, ex, chassisY + 0.08, -2.09, { emissive: true });
    addPart(body, 0.48, 0.17, 0.11, 0xff2230, ex, chassisY + 0.08, 2.09, { emissive: true });
  }

  // Bright full-width brake lamp bar (lights up aggressively on brake!)
  const brake = addPart(body, 1.72, 0.14, 0.12, 0xff1e2d, 0, 0.92, 2.11, { emissive: true });
  brake.visible = false;

  // Sculpted Side Mirrors with real Rear-Facing Reflective Mirror Glass!
  const mirrorGlasses: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    // Angled stalk
    addPart(body, 0.22, 0.08, 0.12, 0x151a24, sx * 1.0, 1.18, -0.58);
    // Painted outer mirror cap
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.16), paintMat);
    cap.geometry.userData.own = true;
    cap.position.set(sx * 1.18, 1.21, -0.56);
    body.add(cap);
    // Rear-facing reflective glass plane (faces +Z toward player camera!)
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.16), mirrorGlassMat);
    glass.geometry.userData.own = true;
    glass.userData.ownMat = true;
    glass.position.set(sx * 1.18, 1.21, -0.475);
    body.add(glass);
    mirrorGlasses.push(glass);
  }

  // Merge static non-textured body parts? Keep textured body/mirrors/carbon intact for crisp sharpness
  g.add(body);

  // --- Unsprung Wheels + Animated Coil-Spring Struts ---
  const wheels: THREE.Mesh[] = [];
  const corners: WheelCornerRig[] = [];
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x181c22,
    map: textures.tireTreadMap,
    roughness: 0.88,
    metalness: 0.08,
  });

  for (const wx of [-trackX, trackX]) {
    for (const wz of [-1.32, 1.32]) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.position.set(wx, 0.46, wz);
      w.rotation.order = 'YXZ';
      w.castShadow = castShadow;
      w.userData.ownMat = true;
      addRimStyle(w, tuning.rim, Math.sign(wx));
      g.add(w);
      wheels.push(w);

      // Animated bright coil-spring strut linking chassis corner to axle
      const spring = buildCoilSpring();
      spring.position.set(wx * 0.84, 0.62 + rideOffset * 0.5, wz);
      g.add(spring);

      corners.push({
        wheel: w,
        spring,
        baseX: wx,
        baseZ: wz,
        baseWheelY: 0.46,
      });
    }
  }

  // Headlight dual-cone beam pool (tinted to match selected headlight bulb color!)
  const ownBeamMat = beamMat.clone();
  ownBeamMat.color.setHex(hlHex);
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 15.5), ownBeamMat);
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.055, -9.8);
  beam.geometry.userData.own = true;
  beam.userData.ownMat = true;
  g.add(beam);

  // Red taillight reflection pool on wet night asphalt
  const tailGlowMat = new THREE.MeshBasicMaterial({
    map: textures.tailGlowMap,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const tailGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 4.6), tailGlowMat);
  tailGlow.rotation.x = -Math.PI / 2;
  tailGlow.position.set(0, 0.048, 3.6);
  tailGlow.geometry.userData.own = true;
  tailGlow.userData.ownMat = true;
  g.add(tailGlow);

  // Deep Contact AO Shadow
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(isWide ? 4.35 : 3.95, 6.8), aoMat);
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.032;
  ao.geometry.userData.own = true;
  g.add(ao);

  // Neon Underglow Pool (customizable in Garage!)
  const ugHex = UNDERGLOW_HEX[tuning.underglow];
  const underglowMat = new THREE.MeshBasicMaterial({
    color: ugHex,
    map: textures.underglowMap,
    transparent: true,
    opacity: tuning.underglow === 'none' ? 0 : 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 5.8), underglowMat);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.045;
  underglow.visible = tuning.underglow !== 'none';
  underglow.geometry.userData.own = true;
  underglow.userData.ownMat = true;
  g.add(underglow);

  // Twin customizable nitro exhaust flame cones
  const flameGroup = new THREE.Group();
  const outerConeGeo = new THREE.ConeGeometry(0.24, 1.35, 8);
  outerConeGeo.rotateX(Math.PI / 2);
  const innerConeGeo = new THREE.ConeGeometry(0.13, 0.85, 8);
  innerConeGeo.rotateX(Math.PI / 2);
  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: flameHex,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const fx of [-0.55, 0.55]) {
    const outer = new THREE.Mesh(outerConeGeo, outerFlameMat);
    outer.position.set(fx, 0.4, 2.95);
    outer.geometry.userData.own = true;
    outer.userData.ownMat = true;
    flameGroup.add(outer);

    const inner = new THREE.Mesh(innerConeGeo, innerFlameMat);
    inner.position.set(fx, 0.4, 2.75);
    inner.geometry.userData.own = true;
    inner.userData.ownMat = true;
    flameGroup.add(inner);
  }
  flameGroup.visible = false;
  body.add(flameGroup);
  const flame = flameGroup;

  return {
    group: g,
    body,
    wheels,
    corners,
    mirrorGlasses,
    ao,
    beam,
    underglow,
    flame,
    brake,
    baseBodyY,
    rideHeight: rideOffset,
    roll: 0,
    rollVel: 0,
    pitch: 0,
    pitchVel: 0,
    heave: 0,
    heaveVel: 0,
  };
}

export function createSuperbike(
  colorHex: number,
  isPlayer: boolean,
  aoMat: THREE.MeshBasicMaterial,
  beamMat: THREE.MeshBasicMaterial,
): VehicleRig {
  const g = new THREE.Group();
  addPart(g, 0.36, 0.42, 1.55, colorHex, 0, 0.7, 0, { roughness: 0.25, metalness: 0.5 });
  addPart(g, 0.54, 0.68, 0.42, 0x1e2430, 0, 1.25, 0.16);
  addPart(g, 0.38, 0.38, 0.38, colorHex, 0, 1.78, 0.02);
  addPart(g, 0.28, 0.16, 0.22, 0x0f172a, 0, 1.78, -0.14);
  addPart(g, 0.92, 0.08, 0.1, 0xa8b3c2, 0, 1.1, -0.55, { metalness: 0.8 });
  for (const z of [-0.8, 0.8]) {
    addPart(g, 0.22, 0.74, 0.74, 0x0d0f14, 0, 0.37, z, { roughness: 0.9 });
  }
  addPart(g, 0.24, 0.16, 0.08, 0xfff6c0, 0, 0.85, -0.82, { emissive: true });
  const brake = addPart(g, 0.28, 0.18, 0.1, 0xff1e2d, 0, 0.85, 0.82, { emissive: true });

  if (isPlayer) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 8.2), beamMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(0, 0.06, -6.1);
    beam.geometry.userData.own = true;
    g.add(beam);
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3.7), aoMat);
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.03;
    ao.geometry.userData.own = true;
    g.add(ao);
    const flame = addPart(g, 0.24, 0.24, 0.75, 0x38d9ff, 0, 0.65, 1.15, { emissive: true });
    flame.visible = false;
    mergeStaticParts(g, { skip: [ao, beam, flame, brake], castShadow: true, glossy: true });
    return {
      group: g,
      ao,
      beam,
      flame,
      brake,
      roll: 0,
      rollVel: 0,
      pitch: 0,
      pitchVel: 0,
      heave: 0,
      heaveVel: 0,
    };
  }
  mergeStaticParts(g, { castShadow: false, glossy: true });
  return { group: g, roll: 0, rollVel: 0, pitch: 0, pitchVel: 0, heave: 0, heaveVel: 0 };
}

export function createCivilianVehicle(
  variant: number,
  colorHex: number,
  night: boolean,
  aoMat: THREE.MeshBasicMaterial,
  beamMat: THREE.MeshBasicMaterial,
): VehicleRig {
  const g = new THREE.Group();
  const col = variant === 4 ? 0xffc61a : colorHex;
  const [len, height, cabZ] = [
    [1.9, 0.65, 0.2],
    [2.4, 0.65, 0.7],
    [2.8, 0.85, 0.55],
    [1.3, 0.75, -0.45],
    [1.9, 0.65, 0.2],
    [3.5, 1.15, 0.2],
  ][variant];

  addPart(g, 2.02, 0.55, 4.04, col, 0, 0.8, 0);
  addPart(g, 2.08, 0.22, 4.08, 0x1a1a1f, 0, 0.52, 0);
  const cab = addPart(g, 1.8, height, len, col, 0, 1.07 + height / 2, cabZ);
  const win = addPart(g, 1.84, height * 0.55, len * 0.86, 0x162b3d, 0, 1.07 + height * 0.55, cabZ);
  if (variant !== 5) {
    taperCabin(cab);
    taperCabin(win);
  }
  addPart(g, 1.4, 0.07, len * 0.55, col, 0, 1.1 + height, cabZ);

  if (variant === 3) {
    for (const x of [-0.93, 0.93]) addPart(g, 0.14, 0.4, 1.9, col, x, 1.25, 1.05);
    addPart(g, 2.0, 0.4, 0.14, col, 0, 1.25, 1.95);
    addPart(g, 1.0, 0.55, 0.9, 0x9a6b3f, 0, 1.35, 1.0);
  }
  if (variant === 4) {
    addPart(g, 0.7, 0.25, 0.35, 0xffffff, 0, 1.27 + height, cabZ, { emissive: true });
    for (let i = -3; i < 4; i++) {
      addPart(g, 2.04, 0.13, 0.24, i % 2 ? 0x111111 : 0xffffff, 0, 0.85, i * 0.48);
    }
  }
  if (variant === 2) {
    for (const x of [-0.6, 0.6]) addPart(g, 0.08, 0.14, len * 0.6, 0x222222, x, 1.2 + height, cabZ);
  }

  for (const x of [-0.7, 0.7]) {
    addPart(g, 0.48, 0.22, 0.1, 0xfff8cc, x, 0.86, -2.06, { emissive: true });
    addPart(g, 0.48, 0.2, 0.1, 0xff2222, x, 0.86, 2.06, { emissive: true });
  }
  const sigL = addPart(g, 0.18, 0.14, 0.08, 0xffa500, -0.9, 0.86, 2.06, { emissive: true });
  const sigR = addPart(g, 0.18, 0.14, 0.08, 0xffa500, 0.9, 0.86, 2.06, { emissive: true });
  sigL.visible = sigR.visible = false;
  const brake = addPart(g, 1.28, 0.14, 0.09, 0xff1111, 0, 0.9, 2.06, { emissive: true });
  brake.visible = false;

  addPart(g, 0.82, 0.22, 0.06, 0x1d222b, 0, 0.82, -2.05);
  addPart(g, 0.62, 0.2, 0.07, 0xffffff, 0, 0.62, 2.07);
  for (const x of [-1.1, 1.1]) addPart(g, 0.26, 0.17, 0.18, col, x, 1.2, cabZ - len / 2 + 0.1);
  for (const x of [-1, 1]) {
    for (const q of [-1.3, 1.3]) {
      const w = new THREE.Mesh(wheelGeo, getSharedMat(0x111111));
      w.position.set(x, 0.45, q);
      g.add(w);
      addPart(g, 0.4, 0.44, 0.44, 0xd4dae3, x * 1.02, 0.45, q);
    }
  }

  const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 7), beamMat);
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.06, -5.6);
  beam.visible = night;
  beam.geometry.userData.own = true;
  g.add(beam);

  const ao = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 5.8), aoMat);
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.03;
  ao.geometry.userData.own = true;
  g.add(ao);

  mergeStaticParts(g, { skip: [ao, beam, sigL, sigR, brake], castShadow: true, glossy: true });
  return {
    group: g,
    beam,
    ao,
    sigL,
    sigR,
    brake,
    roll: 0,
    rollVel: 0,
    pitch: 0,
    pitchVel: 0,
    heave: 0,
    heaveVel: 0,
  };
}

export function createHeavyVehicle(colorHex: number, isBus: boolean): VehicleRig {
  const g = new THREE.Group();
  if (isBus) {
    addPart(g, 2.4, 2.2, 7.4, colorHex, 0, 1.7, 0);
    addPart(g, 2.46, 0.8, 6.6, 0x16242f, 0, 2.1, 0);
  } else {
    addPart(g, 2.3, 1.8, 2, colorHex, 0, 1.6, -2.6);
    addPart(g, 2.5, 2.6, 5, 0xd9d9d4, 0, 2.1, 1.1);
  }
  for (const x of [-1.05, 1.05]) {
    addPart(g, 0.4, 1, 1, 0x0c0c0c, x, 0.5, -2.5);
    addPart(g, 0.4, 1, 1, 0x0c0c0c, x, 0.5, 2.5);
  }
  const brake = addPart(g, 1.9, 0.24, 0.1, 0xff2020, 0, 1, 3.72, { emissive: true });
  mergeStaticParts(g, { skip: [brake], castShadow: false, glossy: true });
  return { group: g, brake, roll: 0, rollVel: 0, pitch: 0, pitchVel: 0, heave: 0, heaveVel: 0 };
}

export function createTanker(): VehicleRig {
  const g = new THREE.Group();
  addPart(g, 2.3, 1.8, 1.9, 0xd7362f, 0, 1.6, -2.6);
  addPart(g, 2.34, 0.7, 1, 0x16242f, 0, 2.1, -3.1);
  addPart(g, 1.8, 0.3, 5, 0x222222, 0, 0.8, 1.1);
  const tankCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 4.8, 12),
    getSharedMat(0xd5dbe2, { metalness: 0.55, roughness: 0.25 }),
  );
  tankCyl.rotation.x = Math.PI / 2;
  tankCyl.position.set(0, 2, 1.2);
  g.add(tankCyl);
  for (const q of [-0.6, 1.2, 3]) addPart(g, 2.36, 0.3, 0.25, 0xff7a00, 0, 2, q);
  addPart(g, 0.8, 0.8, 0.06, 0xffd000, 0, 2, 3.63, { emissive: true });
  for (const x of [-1.05, 1.05]) {
    for (const q of [-2.5, 1.8, 3]) addPart(g, 0.4, 1, 1, 0x0c0c0c, x, 0.5, q);
  }
  mergeStaticParts(g, { castShadow: false, glossy: true });
  return { group: g, roll: 0, rollVel: 0, pitch: 0, pitchVel: 0, heave: 0, heaveVel: 0 };
}

export function createPoliceCar(
  level: number,
  night: boolean,
  aoMat: THREE.MeshBasicMaterial,
  beamMat: THREE.MeshBasicMaterial,
  role: 'interceptor' | 'enforcer' | 'warden' = 'interceptor',
): VehicleRig {
  const g = new THREE.Group();
  const isEnforcer = role === 'enforcer';
  const isWarden = role === 'warden';
  const baseCol = isWarden ? 0x090b10 : isEnforcer ? 0x102248 : level >= 3 ? 0x101c3a : 0x10131a;
  const trimCol = isWarden ? 0x1f2937 : 0xffffff;

  // Main chassis
  addPart(g, isEnforcer ? 2.16 : 2.0, isEnforcer ? 0.68 : 0.6, 4.08, baseCol, 0, isEnforcer ? 0.82 : 0.75, 0);

  if (isEnforcer) {
    // Tactical SUV body profile: extended rear roof cabin + roof armor rack
    taperCabin(addPart(g, 1.94, 0.66, 2.75, trimCol, 0, 1.48, 0.42), 0.9, 0.82);
    taperCabin(addPart(g, 1.98, 0.44, 2.35, 0x14222e, 0, 1.46, 0.42), 0.9, 0.82);
    addPart(g, 1.72, 0.08, 1.8, 0x18202c, 0, 1.85, 0.55);
    // Heavy steel bull-bar + auxiliary amber strobe lights
    addPart(g, 2.24, 0.52, 0.24, 0x181c24, 0, 0.72, -2.18, { metalness: 0.75, roughness: 0.3 });
    for (const bx of [-0.72, 0, 0.72]) {
      addPart(g, 0.14, 0.82, 0.14, 0x94a3b8, bx, 0.82, -2.28, { metalness: 0.8 });
    }
  } else {
    taperCabin(addPart(g, 1.72, 0.6, 1.92, trimCol, 0, 1.35, 0.25));
    taperCabin(addPart(g, 1.76, 0.4, 1.52, 0x14222e, 0, 1.35, 0.25));
    addPart(g, 0.32, 0.03, 4.04, baseCol, 0.4, 1.07, 0);
    addPart(g, 2.12, 0.48, 0.22, 0x1d222c, 0, 0.6, -2.15);
  }

  for (const x of [-1, 1]) {
    for (const z of [-1.3, 1.3]) {
      const w = new THREE.Mesh(wheelGeo, getSharedMat(0x111111));
      w.position.set(x * (isEnforcer ? 1.06 : 1), isEnforcer ? 0.5 : 0.45, z);
      g.add(w);
      addPart(g, 0.4, 0.42, 0.42, isWarden ? 0x334155 : 0xc8ccd2, x * (isEnforcer ? 1.08 : 1.02), isEnforcer ? 0.5 : 0.45, z);
    }
    addPart(g, 0.04, 0.3, 1.8, isWarden ? 0xf59e0b : 0xffffff, x * (isEnforcer ? 1.09 : 1.02), 0.84, 0.2);
  }

  for (const x of [-0.65, 0.65]) {
    addPart(g, 0.46, 0.22, 0.12, 0xfff8cc, x, 0.82, -2.06, { emissive: true });
    addPart(g, 0.46, 0.22, 0.12, 0xff1e2d, x, 0.82, 2.06, { emissive: true });
  }

  if (isWarden || level >= 3) {
    // High-downforce pursuit wing & front ramming bars
    addPart(g, 2.26, 0.12, 0.58, 0x11141c, 0, 1.48, 1.94);
    for (const x of [-0.72, 0, 0.72]) addPart(g, 0.12, 0.88, 0.14, 0xaaaaaa, x, 0.75, -2.3);
  }
  if (isWarden) {
    // Armored windshield visor & side armor skirts
    addPart(g, 1.9, 0.66, 2.15, 0x1a2230, 0, 1.56, 0.75);
    addPart(g, 2.22, 0.22, 3.6, 0x11151d, 0, 0.45, 0);
    g.scale.set(1.12, 1.14, 1.08);
  } else if (isEnforcer) {
    g.scale.set(1.08, 1.12, 1.04);
  }

  const strobeY = isEnforcer ? 1.98 : 1.82;
  const redStrobe = addPart(g, 0.56, 0.28, 0.46, 0xff1111, -0.36, strobeY, 0.22, { emissive: true });
  const blueStrobe = addPart(g, 0.56, 0.28, 0.46, 0x1144ff, 0.36, strobeY, 0.22, { emissive: true });

  const brake = addPart(g, 1.5, 0.15, 0.1, 0xff1e2d, 0, 0.9, 2.08, { emissive: true });
  brake.visible = false;

  const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 8.5), beamMat);
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.06, -6.2);
  beam.visible = night;
  beam.geometry.userData.own = true;
  g.add(beam);

  const ao = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 6.0), aoMat);
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.03;
  ao.geometry.userData.own = true;
  g.add(ao);

  mergeStaticParts(g, {
    skip: [ao, beam, redStrobe, blueStrobe, brake],
    castShadow: true,
    glossy: true,
  });
  return {
    group: g,
    beam,
    ao,
    brake,
    strobes: [redStrobe, blueStrobe],
    roll: 0,
    rollVel: 0,
    pitch: 0,
    pitchVel: 0,
    heave: 0,
    heaveVel: 0,
  };
}

/** Stylized AI rival street racer with GT rear wing, glowing strip lights, signals, brake bar & nitro flames */
export function createRivalRacer(
  bodyHex: number,
  accentHex: number,
  aoMat: THREE.MeshBasicMaterial,
  beamMat: THREE.MeshBasicMaterial,
): VehicleRig {
  const g = new THREE.Group();
  // Low-slung aggressive street chassis
  addPart(g, 2.08, 0.48, 4.24, bodyHex, 0, 0.68, 0, { roughness: 0.25, metalness: 0.45 });
  addPart(g, 2.16, 0.14, 4.3, 0x11151d, 0, 0.42, 0);
  // Twin glowing racing stripes
  addPart(g, 0.22, 0.035, 4.22, accentHex, -0.26, 0.94, 0, { emissive: true });
  addPart(g, 0.22, 0.035, 4.22, accentHex, 0.26, 0.94, 0, { emissive: true });
  // Tapered dark glass cabin
  const cab = addPart(g, 1.72, 0.44, 1.72, 0x0d1726, 0, 1.12, 0.2);
  taperCabin(cab, 0.84, 0.68);
  addPart(g, 1.48, 0.09, 1.24, bodyHex, 0, 1.36, 0.2);
  // Carbon GT Wing with glowing endplates
  addPart(g, 2.28, 0.08, 0.46, 0x11151d, 0, 1.48, 1.98);
  for (const sx of [-0.75, 0.75]) {
    addPart(g, 0.08, 0.56, 0.18, 0x11151d, sx, 1.2, 1.94);
    addPart(g, 0.05, 0.28, 0.56, accentHex, sx * 1.5, 1.48, 1.98, { emissive: true });
  }
  // Wheels with round metallic accent rims
  const rivalRimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.14, 12);
  rivalRimGeo.rotateZ(Math.PI / 2);
  const rivalRimMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.72, roughness: 0.22, emissive: accentHex, emissiveIntensity: 0.28 });
  for (const x of [-1.05, 1.05]) {
    for (const z of [-1.32, 1.32]) {
      const w = new THREE.Mesh(wheelGeo, getSharedMat(0x111318));
      w.position.set(x, 0.45, z);
      g.add(w);
      const rim = new THREE.Mesh(rivalRimGeo, rivalRimMat);
      rim.position.set(x + (x < 0 ? -0.14 : 0.14), 0.45, z);
      rim.geometry.userData.own = true;
      rim.userData.ownMat = true;
      g.add(rim);
    }
  }
  // Bright headlights & continuous neon tailbar
  for (const x of [-0.68, 0.68]) {
    addPart(g, 0.48, 0.18, 0.1, accentHex, x, 0.74, -2.14, { emissive: true });
  }
  addPart(g, 1.82, 0.14, 0.1, 0xff2238, 0, 0.78, 2.14, { emissive: true });

  const sigL = addPart(g, 0.2, 0.14, 0.09, 0xffa500, -0.92, 0.78, 2.16, { emissive: true });
  const sigR = addPart(g, 0.2, 0.14, 0.09, 0xffa500, 0.92, 0.78, 2.16, { emissive: true });
  sigL.visible = sigR.visible = false;
  const brake = addPart(g, 1.56, 0.16, 0.11, 0xff1111, 0, 0.86, 2.16, { emissive: true });
  brake.visible = false;

  const ownBeam = beamMat.clone();
  ownBeam.color.setHex(accentHex);
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 13.8), ownBeam);
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.055, -8.9);
  beam.geometry.userData.own = true;
  beam.userData.ownMat = true;
  g.add(beam);

  const ao = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 6.5), aoMat);
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.032;
  ao.geometry.userData.own = true;
  g.add(ao);

  // Twin exhaust nitro flames
  const flameGroup = new THREE.Group();
  const flameMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coneGeo = new THREE.ConeGeometry(0.22, 1.2, 8);
  coneGeo.rotateX(Math.PI / 2);
  for (const fx of [-0.52, 0.52]) {
    const f = new THREE.Mesh(coneGeo, flameMat);
    f.position.set(fx, 0.4, 2.85);
    f.geometry.userData.own = true;
    f.userData.ownMat = true;
    flameGroup.add(f);
  }
  flameGroup.visible = false;
  g.add(flameGroup);

  mergeStaticParts(g, { skip: [ao, beam, flameGroup, sigL, sigR, brake], castShadow: true, glossy: true });
  return {
    group: g,
    beam,
    ao,
    sigL,
    sigR,
    brake,
    flame: flameGroup,
    roll: 0,
    rollVel: 0,
    pitch: 0,
    pitchVel: 0,
    heave: 0,
    heaveVel: 0,
  };
}
