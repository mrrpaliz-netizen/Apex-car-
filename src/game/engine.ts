import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GameAudio } from './audio';
import { solveDynamicCamera } from './camera';
import {
  createViolationTracker,
  PoliceUnitRole,
  selectPoliceRoleForUnit,
  stepCopPursuit,
  stepPoliceHeatAndViolations,
  ViolationTracker,
} from './chase';
import {
  BIOMES,
  CHECKPOINT_DISTANCES,
  DEFAULT_GRAPHICS,
  FLAME_HEX,
  LANE_POSITIONS,
  RALLY_TARGET_METERS,
} from './constants';
import {
  createBeamMaterial,
  createCivilianVehicle,
  createDetailedPlayerCar,
  createHeavyVehicle,
  createPoliceCar,
  createRivalRacer,
  createSuperbike,
  createTanker,
  VehicleRig,
} from './models';
import {
  calculateComboAward,
  clamp,
  computeHandlingModifiers,
  computeRacePosition,
  computeRpmPct,
  evaluateEndCondition,
  getBiomeForDistance,
  getEffectiveVehicleSpec,
  getRouteProgressPct,
  getZoneIndex,
  randomRange,
  stepPlayerPhysics,
} from './physics';
import { RivalSimState, stepRivalAI, TrafficProbe } from './rivals';
import { buildScenery, SceneryBundle } from './scenery';
import { createGameTextures, GameTextureSet } from './textures';
import {
  CameraMode,
  GameMode,
  GamePhase,
  HudSnapshot,
  RunSummary,
  SaveData,
} from './types';

let shaderPatched = false;
function installWorldCurvatureShader(): void {
  if (shaderPatched) return;
  shaderPatched = true;
  // Use fast multiplication instead of pow(a*a, 6.0) on every vertex in the scene
  THREE.ShaderChunk.project_vertex = /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 wp = modelMatrix * mvPosition;
float camFar = projectionMatrix[3][2] / min(-0.0001, projectionMatrix[2][2] + 1.0);
if ( projectionMatrix[2][3] < -0.5 && camFar > 120.0 ) {
  float z = wp.z;
  float o = -dot( viewMatrix[2].xyz, viewMatrix[3].xyz ) - 20.0;
  float d = z - o;
  wp.x += 22.0 * sin(z * 0.011) + 8.0 * sin(z * 0.027)
        - 22.0 * sin(o * 0.011) - 8.0 * sin(o * 0.027)
        - (0.242 * cos(o * 0.011) + 0.216 * cos(o * 0.027)) * d;
  float a = sin(z * 0.0045);
  float b = sin(o * 0.0045);
  float a2 = a * a;
  float a4 = a2 * a2;
  float a12 = a4 * a4 * a4;
  float b2 = b * b;
  float b4 = b2 * b2;
  float b12 = b4 * b4 * b4;
  wp.y += 6.0 * sin(z * 0.019) - 6.0 * sin(o * 0.019)
        + 22.0 * a * a12 - 22.0 * b * b12
        - (0.114 * cos(o * 0.019) + 1.287 * b12 * cos(o * 0.0045)) * d;
}
mvPosition = viewMatrix * wp;
gl_Position = projectionMatrix * mvPosition;
`;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface TrafficEntity {
  rig: VehicleRig;
  x: number;
  tx: number;
  y: number;
  z: number;
  v: number;
  cruise: number;
  vx: number;
  vy: number;
  spin: number;
  wr: number;
  width: number;
  length: number;
  isBike: boolean;
  isTankBase: boolean;
  isTankArmed: boolean;
  isCop?: boolean;
  role?: PoliceUnitRole;
  down: boolean;
  nearMissed: boolean;
  flownOver: boolean;
  cool: number;
  fuse: number;
  shots: number;
  deadTimer: number;
}

interface ParticleSlot {
  t: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  flat: boolean;
  zeroed: boolean;
}

interface SparkSlot {
  t: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  zeroed: boolean;
}

interface DebrisSlot {
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  rz: number;
  zeroed: boolean;
}

interface CoinSlot {
  on: boolean;
  x: number;
  y: number;
  z: number;
  zeroed: boolean;
}

interface BulletSlot {
  x: number;
  z: number;
  t: number;
}

interface RivalEntity {
  rig: VehicleRig;
  sim: RivalSimState;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onGameOver: (summary: RunSummary) => void;
  onPauseRequest?: () => void;
}

const P_MAX = 200;
const SPARK_MAX = 120;
const D_MAX = 64;
const C_MAX = 24;
const SKID_MAX = 160;

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _lerpColor = new THREE.Color();
const _sparkTarget = new THREE.Vector3();

export class HighwayEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private save: SaveData;
  private audio = new GameAudio();

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private textures: GameTextureSet;
  private aoMat: THREE.MeshBasicMaterial;
  private beamMat: THREE.MeshBasicMaterial;
  private scenery: SceneryBundle;
  private envRT: THREE.WebGLRenderTarget | null = null;

  private pInst: THREE.InstancedMesh;
  private pPool: ParticleSlot[];
  private pCursor = 0;
  private pColorDirty = false;

  private sparkInst: THREE.InstancedMesh;
  private sparkPool: SparkSlot[];
  private sparkCursor = 0;
  private sparkColorDirty = false;

  private dInst: THREE.InstancedMesh;
  private dPool: DebrisSlot[];
  private dCursor = 0;
  private dColorDirty = false;

  private cInst: THREE.InstancedMesh;
  private coins: CoinSlot[];
  private nextCoinZ = -60;
  private coinsDirty = false;

  private skidInst: THREE.InstancedMesh;
  private skidCursor = 0;

  private rings: { mesh: THREE.Mesh; t: number; scale: number }[];
  private ringCursor = 0;

  private itemGroup: THREE.Group;
  private itemPlane: THREE.Mesh;
  private itemHalo: THREE.Mesh;
  private shieldMesh: THREE.Mesh;
  private chainBall: THREE.Group;
  private chainLinks: THREE.Mesh[];

  private playerRig!: VehicleRig;
  private traffic: TrafficEntity[] = [];
  private trafficProbes: TrafficProbe[] = [];
  private cops: TrafficEntity[] = [];
  private rivals: RivalEntity[] = [];
  private allTargets: TrafficEntity[] = [];
  private bullets: BulletSlot[] = [];

  private mode: GameMode = 'rally';
  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'chase';
  private pixelRatio = 1;
  private baseFov = 60;

  private player = {
    x: 0,
    y: 0,
    z: 0,
    angle: 0,
    yawRate: 0,
    vx: 0,
    vy: 0,
    vz: -22,
    hp: 120,
    sh: 0,
    gun: 0,
    ball: 0,
    mag: 0,
    infNit: 0,
  };

  private ballState = { x: 0, z: 0, vx: 0, vz: 0 };
  private ramp = { active: false, x: 0, z: -999, next: 240 };
  private roadblock = { active: false, blockedLanes: [] as number[], z: -999, next: 99999, hit: false };

  private nitro = 1;
  private score = 0;
  private runCoins = 0;
  private distance = 0;
  private bustProgress = 0;
  private simTime = 0;
  private shakeTrauma = 0;
  private heatStart = 0;
  private wantedStars = 0;
  private maxWanted = 0;
  private takedowns = 0;
  private nearMisses = 0;
  private violationTracker: ViolationTracker = createViolationTracker();
  private stepNearMissDelta = 0;
  private stepCollisionDelta = 0;
  private stepTakedownDelta = 0;
  private stepRoadblockSmashDelta = 0;
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private smoothCamX = 0;
  private smoothSlopePitch = 0;
  private smoothCinemaPhase = 0;
  private combo = 1;
  private comboTime = -9;
  private night = false;
  private nextItemDist = 110;
  private itemKind = 0;
  private shotCooldown = 0;
  private slopeGrade = 0;
  private lastGear = 1;
  private lastBoost = false;
  private lastDrift = false;
  private lastBrake = false;
  private lastForwardSpeed = 22;
  private lastLateralSlide = 0;

  // 3D Garage turntable showcase & orbit camera (front 3/4 default framing + pinch zoom)
  private garagePlatform!: THREE.Group;
  private garageYaw = 2.48;
  private garagePitch = 0.22;
  private garageDist = 8.0;
  private garageDragging = false;
  private garageLastX = 0;
  private garageLastY = 0;
  private garagePointers = new Map<number, { x: number; y: number }>();
  private garageLastPinchDist = 0;
  private garageAutoSpin = true;

  private popupText = '';
  private popupColor = '#f5c542';
  private popupTick = 0;
  private popupTimeout: number | null = null;

  // Input state
  private keys = new Set<string>();
  private touchSteerMap = new Map<number, number>();
  private buttonSteer = 0;
  private holdDrift = false;
  private holdNitro = false;
  private holdBrake = false;
  private smoothSteer = 0;

  // Loop & adaptive perf
  private frameHandle = 0;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private fpsAccum = 0;
  private fpsCount = 0;
  private dprStepsUsed = 0;
  private disposed = false;

  constructor(container: HTMLElement, save: SaveData, callbacks: EngineCallbacks) {
    this.container = container;
    this.save = save;
    this.callbacks = callbacks;

    installWorldCurvatureShader();
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = save.graphics?.exposure ?? DEFAULT_GRAPHICS.exposure;
    // Cap DPR at 1.5 for buttery 60fps on mobile & HiDPI laptops
    this.pixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BIOMES[0].skyHex);
    this.scene.fog = new THREE.Fog(BIOMES[0].skyHex, BIOMES[0].fogNear, BIOMES[0].fogFar);

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.8, 280);

    // Studio RoomEnvironment reflection for metallic & glossy car paint
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // Warm sun key light (player-only crisp 512px shadow map) + cool sky/ground fill
    this.hemiLight = new THREE.HemisphereLight(0xdfefff, 0x55603a, 0.9);
    this.sunLight = new THREE.DirectionalLight(0xfff0d0, 0.95);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.near = 8;
      this.sunLight.shadow.camera.far = 78;
      this.sunLight.shadow.camera.left = -22;
      this.sunLight.shadow.camera.right = 22;
      this.sunLight.shadow.camera.top = 24;
      this.sunLight.shadow.camera.bottom = -20;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.025;
    }
    this.scene.add(this.hemiLight, this.sunLight, this.sunLight.target);

    const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createGameTextures(maxAniso);

    this.aoMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadowMap,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
    this.beamMat = createBeamMaterial(this.textures.headlightBeamMap);

    const enableBump = !this.isSoftwareGl && window.innerWidth >= 900;
    this.scenery = buildScenery(
      this.scene,
      {
        roadColorMap: this.textures.roadColorMap,
        roadBumpMap: this.textures.roadBumpMap,
        cityWindowMap: this.textures.cityWindowMap,
        cityWindowNightMap: this.textures.cityWindowNightMap,
        neonBillboardMap: this.textures.neonBillboardMap,
      },
      this.beamMat,
      enableBump,
    );

    // 3D Garage Turntable Studio Platform (hidden during highway racing)
    this.garagePlatform = new THREE.Group();
    const deckGeo = new THREE.CylinderGeometry(4.4, 4.75, 0.28, 48);
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.textures.garageFloorMap,
      roughness: 0.34,
      metalness: 0.55,
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = -0.14;
    deck.receiveShadow = false;
    this.garagePlatform.add(deck);

    const rimGeo = new THREE.TorusGeometry(4.42, 0.05, 8, 64);
    rimGeo.rotateX(Math.PI / 2);
    const rimMat = new THREE.MeshBasicMaterial({ color: 0x38d9ff });
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.y = 0.01;
    this.garagePlatform.add(rim);

    const ringOuterGeo = new THREE.RingGeometry(4.9, 14, 48);
    ringOuterGeo.rotateX(-Math.PI / 2);
    const ringOuterMat = new THREE.MeshStandardMaterial({
      color: 0x0d111a,
      roughness: 0.85,
      metalness: 0.2,
    });
    const floor = new THREE.Mesh(ringOuterGeo, ringOuterMat);
    floor.position.y = -0.27;
    floor.receiveShadow = false;
    this.garagePlatform.add(floor);
    this.garagePlatform.visible = false;
    this.scene.add(this.garagePlatform);

    // Instanced VFX Soft Billowing Smoke & Glow Puffs (zero blocky cubes, 6x faster than boxes!)
    this.pInst = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.textures.smokePuffMap,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
      }),
      P_MAX,
    );
    this.pInst.frustumCulled = false;
    this.pInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pInst.setColorAt(0, _color.setHex(0xffffff));
    this.scene.add(this.pInst);
    this.pPool = Array.from({ length: P_MAX }, () => ({
      t: 0,
      life: 1,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      scale: 1,
      flat: false,
      zeroed: false,
    }));

    // Instanced Metallic Crash Sparks (high-velocity directional glowing streaks)
    this.sparkInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.06, 0.06, 0.95),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      SPARK_MAX,
    );
    this.sparkInst.frustumCulled = false;
    this.sparkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkInst.setColorAt(0, _color.setHex(0xffd166));
    this.scene.add(this.sparkInst);
    this.sparkPool = Array.from({ length: SPARK_MAX }, () => ({
      t: 0,
      life: 0.4,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      zeroed: false,
    }));

    // Instanced Crash Debris
    this.dInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.55, 0.22, 0.45),
      new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.55 }),
      D_MAX,
    );
    this.dInst.frustumCulled = false;
    this.dInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dInst.setColorAt(0, _color.setHex(0xffffff));
    this.scene.add(this.dInst);
    this.dPool = Array.from({ length: D_MAX }, () => ({
      t: 0,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      rz: 0,
      zeroed: false,
    }));

    // Instanced Coins
    const coinGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.18, 10);
    coinGeo.rotateX(Math.PI / 2);
    this.cInst = new THREE.InstancedMesh(
      coinGeo,
      new THREE.MeshStandardMaterial({
        color: 0xffd23f,
        emissive: 0x553600,
        roughness: 0.25,
        metalness: 0.85,
      }),
      C_MAX,
    );
    this.cInst.frustumCulled = false;
    this.cInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.cInst);
    this.coins = Array.from({ length: C_MAX }, () => ({
      on: false,
      x: 0,
      y: 1.1,
      z: 0,
      zeroed: false,
    }));

    // Persistent Tire Skid Marks Pool (flat dark rubber strips hugging road)
    const skidGeo = new THREE.PlaneGeometry(0.32, 1.8);
    skidGeo.rotateX(-Math.PI / 2);
    this.skidInst = new THREE.InstancedMesh(
      skidGeo,
      new THREE.MeshBasicMaterial({
        color: 0x0b0c10,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      }),
      SKID_MAX,
    );
    this.skidInst.frustumCulled = false;
    this.skidInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.skidInst);

    // Shockwave Rings
    const ringGeo = new THREE.RingGeometry(0.75, 1, 20);
    ringGeo.rotateX(-Math.PI / 2);
    this.rings = Array.from({ length: 6 }, () => {
      const mesh = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffd27a,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }),
      );
      mesh.visible = false;
      this.scene.add(mesh);
      return { mesh, t: 0, scale: 1 };
    });

    // Arsenal Powerup Props
    this.itemGroup = new THREE.Group();
    this.itemPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3, 3),
      new THREE.MeshBasicMaterial({ transparent: true }),
    );
    this.itemPlane.rotation.x = -0.85;
    this.itemGroup.add(this.itemPlane);
    this.itemHalo = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 2.1, 20),
      new THREE.MeshBasicMaterial({
        color: 0xffd23f,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      }),
    );
    this.itemHalo.rotation.x = -Math.PI / 2;
    this.itemHalo.position.y = -1.4;
    this.itemGroup.add(this.itemHalo);
    this.itemGroup.visible = false;
    this.scene.add(this.itemGroup);

    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.9, 14, 10),
      new THREE.MeshBasicMaterial({
        color: 0x38d9ff,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
    );
    this.shieldMesh.visible = false;
    this.scene.add(this.shieldMesh);

    this.chainBall = new THREE.Group();
    this.chainBall.add(
      new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.1, 0),
        new THREE.MeshStandardMaterial({
          color: 0x33363d,
          roughness: 0.35,
          metalness: 0.85,
          flatShading: true,
        }),
      ),
    );
    this.chainBall.visible = false;
    this.scene.add(this.chainBall);

    const linkGeo = new THREE.BoxGeometry(0.3, 0.3, 0.5);
    const linkMat = new THREE.MeshStandardMaterial({
      color: 0x99a3b2,
      metalness: 0.8,
      roughness: 0.3,
    });
    this.chainLinks = [0, 1, 2, 3].map(() => {
      const m = new THREE.Mesh(linkGeo, linkMat);
      m.visible = false;
      this.scene.add(m);
      return m;
    });

    this.handleResize();
    this.bindEvents();
    this.resetWorld();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.scheduleNextFrame();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);
    canvas.addEventListener('pointermove', this.handleCanvasPointerMove);
    canvas.addEventListener('wheel', this.handleCanvasWheel, { passive: true });
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    this.renderer.setSize(w, h);
    this.camera.aspect = aspect;
    this.baseFov = clamp(2 * Math.atan(0.29 / aspect) * 57.3, 44, 68);
    this.camera.fov = this.phase === 'garage' ? 46 : this.baseFov;
    this.camera.updateProjectionMatrix();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.clearHeldInputs();
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.clearHeldInputs();
    }
  };

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    if (this.phase === 'garage') {
      this.garagePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.garageAutoSpin = false;
      if (this.garagePointers.size === 1) {
        this.garageDragging = true;
        this.garageLastX = e.clientX;
        this.garageLastY = e.clientY;
        this.garageLastPinchDist = 0;
      } else if (this.garagePointers.size === 2) {
        this.garageDragging = false;
        const pts = [...this.garagePointers.values()];
        this.garageLastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      }
      return;
    }
    if (this.phase !== 'playing' || this.save.steerMode !== 'halves') return;
    const dir = e.clientX < window.innerWidth / 2 ? -1 : 1;
    this.touchSteerMap.set(e.pointerId, dir);
  };

  private handleCanvasPointerMove = (e: PointerEvent): void => {
    if (this.phase === 'garage') {
      if (this.garagePointers.has(e.pointerId)) {
        this.garagePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (this.garagePointers.size === 2) {
        const pts = [...this.garagePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (this.garageLastPinchDist > 0) {
          this.garageDist = clamp(this.garageDist - (dist - this.garageLastPinchDist) * 0.025, 3.4, 14.5);
        }
        this.garageLastPinchDist = dist;
        return;
      }
      if (this.garageDragging && this.garagePointers.size === 1) {
        const dx = e.clientX - this.garageLastX;
        const dy = e.clientY - this.garageLastY;
        this.garageLastX = e.clientX;
        this.garageLastY = e.clientY;
        this.garageYaw -= dx * 0.009;
        this.garagePitch = clamp(this.garagePitch + dy * 0.006, 0.06, 0.92);
      }
      return;
    }
    if (!this.touchSteerMap.has(e.pointerId)) return;
    this.touchSteerMap.set(e.pointerId, e.clientX < window.innerWidth / 2 ? -1 : 1);
  };

  private handleCanvasWheel = (e: WheelEvent): void => {
    if (this.phase !== 'garage') return;
    this.garageDist = clamp(this.garageDist + Math.sign(e.deltaY) * 0.65, 3.4, 14.5);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    this.garagePointers.delete(e.pointerId);
    if (this.garagePointers.size < 2) this.garageLastPinchDist = 0;
    if (this.garagePointers.size === 0) this.garageDragging = false;
    this.touchSteerMap.delete(e.pointerId);
  };

  public clearHeldInputs(): void {
    this.keys.clear();
    this.touchSteerMap.clear();
    this.buttonSteer = 0;
    this.holdDrift = false;
    this.holdNitro = false;
    this.holdBrake = false;
  }

  public setTouchSteerButton(dir: number): void {
    this.buttonSteer = dir;
  }

  public setHoldDrift(active: boolean): void {
    this.holdDrift = active;
  }

  public setHoldNitro(active: boolean): void {
    this.holdNitro = active;
  }

  public setHoldBrake(active: boolean): void {
    this.holdBrake = active;
  }

  public adjustGarageZoom(delta: number): void {
    this.garageDist = clamp(this.garageDist + delta, 3.4, 14.5);
  }

  public setGarageCameraPreset(yaw: number, pitch: number, dist: number): void {
    this.garageAutoSpin = false;
    this.garageYaw = yaw;
    this.garagePitch = pitch;
    this.garageDist = clamp(dist, 3.4, 14.5);
  }

  public setSave(save: SaveData): void {
    this.save = save;
  }

  public applyGraphicsSettings(): void {
    this.renderer.toneMappingExposure = this.save.graphics?.exposure ?? DEFAULT_GRAPHICS.exposure;
    if (this.phase === 'garage') {
      this.renderFrame(0);
    }
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'low', 'hood', 'cockpit', 'cinema'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    this.emitHud();
    return next;
  }

  public enterGarage(): void {
    this.phase = 'garage';
    this.audio.setPlaying(false);
    this.clearHeldInputs();
    this.garageAutoSpin = true;
    this.garageYaw = 2.48;
    this.garagePitch = 0.22;
    this.garageDist = this.camera.aspect < 0.85 ? 11.4 : 8.8;
    this.camera.far = 60;
    this.camera.fov = 46;
    this.camera.updateProjectionMatrix();
    this.resetWorld();
    this.applyGarageVisibility(true);
    this.renderFrame(0);
  }

  public exitGarage(): void {
    this.phase = 'title';
    this.applyGarageVisibility(false);
    this.camera.far = 280;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.resetWorld();
  }

  private applyGarageVisibility(inGarage: boolean): void {
    this.garagePlatform.visible = inGarage;
    this.scenery.world.visible = !inGarage;
    for (let i = 0; i < this.scenery.props.length; i++) {
      this.scenery.props[i].group.visible = !inGarage && !this.scenery.props[i].zones;
      this.scenery.props[i].lastZone = -1;
    }
    this.scenery.weatherParticles.rainGroup.visible = false;
    this.scenery.weatherParticles.snowGroup.visible = false;
    for (let i = 0; i < this.scenery.weatherParticles.weeds.length; i++) {
      this.scenery.weatherParticles.weeds[i].visible = false;
    }
    this.scenery.heliGroup.visible = false;
    this.scenery.rampMesh.visible = false;
    this.scenery.roadblockMesh.visible = false;
    this.scenery.finishGate.visible = !inGarage && this.mode === 'rally';
    for (let i = 0; i < this.traffic.length; i++) {
      this.traffic[i].rig.group.visible = !inGarage;
    }
    this.cInst.visible = !inGarage;
    this.skidInst.visible = !inGarage;
    this.pInst.visible = !inGarage;
    this.sparkInst.visible = !inGarage;
    this.dInst.visible = !inGarage;
  }

  public refreshVehiclePreview(): void {
    if (this.phase === 'title') {
      this.resetWorld();
    } else if (this.phase === 'garage') {
      this.rebuildPlayerRigOnly();
    }
  }

  private rebuildPlayerRigOnly(): void {
    this.disposeGroup(this.playerRig?.group);
    const spec = getEffectiveVehicleSpec(this.save, this.save.selectedVehicle);
    this.playerRig = spec.isBike
      ? createSuperbike(spec.color, true, this.aoMat, this.beamMat)
      : createDetailedPlayerCar(spec, this.aoMat, this.beamMat, this.textures, !this.isSoftwareGl);
    if (spec.scale) this.playerRig.group.scale.set(...spec.scale);
    this.playerRig.group.position.set(0, 0, 0);
    this.playerRig.group.rotation.set(0, 0, 0);
    if (this.playerRig.beam) this.playerRig.beam.visible = this.phase !== 'garage' && this.night;
    if (this.playerRig.tailGlow) this.playerRig.tailGlow.visible = this.phase !== 'garage' && this.night;
    this.scene.add(this.playerRig.group);
  }

  public startRun(startFromDistance = 0, deferAudio = false): void {
    if (!deferAudio) {
      this.audio.init();
    } else {
      const unlock = () => {
        this.audio.init();
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock, { once: true });
      window.addEventListener('keydown', unlock, { once: true });
    }
    this.clearHeldInputs();
    this.camera.far = 280;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.applyGarageVisibility(false);
    this.resetWorld(startFromDistance);
    if (startFromDistance > 0) {
      this.distance = startFromDistance;
      this.player.z = -startFromDistance;
      for (let i = 0; i < this.traffic.length; i++) {
        this.traffic[i].z -= startFromDistance;
      }
      this.nextItemDist = startFromDistance + 100;
      this.nextCoinZ = this.player.z - 60;
    }
    this.phase = 'playing';
    this.audio.setPlaying(true);
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.phase = paused ? 'paused' : 'playing';
    this.audio.setPlaying(!paused);
    if (paused) this.clearHeldInputs();
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.audio.setPlaying(false);
    this.clearHeldInputs();
    this.resetWorld();
  }

  private addParticles(
    x: number,
    y: number,
    z: number,
    hex: number,
    scale: number,
    life: number,
    vx = 0,
    vy = 0,
    vz = 0,
  ): void {
    this.pCursor = (this.pCursor + 1) % P_MAX;
    const slot = this.pPool[this.pCursor];
    slot.t = slot.life = life;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.scale = scale;
    slot.flat = y < 0.08;
    slot.zeroed = false;
    this.pInst.setColorAt(this.pCursor, _color.setHex(hex));
    // Flush GPU color buffer once per frame instead of per particle
    this.pColorDirty = true;
  }

  private addSkidMark(x: number, z: number, angle: number): void {
    this.skidCursor = (this.skidCursor + 1) % SKID_MAX;
    _dummy.position.set(x, 0.015, z);
    _dummy.rotation.set(0, -angle, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    this.skidInst.setMatrixAt(this.skidCursor, _dummy.matrix);
    this.skidInst.instanceMatrix.needsUpdate = true;
  }

  private triggerPoliceSlowMo(): void {
    this.slowMoTimer = 0.65;
    this.camera.fov = Math.max(40, this.camera.fov - 5);
    this.camera.updateProjectionMatrix();
    this.audio.playSfx(75, 22, 0.35, 0.85, 'sawtooth', 80);
  }

  private triggerCrashSparks(
    x: number,
    y: number,
    z: number,
    baseVx: number,
    baseVz: number,
    count = 14,
  ): void {
    const palette = [0xfff6b3, 0xffb703, 0xff7a00, 0xffe066];
    for (let i = 0; i < count; i++) {
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_MAX;
      const s = this.sparkPool[this.sparkCursor];
      const life = randomRange(0.24, 0.56);
      s.t = s.life = life;
      s.x = x + randomRange(-0.55, 0.55);
      s.y = Math.max(0.18, y + randomRange(-0.25, 0.45));
      s.z = z + randomRange(-0.75, 0.75);
      s.vx = baseVx * 0.45 + randomRange(-16, 16);
      s.vy = randomRange(4, 15);
      s.vz = baseVz * 0.5 + randomRange(-18, 10);
      s.zeroed = false;
      this.sparkInst.setColorAt(this.sparkCursor, _color.setHex(palette[i % palette.length]));
      this.sparkColorDirty = true;
    }
  }

  private triggerBoom(x: number, z: number, count: number, col = 0xff5a00, isBig = false): void {
    // Primary + secondary shockwave ring for punchy physical explosions
    const ringPasses = isBig ? 2 : 1;
    for (let rp = 0; rp < ringPasses; rp++) {
      this.ringCursor = (this.ringCursor + 1) % this.rings.length;
      const ring = this.rings[this.ringCursor];
      ring.t = 1;
      ring.scale = Math.min(34, (count * 0.48 + 5) * (rp === 1 ? 1.55 : 1));
      ring.mesh.position.set(x, 0.28 + rp * 0.14, z);
      (ring.mesh.material as THREE.MeshBasicMaterial).color.setHex(rp === 1 ? 0xffffff : 0xffd27a);
      ring.mesh.visible = true;
    }

    // White-hot core flash burst + bright metallic spark shower
    this.addParticles(x, 1.3, z, 0xffffff, isBig ? 4.2 : 2.8, 0.11);
    this.triggerCrashSparks(x, 0.9, z, 0, -14, Math.min(26, Math.max(10, Math.round(count * 0.85))));

    const debrisCount = Math.min(D_MAX, Math.ceil(count * (isBig ? 0.9 : 0.65)));
    for (let i = 0; i < debrisCount; i++) {
      this.dCursor = (this.dCursor + 1) % D_MAX;
      const d = this.dPool[this.dCursor];
      d.t = 2.4;
      d.x = x + randomRange(-0.8, 0.8);
      d.y = randomRange(0.7, 1.6);
      d.z = z + randomRange(-0.8, 0.8);
      d.vx = randomRange(-18, 18);
      d.vy = randomRange(8, 22);
      d.vz = randomRange(-28, 8);
      d.rx = randomRange(-11, 11);
      d.rz = randomRange(-11, 11);
      d.zeroed = false;
      this.dInst.setColorAt(
        this.dCursor,
        _color.setHex([0x1f242d, 0x94a3b8, col, 0xfacc15][i % 4]),
      );
      this.dColorDirty = true;
    }

    const cappedCount = Math.min(isBig ? 40 : 30, count + (isBig ? 12 : 4));
    for (let i = 0; i < cappedCount; i++) {
      const isSmoke = i % 4 === 2;
      const isSpark = i % 4 === 3;
      this.addParticles(
        x + randomRange(-2.2, 2.2),
        randomRange(0.4, 3.0),
        z + randomRange(-2.2, 2.2),
        [col, 0xffb703, 0x22262e, 0xfff5c0][i % 4],
        isSmoke ? randomRange(1.0, 1.9) : isSpark ? randomRange(0.22, 0.42) : randomRange(0.6, 1.35),
        isSmoke ? randomRange(1.0, 1.75) : isSpark ? randomRange(0.25, 0.55) : randomRange(0.3, 0.68),
        isSpark ? randomRange(-15, 15) : randomRange(-5, 5),
        isSpark ? randomRange(6, 16) : isSmoke ? randomRange(3, 8) : randomRange(2, 10),
        isSpark ? randomRange(-15, 15) : randomRange(-5, 5),
      );
    }

    this.shakeTrauma = Math.min(1.6, this.shakeTrauma + (isBig ? 1.2 : 0.85));
    this.audio.playSfx(110, 26, 0.22, 0.55, 'sawtooth', 90);
    this.audio.playSfx(240, 38, 0.08, 0.2, 'triangle', 90);
  }

  private showPopup(text: string, color = '#f5c542'): void {
    this.popupText = text;
    this.popupColor = color;
    this.popupTick += 1;
    if (this.popupTimeout !== null) window.clearTimeout(this.popupTimeout);
    this.popupTimeout = window.setTimeout(() => {
      this.popupText = '';
    }, 1100);
  }

  private awardPoints(basePoints: number, label: string | null, coinsAdd = 0): void {
    const res = calculateComboAward(basePoints, this.combo, this.comboTime, this.simTime, 5);
    this.combo = res.nextCombo;
    this.comboTime = res.nextComboTime;
    this.score += res.pointsAwarded;
    if (coinsAdd > 0) {
      const earned = this.mode === 'street' ? Math.round(coinsAdd * 1.5) : coinsAdd;
      this.runCoins += earned;
      this.save.coins += earned;
    }
    if (label) {
      this.showPopup(`${label} +${res.pointsAwarded}${this.combo > 1 ? ` (×${this.combo})` : ''}`);
    }
  }

  private pickLane(): number {
    return LANE_POSITIONS[Math.floor(Math.random() * LANE_POSITIONS.length)];
  }

  private isLaneFree(x: number, z: number, gap: number, self?: TrafficEntity): boolean {
    const traffic = this.traffic;
    for (let i = 0; i < traffic.length; i++) {
      const o = traffic[i];
      if (o !== self && Math.abs(o.x - x) < 2.5 && Math.abs(o.z - z) < gap) {
        return false;
      }
    }
    return true;
  }

  private countTrafficNearZ(z: number, range: number, self: TrafficEntity): number {
    let n = 0;
    const traffic = this.traffic;
    for (let i = 0; i < traffic.length; i++) {
      const o = traffic[i];
      if (o !== self && Math.abs(o.z - z) < range) n++;
    }
    return n;
  }

  private spawnTraffic(t: TrafficEntity, z0: number): void {
    let x = 0;
    let z = z0;
    let ok = false;
    const maxCluster = this.distance > 2500 ? 3 : 2;
    for (let i = 0; i < 14 && !ok; i++) {
      x = this.pickLane();
      z = z0 - randomRange(0, 95);
      ok = this.isLaneFree(x, z, 24, t) && this.countTrafficNearZ(z, 15, t) < maxCluster;
    }
    if (!ok) z = z0 - 105 - randomRange(0, 80);

    t.x = t.tx = x;
    t.z = z;
    t.cruise = t.v = t.isBike ? randomRange(26, 34) : randomRange(17, 29);
    t.nearMissed = false;
    t.flownOver = false;
    t.vx = 0;
    t.vy = 0;
    t.y = 0;
    t.down = false;
    t.isTankArmed = t.isTankBase;
    t.fuse = 0.7;
    t.cool = 0;
    t.shots = 0;
    t.rig.group.rotation.set(0, 0, 0);
    if (t.rig.sigL) t.rig.sigL.visible = false;
    if (t.rig.sigR) t.rig.sigR.visible = false;
    if (t.rig.brake) t.rig.brake.visible = false;
  }

  private addTraffic(z: number): void {
    const idx = this.traffic.length;
    const isBike = idx % 5 === 3;
    const isLarge = idx % 7 === 2 || idx % 7 === 5 || idx % 11 === 9;
    const isTank = !isBike && idx % 11 === 9;
    const col = [0x3565c9, 0xdddddd, 0x222228, 0xe07a22, 0x8a4fc0][idx % 5];

    const rig = isBike
      ? createSuperbike(col, false, this.aoMat, this.beamMat)
      : isTank
        ? createTanker()
        : isLarge
          ? createHeavyVehicle(col, idx % 7 === 5)
          : createCivilianVehicle(idx % 6, col, this.night, this.aoMat, this.beamMat);

    this.scene.add(rig.group);
    const entity: TrafficEntity = {
      rig,
      x: 0,
      tx: 0,
      y: 0,
      z,
      v: 20,
      cruise: 20,
      vx: 0,
      vy: 0,
      spin: 0,
      wr: 0,
      width: isBike ? 1.3 : isLarge ? 2.1 : 1.9,
      length: isLarge && !isBike ? 5.6 : 3.8,
      isBike,
      isTankBase: isTank,
      isTankArmed: isTank,
      down: false,
      nearMissed: false,
      flownOver: false,
      cool: 0,
      fuse: 0.7,
      shots: 0,
      deadTimer: 0,
    };
    this.traffic.push(entity);
    this.spawnTraffic(entity, z);
  }

  private disposeGroup(group?: THREE.Object3D): void {
    if (!group) return;
    const disposedMats = new Set<THREE.Material>();
    const disposedGeos = new Set<THREE.BufferGeometry>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry?.userData?.own && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        if (obj.userData?.ownMat && obj.material instanceof THREE.Material && !disposedMats.has(obj.material)) {
          disposedMats.add(obj.material);
          obj.material.dispose();
        }
      }
    });
    this.scene.remove(group);
  }

  private resetWorld(startDistanceForReset = 0): void {
    this.disposeGroup(this.playerRig?.group);
    for (let i = 0; i < this.traffic.length; i++) this.disposeGroup(this.traffic[i].rig.group);
    for (let i = 0; i < this.cops.length; i++) this.disposeGroup(this.cops[i].rig.group);
    for (let i = 0; i < this.rivals.length; i++) this.disposeGroup(this.rivals[i].rig.group);
    this.traffic = [];
    this.cops = [];
    this.rivals = [];
    this.allTargets.length = 0;

    const spec = getEffectiveVehicleSpec(this.save, this.save.selectedVehicle);
    this.playerRig = spec.isBike
      ? createSuperbike(spec.color, true, this.aoMat, this.beamMat)
      : createDetailedPlayerCar(spec, this.aoMat, this.beamMat, this.textures, !this.isSoftwareGl);
    if (spec.scale) this.playerRig.group.scale.set(...spec.scale);
    this.scene.add(this.playerRig.group);

    this.player = {
      x: 0,
      y: 0,
      z: 0,
      angle: 0,
      yawRate: 0,
      vx: 0,
      vy: 0,
      vz: -22,
      hp: spec.hp,
      sh: 0,
      gun: 0,
      ball: 0,
      mag: 0,
      infNit: 0,
    };
    this.smoothCamX = 0;
    this.smoothSlopePitch = 0;
    this.smoothCinemaPhase = 0;
    this.lastForwardSpeed = 22;
    this.lastLateralSlide = 0;

    for (let i = 0; i < 11; i++) {
      this.addTraffic(-34 - i * 16);
    }

    // Spawn 3 competitive AI Rival Racers in Night Street Race mode!
    if (this.mode === 'street') {
      const rivalSpecs = [
        { bodyHex: 0x1e1b4b, accentHex: 0xc084fc, x: -4, z: -18, baseSpeed: 49, aggression: 1.12 },
        { bodyHex: 0x0f172a, accentHex: 0x22d3ee, x: 4, z: -12, baseSpeed: 46.5, aggression: 0.96 },
        { bodyHex: 0x2a1215, accentHex: 0xf59e0b, x: -8, z: -24, baseSpeed: 44.5, aggression: 0.86 },
      ];
      for (const rs of rivalSpecs) {
        const rig = createRivalRacer(rs.bodyHex, rs.accentHex, this.aoMat, this.beamMat);
        rig.group.position.set(rs.x, 0, rs.z);
        this.scene.add(rig.group);
        this.rivals.push({
          rig,
          sim: {
            x: rs.x,
            z: rs.z,
            v: 28,
            vx: 0,
            angle: 0,
            baseSpeed: rs.baseSpeed,
            aggression: rs.aggression,
            boostTimer: 0,
            targetX: rs.x,
            cool: 0,
            loseControlTimer: 0,
            spinVel: 0,
            isBraking: false,
            signalDir: 0,
          },
        });
      }
    }

    this.hitstopTimer = 0;
    this.slowMoTimer = 0;
    this.combo = 1;
    this.comboTime = -9;

    // Reset instanced pools cleanly
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    for (let i = 0; i < P_MAX; i++) {
      this.pPool[i].t = 0;
      this.pPool[i].zeroed = true;
      this.pInst.setMatrixAt(i, _dummy.matrix);
    }
    this.pInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < SPARK_MAX; i++) {
      this.sparkPool[i].t = 0;
      this.sparkPool[i].zeroed = true;
      this.sparkInst.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < D_MAX; i++) {
      this.dPool[i].t = 0;
      this.dPool[i].zeroed = true;
      this.dInst.setMatrixAt(i, _dummy.matrix);
    }
    this.dInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < C_MAX; i++) {
      this.coins[i].on = false;
      this.coins[i].zeroed = true;
      this.cInst.setMatrixAt(i, _dummy.matrix);
    }
    this.cInst.instanceMatrix.needsUpdate = true;
    this.coinsDirty = false;

    for (let i = 0; i < SKID_MAX; i++) {
      this.skidInst.setMatrixAt(i, _dummy.matrix);
    }
    this.skidInst.instanceMatrix.needsUpdate = true;
    this.skidCursor = 0;

    for (let i = 0; i < this.rings.length; i++) {
      this.rings[i].t = 0;
      this.rings[i].mesh.visible = false;
    }

    this.nextCoinZ = -55;
    this.ramp = { active: false, x: 0, z: -999, next: 220 };
    this.scenery.rampMesh.visible = false;
    this.roadblock = { active: false, blockedLanes: [], z: -999, next: 99999, hit: false };
    this.scenery.roadblockMesh.visible = false;
    for (let u = 0; u < this.scenery.roadblockUnits.length; u++) {
      this.scenery.roadblockUnits[u].group.visible = false;
    }
    this.bullets.length = 0;
    this.nextItemDist = 110;
    this.itemGroup.visible = false;
    this.shieldMesh.visible = false;
    this.chainBall.visible = false;
    for (let i = 0; i < this.chainLinks.length; i++) this.chainLinks[i].visible = false;

    this.score = 0;
    this.runCoins = 0;
    this.distance = 0;
    this.bustProgress = 0;
    this.simTime = 0;
    this.heatStart = 0;
    this.wantedStars = 0;
    this.maxWanted = 0;
    this.takedowns = 0;
    this.nearMisses = 0;
    this.violationTracker = createViolationTracker();
    this.stepNearMissDelta = 0;
    this.stepCollisionDelta = 0;
    this.stepTakedownDelta = 0;
    this.stepRoadblockSmashDelta = 0;
    this.nitro = spec.nitroCap;
    this.popupText = '';

    this.applyBiomeInstant(startDistanceForReset);
    this.emitHud();
  }

  private applyBiomeInstant(distMeters: number): void {
    const biome = getBiomeForDistance(distMeters, this.mode);
    (this.scene.background as THREE.Color).setHex(biome.skyHex);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setHex(biome.skyHex);
    fog.near = biome.fogNear;
    fog.far = biome.fogFar;
    this.scenery.groundMat.color.setHex(biome.groundHex);
    this.hemiLight.intensity = biome.hemiIntensity;
    this.sunLight.intensity = biome.sunIntensity;
    this.sunLight.color.setHex(biome.sunHex);
    this.scenery.roadMat.roughness =
      this.mode === 'street' ? 0.22 : biome.weather === 'storm' ? 0.28 : biome.weather === 'snow' ? 0.42 : 0.78;
    this.applyNightLights(biome.isNight);
  }

  private applyNightLights(night: boolean): void {
    this.night = night;
    this.scenery.setNightMode(night);
    // Keep wet night highway rich & dark so neon gantries, headlights & taillights POP!
    this.scene.environmentIntensity = night ? 0.28 : 0.95;
    this.scenery.roadMat.color.setHex(night ? 0x3b4459 : 0xffffff);
    this.scenery.roadMat.envMapIntensity = night ? 0.14 : 0.65;
    for (let i = 0; i < this.traffic.length; i++) {
      const b = this.traffic[i].rig.beam;
      if (b) b.visible = night;
    }
    for (let i = 0; i < this.cops.length; i++) {
      const b = this.cops[i].rig.beam;
      if (b) b.visible = night;
    }
    for (let i = 0; i < this.rivals.length; i++) {
      const b = this.rivals[i].rig.beam;
      if (b) b.visible = night;
    }
    if (this.playerRig?.beam) {
      this.playerRig.beam.visible = night && this.phase !== 'garage';
    }
    if (this.playerRig?.tailGlow) {
      this.playerRig.tailGlow.visible = night && this.phase !== 'garage';
    }
  }

  private rebuildTargetsList(): void {
    this.allTargets.length = 0;
    for (let i = 0; i < this.traffic.length; i++) this.allTargets.push(this.traffic[i]);
    for (let i = 0; i < this.cops.length; i++) this.allTargets.push(this.cops[i]);
  }

  private flingVehicle(o: TrafficEntity, vx: number, vy: number, spin: number): void {
    o.down = true;
    o.vx = vx;
    o.vy = vy;
    o.spin = spin * 0.6;
    o.wr = vy > 6 ? -Math.sign(vx || 1) * randomRange(5, 10) : 0;
    o.deadTimer = 0;
  }

  private placeVehicle(o: TrafficEntity): void {
    const a = o.isBike ? 0 : o.rig.group.rotation.z;
    o.rig.group.position.set(
      o.x + 0.9 * Math.sin(a),
      o.y + 0.9 * (1 - Math.cos(a)) + Math.abs(Math.sin(a)) * 0.2,
      o.z,
    );
  }

  private blastRadius(x: number, z: number, radius: number): void {
    this.rebuildTargetsList();
    for (let i = 0; i < this.allTargets.length; i++) {
      const o = this.allTargets[i];
      if (!o.down && Math.hypot(o.x - x, o.z - z) < radius) {
        this.flingVehicle(
          o,
          (o.x - x) * 2 + randomRange(-3, 3),
          randomRange(9, 16),
          randomRange(-6, 6),
        );
        this.awardPoints(100, null, 5);
        this.takedowns += 1;
      }
    }
  }

  private stepFlungBody(o: TrafficEntity, dt: number): void {
    const r = o.rig.group.rotation;
    r.order = 'YXZ';
    o.vy -= 28 * dt;
    o.y += o.vy * dt;
    if (o.y <= 0) {
      o.y = 0;
      if (o.vy < -6) {
        o.vy *= -0.3;
        o.wr *= 0.8;
      } else {
        o.vy = 0;
      }
    }
    const grounded = o.y < 0.05;
    o.x += o.vx * dt;
    if (Math.abs(o.x) > 10.4) {
      o.x = Math.sign(o.x) * 10.4;
      o.vx *= -0.5;
      o.wr *= 0.6;
    }
    o.z -= o.v * dt;
    o.v *= Math.exp(-(grounded ? 1.6 : 0.2) * dt);
    o.vx *= Math.exp(-(grounded ? 2.2 : 0.1) * dt);
    o.spin *= Math.exp(-(grounded ? 2 : 0.2) * dt);
    r.y += o.spin * dt;
    r.z += o.wr * dt;
    r.x *= Math.exp(-4 * dt);

    if (grounded) {
      const flat = o.isBike ? 1.5 : Math.round(r.z / Math.PI) * Math.PI;
      o.wr += (flat - r.z) * 22 * dt;
      o.wr *= Math.exp(-3.5 * dt);
      if (o.v > 6 && Math.random() < dt * 16) {
        this.triggerCrashSparks(
          o.x + randomRange(-0.9, 0.9),
          0.16,
          o.z + randomRange(-1.4, 1.4),
          o.vx * 0.5,
          -o.v * 0.5,
          3,
        );
      }
    }

    if (o.v > 9 || Math.abs(o.vx) > 7) {
      for (let i = 0; i < this.traffic.length; i++) {
        const n = this.traffic[i];
        if (n !== o && !n.down && Math.abs(n.x - o.x) < 1.9 && Math.abs(n.z - o.z) < 3.6) {
          this.flingVehicle(n, o.vx * 0.7 + randomRange(-3, 3), 7, randomRange(-5, 5));
          this.triggerCrashSparks((n.x + o.x) * 0.5, 0.8, (n.z + o.z) * 0.5, o.vx, -o.v * 0.4, 12);
          o.v *= 0.7;
          break;
        }
      }
    }

    if (o.isTankArmed && (o.fuse -= dt) < 0) {
      o.isTankArmed = false;
      this.triggerBoom(o.x, o.z, 26);
      this.blastRadius(o.x, o.z, 18);
      this.showPopup('تانکر منفجر شد! 💥', '#ff7a00');
    }
  }

  private registerTakedown(pts: number, label: string): void {
    this.hitstopTimer = 0.06;
    this.takedowns += 1;
    this.stepTakedownDelta += 1;
    this.awardPoints(pts, label, 25);
    this.audio.playSfx(440, 880, 0.1, 0.18, 'triangle', 90);
  }

  private resolveCollision(o: TrafficEntity): void {
    if (o.down) return;
    const dx = this.player.x - o.x;
    const dz = this.player.z - o.z;
    const w = o.width;
    const len = o.length;

    if (this.player.y > 2.0) {
      if (!o.flownOver && Math.abs(dx) < w + 1 && Math.abs(dz) < len) {
        o.flownOver = true;
        this.awardPoints(150, 'پرواز از روی خودرو! 🚀', 10);
        this.audio.playSfx(520, 1040, 0.09, 0.18, 'triangle', 120);
      }
      return;
    }

    if (Math.abs(dx) > w || Math.abs(dz) > len) return;

    if (o.isBike) {
      this.flingVehicle(o, -dx * 6, 6, 8);
      if (!(this.player.sh > this.simTime)) this.player.hp -= 6;
      this.shakeTrauma = 0.5;
      this.showPopup('موتور منحرف شد!');
      this.triggerCrashSparks(o.x, 0.65, o.z, -dx * 5, this.player.vz * 0.4, 12);
      this.triggerBoom(o.x, o.z, 8);
      this.stepCollisionDelta += 1;
      return;
    }

    if (this.player.sh > this.simTime) {
      this.flingVehicle(o, -dx * 8, 12, 7);
      this.triggerCrashSparks(o.x, 0.85, o.z, -dx * 6, this.player.vz * 0.5, 16);
      this.triggerBoom(o.x, o.z, 12);
      this.awardPoints(120, 'برخورد سپر 🛡️', 10);
      return;
    }

    if (o.isCop && dz > 1 && Math.abs(dx) > 0.6) {
      this.flingVehicle(o, -Math.sign(dx) * 14, 9, 10);
      this.triggerCrashSparks(o.x, 0.95, o.z, -Math.sign(dx) * 12, this.player.vz * 0.5, 22);
      this.triggerBoom(o.x, o.z, 26, 0xff5a00, true);
      this.triggerPoliceSlowMo();
      this.player.vx += Math.sign(dx) * 4;
      this.registerTakedown(500, 'انفجار ماشین پلیس! (صحنه آهسته)');
      return;
    }

    const impactSpeed = Math.hypot(this.player.vx - o.vx, this.player.vz + o.v);
    const side = Math.sign(dx) || 1;
    if (w - Math.abs(dx) < len - Math.abs(dz)) {
      const overlap = (w - Math.abs(dx)) / 2;
      o.x -= side * overlap;
      this.player.x += side * overlap;
      this.player.vx += side * 3.8;
      o.vx -= side * 3.8;
    } else {
      const s = Math.sign(dz) || 1;
      this.player.z = o.z + s * (len + 0.2);
      const mv = this.player.vz;
      this.player.vz = this.player.vz * 0.35 - o.v * 0.65;
      o.v = clamp(-mv * 0.6, 8, 40);
    }

    if (o.cool <= 0) {
      this.stepCollisionDelta += 1;
      this.player.hp -= clamp(impactSpeed * 0.55, 3, 28);
      this.shakeTrauma = 0.85;
      this.hitstopTimer = impactSpeed > 18 ? 0.04 : 0;
      o.cool = 0.6;
      if (navigator.vibrate) navigator.vibrate(45);
      this.audio.playSfx(150, 48, 0.18, 0.2, 'sawtooth', 90);

      if (impactSpeed > 24 && o.length <= 4 && !o.isCop) {
        this.flingVehicle(o, -dx * 5, 7, 5);
      }
      const hitX = (this.player.x + o.x) * 0.5;
      const hitZ = (this.player.z + o.z) * 0.5;
      this.triggerCrashSparks(
        hitX,
        0.85,
        hitZ,
        this.player.vx - o.vx,
        this.player.vz * 0.35,
        impactSpeed > 18 ? 22 : 14,
      );
      for (let i = 0; i < 4; i++) {
        this.addParticles(
          hitX + randomRange(-0.8, 0.8),
          0.95,
          hitZ + randomRange(-0.8, 0.8),
          0xffaa22,
          0.32,
          0.32,
          randomRange(-4, 4),
          randomRange(2, 6),
          randomRange(-4, 4),
        );
      }
    }
  }

  private stepArsenalAndPickups(dt: number, wantsNitro: boolean): void {
    const spec = getEffectiveVehicleSpec(this.save, this.save.selectedVehicle);
    this.rebuildTargetsList();

    // Coins spawning & magnet pickup (GPU matrices updated once per frame in syncCoinsVisuals)
    if (this.player.z - 120 < this.nextCoinZ) {
      this.nextCoinZ = this.player.z - randomRange(185, 245);
      const lx = this.pickLane();
      const startZ = this.player.z - 115;
      let placed = 0;
      for (let i = 0; i < C_MAX && placed < 5; i++) {
        const c = this.coins[i];
        if (!c.on) {
          c.on = true;
          c.zeroed = false;
          c.x = lx;
          c.y = 1.1;
          c.z = startZ - placed * 6.5;
          placed++;
        }
      }
      this.coinsDirty = true;
    }

    const magnetActive = this.player.mag > this.simTime;
    for (let i = 0; i < C_MAX; i++) {
      const c = this.coins[i];
      if (!c.on) continue;
      if (magnetActive) {
        const d = Math.hypot(this.player.x - c.x, this.player.z - c.z);
        if (d < 16) {
          c.x += (this.player.x - c.x) * dt * 11;
          c.z += (this.player.z - c.z) * dt * 11;
        }
      }
      if (
        Math.hypot(this.player.x - c.x, this.player.z - c.z) < 2.3 &&
        Math.abs(this.player.y - c.y) < 3.2
      ) {
        c.on = false;
        this.runCoins += 10;
        this.save.coins += 10;
        this.score += 25;
        this.audio.playSfx(960, 1440, 0.075, 0.1, 'triangle', 50);
        this.addParticles(c.x, c.y, c.z, 0xffd23f, 0.35, 0.25, 0, 4, 0);
      } else if (c.z > this.player.z + 14) {
        c.on = false;
      }
      this.coinsDirty = true;
    }

    // Ramps
    if (!this.ramp.active && this.distance > this.ramp.next) {
      this.ramp.active = true;
      this.ramp.x = this.pickLane();
      this.ramp.z = this.player.z - 125;
      this.scenery.rampMesh.position.set(this.ramp.x, 0, this.ramp.z);
      this.scenery.rampMesh.visible = true;
    }
    if (this.ramp.active) {
      if (
        this.player.y < 0.8 &&
        Math.abs(this.player.x - this.ramp.x) < 2.1 &&
        Math.abs(this.player.z - this.ramp.z) < 3.2
      ) {
        this.player.vy = clamp(-this.player.vz * 0.34, 13, 22);
        this.player.y = 0.85;
        this.awardPoints(100, 'پرش بزرگ! 🚀');
        this.audio.playSfx(220, 660, 0.14, 0.25, 'triangle', 120);
        this.addParticles(this.player.x, 0.4, this.player.z, 0xffd23f, 0.8, 0.3, 0, 5, 0);
        this.ramp.active = false;
        this.scenery.rampMesh.visible = false;
        this.ramp.next = this.distance + randomRange(210, 350);
      } else if (this.ramp.z > this.player.z + 16) {
        this.ramp.active = false;
        this.scenery.rampMesh.visible = false;
        this.ramp.next = this.distance + randomRange(180, 320);
      }
    }

    // Multi-Lane Police Roadblocks (3+ wanted stars: blocks 2-3 lanes, leaves open escape gaps!)
    if (this.wantedStars >= 3 && !this.roadblock.active && this.distance > this.roadblock.next) {
      this.roadblock.active = true;
      this.roadblock.hit = false;
      const blockCount = this.wantedStars >= 4 ? 3 : 2;
      const maxStart = LANE_POSITIONS.length - blockCount;
      const startIdx = Math.floor(Math.random() * (maxStart + 1));
      this.roadblock.blockedLanes = LANE_POSITIONS.slice(startIdx, startIdx + blockCount);
      this.roadblock.z = this.player.z - 145;
      this.scenery.roadblockMesh.position.set(0, 0, this.roadblock.z);
      this.scenery.roadblockMesh.visible = true;
      for (let u = 0; u < this.scenery.roadblockUnits.length; u++) {
        const unit = this.scenery.roadblockUnits[u];
        if (u < this.roadblock.blockedLanes.length) {
          unit.group.position.set(this.roadblock.blockedLanes[u], 0, 0);
          unit.group.visible = true;
        } else {
          unit.group.visible = false;
        }
      }
    } else if (this.wantedStars >= 3 && this.roadblock.next > this.distance + 500) {
      this.roadblock.next = this.distance + randomRange(220, 340);
    }
    if (this.roadblock.active) {
      const blink = Math.floor(this.simTime * 8) % 2 === 0;
      for (let u = 0; u < this.roadblock.blockedLanes.length; u++) {
        const unit = this.scenery.roadblockUnits[u];
        if (unit) {
          unit.redBeacon.visible = blink;
          unit.blueBeacon.visible = !blink;
        }
      }

      let hitLane = false;
      if (!this.roadblock.hit && this.player.y < 1.25 && Math.abs(this.player.z - this.roadblock.z) < 1.75) {
        for (let u = 0; u < this.roadblock.blockedLanes.length; u++) {
          if (Math.abs(this.player.x - this.roadblock.blockedLanes[u]) < 2.05) {
            hitLane = true;
            break;
          }
        }
      }

      if (hitLane) {
        this.roadblock.hit = true;
        this.roadblock.active = false;
        this.scenery.roadblockMesh.visible = false;
        this.roadblock.next = this.distance + randomRange(260, 420);
        this.stepRoadblockSmashDelta += 1;
        this.triggerCrashSparks(this.player.x, 0.8, this.roadblock.z, this.player.vx, this.player.vz * 0.45, 24);
        this.triggerBoom(this.player.x, this.roadblock.z, 18, 0xff3b30);
        if (this.player.sh > this.simTime || wantsNitro) {
          this.awardPoints(300, 'شکستن ایست بازرسی! 💥', 25);
        } else {
          this.player.hp -= 18;
          this.player.vz *= 0.55;
          this.shakeTrauma = 1;
          this.showPopup('برخورد با ایست بازرسی پلیس!', '#ff5252');
        }
      } else if (this.roadblock.z > this.player.z + 18) {
        this.roadblock.active = false;
        this.scenery.roadblockMesh.visible = false;
        this.roadblock.next = this.distance + randomRange(250, 400);
      }
    }

    // Powerups
    if (!this.itemGroup.visible && this.distance > this.nextItemDist) {
      this.itemKind = Math.floor(Math.random() * 7);
      const planeMat = this.itemPlane.material as THREE.MeshBasicMaterial;
      planeMat.map = this.textures.powerupMaps[this.itemKind];
      planeMat.needsUpdate = true;
      this.itemGroup.position.set(this.pickLane(), 1.8, this.player.z - 95);
      this.itemGroup.visible = true;
    }

    if (this.itemGroup.visible) {
      this.itemHalo.rotation.z = this.simTime * 3;
      this.itemPlane.position.y = Math.sin(this.simTime * 4) * 0.25;
      const near =
        Math.abs(this.itemGroup.position.x - this.player.x) < 2.5 &&
        Math.abs(this.itemGroup.position.z - this.player.z) < 3.2;

      if (near) {
        this.audio.playSfx(520, 1040, 0.1, 0.16, 'triangle', 100);
        if (this.itemKind === 0) {
          this.player.hp = Math.min(spec.hp, this.player.hp + 45);
          this.showPopup('❤️ تعمیر کامل بدنه', '#34c759');
        } else if (this.itemKind === 1) {
          this.player.sh = this.simTime + 10;
          this.showPopup('🛡️ سپر محافظ فعال شد!', '#38d9ff');
        } else if (this.itemKind === 2) {
          this.player.gun = this.simTime + 10;
          this.showPopup('🔫 مسلسل خودکار آماده است!', '#ffd23f');
        } else if (this.itemKind === 3) {
          this.triggerBoom(this.player.x, this.player.z, 28);
          for (let i = 0; i < this.allTargets.length; i++) {
            const o = this.allTargets[i];
            if (Math.hypot(o.x - this.player.x, o.z - this.player.z) < 42) {
              this.flingVehicle(
                o,
                (o.x - this.player.x) * 3 + randomRange(-4, 4),
                randomRange(10, 20),
                randomRange(-9, 9),
              );
              this.awardPoints(100, null, 5);
            }
          }
          this.showPopup('💥 موج انفجار الکترومغناطیس!', '#ff7a00');
        } else if (this.itemKind === 4) {
          this.player.ball = this.simTime + 14;
          this.ballState = { x: this.player.x, z: this.player.z + 6, vx: 0, vz: this.player.vz };
          this.showPopup('⛓️ گوی زنجیری تخریب!');
        } else if (this.itemKind === 5) {
          this.player.mag = this.simTime + 14;
          this.showPopup('🧲 آهنربای جذب سکه!', '#ffd23f');
        } else {
          this.player.infNit = this.simTime + 8;
          this.nitro = spec.nitroCap;
          this.showPopup('⚡ نیترو بی‌نهایت!', '#38d9ff');
        }
      }

      if (near || this.itemGroup.position.z > this.player.z + 12) {
        this.itemGroup.visible = false;
        this.nextItemDist = this.distance + randomRange(115, 210);
      }
    }

    // Shield Visual
    const hasShield = this.player.sh > this.simTime;
    this.shieldMesh.visible = hasShield;
    if (hasShield) {
      this.shieldMesh.position.set(this.player.x, this.player.y + 1, this.player.z);
      this.shieldMesh.rotation.y += dt * 2;
    }

    // Twin Autocannon Bullets (in-place compaction, zero allocation)
    if (this.player.gun > this.simTime && (this.shotCooldown -= dt) < 0) {
      this.shotCooldown = 0.14;
      this.bullets.push({ x: this.player.x, z: this.player.z - 3, t: 0.85 });
      this.audio.playSfx(580, 110, 0.045, 0.065, 'triangle', 100);
    }
    let writeIdx = 0;
    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      b.t -= dt;
      b.z -= 135 * dt;
      this.addParticles(b.x, 1, b.z, 0xffee55, 0.32, 0.05);
      let hitTarget: TrafficEntity | null = null;
      for (let j = 0; j < this.allTargets.length; j++) {
        const o = this.allTargets[j];
        if (!o.down && Math.abs(o.x - b.x) < 1.5 && Math.abs(o.z - b.z) < 3.2) {
          hitTarget = o;
          break;
        }
      }
      if (hitTarget) {
        hitTarget.shots += 1;
        this.addParticles(hitTarget.x, 1.2, hitTarget.z + 2, 0xffaa22, 0.5, 0.2);
        if (hitTarget.shots >= (hitTarget.isCop ? 4 : 2)) {
          hitTarget.shots = 0;
          this.flingVehicle(hitTarget, randomRange(-7, 7), 10, randomRange(-8, 8));
          this.triggerBoom(hitTarget.x, hitTarget.z, hitTarget.isCop ? 24 : 16, 0xff5a00, Boolean(hitTarget.isCop));
          if (hitTarget.isCop) this.triggerPoliceSlowMo();
          this.registerTakedown(
            hitTarget.isCop ? 500 : 120,
            hitTarget.isCop ? 'شکار پلیس! (صحنه آهسته)' : 'انهدام خودرو',
          );
        }
        continue;
      }
      if (b.t > 0) {
        this.bullets[writeIdx++] = b;
      }
    }
    this.bullets.length = writeIdx;

    // Wrecking Chain Ball
    const ballActive = this.player.ball > this.simTime;
    this.chainBall.visible = ballActive;
    for (let i = 0; i < this.chainLinks.length; i++) this.chainLinks[i].visible = ballActive;
    if (ballActive) {
      const ax = this.player.x;
      const az = this.player.z + 2.2;
      this.ballState.vx *= Math.exp(-0.8 * dt);
      this.ballState.vz *= Math.exp(-0.8 * dt);
      const px = this.ballState.x;
      const pz = this.ballState.z;
      this.ballState.x += this.ballState.vx * dt;
      this.ballState.z += this.ballState.vz * dt;
      const dx = this.ballState.x - ax;
      const dz = this.ballState.z - az;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 5.5) {
        this.ballState.x = ax + (dx / d) * 5.5;
        this.ballState.z = az + (dz / d) * 5.5;
        this.ballState.vx = (this.ballState.x - px) / Math.max(0.001, dt);
        this.ballState.vz = (this.ballState.z - pz) / Math.max(0.001, dt);
      }
      this.chainBall.position.set(this.ballState.x, 1.1, this.ballState.z);
      this.chainBall.rotation.x -= dt * 9;
      for (let i = 0; i < this.chainLinks.length; i++) {
        this.chainLinks[i].position.set(
          ax + ((this.ballState.x - ax) * (i + 1)) / 5,
          0.9,
          az + ((this.ballState.z - az) * (i + 1)) / 5,
        );
      }
      for (let i = 0; i < this.allTargets.length; i++) {
        const o = this.allTargets[i];
        if (!o.down && Math.hypot(o.x - this.ballState.x, o.z - this.ballState.z) < 2.5) {
          this.flingVehicle(
            o,
            (o.x - this.ballState.x) * 7 + this.ballState.vx,
            9,
            randomRange(-9, 9),
          );
          this.triggerBoom(o.x, o.z, o.isCop ? 22 : 12, 0xff5a00, Boolean(o.isCop));
          if (o.isCop) this.triggerPoliceSlowMo();
          this.registerTakedown(o.isCop ? 500 : 120, o.isCop ? 'انفجار پلیس با گوی!' : 'ضربه گوی زنجیری!');
        }
      }
    }
  }

  private stepSimulation(dt: number): void {
    const spec = getEffectiveVehicleSpec(this.save, this.save.selectedVehicle);
    const biome = getBiomeForDistance(this.distance, this.mode);
    this.simTime += dt;
    this.stepNearMissDelta = 0;
    this.stepCollisionDelta = 0;
    this.stepTakedownDelta = 0;
    this.stepRoadblockSmashDelta = 0;

    let touchDir = 0;
    this.touchSteerMap.forEach((v) => {
      touchDir += v;
    });
    const combinedTouch = clamp(touchDir + this.buttonSteer, -1, 1);
    this.smoothSteer +=
      (combinedTouch - this.smoothSteer) * Math.min(1, dt * (combinedTouch ? 16 : 22));

    const kbSteer =
      (this.keys.has('ArrowRight') || this.keys.has('KeyD') ? 1 : 0) -
      (this.keys.has('ArrowLeft') || this.keys.has('KeyA') ? 1 : 0);
    const steerInput = clamp(this.smoothSteer + kbSteer, -1, 1);

    const drifting = this.holdDrift || this.keys.has('Space');
    const braking = this.holdBrake || this.keys.has('ArrowDown') || this.keys.has('KeyS');
    const wantsNitro =
      !braking &&
      (this.holdNitro ||
        this.keys.has('ArrowUp') ||
        this.keys.has('KeyW') ||
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight'));
    const infNitro = this.player.infNit > this.simTime;
    const boosting = wantsNitro && (this.nitro > 0 || infNitro);

    this.lastDrift = drifting;
    this.lastBoost = boosting;
    this.lastBrake = braking;

    const windGust = Math.sin(this.simTime * 0.85) * 0.7 + Math.sin(this.simTime * 2.1) * 0.3;

    const out = stepPlayerPhysics({
      x: this.player.x,
      y: this.player.y,
      z: this.player.z,
      angle: this.player.angle,
      yawRate: this.player.yawRate,
      vx: this.player.vx,
      vy: this.player.vy,
      vz: this.player.vz,
      nitro: this.nitro,
      steerInput,
      drifting,
      boosting,
      braking,
      infNitro,
      spec,
      biome,
      windGust,
      dt,
    });

    this.player.x = out.x;
    this.player.y = out.y;
    this.player.z = out.z;
    this.player.angle = out.angle;
    this.player.yawRate = out.yawRate;
    this.player.vx = out.vx;
    this.player.vy = out.vy;
    this.player.vz = out.vz;
    this.nitro = out.nitro;
    this.slopeGrade = out.slopeGrade;
    this.lastForwardSpeed = out.forwardSpeed;
    this.lastLateralSlide = out.lateralSlide;

    if (this.playerRig.brake) {
      this.playerRig.brake.visible = braking;
    }

    if (out.landedImpact > 0) {
      this.shakeTrauma = Math.max(this.shakeTrauma, 0.45);
      this.audio.playSfx(130, 42, 0.12, 0.15, 'triangle', 120);
      this.playerRig.heaveVel = -3.2;
      for (let i = 0; i < 6; i++) {
        this.addParticles(
          this.player.x + randomRange(-1.5, 1.5),
          0.25,
          this.player.z + randomRange(-1.5, 1.5),
          0xffe2a0,
          0.4,
          0.35,
          randomRange(-5, 5),
          randomRange(1, 4),
          randomRange(-4, 4),
        );
      }
    }

    if (out.hitGuardrail) {
      if (!(this.player.sh > this.simTime)) {
        this.player.hp -= out.guardrailDamage;
      }
      this.shakeTrauma = Math.max(this.shakeTrauma, 0.4);
      this.triggerCrashSparks(
        this.player.x,
        0.65,
        this.player.z,
        -Math.sign(this.player.x) * 8,
        this.player.vz * 0.4,
        10,
      );
      this.addParticles(
        this.player.x,
        0.7,
        this.player.z,
        0xffaa22,
        0.35,
        0.25,
        randomRange(-3, 3),
        randomRange(2, 5),
        0,
      );
    }

    this.distance += out.distDelta;
    const isSliding = this.player.y < 0.1 && Math.abs(out.lateralSlide) > 3.5;
    this.score +=
      out.distDelta * 0.22 + (drifting && isSliding ? Math.abs(out.lateralSlide) * dt * 4.5 : 0);
    if (this.simTime - this.comboTime > 5 && this.combo > 1) {
      this.combo = 1;
    }

    const fX = Math.sin(this.player.angle);
    const fZ = -Math.cos(this.player.angle);
    const rX = -fZ;
    const rZ = fX;

    const hardBrake = braking && this.player.y < 0.1 && -this.player.vz > 10;
    if (isSliding || hardBrake) {
      const smokeHex =
        biome.weather === 'snow' ? 0xe2e8f0 : biome.weather === 'storm' ? 0x9ecbff : 0xcccccc;
      const wheelOffsetsZ = hardBrake ? [-1.32, 1.32] : [1.32];
      for (const wz of wheelOffsetsZ) {
        for (const s of [-0.96, 0.96]) {
          this.addSkidMark(
            this.player.x - fX * wz + rX * s,
            this.player.z - fZ * wz + rZ * s,
            this.player.angle,
          );
        }
      }
      if (Math.random() < (hardBrake ? 0.55 : 0.38)) {
        for (const s of [-0.95, 0.95]) {
          this.addParticles(
            this.player.x - fX * 1.9 + rX * s,
            0.42,
            this.player.z - fZ * 1.9 + rZ * s,
            smokeHex,
            0.52,
            0.42,
            0,
            1.4,
            0,
          );
        }
      }
    }
    if (boosting) {
      const flameHex = infNitro ? 0xffd23f : FLAME_HEX[spec.tuning.flameColor];
      const pipeOff = Math.random() < 0.5 ? -0.48 : 0.48;
      this.addParticles(
        this.player.x - fX * 2.45 + rX * pipeOff,
        0.38 + this.player.y,
        this.player.z - fZ * 2.45 + rZ * pipeOff,
        flameHex,
        0.16,
        0.09,
        0,
        0.2,
        1.4,
      );
    }
    if (this.playerRig.flame) this.playerRig.flame.visible = boosting;

    // NPC Traffic AI
    const maxTraffic = Math.min(22, 11 + this.distance / (this.mode === 'endless' ? 280 : 340));
    if (this.traffic.length < maxTraffic) this.addTraffic(this.player.z - 145);

    const traffic = this.traffic;
    for (let i = 0; i < traffic.length; i++) {
      const t = traffic[i];
      if (t.down) {
        this.stepFlungBody(t, dt);
        if (t.z - this.player.z > 32 || t.z - this.player.z < -245) {
          this.spawnTraffic(t, this.player.z - 115);
        }
        continue;
      }
      t.cool = Math.max(0, t.cool - dt);
      if (Math.random() < dt * (0.045 + Math.min(0.09, this.distance / 55000))) {
        const nextLane = clamp(Math.round(t.x / 4) * 4 + (Math.random() < 0.5 ? -4 : 4), -8, 8);
        if (this.isLaneFree(nextLane, t.z, 16, t)) t.tx = nextLane;
      }
      const laneDiff = t.tx - t.x;
      if (t.rig.sigL && t.rig.sigR) {
        const blink = Math.floor(this.simTime * 7) % 2 === 0;
        t.rig.sigL.visible = laneDiff < -0.4 && blink;
        t.rig.sigR.visible = laneDiff > 0.4 && blink;
      }

      let ahead: TrafficEntity | null = null;
      for (let j = 0; j < traffic.length; j++) {
        const o = traffic[j];
        if (o !== t && !o.down && Math.abs(o.x - t.x) < 2.5 && t.z - o.z > 0 && t.z - o.z < 15) {
          ahead = o;
          break;
        }
      }
      if (t.rig.brake) t.rig.brake.visible = ahead !== null;
      const targetV = ahead ? Math.min(ahead.v, t.cruise) - 2.5 : t.cruise;
      t.v += (targetV - t.v) * Math.min(1, dt * 2.2);
      t.x += clamp(laneDiff, -3.2 * dt, 3.2 * dt) + t.vx * dt;
      t.vx *= Math.exp(-4 * dt);
      t.x = clamp(t.x, -10, 10);
      t.z -= t.v * dt;

      this.resolveCollision(t);

      const dz = t.z - this.player.z;
      const dx = Math.abs(t.x - this.player.x);
      if (!t.nearMissed && dz > 0) {
        t.nearMissed = true;
        if (dx < 3.7 && t.cool <= 0 && this.player.y < 1.5) {
          this.nitro = clamp(this.nitro + 0.16, 0, spec.nitroCap);
          this.nearMisses += 1;
          this.stepNearMissDelta += 1;
          this.awardPoints(55, 'سبقت مماس ⚡', 5);
          this.audio.playSfx(680, 940, 0.06, 0.1, 'triangle', 100);
        }
      }
      if (dz > 32 || dz < -245) this.spawnTraffic(t, this.player.z - 115);
    }

    // Multi-role Police Chase AI (speed-matched on curves & mountain slopes)
    if (this.cops.length < Math.min(4, this.wantedStars)) {
      const unitIndex = this.cops.length;
      const role = selectPoliceRoleForUnit(unitIndex, this.wantedStars);
      const lv = unitIndex + Math.max(1, this.wantedStars - 2);
      const rig = createPoliceCar(lv, this.night, this.aoMat, this.beamMat, role);
      this.scene.add(rig.group);
      const spawnOffsetZ = role === 'warden' ? -36 : 32;
      this.cops.push({
        rig,
        x: this.pickLane(),
        tx: 0,
        y: 0,
        z: this.player.z + spawnOffsetZ,
        v: Math.max(22, -this.player.vz),
        cruise: 38,
        vx: 0,
        vy: 0,
        spin: 0,
        wr: 0,
        width: role === 'enforcer' ? 2.05 : 1.9,
        length: 3.9,
        isBike: false,
        isTankBase: false,
        isTankArmed: false,
        isCop: true,
        role,
        down: false,
        nearMissed: false,
        flownOver: false,
        cool: 0,
        fuse: 0,
        shots: 0,
        deadTimer: 0,
      });
      const roleLabel =
        role === 'warden'
          ? '🚔 واحد زرهی پلیس وارد تعقیب شد!'
          : role === 'enforcer'
            ? '🚙 شاسی‌بلند تاکتیکی پلیس به تعقیب پیوست!'
            : '🚓 رهگیر پرسرعت پلیس در تعقیب است!';
      this.showPopup(roleLabel, '#ff5252');
    }

    let copClose = false;
    let copWrite = 0;
    for (let i = 0; i < this.cops.length; i++) {
      const c = this.cops[i];
      if (c.down) {
        c.deadTimer += dt;
        if (c.deadTimer > 3) {
          this.disposeGroup(c.rig.group);
          continue;
        }
        this.stepFlungBody(c, dt);
        this.placeVehicle(c);
        this.cops[copWrite++] = c;
        continue;
      }
      c.cool = Math.max(0, c.cool - dt);
      let aheadTrafficX: number | null = null;
      let minAheadDist = 18;
      for (let j = 0; j < traffic.length; j++) {
        const t = traffic[j];
        const dz = c.z - t.z;
        if (!t.down && Math.abs(t.x - c.x) < 2.5 && dz > -1 && dz < minAheadDist) {
          minAheadDist = dz;
          aheadTrafficX = t.x;
        }
      }

      const pursuit = stepCopPursuit({
        x: c.x,
        z: c.z,
        v: c.v,
        vx: c.vx,
        role: c.role ?? 'interceptor',
        playerX: this.player.x,
        playerZ: this.player.z,
        playerSpeedMs: Math.max(0, -this.player.vz),
        wantedStars: Math.max(1, this.wantedStars),
        playerMaxSpeed: spec.maxSpeed,
        biome,
        aheadTrafficX,
        unitIndex: i,
        simTime: this.simTime,
        dt,
      });

      c.x = pursuit.x;
      c.z = pursuit.z;
      c.v = pursuit.v;
      c.vx = pursuit.vx;
      if (c.z - this.player.z > 48) c.z = this.player.z + 48;
      if (this.player.z - c.z > 55) c.z = this.player.z - 55;

      this.resolveCollision(c);
      if (Math.hypot(c.x - this.player.x, c.z - this.player.z) < 6.5 && this.player.y < 1.5) {
        copClose = true;
      }
      if (c.rig.strobes) {
        const flip = Math.floor(this.simTime * 7) % 2 === 0;
        c.rig.strobes[0].visible = flip;
        c.rig.strobes[1].visible = !flip;
      }
      if (c.rig.brake) {
        c.rig.brake.visible = pursuit.isBraking;
      }
      c.rig.group.position.set(c.x, 0, c.z);
      c.rig.group.rotation.set(pursuit.pitchAngle, pursuit.yawAngle, pursuit.rollAngle);
      this.cops[copWrite++] = c;
    }
    this.cops.length = copWrite;

    // Visual Damage System: rising hood smoke (<50% HP), sparks & flickering headlights (<28% HP)
    const hpRatio = this.player.hp / Math.max(1, spec.hp);
    if (hpRatio < 0.5 && this.player.y < 1.5) {
      const spawnRate = hpRatio < 0.28 ? 0.68 : 0.28;
      if (Math.random() < spawnRate) {
        const hoodX = this.player.x + fX * 1.45 + randomRange(-0.35, 0.35);
        const hoodZ = this.player.z + fZ * 1.45 + randomRange(-0.35, 0.35);
        this.addParticles(
          hoodX,
          1.15 + this.player.y,
          hoodZ,
          hpRatio < 0.28 ? 0x262a33 : 0x94a3b8,
          hpRatio < 0.28 ? 0.68 : 0.45,
          0.62,
          randomRange(-0.8, 0.8),
          randomRange(2.2, 4.4),
          this.player.vz * 0.2,
        );
        if (hpRatio < 0.28 && Math.random() < 0.3) {
          this.triggerCrashSparks(hoodX, 1.05, hoodZ, this.player.vx, this.player.vz * 0.2, 3);
        }
      }
    }
    if (this.night && this.playerRig?.beam) {
      this.playerRig.beam.visible = hpRatio < 0.28 ? Math.sin(this.simTime * 29) > -0.35 : true;
    }

    // AI Rival Street Racers (tactical overtaking, slipstream nitro, oversteer & real traffic collisions!)
    if (this.rivals.length > 0) {
      while (this.trafficProbes.length < traffic.length) {
        this.trafficProbes.push({ x: 0, z: 0, v: 0, width: 1.9, length: 3.8, down: false });
      }
      this.trafficProbes.length = traffic.length;
      for (let j = 0; j < traffic.length; j++) {
        const t = traffic[j];
        const probe = this.trafficProbes[j];
        probe.x = t.x;
        probe.z = t.z;
        probe.v = t.v;
        probe.width = t.width;
        probe.length = t.length;
        probe.down = t.down;
      }

      const blink = Math.floor(this.simTime * 7) % 2 === 0;
      for (let i = 0; i < this.rivals.length; i++) {
        const rv = this.rivals[i];
        const rvRes = stepRivalAI({
          rival: rv.sim,
          playerX: this.player.x,
          playerZ: this.player.z,
          playerMaxSpeed: spec.maxSpeed,
          traffic: this.trafficProbes,
          biome,
          simTime: this.simTime,
          dt,
        });

        if (rvRes.hitTraffic) {
          const hit = rvRes.hitTraffic;
          const struck = traffic[hit.trafficIndex];
          if (struck && !struck.down) {
            this.flingVehicle(struck, hit.lateralImpulse, 6.8, randomRange(-6, 6));
          }
          this.triggerCrashSparks(hit.hitX, 0.85, hit.hitZ, rv.sim.vx, -rv.sim.v * 0.45, 16);
          this.addParticles(hit.hitX, 1.0, hit.hitZ, 0xffaa22, 0.75, 0.45, 0, 3, 0);
          if (Math.abs(hit.hitZ - this.player.z) < 55) {
            this.audio.playSfx(140, 44, 0.14, 0.18, 'sawtooth', 90);
            this.showPopup('💥 تصادف رقیب با خودروی عبوری!', '#fb923c');
          }
        }
        if (rvRes.hitGuardrail) {
          this.triggerCrashSparks(
            rv.sim.x,
            0.65,
            rv.sim.z,
            -Math.sign(rv.sim.x) * 6,
            -rv.sim.v * 0.35,
            10,
          );
        }

        // Rival <-> Player wheel-to-wheel bump
        if (
          rv.sim.cool <= 0 &&
          this.player.y < 1.5 &&
          Math.abs(rv.sim.x - this.player.x) < 2.05 &&
          Math.abs(rv.sim.z - this.player.z) < 3.95
        ) {
          const side = Math.sign(this.player.x - rv.sim.x) || 1;
          this.player.vx += side * 5.2;
          rv.sim.vx -= side * 4.5;
          rv.sim.targetX = clamp(rv.sim.x - side * 3.5, -8, 8);
          rv.sim.cool = 0.55;
          this.stepCollisionDelta += 1;
          this.shakeTrauma = Math.max(this.shakeTrauma, 0.35);
          this.triggerCrashSparks(
            (this.player.x + rv.sim.x) * 0.5,
            0.85,
            (this.player.z + rv.sim.z) * 0.5,
            this.player.vx - rv.sim.vx,
            this.player.vz * 0.35,
            12,
          );
        }

        // Rival <-> Rival side bumps
        for (let j = i + 1; j < this.rivals.length; j++) {
          const rv2 = this.rivals[j];
          if (
            rv.sim.cool <= 0 &&
            rv2.sim.cool <= 0 &&
            Math.abs(rv.sim.x - rv2.sim.x) < 2.0 &&
            Math.abs(rv.sim.z - rv2.sim.z) < 4.0
          ) {
            const side = Math.sign(rv.sim.x - rv2.sim.x) || 1;
            rv.sim.vx += side * 4.8;
            rv2.sim.vx -= side * 4.8;
            rv.sim.cool = rv2.sim.cool = 0.55;
            this.triggerCrashSparks(
              (rv.sim.x + rv2.sim.x) * 0.5,
              0.85,
              (rv.sim.z + rv2.sim.z) * 0.5,
              rv.sim.vx,
              -rv.sim.v * 0.4,
              10,
            );
          }
        }

        rv.rig.group.position.set(rv.sim.x, 0, rv.sim.z);
        rv.rig.group.rotation.set(
          0,
          rv.sim.angle,
          rv.sim.loseControlTimer > 0 ? rv.sim.angle * 0.16 : -rv.sim.vx * 0.015,
        );
        if (rv.rig.flame) rv.rig.flame.visible = rv.sim.boostTimer > 0;
        if (rv.rig.brake) rv.rig.brake.visible = rv.sim.isBraking;
        if (rv.rig.sigL && rv.rig.sigR) {
          rv.rig.sigL.visible = rv.sim.signalDir < 0 && blink;
          rv.rig.sigR.visible = rv.sim.signalDir > 0 && blink;
        }
      }
    }

    this.stepArsenalAndPickups(dt, wantsNitro);

    // Evaluate traffic violations & dynamic police heat escalation
    const heatRes = stepPoliceHeatAndViolations({
      tracker: this.violationTracker,
      speedMs: Math.max(0, -this.player.vz),
      playerX: this.player.x,
      drifting,
      boosting,
      nearMissDelta: this.stepNearMissDelta,
      collisionDelta: this.stepCollisionDelta,
      takedownDelta: this.stepTakedownDelta,
      roadblockSmashDelta: this.stepRoadblockSmashDelta,
      hasHeat: this.heatStart > 0,
      copClose,
      dt,
    });
    if (heatRes.startedPursuit) {
      this.heatStart = this.simTime || 0.1;
      this.showPopup(heatRes.triggerLabel, '#ff5252');
    } else if (heatRes.escalatedTo > 0) {
      this.showPopup(`🚨 سطح تعقیب ${'★'.repeat(heatRes.escalatedTo)}`, '#ff5252');
    }
    this.wantedStars = heatRes.wantedStars;
    this.maxWanted = Math.max(this.maxWanted, heatRes.wantedStars);

    this.bustProgress = clamp(
      this.bustProgress + (copClose && -this.player.vz < 17 ? dt : -dt * 1.2),
      0,
      2.5,
    );
    for (let i = 0; i < traffic.length; i++) this.placeVehicle(traffic[i]);

    const endCheck = evaluateEndCondition({
      mode: this.mode,
      distanceMeters: this.distance,
      hp: this.player.hp,
      bustProgress: this.bustProgress,
    });
    if (endCheck.ended) {
      this.finishRun(endCheck.victory, endCheck.reason);
    }
  }

  private finishRun(victory: boolean, reason: string): void {
    this.phase = 'gameover';
    this.audio.setPlaying(false);
    this.clearHeldInputs();

    if (victory) {
      const rank =
        this.rivals.length > 0
          ? computeRacePosition(this.distance, this.rivals.map((r) => -r.sim.z))
          : 1;
      const bonus = this.mode === 'street' && rank === 1 ? 100 : 0;
      this.score += 2500 + (bonus > 0 ? 1000 : 0);
      this.save.coins += 150 + bonus;
      this.runCoins += 150 + bonus;
      this.audio.playSfx(523, 1046, 0.14, 0.42, 'triangle', 100);
      if (this.mode === 'street' && rank === 1) {
        reason = 'مقام اول! پادشاه مسابقات خیابانی (+۱۰۰ سکه جایزه)!';
      }
    } else {
      this.audio.playSfx(190, 48, 0.16, 0.42, 'sawtooth', 100);
    }

    const finalScore = Math.floor(this.score);
    const bestKey =
      this.mode === 'rally' ? 'bestRally' : this.mode === 'street' ? 'bestStreet' : 'bestEndless';
    const isNewRecord = finalScore > this.save[bestKey];
    if (isNewRecord) this.save[bestKey] = finalScore;

    const zIdx = getZoneIndex(this.distance, this.mode);
    const canCheckpoint = this.mode === 'rally' && !victory && this.distance < RALLY_TARGET_METERS;
    const cpDist = canCheckpoint ? CHECKPOINT_DISTANCES[zIdx] : 0;

    this.emitHud();
    this.callbacks.onGameOver({
      victory,
      reason,
      score: finalScore,
      isNewRecord,
      distanceMeters: this.distance,
      runCoins: this.runCoins,
      checkpointDist: cpDist,
      checkpointName: BIOMES[zIdx].name,
      maxWanted: this.maxWanted,
      takedowns: this.takedowns,
      nearMisses: this.nearMisses,
    });
  }

  private syncCoinsVisuals(): void {
    let anyVisible = false;
    for (let i = 0; i < C_MAX; i++) {
      const c = this.coins[i];
      if (!c.on) {
        if (!c.zeroed) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          this.cInst.setMatrixAt(i, _dummy.matrix);
          c.zeroed = true;
          this.coinsDirty = true;
        }
        continue;
      }
      anyVisible = true;
      _dummy.position.set(c.x, c.y + Math.sin(this.simTime * 5 + i) * 0.22, c.z);
      _dummy.rotation.set(0, this.simTime * 4 + i * 0.5, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.cInst.setMatrixAt(i, _dummy.matrix);
      c.zeroed = false;
    }
    if (anyVisible || this.coinsDirty) {
      this.cInst.instanceMatrix.needsUpdate = true;
      this.coinsDirty = false;
    }
  }

  private stepVfx(dt: number): void {
    let pDirty = false;
    for (let i = 0; i < P_MAX; i++) {
      const f = this.pPool[i];
      if (f.t <= 0) {
        if (!f.zeroed) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          this.pInst.setMatrixAt(i, _dummy.matrix);
          f.zeroed = true;
          pDirty = true;
        }
        continue;
      }
      f.t -= dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      const k = Math.max(0, f.t / f.life);
      const sc = f.flat ? f.scale * 1.15 : f.scale * (1.75 - k * 0.75);
      _dummy.position.set(f.x, f.y, f.z);
      if (f.flat) {
        _dummy.rotation.set(-Math.PI / 2, 0, 0);
        _dummy.scale.set(sc, sc, 1);
      } else {
        _dummy.quaternion.copy(this.camera.quaternion);
        _dummy.scale.set(sc, sc, 1);
      }
      _dummy.updateMatrix();
      this.pInst.setMatrixAt(i, _dummy.matrix);
      pDirty = true;
    }
    if (pDirty) this.pInst.instanceMatrix.needsUpdate = true;
    if (this.pColorDirty && this.pInst.instanceColor) {
      this.pInst.instanceColor.needsUpdate = true;
      this.pColorDirty = false;
    }

    let dDirty = false;
    for (let i = 0; i < D_MAX; i++) {
      const d = this.dPool[i];
      if (d.t <= 0) {
        if (!d.zeroed) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          this.dInst.setMatrixAt(i, _dummy.matrix);
          d.zeroed = true;
          dDirty = true;
        }
        continue;
      }
      d.t -= dt;
      d.vy -= 28 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < 0.18) {
        d.y = 0.18;
        d.vy = Math.abs(d.vy) * 0.48;
        d.vx *= 0.6;
        d.vz *= 0.6;
      }
      _dummy.position.set(d.x, d.y, d.z);
      _dummy.rotation.set(d.t * d.rx, 0, d.t * d.rz);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.dInst.setMatrixAt(i, _dummy.matrix);
      dDirty = true;
    }
    if (dDirty) this.dInst.instanceMatrix.needsUpdate = true;
    if (this.dColorDirty && this.dInst.instanceColor) {
      this.dInst.instanceColor.needsUpdate = true;
      this.dColorDirty = false;
    }

    let sDirty = false;
    for (let i = 0; i < SPARK_MAX; i++) {
      const s = this.sparkPool[i];
      if (s.t <= 0) {
        if (!s.zeroed) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          this.sparkInst.setMatrixAt(i, _dummy.matrix);
          s.zeroed = true;
          sDirty = true;
        }
        continue;
      }
      s.t -= dt;
      s.vy -= 30 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.y < 0.06) {
        s.y = 0.06;
        s.vy = Math.abs(s.vy) * 0.44;
        s.vx *= 0.72;
        s.vz *= 0.72;
      }
      const fade = Math.max(0, s.t / s.life);
      const speed = Math.hypot(s.vx, s.vy, s.vz);
      _dummy.position.set(s.x, s.y, s.z);
      _sparkTarget.set(s.x + s.vx, s.y + s.vy, s.z + s.vz);
      _dummy.lookAt(_sparkTarget);
      _dummy.scale.set(fade, fade, clamp(speed * 0.055, 0.35, 1.85) * fade);
      _dummy.updateMatrix();
      this.sparkInst.setMatrixAt(i, _dummy.matrix);
      sDirty = true;
    }
    if (sDirty) this.sparkInst.instanceMatrix.needsUpdate = true;
    if (this.sparkColorDirty && this.sparkInst.instanceColor) {
      this.sparkInst.instanceColor.needsUpdate = true;
      this.sparkColorDirty = false;
    }

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.t <= 0) continue;
      r.t -= dt * 2.4;
      r.mesh.scale.setScalar(r.scale * (1.05 - Math.max(0, r.t)));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, r.t) * 0.8;
      if (r.t <= 0) r.mesh.visible = false;
    }
  }

  private renderFrame(dt: number): void {
    // Dedicated 3D Garage Turntable Showroom Mode
    if (this.phase === 'garage') {
      this.simTime += dt;
      if (this.garageAutoSpin) this.garageYaw += dt * 0.32;
      const rig = this.playerRig;
      if (rig) {
        rig.group.position.set(0, 0, 0);
        rig.group.rotation.set(0, 0, 0);
        if (rig.body) {
          // Subtle alive idle engine breathing on soft springs
          const breathe = Math.sin(this.simTime * 2.2) * 0.015;
          rig.body.position.y = (rig.baseBodyY ?? 0) + breathe;
          rig.body.rotation.set(0, 0, Math.sin(this.simTime * 1.1) * 0.006);
        }
        if (rig.corners) {
          for (let i = 0; i < rig.corners.length; i++) {
            const c = rig.corners[i];
            const comp = clamp(1 + ((rig.rideHeight ?? 0) * 1.35) + Math.sin(this.simTime * 2.2) * 0.04, 0.55, 1.5);
            c.spring.scale.y = comp;
            c.spring.position.y = 0.62 + (rig.rideHeight ?? 0) * 0.5;
          }
        }
      }
      const cx = Math.sin(this.garageYaw) * Math.cos(this.garagePitch) * this.garageDist;
      const cy = 0.85 + Math.sin(this.garagePitch) * this.garageDist;
      const cz = Math.cos(this.garageYaw) * Math.cos(this.garagePitch) * this.garageDist;
      this.camera.position.set(cx, cy, cz);
      // Aim lower so entire car, wheels & cyan turntable float completely above the bottom dock
      const targetY = this.camera.aspect < 0.85 ? -1.45 : -1.05;
      this.camera.lookAt(0, targetY, 0);

      (this.scene.background as THREE.Color).setHex(0x0a0f1c);
      const fog = this.scene.fog as THREE.Fog;
      fog.color.setHex(0x0a0f1c);
      fog.near = 20;
      fog.far = 52;
      this.hemiLight.intensity = 0.55;
      this.sunLight.intensity = 0.68;
      this.scene.environmentIntensity = 0.62;
      this.sunLight.color.setHex(0xfff1dc);
      this.sunLight.position.set(8, 12, 10);
      this.sunLight.target.position.set(0, 0, 0);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.phase === 'title') {
      this.simTime += dt;
      this.player.z -= 26 * dt;
      this.player.vz = -26;
      this.distance = -this.player.z;
      for (let i = 0; i < this.traffic.length; i++) {
        const t = this.traffic[i];
        t.z -= t.v * dt;
        if (t.z > this.player.z + 32) this.spawnTraffic(t, this.player.z - 120);
        this.placeVehicle(t);
      }
    }

    const spec = getEffectiveVehicleSpec(this.save, this.save.selectedVehicle);
    const hMod = computeHandlingModifiers(spec.handling);
    const rig = this.playerRig;
    rig.group.position.set(this.player.x, this.player.y, this.player.z);
    rig.group.rotation.y = -this.player.angle;

    if (rig.ao) {
      rig.ao.position.y = 0.03 - this.player.y;
      const s = clamp(1 - this.player.y * 0.08, 0.35, 1);
      rig.ao.scale.set(s, s, 1);
    }

    if (rig.body && dt > 0) {
      const sp = -this.player.vz;
      const acc = clamp((sp - (rig.lastSpeed ?? sp)) / dt, -45, 45);
      rig.lastSpeed = sp;

      // Exaggerated plush squat/nose-lift on gas & boost, dramatic nose-dive on brake!
      const boostLift = this.lastBoost ? 0.09 : 0;
      const brakeDive = this.lastBrake ? -0.11 : 0;
      const targetPitch =
        this.player.y > 0.1
          ? clamp(-this.player.vy * 0.025, -0.38, 0.38)
          : clamp((acc * 0.008 + boostLift + brakeDive) * hMod.pitchScale, -0.22, 0.22);

      const rTarget = this.player.angle * 0.44 * hMod.rollScale;
      rig.rollVel += ((rTarget - rig.roll) * hMod.springK - rig.rollVel * hMod.springDamp) * dt;
      rig.roll += rig.rollVel * dt;

      rig.pitchVel += ((targetPitch - rig.pitch) * hMod.springK - rig.pitchVel * hMod.springDamp) * dt;
      rig.pitch += rig.pitchVel * dt;

      const roadRipple =
        this.phase === 'playing' && this.player.y < 0.05
          ? (Math.sin(this.player.z * 0.65) * 0.055 + Math.sin(this.player.z * 1.4) * 0.02) *
            spec.handling.suspensionSoftness
          : 0;
      const hTarget = roadRipple + (this.lastBoost ? 0.04 : this.lastBrake ? -0.05 : 0);
      rig.heaveVel += ((hTarget - rig.heave) * hMod.springK - rig.heaveVel * hMod.springDamp) * dt;
      rig.heave += rig.heaveVel * dt;

      rig.body.rotation.z = rig.roll;
      rig.body.rotation.x = rig.pitch;
      rig.body.position.y = (rig.baseBodyY ?? 0) + rig.heave;

      // Live corner-by-corner animated coil springs compressing & stretching!
      if (rig.corners) {
        for (let i = 0; i < rig.corners.length; i++) {
          const c = rig.corners[i];
          const sx = Math.sign(c.baseX);
          const sz = Math.sign(c.baseZ); // -1 front, +1 rear
          // When nose lifts (+pitch), front extends and rear compresses
          const cornerDelta =
            (rig.rideHeight ?? 0) + rig.heave + rig.roll * sx * 0.9 - rig.pitch * sz * 1.35;
          const springScaleY = clamp(1 + cornerDelta * 1.75, 0.42, 1.75);
          c.spring.scale.y = springScaleY;
          c.spring.position.y = 0.62 + cornerDelta * 0.52;
          // Wheels track road surface (only drop slightly while airborne)
          const wheelDrop = this.player.y > 0.12 ? -0.14 : 0;
          c.wheel.position.y = c.baseWheelY + wheelDrop;
          c.wheel.rotation.x -= sp * dt * 2;
          c.wheel.rotation.y =
            c.baseZ < 0 ? -this.player.angle * clamp(spec.handling.steeringAngle, 0.65, 1.45) * 0.85 : 0;
        }
      } else if (rig.wheels) {
        for (let i = 0; i < rig.wheels.length; i++) {
          const w = rig.wheels[i];
          w.rotation.x -= sp * dt * 2;
          w.rotation.y = w.position.z < 0 ? -this.player.angle * 0.8 : 0;
        }
      }

      // Subtle dynamic UV shift inside side mirrors so reflected highway glides with steering!
      if (rig.mirrorGlasses) {
        this.textures.mirrorMap.offset.x = (this.player.angle * 0.35 + Math.sin(this.player.z * 0.011) * 0.08) % 1;
      }
    }
    if (spec.isBike) rig.group.rotation.z = -this.player.angle * 1.25;

    // Snap world exactly on 12m texture tile repeat boundary
    this.scenery.world.position.z = Math.round(this.player.z / 12) * 12 - 80;
    const minZ = this.player.z - 212;
    const props = this.scenery.props;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      p.group.position.z = minZ + ((((p.group.position.z - minZ) % 240) + 240) % 240);
      if (p.zones) {
        const propZone = getZoneIndex(Math.max(0, -p.group.position.z), this.mode);
        if (propZone !== p.lastZone) {
          p.lastZone = propZone;
          p.group.visible = p.zones.includes(String(propZone));
        }
      }
      if (p.walk && p.group.visible) {
        p.group.position.y = Math.abs(Math.sin(this.simTime * 6 + p.group.position.x)) * 0.12;
      }
    }

    // Camera Choreography & Dynamic FOV (5 views!)
    this.shakeTrauma *= Math.exp(-6.5 * dt);
    const boostCam = this.phase === 'playing' && this.lastBoost;
    const targetFov =
      this.baseFov + (boostCam ? 9 : 0) + (this.lastBrake ? -4 : 0) + clamp((-this.player.vz - 40) * 0.14, 0, 8);
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }

    const sx = randomRange(-this.shakeTrauma, this.shakeTrauma);
    const sy = randomRange(-this.shakeTrauma * 0.4, this.shakeTrauma * 0.4);
    const biomeCam = getBiomeForDistance(this.distance, this.mode);
    const camOut = solveDynamicCamera({
      mode: this.cameraMode,
      phase: this.phase,
      aspect: this.camera.aspect,
      playerX: this.player.x,
      playerY: this.player.y,
      playerZ: this.player.z,
      playerAngle: this.player.angle,
      forwardSpeed: this.lastForwardSpeed,
      rideHeight: spec.handling.rideHeight,
      heave: rig.heave ?? 0,
      pitch: rig.pitch ?? 0,
      smoothCamX: this.smoothCamX,
      smoothSlopePitch: this.smoothSlopePitch,
      smoothCinemaPhase: this.smoothCinemaPhase,
      shakeX: sx,
      shakeY: sy,
      biome: biomeCam,
      simTime: this.simTime,
      isBoosting: this.lastBoost,
      hasCops: this.cops.length > 0,
      dt,
    });
    this.smoothCamX = camOut.nextSmoothCamX;
    this.smoothSlopePitch = camOut.nextSmoothSlopePitch;
    this.smoothCinemaPhase = camOut.nextSmoothCinemaPhase;
    this.camera.position.set(camOut.posX, camOut.posY, camOut.posZ);
    this.camera.lookAt(camOut.lookX, camOut.lookY, camOut.lookZ);
    this.camera.rotation.z += camOut.rollZ;

    // Police Helicopter
    const showHeli = this.phase === 'playing' && this.wantedStars >= 4;
    this.scenery.heliGroup.visible = showHeli;
    if (showHeli) {
      this.scenery.heliGroup.position.set(
        this.player.x + Math.sin(this.simTime * 1.6) * 4.5,
        14.5,
        this.player.z - 4,
      );
      this.scenery.heliRotor.rotation.y += dt * 28;
    }

    // Lighting & Dynamic Weather Blending (shadow frustum tightly tracks player)
    this.sunLight.position.set(this.player.x + 12, 28, this.player.z + 8);
    this.sunLight.target.position.set(this.player.x, 0, this.player.z - 2);
    const biome = getBiomeForDistance(this.distance, this.mode);
    if (biome.isNight !== this.night) {
      this.applyNightLights(biome.isNight);
    }

    const fog = this.scene.fog as THREE.Fog;
    fog.near += (biome.fogNear - fog.near) * Math.min(1, dt * 1.2);
    fog.far += (biome.fogFar - fog.far) * Math.min(1, dt * 1.2);
    this.scenery.groundMat.color.lerp(_lerpColor.setHex(biome.groundHex), Math.min(1, dt * 1.2));

    // Storm Lightning & Thunder
    if (this.phase === 'playing' && biome.weather === 'storm' && Math.random() < dt * 0.22) {
      (this.scene.background as THREE.Color).setHex(0xdde6ff);
      this.shakeTrauma = Math.max(this.shakeTrauma, 0.35);
      this.audio.playSfx(90, 30, 0.14, 0.85, 'sawtooth', 400);
    }

    // Desert Sandstorm Dust & Tumbleweeds
    if (this.phase === 'playing' && biome.weather === 'sandstorm' && Math.random() < dt * 10) {
      this.addParticles(
        this.player.x + randomRange(-14, 14),
        randomRange(0.3, 2),
        this.player.z - randomRange(5, 55),
        0xd9b98a,
        randomRange(0.4, 1.3),
        1.1,
      );
    }

    const weeds = this.scenery.weatherParticles.weeds;
    const isDesert = biome.id === 0;
    for (let i = 0; i < weeds.length; i++) {
      const w = weeds[i];
      w.visible = isDesert;
      if (!isDesert) continue;
      if (w.position.z > this.player.z + 20) w.position.z = this.player.z - randomRange(60, 160);
      w.position.x = ((this.simTime * 7 + i * 11) % 36) - 18;
      w.position.y = 0.7 + Math.abs(Math.sin(this.simTime * 5 + i)) * 0.6;
      w.rotation.z -= dt * 8;
      if (
        this.phase === 'playing' &&
        Math.abs(w.position.x - this.player.x) < 1.5 &&
        Math.abs(w.position.z - this.player.z) < 2
      ) {
        this.addParticles(this.player.x, 1, this.player.z - 2, 0xc9a56b, 1.1, 0.4);
      }
    }

    const alpha = Math.min(1, dt * 0.7);
    (this.scene.background as THREE.Color).lerp(_lerpColor.setHex(biome.skyHex), alpha);
    fog.color.copy(this.scene.background as THREE.Color);
    this.hemiLight.intensity += (biome.hemiIntensity - this.hemiLight.intensity) * alpha;
    this.sunLight.intensity += (biome.sunIntensity - this.sunLight.intensity) * alpha;
    this.sunLight.color.lerp(_lerpColor.setHex(biome.sunHex), alpha);

    // Rain & Snow Precipitation driven by simTime
    const showRain = biome.weather === 'storm' || biome.weather === 'rain';
    this.scenery.weatherParticles.rainGroup.visible = showRain;
    if (showRain) {
      this.scenery.weatherParticles.rainGroup.position.set(
        this.player.x * 0.4,
        -((this.simTime * 32) % 10),
        this.player.z,
      );
    }

    const showSnow = biome.weather === 'snow';
    this.scenery.weatherParticles.snowGroup.visible = showSnow;
    if (showSnow) {
      this.scenery.weatherParticles.snowGroup.position.set(
        this.player.x * 0.4 + Math.sin(this.simTime * 1.8) * 1.6,
        -((this.simTime * 11) % 12),
        this.player.z,
      );
    }

    const nextRough =
      this.mode === 'street' ? 0.22 : biome.weather === 'storm' ? 0.28 : biome.weather === 'snow' ? 0.42 : 0.78;
    if (Math.abs(this.scenery.roadMat.roughness - nextRough) > 0.01) {
      this.scenery.roadMat.roughness = nextRough;
    }

    // Continuous audio strictly once per frame
    if (this.phase === 'playing') {
      this.lastGear = this.audio.updateContinuous({
        speed: this.lastForwardSpeed,
        boosting: this.lastBoost,
        lateralSlide: this.lastBrake ? Math.max(Math.abs(this.lastLateralSlide), 4.2) : this.lastLateralSlide,
        airborne: this.player.y > 0.1,
        hasCops: this.cops.length > 0,
        time: this.simTime,
        weather: biome.weather,
      });
    }

    this.syncCoinsVisuals();
    this.stepVfx(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private emitHud(): void {
    const spec = getEffectiveVehicleSpec(this.save, this.save.selectedVehicle);
    const biome = getBiomeForDistance(this.distance, this.mode);
    const bestKey =
      this.mode === 'rally' ? 'bestRally' : this.mode === 'street' ? 'bestStreet' : 'bestEndless';

    this.callbacks.onHudUpdate({
      speedKph: Math.max(0, Math.round(-this.player.vz * 3.6)),
      hp: Math.max(0, Math.round(this.player.hp)),
      maxHp: spec.hp,
      nitro: this.nitro,
      nitroCap: spec.nitroCap,
      score: Math.floor(this.score),
      bestScore: Math.max(this.save[bestKey], Math.floor(this.score)),
      coins: this.save.coins,
      runCoins: this.runCoins,
      distanceMeters: this.distance,
      progressPct: getRouteProgressPct(this.distance, this.mode),
      zoneIndex: biome.id,
      zoneName: biome.name,
      weatherLabel: biome.weatherLabel,
      weather: biome.weather,
      wantedStars: this.wantedStars,
      combo: this.combo,
      bustProgress: this.bustProgress,
      gear: this.lastGear,
      buffs: {
        shield: Math.max(0, this.player.sh - this.simTime),
        gun: Math.max(0, this.player.gun - this.simTime),
        ball: Math.max(0, this.player.ball - this.simTime),
        magnet: Math.max(0, this.player.mag - this.simTime),
        infNitro: Math.max(0, this.player.infNit - this.simTime),
      },
      popupText: this.popupText,
      popupColor: this.popupColor,
      popupTick: this.popupTick,
      cameraMode: this.cameraMode,
      isBoosting: this.lastBoost,
      isDrifting: this.lastDrift,
      isBraking: this.lastBrake,
      isSlowMo: this.slowMoTimer > 0,
      slopeGrade: this.slopeGrade,
      rpmPct: computeRpmPct(this.lastForwardSpeed, this.lastGear),
      racePosition:
        this.rivals.length > 0
          ? computeRacePosition(this.distance, this.rivals.map((r) => -r.sim.z))
          : 0,
      raceTotal: this.rivals.length > 0 ? this.rivals.length + 1 : 0,
      mode: this.mode,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameHandle = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameHandle = window.setTimeout(cb, 80);
      }
    };
    this.frameHandle = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameHandle = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = this.lastTimestamp ? (now - this.lastTimestamp) / 1000 : 0.016;
    this.lastTimestamp = now;
    // Cap simDt to 0.04s to avoid physics substep death spirals on slow frames
    const dt = Math.min(0.04, Math.max(0.001, rawDt));

    let simDt = this.phase === 'paused' ? 0 : dt;
    if (this.slowMoTimer > 0 && this.phase === 'playing') {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
      simDt *= 0.34;
    } else if (this.hitstopTimer > 0 && this.phase === 'playing') {
      this.hitstopTimer -= dt;
      simDt *= 0.35;
    }

    if (this.phase === 'playing' && simDt > 0) {
      // Max 2 substeps per frame
      const substeps = simDt > 0.024 ? 2 : 1;
      const stepDt = simDt / substeps;
      for (let i = 0; i < substeps && this.phase === 'playing'; i++) {
        this.stepSimulation(stepDt);
      }
    }

    this.renderFrame(simDt);

    if (this.phase === 'playing') {
      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.1) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    }

    // Gentle debounced resolution step-down (max 2 times, avoids backbuffer thrashing)
    if (!this.isSoftwareGl && this.dprStepsUsed < 2) {
      this.fpsCount++;
      this.fpsAccum += rawDt;
      if (this.fpsAccum >= 2.5) {
        const fps = this.fpsCount / this.fpsAccum;
        if (fps < 42 && this.pixelRatio > 0.85) {
          this.dprStepsUsed++;
          this.pixelRatio = Math.max(0.85, this.pixelRatio - 0.32);
          this.renderer.setPixelRatio(this.pixelRatio);
          this.handleResize();
        }
        this.fpsCount = 0;
        this.fpsAccum = 0;
      }
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameHandle);
    window.clearTimeout(this.frameHandle);
    if (this.popupTimeout !== null) window.clearTimeout(this.popupTimeout);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    canvas.removeEventListener('pointermove', this.handleCanvasPointerMove);
    canvas.removeEventListener('wheel', this.handleCanvasWheel);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);

    this.audio.dispose();
    this.textures.dispose();
    this.scenery.dispose();
    this.garagePlatform.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (obj.material instanceof THREE.Material) obj.material.dispose();
      }
    });
    this.pInst.geometry.dispose();
    (this.pInst.material as THREE.Material).dispose();
    this.sparkInst.geometry.dispose();
    (this.sparkInst.material as THREE.Material).dispose();
    this.dInst.geometry.dispose();
    (this.dInst.material as THREE.Material).dispose();
    this.cInst.geometry.dispose();
    (this.cInst.material as THREE.Material).dispose();
    this.skidInst.geometry.dispose();
    (this.skidInst.material as THREE.Material).dispose();
    if (this.rings.length > 0) {
      this.rings[0].mesh.geometry.dispose();
      for (const r of this.rings) (r.mesh.material as THREE.Material).dispose();
    }
    this.itemPlane.geometry.dispose();
    (this.itemPlane.material as THREE.Material).dispose();
    this.itemHalo.geometry.dispose();
    (this.itemHalo.material as THREE.Material).dispose();
    this.shieldMesh.geometry.dispose();
    (this.shieldMesh.material as THREE.Material).dispose();
    if (this.chainLinks.length > 0) {
      this.chainLinks[0].geometry.dispose();
      (this.chainLinks[0].material as THREE.Material).dispose();
    }
    this.chainBall.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
    this.disposeGroup(this.playerRig?.group);
    for (const t of this.traffic) this.disposeGroup(t.rig.group);
    for (const c of this.cops) this.disposeGroup(c.rig.group);
    for (const r of this.rivals) this.disposeGroup(r.rig.group);
    this.aoMat.dispose();
    this.beamMat.dispose();
    this.envRT?.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
