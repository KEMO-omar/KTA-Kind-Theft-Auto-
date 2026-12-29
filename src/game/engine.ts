import * as THREE from 'three';
import {
  CharacterProfile,
  DialogueSubtitle,
  DriveCameraMode,
  HudSnapshot,
  InteriorInteractPrompt,
  Language,
  MinimapBlip,
  MissionInfo,
  RadioStationId,
  SavedGameState,
  TimeOfDay,
  VehicleKind,
  WeaponId,
} from '../types/game';
import { CityTextures, createCityTextures } from './textures';
import { buildCityWorld, BuiltCity, ROAD_CENTERS, WORLD_LIMIT } from './city';
import { applyEdgeWear } from './materials';
import {
  CharacterRig,
  createCharacterMesh,
  setModelDetail,
  createPickupMesh,
  createVehicleMesh,
  EnterableInteriorResult,
  VehicleRig,
} from './models';
import { soundEngine } from './audio';
import { calculateLevel } from './saveSystem';
import { PostFx } from './postfx';
import { SkySystem, SkyPalette } from './sky';
import { PlanarReflection } from './reflection';
import { AdaptiveQuality, createQualityProfile, QualityProfile } from './quality';

interface VehicleEntity {
  id: string;
  kind: VehicleKind;
  name: string;
  rig: VehicleRig;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  speed: number;
  prevSpeed: number;
  chassisPitch: number;
  chassisRoll: number;
  maxSpeed: number;
  accel: number;
  hp: number;
  exploded: boolean;
  smokeTimer: number;
  deployedCops: number;
  isTraffic: boolean;
  isPolice: boolean;
  trafficDir: number;
  flashTimer: number;
}

interface PedEntity {
  id: string;
  rig: CharacterRig;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  walkPhase: number;
  hp: number;
  dead: boolean;
  fallProgress: number;
  deadTimer: number;
  isHostile: boolean;
  isPolice: boolean;
  isPartner?: boolean;
  isBuddy?: boolean;
  shootCooldown: number;
  fleeTimer: number;
  turnTimer: number;
}

interface PooledProjectile {
  active: boolean;
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  damage: number;
  explosive: boolean;
  fromEnemy: boolean;
  fromBuddy: boolean;
}

interface PooledParticle {
  active: boolean;
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}

const VEHICLE_NAMES: Record<VehicleKind, { en: string; ar: string }> = {
  sports: { en: 'Veloce GT', ar: 'سبورت فيلوتشي GT' },
  muscle: { en: 'Dominator V8', ar: 'دومينيتور V8' },
  police: { en: 'KTA PD Interceptor', ar: 'دورية الشرطة' },
  taxi: { en: 'Cairo Bay Cab', ar: 'تاكسي المدينة' },
  suv: { en: 'Titan 4x4', ar: 'دفع رباعي تايتان' },
  bike: { en: 'Hayabusa R1', ar: 'موتوسيكل هايابوزا' },
};

const MAX_PARTICLES = 110;
const MAX_PROJECTILES = 56;

// Module-level reusable math helpers (Zero GC allocations per frame)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _cullSphere = new THREE.Sphere(new THREE.Vector3(), 5.5);
const _projScreenMatrix = new THREE.Matrix4();
const _frustum = new THREE.Frustum();

export class KtaGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private sunOffset = new THREE.Vector3(130, 55, 45);
  private sunDir = new THREE.Vector3(0.7, 0.35, 0.4);
  private sunScreen = new THREE.Vector2(0.5, 0.65);
  private sunVisible = 1;
  private quality: QualityProfile;
  private adaptive!: AdaptiveQuality;
  private postFx: PostFx | null = null;
  private sky!: SkySystem;
  private reflection: PlanarReflection | null = null;
  private fpsTimer = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private renderScale = 1;
  private textures!: CityTextures;
  private city!: BuiltCity;

  private character: CharacterProfile;
  private language: Language;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onPauseRequest: () => void;
  private onAutoSave?: (state: SavedGameState) => void;

  private playerRig!: CharacterRig;
  private playerX = -28;
  private playerY = 0;
  private playerZ = -48;
  private playerVx = 0;
  private playerVy = 0;
  private playerVz = 0;
  private playerYaw = 0;
  private walkPhase = 0;
  private health = 100;
  private maxHealth = 100;
  private armor = 50;
  private cash = 600;
  private respect = 100;
  private currentLevel = 1;
  private wantedStars = 0;
  private wantedHideTimer = 0;
  private isWasted = false;
  private actionCooldown = 0;
  private muzzleFlashTimer = 0;
  private muzzleFlashMesh!: THREE.Mesh;
  private activeWeapon: WeaponId = 'pistol';
  private radioStation: RadioStationId = 'cairo';
  private timeOfDay: TimeOfDay = 'sunset';

  private vehicles: VehicleEntity[] = [];
  private peds: PedEntity[] = [];
  private partnerNpc: PedEntity | null = null;
  private buddyNpc: PedEntity | null = null;
  private buddyActive = false;
  private buddyCalloutCooldown = 0;

  private particlePool: PooledParticle[] = [];
  private particleCursor = 0;
  private projectilePool: PooledProjectile[] = [];
  private projectileCursor = 0;
  private sharedBulletGeo!: THREE.BoxGeometry;
  private sharedRocketGeo!: THREE.SphereGeometry;
  private sharedParticleGeo!: THREE.BoxGeometry;

  private drivenVehicle: VehicleEntity | null = null;

  private cameraOrbitYaw = 0;
  private cameraPitch = 0.28;
  private draggingCam = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerMoved = false;
  private keys = new Set<string>();
  private touchInput = { x: 0, y: 0, boost: false };
  private touchFiring = false;
  private touchAiming = false;
  private mouseFiring = false;
  private rightMouseAiming = false;
  private isAimingToggle = false;
  private aimTarget: { x: number; y: number; z: number; label: string; isEnemy: boolean } | null = null;

  private driveCamMode: DriveCameraMode = 'chase';
  private driveCamRelYaw = 0;
  private driveCamRecenterDelay = 0;
  private smoothedDriveCamYaw = 0;

  private currentInterior: EnterableInteriorResult | null = null;
  private announcedInteriorId: string | null = null;
  private driftSmokeTimer = 0;

  private storyChapter = 1;
  private completedMissionIds: string[] = [];
  private activeMission: MissionInfo | null = null;
  private missionTargets: Array<{ x: number; z: number; marker: THREE.Mesh }> = [];
  private missionCheckpointsTotal = 0;
  private missionCheckpointsDone = 0;
  private missionStuntStartCount = 0;

  private bannerMessage: HudSnapshot['bannerMessage'] = null;
  private bannerTimer = 0;
  private subtitle: DialogueSubtitle | null = null;
  private subtitleTimer = 0;
  private hudEmitTimer = 0;
  private autoSaveTimer = 0;
  private lodUpdateTimer = 0;
  private paused = false;
  private airTime = 0;

  private stats = {
    missionsDone: 0,
    carsDriven: 0,
    takedowns: 0,
    stuntsLanded: 0,
  };
  private drivenIds = new Set<string>();

  constructor(options: {
    container: HTMLElement;
    character: CharacterProfile;
    language: Language;
    initialSave?: SavedGameState | null;
    onHudUpdate: (snapshot: HudSnapshot) => void;
    onPauseRequest: () => void;
    onAutoSave?: (state: SavedGameState) => void;
  }) {
    this.container = options.container;
    this.character = options.character;
    this.language = options.language;
    this.onHudUpdate = options.onHudUpdate;
    this.onPauseRequest = options.onPauseRequest;
    this.onAutoSave = options.onAutoSave;
    this.maxHealth = options.character.stats.maxHealth;
    this.health = this.maxHealth;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.quality = createQualityProfile(this.isSoftwareGl);
    this.renderScale = this.quality.renderScale;
    setModelDetail(this.quality.modelDetail);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.quality.postFx,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    // Cap pixel ratio at 1.5 for locked 60+ FPS on mobile & high-DPI screens
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      62,
      (this.container.clientWidth || window.innerWidth) / (this.container.clientHeight || window.innerHeight),
      0.2,
      340,
    );

    this.sky = new SkySystem(this.renderer);
    this.scene.add(this.sky.dome);

    this.setupLighting();
    this.textures = createCityTextures(this.renderer);
    this.city = buildCityWorld(this.scene, this.textures, {
      normalMaps: this.quality.normalMaps,
      decals: this.quality.decals,
      instancing: this.quality.instancing,
      displacement: this.quality.displacement,
      volumetricLamps: this.quality.volumetricLamps,
      detail: this.quality.modelDetail,
    });
    this.city.buildingMats.forEach((m) => applyEdgeWear(m, 0.45));
    this.initObjectPools();

    if (this.quality.postFx) {
      this.postFx = new PostFx(this.renderer, this.quality.msaa);
      this.postFx.setSize(
        this.container.clientWidth || window.innerWidth,
        this.container.clientHeight || window.innerHeight,
        this.renderer.getPixelRatio() * this.renderScale,
      );
    }
    if (this.quality.planarReflection) {
      this.reflection = new PlanarReflection(this.renderer, this.quality.reflectionScale);
      this.reflection.setSize(
        this.container.clientWidth || window.innerWidth,
        this.container.clientHeight || window.innerHeight,
      );
    }
    this.adaptive = new AdaptiveQuality(this.quality, (profile) => this.applyQualityProfile(profile));

    // Restore saved progress if launched via "Continue Saved Game"
    if (options.initialSave) {
      this.applySaveState(options.initialSave, false);
    } else {
      this.applyTimeOfDay(this.timeOfDay);
    }

    this.spawnPlayer();
    this.spawnPartnerCharacter();
    this.spawnBuddyCharacter();
    this.spawnInitialVehicles();
    this.spawnPedestrians();
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    soundEngine.setRadioStation(this.radioStation);
    const partnerName = this.getPartnerName();
    this.speak(
      partnerName,
      this.language === 'ar'
        ? `أهلاً بيك يا ${this.character.name.ar}! مستنياك في كافيه أصيلة على الكورنيش، وصاحبك عبقرينو واقف جنبك.`
        : `Hey ${this.character.name.en}! Waiting at Aseela's Corniche Café — Abqarino has your back!`,
      '#ec4899',
      5.2,
    );
    this.emitHud();
    this.startLoop();
  }

  private initObjectPools() {
    this.sharedParticleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffc56b,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedParticleGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.particlePool.push({ active: false, mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, gravity: 14 });
    }

    this.sharedBulletGeo = new THREE.BoxGeometry(0.12, 0.12, 0.72);
    this.sharedRocketGeo = new THREE.SphereGeometry(0.24, 8, 8);
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfff0a8,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedBulletGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.projectilePool.push({
        active: false,
        mesh,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        damage: 0,
        explosive: false,
        fromEnemy: false,
        fromBuddy: false,
      });
    }
  }

  private getPartnerName(): string {
    if (this.character.id === 'aseela') {
      return this.language === 'ar' ? 'كيمو' : 'Kimo';
    }
    return this.language === 'ar' ? 'أصيلة' : 'Aseela';
  }

  private getBuddyName(): string {
    if (this.character.id === 'abqarino') {
      return this.language === 'ar' ? 'كيمو' : 'Kimo';
    }
    return this.language === 'ar' ? 'عبقرينو' : 'Abqarino';
  }

  private setupLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xfde68a, 0x1e293b, 0.78);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffd7a3, 1.85);
    this.sunLight.position.copy(this.sunOffset);
    this.sunLight.castShadow = this.quality.shadows;
    // The shadow camera now follows the player, so a much tighter frustum gives
    // crisper contact shadows at the same texel budget.
    const size = this.quality.shadowMapSize;
    this.sunLight.shadow.mapSize.set(size, size);
    const span = this.quality.tier === 'high' ? 95 : 115;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 400;
    this.sunLight.shadow.camera.left = -span;
    this.sunLight.shadow.camera.right = span;
    this.sunLight.shadow.camera.top = span;
    this.sunLight.shadow.camera.bottom = -span;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  public applyTimeOfDay(mode: TimeOfDay) {
    this.timeOfDay = mode;
    let palette: SkyPalette;
    let fogColor: number;
    let fogDensity: number;

    if (mode === 'sunset') {
      palette = {
        zenith: 0x2b4f86,
        horizon: 0xcf8a5f,
        ground: 0x1b2230,
        sun: 0xffe0b8,
        sunIntensity: 12,
        cloud: 0xf6d7bd,
        cloudCoverage: 0.45,
        haze: 0.12,
        envIntensity: 1,
      };
      fogColor = 0xc0a893;
      fogDensity = 0.0021;
      this.sunOffset.set(130, 55, 45);
      this.sunLight.color.setHex(0xffdcc2);
      this.sunLight.intensity = 1.95;
      this.hemiLight.color.setHex(0xbdd2ee);
      this.hemiLight.groundColor.setHex(0x4a4238);
      this.hemiLight.intensity = 0.95;
      this.setGrade({
        exposure: 1.0,
        bloom: 0.34,
        bloomThreshold: 1.2,
        rays: 0.5,
        contrast: 1.05,
        saturation: 0.82,
        vignette: 0.26,
        grain: 0.014,
        lift: [0.004, 0.004, 0.006],
        gamma: 1.0,
        gain: [1.0, 1.0, 1.0],
        tint: [1.0, 1.0, 1.0],
      });
    } else if (mode === 'day') {
      palette = {
        zenith: 0x1a5aa8,
        horizon: 0xa8cfe8,
        ground: 0x2a3340,
        sun: 0xfff7e0,
        sunIntensity: 34,
        cloud: 0xffffff,
        cloudCoverage: 0.62,
        haze: 0.22,
        envIntensity: 1,
      };
      fogColor = 0xb4d2e6;
      fogDensity = 0.0029;
      this.sunOffset.set(70, 140, 80);
      this.sunLight.color.setHex(0xfffbeb);
      this.sunLight.intensity = 2.35;
      this.hemiLight.color.setHex(0xe0f2fe);
      this.hemiLight.groundColor.setHex(0x334155);
      this.hemiLight.intensity = 0.82;
      this.setGrade({
        exposure: 0.98,
        bloom: 0.26,
        bloomThreshold: 1.25,
        rays: 0.45,
        contrast: 1.05,
        saturation: 1.0,
        vignette: 0.22,
        grain: 0.012,
        lift: [0, 0, 0],
        gamma: 1.0,
        gain: [1.0, 1.0, 1.0],
        tint: [1.0, 1.0, 1.02],
      });
    } else {
      palette = {
        zenith: 0x05070f,
        horizon: 0x141b34,
        ground: 0x05060a,
        sun: 0xa9bcff,
        sunIntensity: 4.5,
        cloud: 0x2b3452,
        cloudCoverage: 0.35,
        haze: 0.28,
        envIntensity: 1,
      };
      fogColor = 0x191e2c;
      fogDensity = 0.0034;
      this.sunOffset.set(-80, 90, -60);
      this.sunLight.color.setHex(0xbfc8e2);
      this.sunLight.intensity = 1.35;
      this.hemiLight.color.setHex(0x555f7d);
      this.hemiLight.groundColor.setHex(0x20232b);
      this.hemiLight.intensity = 1.1;
      this.setGrade({
        exposure: 1.42,
        bloom: 0.34,
        bloomThreshold: 1.45,
        rays: 0.22,
        contrast: 1.1,
        saturation: 0.98,
        vignette: 0.4,
        grain: 0.016,
        lift: [0.004, 0.006, 0.012],
        gamma: 1.04,
        gain: [0.98, 0.99, 1.03],
        tint: [0.99, 1.0, 1.04],
      });
    }

    this.sunLight.position.copy(this.sunOffset);
    this.scene.fog = new THREE.FogExp2(fogColor, fogDensity);
    this.scene.background = new THREE.Color(fogColor);

    this.sky.apply(palette, this.sunDir.set(this.sunOffset.x, this.sunOffset.y, this.sunOffset.z).normalize());
    if (this.sky.envMap) {
      this.scene.environment = this.sky.envMap;
      // The procedural sky is dimmer than a studio HDRI, so lift the ambient
      // contribution to keep surfaces readable instead of muddy.
      this.scene.environmentIntensity = mode === 'night' ? 1.35 : mode === 'day' ? 1.5 : 2.1;
    }

    const wu = this.city?.waterUniforms;
    if (wu) {
      (wu.uSunColor.value as THREE.Color).copy(this.sunLight.color);
      (wu.uSkyColor.value as THREE.Color).setHex(fogColor).multiplyScalar(mode === 'night' ? 0.35 : 1.0);
      (wu.uShallow.value as THREE.Color).setHex(mode === 'night' ? 0x0d4256 : 0x2f9aa8);
      (wu.uDeep.value as THREE.Color).setHex(mode === 'night' ? 0x04121c : 0x0d4a5c);
      wu.uReflectionStrength.value = mode === 'night' ? 0.55 : 0.92;
    }

    const emissiveScale = mode === 'day' ? 0.1 : mode === 'sunset' ? 0.42 : 0.7;
    this.city?.buildingMats.forEach((m) => (m.emissiveIntensity = emissiveScale));
    this.city?.lampBulbMats.forEach((m) => (m.emissiveIntensity = mode === 'day' ? 0.15 : mode === 'sunset' ? 1.6 : 2.6));
    this.city?.neonMats.forEach((m) => (m.emissiveIntensity = mode === 'day' ? 0.45 : 1.8));
    // Interior lights: dim in daylight, warm at dusk, brightest at night.
    if (this.city?.lightPoolMat) {
      this.city.lightPoolMat.opacity = mode === 'day' ? 0 : mode === 'sunset' ? 0.16 : 0.42;
    }
    if (this.city?.roadPoolMat) {
      this.city.roadPoolMat.opacity = mode === 'day' ? 0 : mode === 'sunset' ? 0.1 : 0.3;
    }
    if (this.city?.lampGlowMat) {
      this.city.lampGlowMat.opacity = mode === 'day' ? 0 : mode === 'sunset' ? 0.35 : 0.95;
    }
    // Night asphalt is lifted to a dark blue-grey so the road keeps its detail
    // instead of reading as a black void next to lit pavement.
    if (this.city?.roadMats) {
      const roadColor = mode === 'night' ? 0x3d4454 : mode === 'sunset' ? 0xd8d6cf : 0xd2d2cf;
      this.city.roadMats.forEach((m) => {
        m.color.setHex(roadColor);
        // A touch of self-illumination keeps the asphalt readable at night
        // without lifting the whole scene.
        m.emissive.setHex(mode === 'night' ? 0x2a3242 : 0x000000);
        m.emissiveIntensity = mode === 'night' ? 0.55 : 0;
      });
    }
    if (this.city?.windowLitMat) {
      this.city.windowLitMat.emissiveIntensity = mode === 'day' ? 0.18 : mode === 'sunset' ? 0.62 : 0.85;
    }
    this.vehicles.forEach((v) => {
      v.rig.headlights.emissiveIntensity = mode === 'day' ? 0.2 : mode === 'sunset' ? 1.0 : 1.8;
      v.rig.taillights.emissiveIntensity = mode === 'day' ? 0.4 : 1.5;
    });
  }

  private setGrade(g: {
    exposure: number;
    bloom: number;
    bloomThreshold: number;
    rays: number;
    contrast: number;
    saturation: number;
    vignette: number;
    grain: number;
    lift: [number, number, number];
    gamma: number;
    gain: [number, number, number];
    tint: [number, number, number];
  }) {
    if (!this.postFx) return;
    const grade = this.postFx.grade;
    grade.exposure = g.exposure;
    grade.bloom = g.bloom;
    grade.bloomThreshold = g.bloomThreshold;
    grade.rays = g.rays;
    grade.contrast = g.contrast;
    grade.saturation = g.saturation;
    grade.vignette = g.vignette;
    grade.grain = g.grain;
    grade.lift.setRGB(g.lift[0], g.lift[1], g.lift[2]);
    grade.gamma = g.gamma;
    grade.gain.setRGB(g.gain[0], g.gain[1], g.gain[2]);
    grade.tint.setRGB(g.tint[0], g.tint[1], g.tint[2]);
  }

  private applyQualityProfile(profile: QualityProfile) {
    this.renderScale = profile.renderScale;
    if (this.postFx) {
      this.postFx.setMsaa(profile.msaa);
      this.postFx.bloomEnabled = profile.bloom;
      this.postFx.raysEnabled = profile.godRays;
      this.postFx.motionBlurEnabled = profile.motionBlur;
    }
    this.renderer.shadowMap.enabled = profile.shadows;
    this.handleResize();
  }

  private spawnPlayer() {
    this.playerRig = createCharacterMesh({ ...this.character.outfitColors, castShadow: true });
    this.playerRig.group.position.set(this.playerX, 0, this.playerZ);
    this.scene.add(this.playerRig.group);

    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xfef08a }),
    );
    this.muzzleFlashMesh.visible = false;
    this.muzzleFlashMesh.position.set(0, 0.05, 0.55);
    this.playerRig.weaponMount.add(this.muzzleFlashMesh);

    this.syncEquippedWeaponMesh();
  }

  private spawnPartnerCharacter() {
    // Aseela (or Kimo if playing as Aseela) waiting at Aseela's Corniche Café
    const partnerIsAseela = this.character.id !== 'aseela';
    const rig = createCharacterMesh({
      jacket: partnerIsAseela ? 0x0d9488 : 0xd95f18,
      shirt: 0x111827,
      pants: 0x1e293b,
      skin: 0xc68652,
      hair: 0x111827,
      sunglasses: !partnerIsAseela,
    });
    const px = 76;
    const pz = -29;
    rig.group.position.set(px, 0.22, pz);
    rig.group.rotation.y = Math.PI;
    this.scene.add(rig.group);

    this.partnerNpc = {
      id: 'partner-npc',
      rig,
      x: px,
      z: pz,
      yaw: Math.PI,
      speed: 0,
      walkPhase: 0,
      hp: 999,
      dead: false,
      fallProgress: 0,
      deadTimer: 0,
      isHostile: false,
      isPolice: false,
      isPartner: true,
      shootCooldown: 0,
      fleeTimer: 0,
      turnTimer: 999,
    };
  }

  private spawnBuddyCharacter() {
    // Abqarino (or Kimo if playing as Abqarino) standing ready as interactive Co-op Buddy
    const buddyIsAbqarino = this.character.id !== 'abqarino';
    const rig = createCharacterMesh({
      jacket: buddyIsAbqarino ? 0x0f766e : 0xd95f18,
      shirt: buddyIsAbqarino ? 0xf59e0b : 0x18181b,
      pants: 0x1e293b,
      skin: 0xd49a6a,
      hair: 0x111827,
      sunglasses: true,
      castShadow: true,
    });
    rig.weaponMeshes.smg.visible = true;
    const bx = -22;
    const bz = -46;
    rig.group.position.set(bx, 0, bz);
    this.scene.add(rig.group);

    this.buddyNpc = {
      id: 'buddy-abqarino',
      rig,
      x: bx,
      z: bz,
      yaw: 0,
      speed: 6.4,
      walkPhase: 0,
      hp: 999,
      dead: false,
      fallProgress: 0,
      deadTimer: 0,
      isHostile: false,
      isPolice: false,
      isBuddy: true,
      shootCooldown: 0,
      fleeTimer: 0,
      turnTimer: 999,
    };
  }

  private syncEquippedWeaponMesh() {
    (Object.keys(this.playerRig.weaponMeshes) as WeaponId[]).forEach((wid) => {
      this.playerRig.weaponMeshes[wid].visible = wid === this.activeWeapon;
    });
  }

  private createVehicle(
    id: string,
    kind: VehicleKind,
    color: number,
    x: number,
    z: number,
    yaw: number,
    isTraffic: boolean,
    trafficDir = 0,
    brandIdx = 0,
  ): VehicleEntity {
    const brandSlot =
      kind === 'police'
        ? undefined
        : brandIdx % 2 === 0
          ? this.textures.brandAssets.logoA
          : this.textures.brandAssets.logoE;

    const rig = createVehicleMesh(kind, color, this.city.pool, brandSlot);
    rig.group.position.set(x, 0, z);
    rig.group.rotation.y = yaw;
    this.scene.add(rig.group);

    const spec = {
      sports: { maxSpeed: 31, accel: 12.5 },
      muscle: { maxSpeed: 29, accel: 11.5 },
      police: { maxSpeed: 30, accel: 12.0 },
      taxi: { maxSpeed: 25, accel: 9.5 },
      suv: { maxSpeed: 24, accel: 9.0 },
      bike: { maxSpeed: 34, accel: 14.5 },
    }[kind];

    const ent: VehicleEntity = {
      id,
      kind,
      name: VEHICLE_NAMES[kind][this.language],
      rig,
      x,
      y: 0,
      z,
      vy: 0,
      yaw,
      speed: 0,
      prevSpeed: 0,
      chassisPitch: 0,
      chassisRoll: 0,
      maxSpeed: spec.maxSpeed,
      accel: spec.accel,
      hp: 100,
      exploded: false,
      smokeTimer: 0,
      deployedCops: 0,
      isTraffic,
      isPolice: kind === 'police',
      trafficDir,
      flashTimer: 0,
    };
    this.vehicles.push(ent);
    return ent;
  }

  private spawnInitialVehicles() {
    this.createVehicle('hero-sports', 'sports', 0xf97316, -19, -52, Math.PI / 2, false, 0, 0);
    this.createVehicle('hero-bike', 'bike', 0xef4444, -24, -46, Math.PI / 4, false, 0, 1);
    this.createVehicle('hero-muscle', 'muscle', 0x2563eb, 14, -52, -Math.PI / 2, false, 0, 1);
    this.createVehicle('hero-suv', 'suv', 0x10b981, 28, 72, 0, false, 0, 0);
    this.createVehicle('hero-taxi', 'taxi', 0xfacc15, -52, -16, 0, false, 0, 1);
    this.createVehicle('hero-sports-2', 'sports', 0xec4899, 84, -14, Math.PI, false, 0, 0);
    this.createVehicle('hero-bike-2', 'bike', 0x14b8a6, -84, -52, 0, false, 0, 1);

    const palette = [0xef4444, 0x3b82f6, 0x10b981, 0xeab308, 0xa855f7, 0xf8fafc, 0x64748b];
    const kinds: VehicleKind[] = ['taxi', 'suv', 'muscle', 'sports', 'bike'];
    for (let i = 0; i < 10; i++) {
      const roadVal = ROAD_CENTERS[i % ROAD_CENTERS.length];
      const along = -95 + ((i * 37) % 190);
      const horizontal = i % 2 === 0;
      const dir = horizontal ? (i % 4 === 0 ? 1 : 3) : i % 4 === 1 ? 0 : 2;
      const laneOffset = dir === 0 || dir === 3 ? -2.8 : 2.8;
      const x = horizontal ? along : roadVal + laneOffset;
      const z = horizontal ? roadVal + laneOffset : along;
      const yaw = [0, Math.PI / 2, Math.PI, -Math.PI / 2][dir];
      const kind = kinds[i % kinds.length];
      this.createVehicle(`traffic-${i}`, kind, palette[i % palette.length], x, z, yaw, true, dir, i);
    }
  }

  private spawnSingleNpc(
    idx: number,
    options?: { isHostile?: boolean; isPolice?: boolean; nearX?: number; nearZ?: number },
  ): PedEntity {
    const jacketColors = [0x0ea5e9, 0xf43f5e, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xe2e8f0];
    const pantsColors = [0x1e293b, 0x334155, 0x475569, 0x0f172a];
    const isPolice = Boolean(options?.isPolice);
    const isHostile = Boolean(options?.isHostile) || (!isPolice && idx % 6 === 0);

    let x = options?.nearX;
    let z = options?.nearZ;
    if (x === undefined || z === undefined) {
      const road = ROAD_CENTERS[idx % ROAD_CENTERS.length];
      const side = idx % 2 === 0 ? 7.6 : -7.6;
      const posAlong = -100 + ((idx * 29) % 200);
      const horizontal = idx % 3 !== 0;
      x = horizontal ? posAlong : road + side;
      z = horizontal ? road + side : posAlong;
    }

    const rig = createCharacterMesh({
      jacket: isPolice ? 0x1e3a8a : isHostile ? 0x7f1d1d : jacketColors[idx % jacketColors.length],
      shirt: isPolice ? 0x0f172a : isHostile ? 0x18181b : 0xf8fafc,
      pants: isPolice ? 0x0f172a : pantsColors[idx % pantsColors.length],
      skin: idx % 2 === 0 ? 0xd9a273 : 0xb57a4c,
      hair: 0x1c1917,
      sunglasses: idx % 4 === 0 || isHostile || isPolice,
      isHostile,
      isPolice,
    });
    if (isHostile || isPolice) {
      rig.weaponMeshes.pistol.visible = true;
    }
    rig.group.position.set(x, 0, z);
    this.scene.add(rig.group);
    const ped: PedEntity = {
      id: `ped-${Date.now()}-${idx}-${Math.random()}`,
      rig,
      x,
      z,
      yaw: Math.random() * Math.PI * 2,
      speed: isPolice ? 4.2 : 2.1 + Math.random() * 1.1,
      walkPhase: Math.random() * 10,
      hp: isPolice ? 95 : isHostile ? 80 : 45,
      dead: false,
      fallProgress: 0,
      deadTimer: 0,
      isHostile,
      isPolice,
      shootCooldown: 1.1,
      fleeTimer: 0,
      turnTimer: 2 + Math.random() * 4,
    };
    this.peds.push(ped);
    return ped;
  }

  private spawnPedestrians() {
    for (let i = 0; i < 18; i++) {
      this.spawnSingleNpc(i);
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.postFx?.setSize(w, h, this.renderer.getPixelRatio() * this.renderScale);
    this.reflection?.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    soundEngine.unlock();
    const code = e.code;
    this.keys.add(code);

    if (code === 'Escape' || code === 'KeyP') {
      this.onPauseRequest();
      return;
    }
    if (this.paused || this.isWasted) return;

    if (code === 'KeyF') this.toggleVehicleEntry();
    else if (code === 'KeyE') this.handleInteractKey();
    else if (code === 'KeyG') this.toggleBuddyFollow();
    else if (code === 'KeyC') this.cycleDriveCameraMode();
    else if (code === 'KeyV') this.toggleAimMode();
    else if (code === 'KeyR') this.cycleRadio();
    else if (code === 'KeyT') this.cycleTimeOfDay();
    else if (code === 'KeyH') this.honkHorn();
    else if (code === 'KeyJ') this.triggerAction();
    else if (code === 'Digit1') this.setWeapon('melee');
    else if (code === 'Digit2') this.setWeapon('pistol');
    else if (code === 'Digit3') this.setWeapon('smg');
    else if (code === 'Digit4') this.setWeapon('shotgun');
    else if (code === 'Digit5') this.setWeapon('rifle');
    else if (code === 'Digit6') this.setWeapon('rpg');
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handlePointerDown = (e: PointerEvent) => {
    soundEngine.unlock();
    if (this.paused || this.isWasted) return;
    if (e.button === 2) {
      this.rightMouseAiming = true;
      this.draggingCam = true;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.pointerMoved = false;
      this.emitHud();
      return;
    }
    if (e.button === 0) {
      this.draggingCam = true;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.pointerMoved = false;
      this.mouseFiring = e.pointerType !== 'touch';
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.draggingCam) return;
    const dx = e.clientX - this.pointerDownX;
    const dy = e.clientY - this.pointerDownY;
    if (Math.hypot(dx, dy) > 5) this.pointerMoved = true;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;

    if (this.drivenVehicle) {
      this.driveCamRelYaw -= dx * 0.0085;
      this.driveCamRecenterDelay = 2.0;
      this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * 0.0038, 0.08, 0.65);
    } else {
      const sens = this.isAimActive() ? 0.0052 : 0.0082;
      this.cameraOrbitYaw -= dx * sens;
      this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * (sens * 0.55), -0.15, 0.72);
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (e.button === 2) {
      this.rightMouseAiming = false;
      this.draggingCam = false;
      this.emitHud();
      return;
    }
    if (this.draggingCam && !this.pointerMoved && e.pointerType !== 'touch' && !this.drivenVehicle && !this.paused && !this.isWasted) {
      this.triggerAction();
    }
    this.draggingCam = false;
    this.mouseFiring = false;
  };

  public toggleBuddyFollow() {
    this.buddyActive = !this.buddyActive;
    const bName = this.getBuddyName();
    if (this.buddyActive && this.buddyNpc) {
      // Bring buddy right beside player if far away
      const px = this.getPlayerPosX();
      const pz = this.getPlayerPosZ();
      if (Math.hypot(this.buddyNpc.x - px, this.buddyNpc.z - pz) > 25) {
        const col = this.resolveBuildingCollision(px + 2.8, pz + 2.8, 0.5);
        this.buddyNpc.x = col.x;
        this.buddyNpc.z = col.z;
      }
      this.speak(
        bName,
        this.language === 'ar' ? 'جيتلك يا صاحبي! ضهرك في أمان دلوقتي، يلا بينا!' : 'Right behind you, partner! Let’s handle this together!',
        '#14b8a6',
        3.5,
      );
    } else {
      this.speak(
        bName,
        this.language === 'ar' ? 'تمام، هستناك هنا في الساحة لو احتجتني.' : 'Got it, I will hold down the block until you call!',
        '#14b8a6',
        3.0,
      );
    }
    this.emitHud();
  }

  public exportSaveState(): SavedGameState {
    return {
      version: 1,
      characterId: this.character.id,
      cash: this.cash,
      respect: this.respect,
      level: this.currentLevel,
      health: Math.round(this.health),
      armor: Math.round(this.armor),
      activeWeapon: this.activeWeapon,
      radioStation: this.radioStation,
      timeOfDay: this.timeOfDay,
      storyChapter: this.storyChapter,
      completedMissionIds: [...this.completedMissionIds],
      playerX: Math.round(this.getPlayerPosX() * 10) / 10,
      playerZ: Math.round(this.getPlayerPosZ() * 10) / 10,
      stats: { ...this.stats },
      savedAt: Date.now(),
    };
  }

  public applySaveState(save: SavedGameState, relocatePlayer = true) {
    this.cash = save.cash;
    this.respect = save.respect;
    this.currentLevel = calculateLevel(this.respect);
    this.health = Math.min(this.maxHealth, Math.max(15, save.health));
    this.armor = save.armor;
    this.activeWeapon = save.activeWeapon;
    this.radioStation = save.radioStation;
    this.storyChapter = save.storyChapter;
    this.completedMissionIds = [...save.completedMissionIds];
    this.stats = { ...save.stats };
    this.applyTimeOfDay(save.timeOfDay);

    const col = this.resolveBuildingCollision(save.playerX, save.playerZ, 0.65);
    this.playerX = col.x;
    this.playerZ = col.z;

    if (relocatePlayer) {
      if (this.drivenVehicle) {
        this.drivenVehicle = null;
        this.playerRig.group.visible = true;
      }
      this.playerRig.group.position.set(this.playerX, 0, this.playerZ);
      this.syncEquippedWeaponMesh();
      soundEngine.setRadioStation(this.radioStation);
      this.emitHud();
    }
  }

  private triggerAutoSave() {
    if (this.onAutoSave) {
      this.onAutoSave(this.exportSaveState());
    }
  }

  public setPaused(p: boolean) {
    this.paused = p;
    if (p) {
      this.keys.clear();
      this.mouseFiring = false;
      this.touchFiring = false;
      soundEngine.stopEngine();
      this.triggerAutoSave();
    }
  }

  public setLanguage(lang: Language) {
    this.language = lang;
    this.vehicles.forEach((v) => {
      v.name = VEHICLE_NAMES[v.kind][lang];
    });
    this.emitHud();
  }

  public setWeapon(w: WeaponId) {
    this.activeWeapon = w;
    this.syncEquippedWeaponMesh();
    this.emitHud();
  }

  public cycleWeapon(dir: 1 | -1 = 1) {
    const order: WeaponId[] = ['melee', 'pistol', 'smg', 'shotgun', 'rifle', 'rpg'];
    const idx = order.indexOf(this.activeWeapon);
    const next = order[(idx + dir + order.length) % order.length];
    this.setWeapon(next);
  }

  public cycleRadio() {
    const order: RadioStationId[] = ['cairo', 'synthwave', 'funk', 'off'];
    const next = order[(order.indexOf(this.radioStation) + 1) % order.length];
    this.radioStation = next;
    soundEngine.setRadioStation(next);
    this.emitHud();
  }

  public cycleTimeOfDay() {
    const order: TimeOfDay[] = ['sunset', 'day', 'night'];
    const next = order[(order.indexOf(this.timeOfDay) + 1) % order.length];
    this.applyTimeOfDay(next);
    this.emitHud();
  }

  public setTimeOfDay(mode: TimeOfDay) {
    this.applyTimeOfDay(mode);
    this.emitHud();
  }

  public honkHorn() {
    if (!this.drivenVehicle) return;
    soundEngine.playHorn(this.drivenVehicle.isPolice);
  }

  public setTouchInput(x: number, y: number, boost: boolean) {
    this.touchInput.x = x;
    this.touchInput.y = y;
    this.touchInput.boost = boost;
  }

  public setTouchFire(firing: boolean) {
    this.touchFiring = firing;
    if (firing) {
      soundEngine.unlock();
      this.triggerAction();
    }
  }

  public setTouchAim(aiming: boolean) {
    this.touchAiming = aiming;
    this.emitHud();
  }

  public toggleAimMode() {
    if (this.drivenVehicle) return;
    this.isAimingToggle = !this.isAimingToggle;
    this.emitHud();
  }

  private isAimActive(): boolean {
    return !this.drivenVehicle && (this.isAimingToggle || this.rightMouseAiming || this.touchAiming);
  }

  public cycleDriveCameraMode() {
    const order: DriveCameraMode[] = ['chase', 'wide', 'hood'];
    this.driveCamMode = order[(order.indexOf(this.driveCamMode) + 1) % order.length];
    this.driveCamRelYaw = 0;
    const labels: Record<DriveCameraMode, { en: string; ar: string }> = {
      chase: { en: 'Chase Camera', ar: 'زاوية قريبة خلف العربية' },
      wide: { en: 'Wide Panoramic Camera', ar: 'زاوية بانوراما واسعة' },
      hood: { en: 'Hood First-Person View', ar: 'منظور الكبوت الأمامي' },
    };
    this.showBanner(labels[this.driveCamMode][this.language], 'info', 1.6);
    this.emitHud();
  }

  public setTouchJumpOrDrift(active: boolean) {
    if (active) this.keys.add('Space');
    else this.keys.delete('Space');
  }

  private getActiveInteriorPrompt(): InteriorInteractPrompt | null {
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();

    if (this.drivenVehicle) {
      for (const g of this.city.garagePads) {
        if (Math.hypot(g.x - px, g.z - pz) < 5.5) {
          return {
            shopId: g.id,
            shopName: g.name,
            roleTitle: { en: 'Drive-In Auto Service & Nitro', ar: 'سمكرة، دهان، وصيانة فورية' },
            options: [
              {
                id: 'repair-car',
                label: { en: 'Full Body & Engine Repair', ar: 'سمكرة وتصليح العربية 100%' },
                cost: 80,
                effectLabel: { en: '100% Vehicle HP', ar: 'صحة 100%' },
              },
              {
                id: 'paint-nitro',
                label: { en: 'Custom Metallic Paint + Tune', ar: 'رش لون جديد + تظبيط' },
                cost: 140,
                effectLabel: { en: 'New Paint + 100% HP', ar: 'لون جديد + تصليح' },
              },
            ],
          };
        }
      }
      return null;
    }

    if (this.currentInterior) {
      return {
        shopId: this.currentInterior.id,
        shopName: this.currentInterior.name,
        roleTitle: this.currentInterior.roleTitle,
        isSafehouse: this.currentInterior.isSafehouse,
        options: this.currentInterior.options,
      };
    }

    return null;
  }

  public executeShopOption(shopId: string, optionId: string) {
    if (this.paused || this.isWasted) return;

    if (shopId === 'hereef-garage' && this.drivenVehicle) {
      const cost = optionId === 'paint-nitro' ? 140 : 80;
      if (this.cash < cost) {
        this.showBanner(this.language === 'ar' ? 'مش معاك فلوس كفاية!' : 'Not enough cash!', 'alert', 2);
        return;
      }
      this.cash -= cost;
      const v = this.drivenVehicle;
      v.hp = 100;
      if (optionId === 'paint-nitro') {
        const colors = [0xef4444, 0x0ea5e9, 0x10b981, 0xf59e0b, 0xa855f7, 0xec4899, 0xf8fafc];
        const nextHex = colors[Math.floor(Math.random() * colors.length)];
        v.rig.bodyMat.color.setHex(nextHex);
        this.spawnBurst(v.x, 1.1, v.z, nextHex, 14, 7);
        this.showBanner(this.language === 'ar' ? 'لون جديد والعربية رجعت وكالة!' : 'Fresh Paint & Full Repair!', 'success', 2.5);
      } else {
        this.spawnBurst(v.x, 1.1, v.z, 0xfbbf24, 10, 6);
        this.showBanner(this.language === 'ar' ? 'العربية اتصلحت 100%!' : 'Vehicle Repaired 100%!', 'success', 2.2);
      }
      soundEngine.playAction('repair');
      this.speak(
        this.language === 'ar' ? 'الأسطى حريف' : 'Master Hereef',
        this.language === 'ar' ? 'اتكل على الله يا وحش، المكنة بتزأر تاني!' : 'Engine purring like brand new, boss!',
        '#f59e0b',
        3.2,
      );
      this.triggerAutoSave();
      this.emitHud();
      return;
    }

    const interior = this.city.interiors.find((item) => item.id === shopId);
    const opt = interior?.options.find((o) => o.id === optionId);
    if (!interior || !opt) return;

    if (this.cash < opt.cost) {
      this.showBanner(this.language === 'ar' ? 'مش معاك فلوس كفاية!' : 'Not enough cash!', 'alert', 2.2);
      return;
    }
    this.cash -= opt.cost;

    if (optionId === 'rest-save') {
      this.health = this.maxHealth;
      soundEngine.playAction('pickup');
      this.showBanner(this.language === 'ar' ? 'استريحت 100% وتم حفظ لعبك!' : 'Rested 100% & Game Saved!', 'success', 2.6);
      this.speak(
        this.character.name[this.language],
        this.language === 'ar' ? 'نومة سريعة في البيت ترد الروح. يلا ننزل الشارع!' : 'Feeling fresh back at the safehouse. Ready to roll!',
        this.character.accentHex,
        3.2,
      );
    } else if (optionId === 'stash-armor') {
      this.armor = Math.min(100, this.armor + 65);
      soundEngine.playAction('pickup');
      this.showBanner(this.language === 'ar' ? '+65 درع حماية من الدولاب' : '+65 Safehouse Armor', 'info', 2.2);
    } else if (optionId === 'home-stash-rifle') {
      this.setWeapon(this.activeWeapon === 'rifle' ? 'smg' : 'rifle');
      soundEngine.playAction('pickup');
      this.showBanner(this.language === 'ar' ? 'استلمت سلاحك من خزنة البيت!' : 'Equipped Weapon from Stash!', 'gold', 2.2);
    } else if (optionId === 'buy-armor') {
      this.armor = 100;
      soundEngine.playAction('pickup');
      this.showBanner(this.language === 'ar' ? 'درع كامل 100%!' : 'Full Armor 100%!', 'info', 2.4);
      this.speak(
        interior.name[this.language],
        this.language === 'ar' ? 'درع أصلي ضد الرصاص يا بطل، خلي بالك من نفسك.' : 'Military grade Kevlar — stay sharp out there!',
        '#f87171',
        3.2,
      );
    } else if (optionId === 'buy-rpg-equip') {
      this.armor = Math.min(100, this.armor + 50);
      this.setWeapon('rpg');
      soundEngine.playAction('pickup');
      this.showBanner(this.language === 'ar' ? 'استلمت قاذف RPG + 50 درع!' : 'RPG Equipped + 50 Armor!', 'gold', 2.6);
    } else if (optionId === 'hack-wanted') {
      this.wantedStars = 0;
      this.wantedHideTimer = 0;
      soundEngine.setPoliceSiren(false);
      soundEngine.playAction('mission');
      this.showBanner(this.language === 'ar' ? 'هاك عبقرينو مسح كل نجوم الشرطة!' : 'Wanted Stars Cleared by Tech Hack!', 'success', 2.8);
      this.speak(
        this.getBuddyName(),
        this.language === 'ar' ? 'شيلت ملفك من رادار الدورية! تقدر تمشي في أمان.' : 'Wiped you clean off police radar, partner!',
        '#2dd4bf',
        3.4,
      );
    } else if (optionId === 'tech-boost') {
      this.health = Math.min(this.maxHealth, this.health + 80);
      this.armor = Math.min(100, this.armor + 60);
      soundEngine.playAction('pickup');
      this.showBanner(this.language === 'ar' ? '+80 صحة و +60 درع!' : '+80 HP & +60 Armor!', 'success', 2.4);
    } else if (optionId === 'cafe-coffee') {
      this.health = Math.min(this.maxHealth, this.health + 45);
      soundEngine.playAction('repair');
      this.showBanner(this.language === 'ar' ? '+45 صحة · قهوة مظبوطة' : '+45 HP · Fresh Coffee', 'success', 2.2);
    } else if (optionId === 'cafe-feast') {
      this.health = this.maxHealth;
      soundEngine.playAction('repair');
      this.showBanner(this.language === 'ar' ? 'صحتك رجعت 100%!' : 'Full Health 100%!', 'success', 2.4);
      this.speak(
        this.getPartnerName(),
        this.language === 'ar' ? 'ألف هنا وشفا يا نجم! أحلى قاعدة في كافيه أصيلة.' : 'Best meal on the Corniche — enjoy!',
        '#ec4899',
        3.2,
      );
    } else if (optionId === 'koshary-bowl') {
      this.health = Math.min(this.maxHealth, this.health + 60);
      soundEngine.playAction('repair');
      this.showBanner(this.language === 'ar' ? '+60 صحة · كشري بالدقة!' : '+60 HP · Royal Koshary!', 'success', 2.2);
    } else if (optionId === 'koshary-tagen') {
      this.health = this.maxHealth;
      this.armor = Math.min(100, this.armor + 25);
      soundEngine.playAction('repair');
      this.showBanner(this.language === 'ar' ? 'صحة 100% + 25 درع!' : 'Full Health + 25 Armor!', 'success', 2.4);
      this.speak(
        interior.name[this.language],
        this.language === 'ar' ? 'أحلى طاجن لحمة من إيد السلطان، بالهنا!' : 'Piping hot tagen from the Sultan kitchen!',
        '#fbbf24',
        3.2,
      );
    }

    this.triggerAutoSave();
    this.emitHud();
  }

  public handleInteractKey() {
    const prompt = this.getActiveInteriorPrompt();
    if (prompt && prompt.options.length > 0) {
      this.executeShopOption(prompt.shopId, prompt.options[0].id);
      return;
    }
    if (this.tryBuyFood()) return;
    this.tryStartNearbyMission();
  }

  public tryBuyFood(): boolean {
    if (this.drivenVehicle) return false;
    for (const r of this.city.restaurants) {
      if (Math.hypot(r.x - this.playerX, r.z - this.playerZ) < 3.4) {
        if (this.cash < r.cost) {
          this.showBanner(this.language === 'ar' ? 'مش معاك فلوس كفاية!' : 'Not enough cash!', 'alert', 2);
          return true;
        }
        this.cash -= r.cost;
        this.health = Math.min(this.maxHealth, this.health + r.heal);
        soundEngine.playAction('repair');
        this.showBanner(`+${r.heal} صحة`, 'success', 2);
        this.speak(
          r.name[this.language],
          this.language === 'ar' ? 'ألف هنا وشفا يا نجم! وجبة بلدي ترد الروح.' : 'Fresh off the grill — enjoy your meal, boss!',
          '#22c55e',
          3.2,
        );
        this.triggerAutoSave();
        this.emitHud();
        return true;
      }
    }
    return false;
  }

  public toggleVehicleEntry() {
    if (this.drivenVehicle) {
      const v = this.drivenVehicle;
      const exitCol = this.resolveBuildingCollision(v.x - Math.cos(v.yaw) * 2.2, v.z + Math.sin(v.yaw) * 2.2, 0.55);
      this.playerX = exitCol.x;
      this.playerZ = exitCol.z;
      this.playerY = 0;
      this.playerYaw = v.yaw;
      this.playerRig.group.visible = true;
      this.playerRig.group.position.set(this.playerX, 0, this.playerZ);

      if (this.buddyActive && this.buddyNpc) {
        const bCol = this.resolveBuildingCollision(v.x + Math.cos(v.yaw) * 2.2, v.z - Math.sin(v.yaw) * 2.2, 0.5);
        this.buddyNpc.x = bCol.x;
        this.buddyNpc.z = bCol.z;
        this.buddyNpc.rig.group.visible = true;
        this.buddyNpc.rig.group.position.set(bCol.x, 0, bCol.z);
      }

      v.speed *= 0.5;
      this.drivenVehicle = null;
      soundEngine.playAction('door');
      soundEngine.stopEngine();
      this.emitHud();
      return;
    }

    let best: VehicleEntity | null = null;
    let bestDist = 4.8;
    for (const v of this.vehicles) {
      if (v.exploded) continue;
      const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    if (!best) return;

    if (best.isTraffic) {
      best.isTraffic = false;
      this.addWanted(1);
      this.speak(
        this.language === 'ar' ? 'سواق الغلابة' : 'Angry Driver',
        this.language === 'ar' ? 'يا عم انت بتسحب عربيتي كده عادي؟!' : 'Hey! You just took my ride!',
        '#f87171',
        3.2,
      );
    } else if (best.kind === 'sports' || best.kind === 'bike') {
      this.speak(
        this.character.name[this.language],
        this.language === 'ar' ? 'الوحش ده بتاعنا دلوقتي! اربط الحزام.' : 'Pure horsepower! Let’s roll.',
        this.character.accentHex,
        2.8,
      );
    }

    if (!this.drivenIds.has(best.id)) {
      this.drivenIds.add(best.id);
      this.stats.carsDriven = this.drivenIds.size;
    }
    this.drivenVehicle = best;
    this.driveCamRelYaw = 0;
    this.driveCamRecenterDelay = 0;
    this.smoothedDriveCamYaw = best.yaw + Math.PI;
    this.isAimingToggle = false;
    this.rightMouseAiming = false;
    this.touchAiming = false;
    this.playerRig.group.visible = false;
    if (this.buddyActive && this.buddyNpc) {
      this.buddyNpc.rig.group.visible = false;
    }
    soundEngine.playAction('door');
    this.emitHud();
  }

  private spawnPooledProjectile(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    yaw: number,
    life: number,
    damage: number,
    color: number,
    explosive: boolean,
    fromEnemy: boolean,
    fromBuddy: boolean,
  ) {
    const p = this.projectilePool[this.projectileCursor];
    this.projectileCursor = (this.projectileCursor + 1) % MAX_PROJECTILES;

    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.damage = damage;
    p.explosive = explosive;
    p.fromEnemy = fromEnemy;
    p.fromBuddy = fromBuddy;

    p.mesh.geometry = explosive ? this.sharedRocketGeo : this.sharedBulletGeo;
    (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    p.mesh.position.set(x, y, z);
    p.mesh.rotation.y = yaw;
    p.mesh.visible = true;
  }

  public triggerAction() {
    if (this.actionCooldown > 0 || this.isWasted || this.paused) return;

    if (this.drivenVehicle) {
      this.honkHorn();
      return;
    }

    soundEngine.playWeaponFire(this.activeWeapon);
    this.playerRig.rightArm.rotation.x = -1.48;

    const dmgMul = this.character.stats.damageMultiplier ?? 1.0;

    // Face aimed target or camera crosshair direction before shooting
    const camFwdYaw = this.cameraOrbitYaw + Math.PI;
    if (this.aimTarget) {
      this.playerYaw = Math.atan2(this.aimTarget.x - this.playerX, this.aimTarget.z - this.playerZ);
    } else if (this.isAimActive() || this.mouseFiring || this.touchFiring) {
      this.playerYaw = camFwdYaw;
    }

    if (this.activeWeapon === 'melee') {
      this.actionCooldown = 0.36;
      for (const ped of this.peds) {
        if (ped.dead) continue;
        const d = Math.hypot(ped.x - this.playerX, ped.z - this.playerZ);
        if (d < 2.75) {
          this.damagePed(ped, Math.round(35 * dmgMul), Math.sin(this.playerYaw), Math.cos(this.playerYaw));
        }
      }
      return;
    }

    // Gunfire scares nearby civilians so they panic & flee!
    for (const ped of this.peds) {
      if (!ped.dead && !ped.isHostile && !ped.isPolice && !ped.isPartner && !ped.isBuddy) {
        const d = Math.hypot(ped.x - this.playerX, ped.z - this.playerZ);
        if (d < 28) {
          ped.fleeTimer = 5.5;
          ped.yaw = Math.atan2(ped.x - this.playerX, ped.z - this.playerZ);
        }
      }
    }

    const specs: Record<
      Exclude<WeaponId, 'melee'>,
      { cd: number; speed: number; dmg: number; pellets: number; spread: number; color: number; explosive: boolean }
    > = {
      pistol: { cd: 0.26, speed: 56, dmg: 26, pellets: 1, spread: 0.02, color: 0xfef08a, explosive: false },
      smg: { cd: 0.1, speed: 58, dmg: 16, pellets: 1, spread: 0.06, color: 0xfbbf24, explosive: false },
      shotgun: { cd: 0.62, speed: 50, dmg: 22, pellets: 5, spread: 0.2, color: 0xf97316, explosive: false },
      rifle: { cd: 0.13, speed: 68, dmg: 24, pellets: 1, spread: 0.025, color: 0x38bdf8, explosive: false },
      rpg: { cd: 1.05, speed: 36, dmg: 120, pellets: 1, spread: 0, color: 0xef4444, explosive: true },
    };

    const s = specs[this.activeWeapon];
    this.actionCooldown = s.cd;
    this.muzzleFlashTimer = 0.06;
    this.muzzleFlashMesh.visible = true;

    const sy = this.playerY + 1.32;
    const sx = this.playerX + Math.sin(this.playerYaw) * 0.95;
    const sz = this.playerZ + Math.cos(this.playerYaw) * 0.95;
    this.spawnBurst(sx, sy, sz, s.color, 3, 4);

    // Ballistic vertical pitch toward locked target or subtle camera pitch
    let pitchSlope = -Math.sin(this.cameraPitch) * 0.35;
    if (this.aimTarget) {
      const dx = this.aimTarget.x - sx;
      const dy = this.aimTarget.y - sy;
      const dz = this.aimTarget.z - sz;
      const horiz = Math.max(0.5, Math.hypot(dx, dz));
      pitchSlope = dy / horiz;
    }

    const aimTightness = this.isAimActive() ? 0.35 : 1.0;

    for (let i = 0; i < s.pellets; i++) {
      const yaw = this.playerYaw + (Math.random() - 0.5) * s.spread * aimTightness;
      const horizSpeed = s.speed;
      const vy = THREE.MathUtils.clamp(pitchSlope * horizSpeed, -18, 18);
      this.spawnPooledProjectile(
        sx,
        sy,
        sz,
        Math.sin(yaw) * horizSpeed,
        vy,
        Math.cos(yaw) * horizSpeed,
        yaw,
        s.explosive ? 1.8 : 0.95,
        Math.round(s.dmg * dmgMul),
        s.color,
        s.explosive,
        false,
        false,
      );
    }

    if (this.activeWeapon === 'rpg') {
      this.addWanted(1);
    }
  }

  private addRespect(amount: number) {
    if (amount <= 0) return;
    this.respect += amount;
    const newLevel = calculateLevel(this.respect);
    if (newLevel > this.currentLevel) {
      this.currentLevel = newLevel;
      soundEngine.playAction('mission');
      this.showBanner(
        this.language === 'ar' ? `ترقية! وصلت للمستوى ${newLevel}` : `Level Up! Reached Level ${newLevel}`,
        'gold',
        3.5,
      );
    }
  }

  private damagePed(ped: PedEntity, amount: number, dirX: number, dirZ: number) {
    if (ped.dead || ped.isPartner || ped.isBuddy) return;
    ped.hp -= amount;
    this.spawnBurst(ped.x, 1.25, ped.z, 0xef4444, 5, 7);

    if (ped.hp <= 0) {
      ped.dead = true;
      ped.fallProgress = 0;
      ped.deadTimer = 9.0;
      this.stats.takedowns += 1;
      this.addRespect(ped.isHostile || ped.isPolice ? 55 : 15);
      this.addWanted(ped.isHostile ? 0 : 1);

      const dropMesh = createPickupMesh('cash');
      dropMesh.position.set(ped.x, 0.65, ped.z);
      this.scene.add(dropMesh);
      this.city.pickups.push({
        id: `drop-${Date.now()}-${Math.random()}`,
        kind: 'cash',
        x: ped.x,
        z: ped.z,
        mesh: dropMesh,
        cooldown: 0,
        temporary: true,
        value: ped.isPolice ? 180 : ped.isHostile ? 140 : 65,
      });

      if ((this.activeMission?.id === 'sweep' || this.activeMission?.id === 'coop-hack') && ped.isHostile) {
        this.activeMission.progress += 1;
        if (this.activeMission.progress >= this.activeMission.total) {
          this.completeMission();
        }
      }
    } else {
      ped.x += dirX * 0.45;
      ped.z += dirZ * 0.45;
      if (!ped.isHostile && !ped.isPolice) {
        ped.fleeTimer = 5.0;
        ped.yaw = Math.atan2(ped.x - this.playerX, ped.z - this.playerZ);
        this.addWanted(1);
      }
    }
  }

  private damageVehicle(v: VehicleEntity, amount: number) {
    if (v.exploded) return;
    v.hp = Math.max(0, v.hp - amount);
    if (v.hp <= 0) {
      v.exploded = true;
      v.speed = 0;
      v.vy = 6.5;
      v.y = 0.25;
      v.rig.bodyMat.color.setHex(0x18181b);
      v.rig.headlights.emissiveIntensity = 0;
      this.triggerExplosion(v.x, v.z);
      if (this.drivenVehicle === v) {
        this.damagePlayer(45);
        this.toggleVehicleEntry();
      }
    }
  }

  private triggerExplosion(x: number, z: number) {
    soundEngine.playExplosion();
    this.spawnBurst(x, 1.3, z, 0xf97316, 18, 12);
    this.spawnBurst(x, 2.0, z, 0xfef08a, 12, 10);
    this.spawnBurst(x, 2.4, z, 0x334155, 10, 6);

    for (const ped of this.peds) {
      if (ped.dead || ped.isPartner || ped.isBuddy) continue;
      const d = Math.hypot(ped.x - x, ped.z - z);
      if (d < 9.0) {
        this.damagePed(ped, 115, (ped.x - x) / (d + 0.1), (ped.z - z) / (d + 0.1));
      }
    }

    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < 9.5 && !v.exploded) {
        v.vy = 7.5;
        v.y = 0.2;
        if (d < 6.5 && v.hp > 0) {
          this.damageVehicle(v, 70);
        }
      }
    }
  }

  private addWanted(delta: number) {
    if (delta <= 0) return;
    const prev = this.wantedStars;
    const next = Math.min(5, this.wantedStars + delta);
    if (next > prev) {
      this.wantedStars = next;
      this.wantedHideTimer = 0;
      this.ensurePolicePursuit();
      if (prev === 0) {
        this.speak(
          this.language === 'ar' ? 'بلاغ الشرطة' : 'KTA Police Dispatch',
          this.language === 'ar'
            ? 'الكل يتحرك! الدوريات في الطريق لمحاصرة المشتبه فيه!'
            : 'All units respond! Patrol cars moving in to intercept suspect!',
          '#38bdf8',
          3.8,
        );
      }
    }
  }

  private ensurePolicePursuit() {
    const policeCount = this.vehicles.filter((v) => v.isPolice && !v.isTraffic && !v.exploded).length;
    const needed = Math.min(3, Math.ceil(this.wantedStars / 2));
    for (let i = policeCount; i < needed; i++) {
      const angle = Math.random() * Math.PI * 2;
      const px = THREE.MathUtils.clamp(this.getPlayerPosX() + Math.cos(angle) * 58, -WORLD_LIMIT, WORLD_LIMIT);
      const pz = THREE.MathUtils.clamp(this.getPlayerPosZ() + Math.sin(angle) * 58, -WORLD_LIMIT, WORLD_LIMIT);
      this.createVehicle(`cop-${Date.now()}-${i}`, 'police', 0x0f172a, px, pz, 0, false);
    }
  }

  public tryStartNearbyMission() {
    if (this.activeMission) return;
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    for (const m of this.city.missionSpots) {
      if (Math.hypot(m.x - px, m.z - pz) < 5.2) {
        this.startMission(m.id);
        return;
      }
    }
  }

  private startMission(id: string) {
    this.clearMissionMarkers();
    const partnerName = this.getPartnerName();
    const buddyName = this.getBuddyName();

    if (id === 'story') {
      if (this.storyChapter === 1) {
        this.spawnMissionCheckpoints([{ x: 76, z: -26 }], 0xec4899);
        this.activeMission = {
          id: 'story-1',
          isStory: true,
          title: { en: `Chapter 1: Meet ${partnerName}`, ar: `القصة 1: ميعاد مع ${partnerName}` },
          objective: { en: `Drive to ${partnerName}'s Corniche Café`, ar: `روح عند ${partnerName} في كافيه الكورنيش` },
          progress: 0,
          total: 1,
          timeLeft: 90,
          rewardCash: 900,
        };
        this.speak(
          partnerName,
          this.language === 'ar'
            ? `مستنياك في الكافيه يا ${this.character.name.ar}، تعالى بسرعة قبل ما الزحمة تقفل الطريق!`
            : `Waiting at the café, ${this.character.name.en} — hurry before the rival crew shows up!`,
          '#ec4899',
          4.5,
        );
      } else if (this.storyChapter === 2) {
        for (let i = 0; i < 5; i++) {
          this.spawnSingleNpc(200 + i, {
            isHostile: true,
            nearX: 76 + (Math.random() - 0.5) * 28,
            nearZ: -26 + (Math.random() - 0.5) * 28,
          });
        }
        this.activeMission = {
          id: 'sweep',
          isStory: true,
          title: { en: `Chapter 2: Protect ${partnerName}`, ar: `القصة 2: احمي ${partnerName}` },
          objective: { en: 'Defeat the 5 rival gang ambushers!', ar: 'اتعامل مع الـ 5 بلطجية اللي محاصرين الكافيه!' },
          progress: 0,
          total: 5,
          timeLeft: 95,
          rewardCash: 1400,
        };
        this.speak(
          partnerName,
          this.language === 'ar' ? `الحقني يا ${this.character.name.ar}! العصابة حاصرت الكافيه!` : 'Watch out! The rival crew just ambushed the café!',
          '#ec4899',
          4.5,
        );
      } else {
        this.spawnMissionCheckpoints([{ x: -84, z: -68 }], 0xfacc15);
        this.activeMission = {
          id: 'story-3',
          isStory: true,
          title: { en: 'Chapter 3: Coastal Villa Escape', ar: 'القصة 3: الهروب لفيلا الساحل' },
          objective: { en: 'Drive together to the Coastal Villa Safehouse', ar: 'وصلوا سوا لفيلا الساحل بأمان' },
          progress: 0,
          total: 1,
          timeLeft: 85,
          rewardCash: 2200,
        };
        this.speak(
          partnerName,
          this.language === 'ar'
            ? 'يلا نطلع على فيلا الساحل سوا ونسيب الدوشة دي ورانا!'
            : 'Let’s take the coastal road to the Villa Safehouse together!',
          '#ec4899',
          4.5,
        );
      }
      this.emitHud();
      return;
    }

    if (id === 'coop-hack') {
      // Activate Abqarino Co-op Buddy immediately!
      if (!this.buddyActive) {
        this.buddyActive = true;
        if (this.buddyNpc && !this.drivenVehicle) {
          const col = this.resolveBuildingCollision(this.playerX + 2.5, this.playerZ + 2.5, 0.5);
          this.buddyNpc.x = col.x;
          this.buddyNpc.z = col.z;
          this.buddyNpc.rig.group.visible = true;
        }
      }
      for (let i = 0; i < 6; i++) {
        this.spawnSingleNpc(250 + i, {
          isHostile: true,
          nearX: 28 + (Math.random() - 0.5) * 32,
          nearZ: 28 + (Math.random() - 0.5) * 32,
        });
      }
      this.activeMission = {
        id: 'coop-hack',
        isCoop: true,
        title: { en: `Co-op: Raid with ${buddyName}`, ar: `مهمة مشتركة: هجوم مع ${buddyName}` },
        objective: {
          en: `Fight alongside ${buddyName} and defeat 6 gang guards at Downtown East!`,
          ar: `انزل كتف في كتف مع ${buddyName} وخلص على 6 من حرس العصابة!`,
        },
        progress: 0,
        total: 6,
        timeLeft: 110,
        rewardCash: 1850,
      };
      this.speak(
        buddyName,
        this.language === 'ar'
          ? 'أنا هكرت كاميرات العصابة! خليك جنبي وهننضف المنطقة سوا!'
          : 'I hacked their street cameras! Stay close and we’ll take them down together!',
        '#06b6d4',
        4.6,
      );
      this.emitHud();
      return;
    }

    if (id === 'delivery') {
      this.spawnMissionCheckpoints(
        [
          { x: 56, z: -56 },
          { x: 56, z: 56 },
          { x: -56, z: 56 },
        ],
        0xf59e0b,
      );
      this.activeMission = {
        id,
        title: { en: 'Express Delivery Run', ar: 'توصيلة إكسبريس في الزحمة' },
        objective: { en: 'Reach all 3 golden checkpoints', ar: 'عدي على الـ 3 نقاط الدهبية قبل الوقت ما يخلص' },
        progress: 0,
        total: 3,
        timeLeft: 80,
        rewardCash: 850,
      };
      this.speak(
        this.language === 'ar' ? 'المعلم هاني' : 'Uncle Hany',
        this.language === 'ar' ? 'اسمع يا بطل، الطرود دي لازم توصل قبل الزحمة. دوس بنزين!' : 'Those crates need to clear 3 checkpoints fast. Hit the gas!',
        '#f59e0b',
        4.2,
      );
    } else if (id === 'sweep') {
      for (let i = 0; i < 5; i++) {
        this.spawnSingleNpc(100 + i, {
          isHostile: true,
          nearX: -28 + (Math.random() - 0.5) * 44,
          nearZ: 28 + (Math.random() - 0.5) * 44,
        });
      }
      this.activeMission = {
        id,
        title: { en: 'Neighborhood Sweep', ar: 'تطهير الحارة' },
        objective: { en: 'Take out 5 armed gang troublemakers', ar: 'اتعامل مع 5 من العصابة المسلحة' },
        progress: 0,
        total: 5,
        timeLeft: 85,
        rewardCash: 1100,
      };
      this.speak(
        this.character.name[this.language],
        this.language === 'ar' ? 'العصابة رجعت الحارة؟ وقت الجد دلوقتي!' : 'Rival crew on our turf? Time to clean house.',
        this.character.accentHex,
        4.0,
      );
    } else if (id === 'stunt') {
      this.missionStuntStartCount = this.stats.stuntsLanded;
      this.activeMission = {
        id,
        title: { en: 'Bay Stunt Show', ar: 'عرض نطات الكورنيش' },
        objective: { en: 'Land 2 vehicle ramp jumps', ar: 'نط بمركبة مرتين من على الرامب' },
        progress: 0,
        total: 2,
        timeLeft: 85,
        rewardCash: 950,
      };
      this.speak(
        partnerName,
        this.language === 'ar' ? 'الناس كلها بتتفرج على الكورنيش! عايزين نشوفك طاير في السما.' : 'Crowds are watching! Hit those ramps!',
        '#ec4899',
        4.0,
      );
    }
    this.emitHud();
  }

  private spawnMissionCheckpoints(pts: Array<{ x: number; z: number }>, color: number) {
    this.missionCheckpointsTotal = pts.length;
    this.missionCheckpointsDone = 0;
    pts.forEach((p, idx) => {
      const marker = new THREE.Mesh(
        new THREE.CylinderGeometry(3.2, 3.2, 7.5, 16, 1, true),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
      );
      marker.position.set(p.x, 3.75, p.z);
      marker.visible = idx === 0;
      this.scene.add(marker);
      this.missionTargets.push({ x: p.x, z: p.z, marker });
    });
  }

  private clearMissionMarkers() {
    this.missionTargets.forEach((t) => this.scene.remove(t.marker));
    this.missionTargets = [];
  }

  private completeMission() {
    if (!this.activeMission) return;
    const wasStory = Boolean(this.activeMission.isStory);
    const wasCoop = Boolean(this.activeMission.isCoop);
    const missionId = this.activeMission.id;
    const reward = Math.round(this.activeMission.rewardCash * this.character.stats.cashBonus);
    this.cash += reward;
    this.addRespect(180);
    this.stats.missionsDone += 1;
    if (!this.completedMissionIds.includes(missionId)) {
      this.completedMissionIds.push(missionId);
    }

    soundEngine.playAction('mission');
    this.showBanner(
      this.language === 'ar' ? `عاش يا بطل! المهمة تمت +$${reward}` : `Mission Passed! +$${reward}`,
      'success',
      4,
    );

    if (wasStory) {
      const partnerName = this.getPartnerName();
      if (this.storyChapter < 3) {
        this.storyChapter += 1;
        this.speak(
          partnerName,
          this.language === 'ar'
            ? 'انت دايماً جدع وبتنقذني في أصعب وقت! ارجع لعلامة القصة عشان نكمل.'
            : 'You always come through for me! Head back to the Story marker for the next chapter.',
          '#ec4899',
          4.5,
        );
      } else {
        this.storyChapter = 1;
        this.speak(
          partnerName,
          this.language === 'ar'
            ? 'وصلنا الفيلا بأمان! الكورنيش والمدينة كلها بقوا بتوعنا النهاردة!'
            : 'We made it to the Villa! Sunhaven Bay is ours tonight.',
          '#ec4899',
          4.8,
        );
      }
    } else if (wasCoop) {
      const buddyName = this.getBuddyName();
      this.speak(
        buddyName,
        this.language === 'ar'
          ? 'الله ينور يا صاحبي! مفيش عصابة تقدر تقف قدامنا واحنا مع بعض!'
          : 'Clean sweep, buddy! Nobody stands a chance when we team up!',
        '#06b6d4',
        4.6,
      );
    }

    this.activeMission = null;
    this.clearMissionMarkers();
    this.triggerAutoSave();
    this.emitHud();
  }

  private failMission(reason: string) {
    this.activeMission = null;
    this.clearMissionMarkers();
    this.showBanner(reason, 'alert', 3.5);
    this.emitHud();
  }

  private showBanner(text: string, tone: NonNullable<HudSnapshot['bannerMessage']>['tone'], sec = 3) {
    this.bannerMessage = { text, tone };
    this.bannerTimer = sec;
  }

  private speak(speaker: string, text: string, color: string, sec = 3.5) {
    this.subtitle = { speaker, text, color };
    this.subtitleTimer = sec;
  }

  private spawnBurst(x: number, y: number, z: number, color: number, count: number, speed = 8, gravity = 14) {
    for (let i = 0; i < count; i++) {
      const pt = this.particlePool[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;

      pt.active = true;
      pt.life = 0.36 + Math.random() * 0.3;
      pt.maxLife = pt.life;
      pt.gravity = gravity;
      pt.vx = (Math.random() - 0.5) * speed;
      pt.vy = 1.5 + Math.random() * (speed * 0.7);
      pt.vz = (Math.random() - 0.5) * speed;

      (pt.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
      pt.mesh.position.set(x, y, z);
      pt.mesh.scale.setScalar(1);
      pt.mesh.visible = true;
    }
  }

  public respawnPlayer() {
    this.isWasted = false;
    this.health = this.maxHealth;
    this.armor = 50;
    this.wantedStars = 0;
    this.drivenVehicle = null;
    this.playerRig.group.visible = true;
    this.playerX = -74;
    this.playerY = 0;
    this.playerZ = -48;
    this.playerVx = 0;
    this.playerVy = 0;
    this.playerVz = 0;
    this.playerRig.group.position.set(this.playerX, 0, this.playerZ);
    soundEngine.setPoliceSiren(false);
    this.speak(
      this.character.name[this.language],
      this.language === 'ar' ? 'الحمد لله على السلامة... راجعين أقوى بكتير قدام بيتنا!' : 'Back on my feet outside my safehouse!',
      this.character.accentHex,
      3.5,
    );
    this.emitHud();
  }

  private getPlayerPosX() {
    return this.drivenVehicle ? this.drivenVehicle.x : this.playerX;
  }

  private getPlayerPosZ() {
    return this.drivenVehicle ? this.drivenVehicle.z : this.playerZ;
  }

  private resolveBuildingCollision(x: number, z: number, radius: number, y = 0): { x: number; z: number; hit: boolean } {
    let rx = x;
    let rz = z;
    let hit = false;
    for (const b of this.city.buildings) {
      if (y > b.h + 1.2) continue;
      const hw = b.w / 2 + radius;
      const hd = b.d / 2 + radius;
      const dx = rx - b.x;
      const dz = rz - b.z;
      if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
        hit = true;
        const ox = hw - Math.abs(dx);
        const oz = hd - Math.abs(dz);
        if (ox < oz) rx += dx >= 0 ? ox : -ox;
        else rz += dz >= 0 ? oz : -oz;
      }
    }
    if (rx < -WORLD_LIMIT || rx > WORLD_LIMIT || rz < -WORLD_LIMIT || rz > WORLD_LIMIT) {
      hit = true;
    }
    rx = THREE.MathUtils.clamp(rx, -WORLD_LIMIT, WORLD_LIMIT);
    rz = THREE.MathUtils.clamp(rz, -WORLD_LIMIT, WORLD_LIMIT);
    return { x: rx, z: rz, hit };
  }

  private resolveVehicleToVehicleCollisions() {
    for (let i = 0; i < this.vehicles.length; i++) {
      const a = this.vehicles[i];
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const b = this.vehicles[j];
        if (Math.abs(a.y - b.y) > 2.2) continue;
        const minDist = (a.kind === 'bike' ? 1.2 : 1.75) + (b.kind === 'bike' ? 1.2 : 1.75);
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist) {
          const nx = dist > 0.01 ? dx / dist : 1;
          const nz = dist > 0.01 ? dz / dist : 0;
          const overlap = minDist - dist;

          a.x -= nx * overlap * 0.5;
          a.z -= nz * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.z += nz * overlap * 0.5;

          const relSpeed = Math.abs(a.speed - b.speed);
          if (relSpeed > 6) {
            soundEngine.playAction('crash');
            this.spawnBurst((a.x + b.x) * 0.5, 0.85, (a.z + b.z) * 0.5, 0xfbbf24, 6, 9);
            a.speed *= 0.45;
            b.speed *= 0.45;
            if (a === this.drivenVehicle || b === this.drivenVehicle) {
              this.damageVehicle(a, 5);
              this.damageVehicle(b, 5);
              if (a.isPolice || b.isPolice) this.addWanted(1);
            }
          } else {
            a.speed *= 0.85;
            b.speed *= 0.85;
          }

          a.rig.group.position.set(a.x, a.y, a.z);
          b.rig.group.position.set(b.x, b.y, b.z);
        }
      }
    }
  }

  private getRampHeightAt(x: number, z: number): number {
    for (const r of this.city.ramps) {
      const dx = x - r.x;
      const dz = z - r.z;
      const cos = Math.cos(-r.yaw);
      const sin = Math.sin(-r.yaw);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) < r.width * 0.55 && Math.abs(lz) < r.length * 0.55) {
        const t = THREE.MathUtils.clamp((lz + r.length * 0.5) / r.length, 0, 1);
        return 0.24 + t * r.height;
      }
    }
    return 0;
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const dt = Math.min(0.05, this.clock.getDelta());
      if (!this.paused) {
        this.update(dt);
      }
      this.renderFrame(dt);
      if (this.isSoftwareGl) this.afterDraw(tick);
      else this.frameId = requestAnimationFrame(tick);
    };
    this.frameId = requestAnimationFrame(tick);
  }

  /** One frame: sky + reflections + the HDR post chain (or a plain render). */
  private renderFrame(dt: number) {
    const elapsed = this.clock.elapsedTime;

    this.fpsTimer += dt;
    this.fpsFrames++;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = this.fpsFrames / this.fpsTimer;
      this.fpsTimer = 0;
      this.fpsFrames = 0;
      this.adaptive?.update(0.5, this.currentFps);
    }

    this.sky.update(elapsed, this.camera.position);
    this.updateSunScreen();

    const wu = this.city.waterUniforms;
    wu.uTime.value = elapsed;
    (wu.uSunDir.value as THREE.Vector3).copy(this.sunDir);
    wu.uHasReflect.value = 0;

    if (this.reflection && this.quality.planarReflection) {
      const nearWater = this.camera.position.x > -30;
      this.reflection.enabled = nearWater;
      if (nearWater) {
        const matrix = this.reflection.update(this.scene, this.camera, this.city.waterMesh.position.y, [
          this.city.waterMesh,
        ]);
        if (matrix) {
          (wu.uTextureMatrix.value as THREE.Matrix4).copy(matrix);
          wu.uReflect.value = this.reflection.texture;
          wu.uHasReflect.value = 1;
        }
      }
    }

    if (this.postFx && this.quality.postFx) {
      const speed = this.drivenVehicle ? Math.min(1, Math.abs(this.drivenVehicle.speed) / 40) : 0;
      this.postFx.render(this.scene, this.camera, {
        sunScreen: this.sunScreen,
        sunVisible: this.sunVisible,
        speed,
        time: elapsed,
      });
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private updateSunScreen() {
    this.sunDir.copy(this.sunLight.position).normalize();
    _vec3A.copy(this.camera.position).addScaledVector(this.sunDir, 250).project(this.camera);
    this.sunScreen.set(_vec3A.x * 0.5 + 0.5, _vec3A.y * 0.5 + 0.5);
    const off = Math.max(0, Math.abs(_vec3A.x) - 1, Math.abs(_vec3A.y) - 1);
    const fade = Math.max(0, 1 - off * 1.6);
    this.sunVisible = _vec3A.z < 1 ? fade : 0;
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number) {
    if (this.actionCooldown > 0) this.actionCooldown -= dt;
    if (this.buddyCalloutCooldown > 0) this.buddyCalloutCooldown -= dt;
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) this.muzzleFlashMesh.visible = false;
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerMessage = null;
    }
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) this.subtitle = null;
    }

    if (this.keys.has('KeyQ')) {
      if (this.drivenVehicle) {
        this.driveCamRelYaw += 2.0 * dt;
        this.driveCamRecenterDelay = 1.6;
      } else {
        this.cameraOrbitYaw += 1.9 * dt;
      }
    }

    if (
      (this.touchFiring || (this.mouseFiring && !this.pointerMoved)) &&
      !this.drivenVehicle &&
      !this.isWasted &&
      (this.activeWeapon === 'smg' || this.activeWeapon === 'rifle')
    ) {
      this.triggerAction();
    }

    this.updateAimTarget();

    if (!this.isWasted) {
      if (this.drivenVehicle) this.updateDrivenVehicle(dt);
      else this.updatePlayerOnFoot(dt);
    }

    this.updateInteriorState(dt);
    this.updateTrafficAndPolice(dt);
    this.resolveVehicleToVehicleCollisions();
    this.updateBreakableProps(dt);
    this.updatePedestrians(dt);
    this.updateBuddyNpc(dt);
    this.updateProjectiles(dt);
    this.updateParticles(dt);
    this.updatePickupsAndMissions(dt);
    this.updateWantedSystem(dt);
    this.updateCamera(dt);

    // GPU-driven Flag Wind Animation + LOD + Frustum Distance Culling
    const elapsed = this.clock.elapsedTime;
    for (let i = 0; i < this.city.flagUniforms.length; i++) {
      this.city.flagUniforms[i].value = elapsed;
    }
    this.city.waterMesh.position.y = -0.45 + Math.sin(elapsed * 1.4) * 0.04;

    // Keep the shadow frustum wrapped around the player so it stays crisp.
    const spx = this.getPlayerPosX();
    const spz = this.getPlayerPosZ();
    this.sunLight.position.set(spx + this.sunOffset.x, this.sunOffset.y, spz + this.sunOffset.z);
    this.sunLight.target.position.set(spx, 0, spz);
    this.sunLight.target.updateMatrixWorld();

    this.lodUpdateTimer += dt;
    if (this.lodUpdateTimer >= 0.12) {
      this.lodUpdateTimer = 0;
      this.updateLodAndFrustumCulling();
    }

    this.autoSaveTimer += dt;
    if (this.autoSaveTimer >= 20) {
      this.autoSaveTimer = 0;
      this.triggerAutoSave();
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.08) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private updateAimTarget() {
    if (this.drivenVehicle || this.isWasted) {
      this.aimTarget = null;
      return;
    }

    const aiming = this.isAimActive();
    const maxRange = aiming ? 48 : 30;
    const minDot = aiming ? 0.84 : 0.9;
    const camFwdYaw = this.cameraOrbitYaw + Math.PI;
    const fx = Math.sin(camFwdYaw);
    const fz = Math.cos(camFwdYaw);

    let bestScore = -9999;
    let best: typeof this.aimTarget = null;

    for (const ped of this.peds) {
      if (ped.dead || ped.isPartner || ped.isBuddy) continue;
      const dx = ped.x - this.playerX;
      const dz = ped.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.8 || dist > maxRange) continue;
      const dot = (dx * fx + dz * fz) / dist;
      if (dot < minDot) continue;

      const isPriority = ped.isHostile || ped.isPolice;
      const score = (isPriority ? 140 : 40) + dot * 85 - dist * 1.3;
      if (score > bestScore) {
        bestScore = score;
        best = {
          x: ped.x,
          y: 1.28,
          z: ped.z,
          label: ped.isPolice
            ? this.language === 'ar'
              ? 'شرطي'
              : 'Police'
            : ped.isHostile
              ? this.language === 'ar'
                ? 'عصابة'
                : 'Gang'
              : this.language === 'ar'
                ? 'هدف'
                : 'Target',
          isEnemy: isPriority,
        };
      }
    }

    if (!best) {
      for (const v of this.vehicles) {
        if (v === this.drivenVehicle || v.exploded) continue;
        const dx = v.x - this.playerX;
        const dz = v.z - this.playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.5 || dist > maxRange) continue;
        const dot = (dx * fx + dz * fz) / dist;
        if (dot < 0.93) continue;
        const score = dot * 75 - dist * 1.4;
        if (score > bestScore) {
          bestScore = score;
          best = { x: v.x, y: v.y + 0.9, z: v.z, label: v.name, isEnemy: v.isPolice };
        }
      }
    }

    this.aimTarget = best;
  }

  private updateInteriorState(dt: number) {
    if (this.drivenVehicle) {
      this.currentInterior = null;
      return;
    }

    const px = this.playerX;
    const pz = this.playerZ;
    let found: EnterableInteriorResult | null = null;
    for (const interior of this.city.interiors) {
      if (
        px >= interior.bounds.minX &&
        px <= interior.bounds.maxX &&
        pz >= interior.bounds.minZ &&
        pz <= interior.bounds.maxZ
      ) {
        found = interior;
        break;
      }
    }

    if (found && found.id !== this.announcedInteriorId) {
      this.announcedInteriorId = found.id;
      if (found.isSafehouse) {
        this.speak(
          this.character.name[this.language],
          this.language === 'ar'
            ? 'نورت بيتك يا بطل! تقدر تستريح أو تجهز درعك وتحفظ لعبك من هنا.'
            : 'Home sweet safehouse! Rest up, grab gear, or save your game.',
          this.character.accentHex,
          3.6,
        );
      } else {
        this.speak(
          found.name[this.language],
          this.language === 'ar'
            ? `أهلاً بيك في ${found.name.ar}! قرب من الكاونتر واختار طلبك.`
            : `Welcome inside ${found.name.en}! Pick what you need at the counter.`,
          '#fbbf24',
          3.4,
        );
      }
    } else if (!found) {
      this.announcedInteriorId = null;
    }
    this.currentInterior = found;

    // Animate shop vendor NPCs gently facing player when nearby
    const elapsed = this.clock.elapsedTime;
    for (const interior of this.city.interiors) {
      if (!interior.vendorRig) continue;
      const dist = Math.hypot(px - interior.interactPoint.x, pz - interior.interactPoint.z);
      if (dist < 14) {
        const worldYaw = Math.atan2(px - interior.interactPoint.x, pz - interior.interactPoint.z);
        interior.vendorRig.group.rotation.y = worldYaw - interior.group.rotation.y;
        interior.vendorRig.head.rotation.y = Math.sin(elapsed * 2.2) * 0.14;
        interior.vendorRig.rightArm.rotation.x = -0.35 + Math.sin(elapsed * 3.0) * 0.1;
      }
    }
    void dt;
  }

  private updateLodAndFrustumCulling() {
    this.camera.updateMatrixWorld();
    _projScreenMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMatrix);

    for (let i = 0; i < this.city.lods.length; i++) {
      this.city.lods[i].update(this.camera);
    }

    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      if (p.dead) continue;
      const distSq = (p.x - px) * (p.x - px) + (p.z - pz) * (p.z - pz);
      if (distSq > 110 * 110) {
        p.rig.group.visible = false;
      } else {
        _cullSphere.center.set(p.x, 1, p.z);
        _cullSphere.radius = 2.5;
        p.rig.group.visible = _frustum.intersectsSphere(_cullSphere);
      }
    }
  }

  private updatePlayerOnFoot(dt: number) {
    let moveX = this.touchInput.x;
    let moveZ = this.touchInput.y;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    const aiming = this.isAimActive();
    const sprinting = !aiming && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.boost);
    const baseSpeed = (aiming ? 4.4 : sprinting ? 11.6 : 6.9) * this.character.stats.speedMultiplier;

    const len = Math.hypot(moveX, moveZ);
    let targetVx = 0;
    let targetVz = 0;

    if (len > 0.05) {
      const nx = moveX / len;
      const nz = moveZ / len;
      const sin = Math.sin(this.cameraOrbitYaw);
      const cos = Math.cos(this.cameraOrbitYaw);
      const wx = nx * cos + nz * sin;
      const wz = -nx * sin + nz * cos;
      targetVx = wx * baseSpeed;
      targetVz = wz * baseSpeed;

      if (!aiming && !this.mouseFiring && !this.touchFiring) {
        const targetYaw = Math.atan2(wx, wz);
        let diff = targetYaw - this.playerYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerYaw += diff * Math.min(1, dt * 13);
      }
    }

    if (aiming || this.mouseFiring || this.touchFiring) {
      const targetYaw = this.aimTarget
        ? Math.atan2(this.aimTarget.x - this.playerX, this.aimTarget.z - this.playerZ)
        : this.cameraOrbitYaw + Math.PI;
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 16);
    }

    // Smooth inertial velocity damping for grounded natural acceleration/stopping
    const dampRate = len > 0.05 ? 12.5 : 11.0;
    this.playerVx = THREE.MathUtils.damp(this.playerVx, targetVx, dampRate, dt);
    this.playerVz = THREE.MathUtils.damp(this.playerVz, targetVz, dampRate, dt);

    const actualSpeed = Math.hypot(this.playerVx, this.playerVz);
    if (actualSpeed > 0.08) {
      const col = this.resolveBuildingCollision(
        this.playerX + this.playerVx * dt,
        this.playerZ + this.playerVz * dt,
        0.52,
        this.playerY,
      );
      if (col.hit) {
        this.playerVx *= 0.35;
        this.playerVz *= 0.35;
      }
      this.playerX = col.x;
      this.playerZ = col.z;

      this.walkPhase += dt * Math.max(5.5, actualSpeed * 1.28);
      const amp = THREE.MathUtils.clamp(actualSpeed / 9.5, 0.28, 0.78);
      const swing = Math.sin(this.walkPhase) * amp;
      this.playerRig.leftLeg.rotation.x = swing;
      this.playerRig.rightLeg.rotation.x = -swing;
      this.playerRig.leftArm.rotation.x = -swing * 0.72;
      this.playerRig.rightArm.rotation.x = aiming
        ? -1.42
        : THREE.MathUtils.lerp(this.playerRig.rightArm.rotation.x, swing * 0.38, 0.25);
    } else {
      const idleBreath = Math.sin(this.clock.elapsedTime * 2.4) * 0.03;
      this.playerRig.leftLeg.rotation.x = THREE.MathUtils.lerp(this.playerRig.leftLeg.rotation.x, 0, 0.22);
      this.playerRig.rightLeg.rotation.x = THREE.MathUtils.lerp(this.playerRig.rightLeg.rotation.x, 0, 0.22);
      this.playerRig.leftArm.rotation.x = THREE.MathUtils.lerp(this.playerRig.leftArm.rotation.x, idleBreath, 0.18);
      this.playerRig.rightArm.rotation.x = THREE.MathUtils.lerp(
        this.playerRig.rightArm.rotation.x,
        aiming ? -1.42 : -0.22 + idleBreath,
        0.2,
      );
    }

    const interiorFloorY = this.currentInterior ? 0.34 : 0;
    const groundY = Math.max(interiorFloorY, this.getRampHeightAt(this.playerX, this.playerZ));
    if (this.keys.has('Space') && this.playerY <= groundY + 0.06) {
      this.playerVy = 8.0;
    }
    this.playerVy -= 24 * dt;
    this.playerY += this.playerVy * dt;
    if (this.playerY <= groundY) {
      if (this.playerVy < -7.5) {
        this.spawnBurst(this.playerX, groundY + 0.1, this.playerZ, 0xd6d3d1, 4, 2.5, 4);
      }
      this.playerY = groundY;
      this.playerVy = 0;
    }

    this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.group.rotation.y = this.playerYaw;
    soundEngine.updateEngine(false, 0);
  }

  private updateDrivenVehicle(dt: number) {
    const v = this.drivenVehicle!;
    let throttle = -this.touchInput.y;
    let steer = -this.touchInput.x;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;

    const nitro = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.boost;
    const handbrake = this.keys.has('Space');
    const topSpeed = v.maxSpeed * this.character.stats.speedMultiplier * (nitro ? 1.18 : 1.0);
    const accel = v.accel * (nitro ? 1.25 : 1.0);

    v.prevSpeed = v.speed;
    if (throttle > 0) v.speed = Math.min(topSpeed, v.speed + accel * dt);
    else if (throttle < 0) v.speed = Math.max(-topSpeed * 0.42, v.speed - accel * 1.15 * dt);
    else v.speed *= Math.pow(0.35, dt);

    if (handbrake) v.speed *= Math.pow(0.22, dt);

    const steerRate =
      (handbrake ? 2.6 : 1.95) *
      this.character.stats.handlingMultiplier *
      THREE.MathUtils.clamp(Math.abs(v.speed) / 8, 0.3, 1.0);
    if (Math.abs(v.speed) > 0.4) {
      v.yaw += steer * steerRate * (v.speed >= 0 ? 1 : -1) * dt;
    }

    // Sub-stepped horizontal movement prevents wall tunneling
    const stepRadius = v.kind === 'bike' ? 1.05 : 1.85;
    const totalDx = Math.sin(v.yaw) * v.speed * dt;
    const totalDz = Math.cos(v.yaw) * v.speed * dt;
    const steps = Math.max(1, Math.ceil(Math.hypot(totalDx, totalDz) / 0.45));
    let hitWall = false;

    for (let s = 0; s < steps; s++) {
      const col = this.resolveBuildingCollision(
        v.x + totalDx / steps,
        v.z + totalDz / steps,
        stepRadius,
        v.y,
      );
      v.x = col.x;
      v.z = col.z;
      if (col.hit) {
        hitWall = true;
        break;
      }
    }

    if (hitWall && Math.abs(v.speed) > 7) {
      soundEngine.playAction('crash');
      this.spawnBurst(v.x + Math.sin(v.yaw) * 1.6, v.y + 0.8, v.z + Math.cos(v.yaw) * 1.6, 0xfbbf24, 8, 10);
      this.damageVehicle(v, Math.abs(v.speed) * 0.35);
      v.speed = -v.speed * 0.28;
    } else if (hitWall) {
      v.speed *= 0.4;
    }

    // Drift tire smoke & Nitro exhaust sparks
    this.driftSmokeTimer -= dt;
    if (this.driftSmokeTimer <= 0 && ((handbrake && Math.abs(v.speed) > 9) || (Math.abs(steer) > 0.6 && Math.abs(v.speed) > 17))) {
      this.driftSmokeTimer = 0.08;
      this.spawnBurst(v.x - Math.sin(v.yaw) * 1.6, v.y + 0.25, v.z - Math.cos(v.yaw) * 1.6, 0xd1d5db, 2, 2.5, 2);
    } else if (this.driftSmokeTimer <= 0 && nitro && Math.abs(v.speed) > 10) {
      this.driftSmokeTimer = 0.09;
      this.spawnBurst(v.x - Math.sin(v.yaw) * 2.1, v.y + 0.35, v.z - Math.cos(v.yaw) * 2.1, 0x38bdf8, 1, 2.0, 0);
    }

    // Heavier grounded gravity (38 m/s^2)
    const groundY = this.getRampHeightAt(v.x, v.z);
    if (v.y <= groundY + 0.08 && groundY > 0.35 && Math.abs(v.speed) > 13) {
      v.vy = Math.max(v.vy, Math.abs(v.speed) * 0.38);
    }
    v.vy -= 38 * dt;
    v.y += v.vy * dt;
    if (v.y <= groundY) {
      if (this.airTime > 0.6 && v.y <= 0.15) {
        this.stats.stuntsLanded += 1;
        this.cash += 175;
        this.addRespect(45);
        soundEngine.playAction('pickup');
        this.showBanner(this.language === 'ar' ? 'نطة عالمية! +$175' : 'Stunt Jump Landed! +$175', 'gold', 2.5);
        if (this.activeMission?.id === 'stunt') {
          this.activeMission.progress = this.stats.stuntsLanded - this.missionStuntStartCount;
          if (this.activeMission.progress >= this.activeMission.total) {
            this.completeMission();
          }
        }
      }
      this.airTime = 0;
      v.y = groundY;
      v.vy = 0;
    } else {
      this.airTime += dt;
    }

    // Realistic suspension pitch (squat/dive) & corner body roll
    const speedDelta = (v.speed - v.prevSpeed) / Math.max(0.01, dt);
    const targetPitch = v.y > 0.25 ? -v.vy * 0.022 : THREE.MathUtils.clamp(-speedDelta * 0.0022, -0.045, 0.055);
    const targetRoll =
      v.kind === 'bike'
        ? -steer * 0.34 * Math.min(1, Math.abs(v.speed) / 14)
        : steer * 0.055 * Math.min(1, Math.abs(v.speed) / 16);
    v.chassisPitch = THREE.MathUtils.damp(v.chassisPitch, targetPitch, 9, dt);
    v.chassisRoll = THREE.MathUtils.damp(v.chassisRoll, targetRoll, 9, dt);

    v.rig.group.position.set(v.x, v.y, v.z);
    v.rig.group.rotation.y = v.yaw;
    v.rig.group.rotation.x = v.chassisPitch;
    v.rig.group.rotation.z = v.chassisRoll;

    v.rig.wheels.forEach((w) => (w.rotation.x += v.speed * dt * 1.8));
    v.rig.frontSteerPivots.forEach((p) => (p.rotation.y = steer * 0.42));

    this.playerX = v.x;
    this.playerY = v.y;
    this.playerZ = v.z;
    this.playerYaw = v.yaw;

    soundEngine.updateEngine(true, Math.abs(v.speed) / v.maxSpeed, v.kind === 'bike');
  }

  private updateTrafficAndPolice(dt: number) {
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();

    for (const v of this.vehicles) {
      if (v.isPolice && v.rig.sirenRed && v.rig.sirenBlue && !v.exploded) {
        v.flashTimer += dt * 10;
        const flip = Math.sin(v.flashTimer) > 0;
        const activeChase = !v.isTraffic || this.wantedStars > 0;
        v.rig.sirenRed.emissiveIntensity = activeChase && flip ? 2.2 : 0.15;
        v.rig.sirenBlue.emissiveIntensity = activeChase && !flip ? 2.2 : 0.15;
      }

      if (!v.exploded && v.hp < 50) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = 0.14;
          const color = v.hp < 25 ? 0xf97316 : 0x334155;
          this.spawnBurst(v.x + Math.sin(v.yaw) * 1.4, v.y + 1.0, v.z + Math.cos(v.yaw) * 1.4, color, 2, 2.2, -3);
        }
      }

      if (v === this.drivenVehicle) continue;

      if (v.y > 0 || v.vy !== 0) {
        v.vy -= 38 * dt;
        v.y += v.vy * dt;
        if (v.y <= 0) {
          v.y = 0;
          v.vy = 0;
        }
        v.rig.group.position.y = v.y;
      }

      if (v.exploded) continue;

      if (v.isPolice && !v.isTraffic && this.wantedStars > 0) {
        const dx = px - v.x;
        const dz = pz - v.z;
        const dist = Math.hypot(dx, dz);
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - v.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        v.yaw += THREE.MathUtils.clamp(diff, -2.2 * dt, 2.2 * dt);

        if (dist > 17) {
          v.speed = 20 + this.wantedStars * 1.4;
          const col = this.resolveBuildingCollision(
            v.x + Math.sin(v.yaw) * v.speed * dt,
            v.z + Math.cos(v.yaw) * v.speed * dt,
            1.8,
            v.y,
          );
          if (col.hit) v.yaw += 1.1 * dt;
          v.x = col.x;
          v.z = col.z;
          v.rig.group.position.set(v.x, v.y, v.z);
          v.rig.group.rotation.y = v.yaw;
          v.rig.wheels.forEach((w) => (w.rotation.x += v.speed * dt * 1.8));
        } else {
          v.speed *= 0.85;
          if (v.deployedCops < 2) {
            const activeCops = this.peds.filter((p) => p.isPolice && !p.dead).length;
            if (activeCops < 5) {
              v.deployedCops += 1;
              const side = v.deployedCops === 1 ? 2.4 : -2.4;
              this.spawnSingleNpc(300 + v.deployedCops, {
                isPolice: true,
                nearX: v.x + Math.cos(v.yaw) * side,
                nearZ: v.z - Math.sin(v.yaw) * side,
              });
            }
          }
        }
        continue;
      }

      if (v.isTraffic) {
        v.speed = 11.0;
        const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
        const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
        if (Math.abs(nx) > 116 || Math.abs(nz) > 116) {
          v.yaw += Math.PI;
          v.x = THREE.MathUtils.clamp(v.x, -114, 114);
          v.z = THREE.MathUtils.clamp(v.z, -114, 114);
        } else {
          const col = this.resolveBuildingCollision(nx, nz, 1.8, v.y);
          if (col.hit) v.yaw += Math.PI / 2;
          else {
            v.x = col.x;
            v.z = col.z;
          }
        }
        v.rig.group.position.set(v.x, v.y, v.z);
        v.rig.group.rotation.y = v.yaw;
        if ((v.x - px) * (v.x - px) + (v.z - pz) * (v.z - pz) < 85 * 85) {
          v.rig.wheels.forEach((w) => (w.rotation.x += v.speed * dt * 1.5));
        }
      }
    }
  }

  private updateBreakableProps(dt: number) {
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    for (const pr of this.city.props) {
      if (pr.broken) {
        if (pr.life > 0) {
          pr.life -= dt;
          pr.vy -= 22 * dt;
          pr.mesh.position.x += pr.vx * dt;
          pr.mesh.position.y = Math.max(0.15, pr.mesh.position.y + pr.vy * dt);
          pr.mesh.position.z += pr.vz * dt;
          pr.mesh.rotation.x += 5 * dt;
          pr.mesh.rotation.z += 4 * dt;
        }
        continue;
      }
      if (this.drivenVehicle && Math.hypot(pr.x - px, pr.z - pz) < 2.2 && Math.abs(this.drivenVehicle.speed) > 4) {
        pr.broken = true;
        const dir = Math.atan2(pr.x - px, pr.z - pz);
        pr.vx = Math.sin(dir) * 10;
        pr.vy = 7;
        pr.vz = Math.cos(dir) * 10;
        soundEngine.playAction('crash');
        if (pr.kind === 'hydrant') {
          this.spawnBurst(pr.x, 0.8, pr.z, 0x38bdf8, 16, 9);
        }
      }
    }
  }

  private updateBuddyNpc(dt: number) {
    const buddy = this.buddyNpc;
    if (!buddy || this.drivenVehicle) return;

    const px = this.playerX;
    const pz = this.playerZ;
    buddy.rig.group.visible = true;

    if (!this.buddyActive) {
      const d = Math.hypot(buddy.x - px, buddy.z - pz);
      if (d < 8) {
        buddy.rig.group.rotation.y = Math.atan2(px - buddy.x, pz - buddy.z);
        if (d < 3.4 && this.buddyCalloutCooldown <= 0) {
          this.buddyCalloutCooldown = 14;
          this.speak(
            this.getBuddyName(),
            this.language === 'ar'
              ? 'أنا صاحبك عبقرينو! دوس G عشان أجي معاك وننضف الشوارع سوا.'
              : 'Press G anytime and I will roll with you as your co-op backup!',
            '#14b8a6',
            3.6,
          );
        }
      }
      return;
    }

    // Active Co-op Buddy: Follow player closely + engage nearby threats!
    const followTargetX = px - Math.cos(this.playerYaw) * 2.4 - Math.sin(this.playerYaw) * 1.4;
    const followTargetZ = pz + Math.sin(this.playerYaw) * 2.4 - Math.cos(this.playerYaw) * 1.4;
    const distToFollow = Math.hypot(followTargetX - buddy.x, followTargetZ - buddy.z);

    if (distToFollow > 32) {
      const col = this.resolveBuildingCollision(followTargetX, followTargetZ, 0.5);
      buddy.x = col.x;
      buddy.z = col.z;
    } else if (distToFollow > 1.3) {
      const moveYaw = Math.atan2(followTargetX - buddy.x, followTargetZ - buddy.z);
      const spd = distToFollow > 8 ? 9.5 : 6.4;
      const col = this.resolveBuildingCollision(
        buddy.x + Math.sin(moveYaw) * spd * dt,
        buddy.z + Math.cos(moveYaw) * spd * dt,
        0.48,
      );
      buddy.x = col.x;
      buddy.z = col.z;
      buddy.yaw = moveYaw;
      buddy.walkPhase += dt * spd * 1.5;
      const swing = Math.sin(buddy.walkPhase) * 0.65;
      buddy.rig.leftLeg.rotation.x = swing;
      buddy.rig.rightLeg.rotation.x = -swing;
    } else {
      buddy.rig.leftLeg.rotation.x = THREE.MathUtils.lerp(buddy.rig.leftLeg.rotation.x, 0, 0.2);
      buddy.rig.rightLeg.rotation.x = THREE.MathUtils.lerp(buddy.rig.rightLeg.rotation.x, 0, 0.2);
    }

    // Buddy Auto-Aim & Fire at closest active Hostile / Pursuing Police
    let targetEnemy: PedEntity | null = null;
    let bestD = 26;
    for (const ped of this.peds) {
      if (ped.dead) continue;
      if (ped.isHostile || (ped.isPolice && this.wantedStars > 0)) {
        const d = Math.hypot(ped.x - buddy.x, ped.z - buddy.z);
        if (d < bestD) {
          bestD = d;
          targetEnemy = ped;
        }
      }
    }

    buddy.shootCooldown -= dt;
    if (targetEnemy) {
      const aimYaw = Math.atan2(targetEnemy.x - buddy.x, targetEnemy.z - buddy.z);
      buddy.yaw = aimYaw;
      buddy.rig.rightArm.rotation.x = -1.45;
      if (buddy.shootCooldown <= 0) {
        buddy.shootCooldown = 0.45;
        this.spawnBurst(buddy.x + Math.sin(aimYaw) * 0.8, 1.32, buddy.z + Math.cos(aimYaw) * 0.8, 0x14b8a6, 2, 4);
        this.spawnPooledProjectile(
          buddy.x + Math.sin(aimYaw) * 0.85,
          1.32,
          buddy.z + Math.cos(aimYaw) * 0.85,
          Math.sin(aimYaw) * 52,
          0,
          Math.cos(aimYaw) * 52,
          aimYaw,
          0.95,
          24,
          0x14b8a6,
          false,
          false,
          true,
        );
        if (this.buddyCalloutCooldown <= 0) {
          this.buddyCalloutCooldown = 11;
          this.speak(
            this.getBuddyName(),
            this.language === 'ar' ? 'خد ساتر يا صاحبي! أنا بضرب معاك وبغطي ظهرك!' : 'Take cover partner, I got these guys covered!',
            '#06b6d4',
            3.2,
          );
        }
      }
    } else {
      buddy.rig.rightArm.rotation.x = THREE.MathUtils.lerp(buddy.rig.rightArm.rotation.x, -0.25, 0.2);
    }

    buddy.rig.group.position.set(buddy.x, 0, buddy.z);
    buddy.rig.group.rotation.y = buddy.yaw;
  }

  private updatePedestrians(dt: number) {
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();

    if (this.partnerNpc) {
      const d = Math.hypot(this.partnerNpc.x - px, this.partnerNpc.z - pz);
      if (d < 12) {
        this.partnerNpc.rig.group.rotation.y = Math.atan2(px - this.partnerNpc.x, pz - this.partnerNpc.z);
      }
    }

    for (let i = this.peds.length - 1; i >= 0; i--) {
      const ped = this.peds[i];
      if (ped.dead) {
        if (ped.fallProgress < 1) {
          ped.fallProgress = Math.min(1, ped.fallProgress + dt * 2.8);
          ped.rig.group.rotation.x = (Math.PI / 2) * ped.fallProgress;
          ped.rig.group.position.y = 0.22 * ped.fallProgress;
        }
        ped.deadTimer -= dt;
        if (ped.deadTimer <= 0) {
          this.scene.remove(ped.rig.group);
          this.peds.splice(i, 1);
          if (this.peds.length < 18) {
            this.spawnSingleNpc(Math.floor(Math.random() * 100));
          }
        }
        continue;
      }

      const dToPlayer = Math.hypot(ped.x - px, ped.z - pz);

      const canShoot =
        (ped.isPolice && this.wantedStars > 0 && dToPlayer < 32) ||
        (ped.isHostile &&
          dToPlayer < 24 &&
          (this.activeMission?.id === 'sweep' || this.activeMission?.id === 'coop-hack' || this.wantedStars > 0));

      if (canShoot) {
        const targetYaw = Math.atan2(px - ped.x, pz - ped.z);
        ped.yaw = targetYaw;
        ped.rig.group.rotation.y = ped.yaw;
        ped.rig.rightArm.rotation.x = -1.45;
        ped.shootCooldown -= dt;
        if (ped.shootCooldown <= 0 && !this.isWasted) {
          ped.shootCooldown = ped.isPolice ? 1.25 : 1.65;
          this.spawnPooledProjectile(
            ped.x,
            1.32,
            ped.z,
            Math.sin(targetYaw) * 34,
            0,
            Math.cos(targetYaw) * 34,
            targetYaw,
            1.15,
            ped.isPolice ? 9 : 7,
            ped.isPolice ? 0x38bdf8 : 0xf43f5e,
            false,
            true,
            false,
          );
        }
        if (ped.isPolice && dToPlayer > 14) {
          const nx = ped.x + Math.sin(ped.yaw) * ped.speed * dt;
          const nz = ped.z + Math.cos(ped.yaw) * ped.speed * dt;
          const col = this.resolveBuildingCollision(nx, nz, 0.45);
          ped.x = col.x;
          ped.z = col.z;
          ped.walkPhase += dt * ped.speed * 3.5;
          const s = Math.sin(ped.walkPhase) * 0.6;
          ped.rig.leftLeg.rotation.x = s;
          ped.rig.rightLeg.rotation.x = -s;
          ped.rig.group.position.set(ped.x, 0, ped.z);
        }
        continue;
      }

      ped.turnTimer -= dt;
      if (ped.turnTimer <= 0) {
        ped.yaw += (Math.random() - 0.5) * 2.2;
        ped.turnTimer = 2.5 + Math.random() * 4;
      }

      if (this.drivenVehicle && dToPlayer < 2.2 && Math.abs(this.drivenVehicle.speed) > 9) {
        this.damagePed(ped, 100, Math.sin(this.drivenVehicle.yaw), Math.cos(this.drivenVehicle.yaw));
        soundEngine.playAction('crash');
        continue;
      }

      const moveSpeed = ped.fleeTimer > 0 ? ped.speed * 2.3 : ped.speed;
      if (ped.fleeTimer > 0) ped.fleeTimer -= dt;

      const nx = ped.x + Math.sin(ped.yaw) * moveSpeed * dt;
      const nz = ped.z + Math.cos(ped.yaw) * moveSpeed * dt;
      const col = this.resolveBuildingCollision(nx, nz, 0.45);
      if (col.hit || Math.abs(nx) > 120 || Math.abs(nz) > 120) {
        ped.yaw += Math.PI * 0.75;
      } else {
        ped.x = col.x;
        ped.z = col.z;
      }

      if (ped.rig.group.visible) {
        ped.walkPhase += dt * moveSpeed * 3.5;
        const s = Math.sin(ped.walkPhase) * 0.6;
        ped.rig.leftLeg.rotation.x = s;
        ped.rig.rightLeg.rotation.x = -s;
        ped.rig.leftArm.rotation.x = ped.fleeTimer > 0 ? -2.4 : -s * 0.6;
        ped.rig.rightArm.rotation.x = ped.fleeTimer > 0 ? -2.4 : ped.isHostile ? -1.1 : s * 0.6;
      }
      ped.rig.group.position.x = ped.x;
      ped.rig.group.position.z = ped.z;
      ped.rig.group.rotation.y = ped.yaw;
    }
  }

  private updateProjectiles(dt: number) {
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();

    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const p = this.projectilePool[i];
      if (!p.active) continue;

      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);

      let hit = p.life <= 0 || p.y <= 0.08;
      const wallCol = this.resolveBuildingCollision(p.x, p.z, 0.15, p.y);
      if (wallCol.hit) hit = true;

      if (!hit && p.fromEnemy) {
        if (Math.hypot(px - p.x, pz - p.z) < (this.drivenVehicle ? 2.0 : 0.9)) {
          hit = true;
          this.damagePlayer(p.damage);
        }
      } else if (!hit && !p.fromEnemy) {
        if (!p.fromBuddy) {
          for (const v of this.vehicles) {
            if (v === this.drivenVehicle || v.exploded) continue;
            if (Math.hypot(v.x - p.x, v.z - p.z) < (v.kind === 'bike' ? 1.1 : 1.9)) {
              hit = true;
              this.spawnBurst(p.x, p.y, p.z, 0xfbbf24, 4, 7);
              this.damageVehicle(v, p.damage);
              if (v.isPolice) this.addWanted(1);
              break;
            }
          }
        }
        if (!hit) {
          for (const ped of this.peds) {
            if (ped.dead) continue;
            if (p.fromBuddy && !ped.isHostile && !ped.isPolice) continue;
            if (Math.hypot(ped.x - p.x, ped.z - p.z) < 1.15) {
              hit = true;
              if (!p.explosive) {
                this.damagePed(ped, p.damage, p.vx * 0.02, p.vz * 0.02);
              }
              break;
            }
          }
        }
      }

      if (hit) {
        if (p.explosive) {
          this.triggerExplosion(p.x, p.z);
        }
        p.active = false;
        p.mesh.visible = false;
      }
    }
  }

  private updateParticles(dt: number) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pt = this.particlePool[i];
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        pt.mesh.visible = false;
        continue;
      }
      pt.vy -= pt.gravity * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.05, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.scale.setScalar(Math.max(0.01, (pt.life / pt.maxLife) * 1.4));
    }
  }

  private updatePickupsAndMissions(dt: number) {
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();

    for (let i = this.city.pickups.length - 1; i >= 0; i--) {
      const pk = this.city.pickups[i];
      if (pk.cooldown > 0) {
        pk.cooldown -= dt;
        pk.mesh.visible = pk.cooldown <= 0;
        continue;
      }
      pk.mesh.rotation.y += dt * 2.2;
      pk.mesh.position.y = (pk.temporary ? 0.65 : 1.15) + Math.sin(this.clock.elapsedTime * 3 + pk.x) * 0.15;

      if (Math.hypot(pk.x - px, pk.z - pz) < 2.4) {
        soundEngine.playAction('pickup');
        if (pk.kind === 'health') {
          this.health = Math.min(this.maxHealth, this.health + 45);
          this.showBanner(this.language === 'ar' ? '+45 صحة' : '+45 Health', 'success', 2);
        } else if (pk.kind === 'armor') {
          this.armor = Math.min(100, this.armor + 50);
          this.showBanner(this.language === 'ar' ? '+50 درع' : '+50 Armor', 'info', 2);
        } else if (pk.kind === 'cash') {
          const val = pk.value ?? 250;
          this.cash += val;
          this.showBanner(`+$${val}`, 'gold', 1.8);
        } else if (pk.kind === 'wanted') {
          this.wantedStars = 0;
          soundEngine.setPoliceSiren(false);
          this.showBanner(this.language === 'ar' ? 'اختفيت عن الشرطة!' : 'Wanted Level Cleared!', 'success', 2.5);
        }

        if (pk.temporary) {
          this.scene.remove(pk.mesh);
          this.city.pickups.splice(i, 1);
        } else {
          pk.cooldown = 18;
          pk.mesh.visible = false;
        }
      }
    }

    const pulse = 1 + Math.sin(this.clock.elapsedTime * 3.5) * 0.08;
    this.city.missionSpots.forEach((m) => {
      m.ringMesh.visible = !this.activeMission;
      m.ringMesh.scale.set(pulse, pulse, 1);
    });

    if (this.activeMission) {
      if (this.activeMission.timeLeft > 0) {
        this.activeMission.timeLeft -= dt;
        if (this.activeMission.timeLeft <= 0) {
          this.failMission(this.language === 'ar' ? 'الوقت خلص! حاول تاني يا بطل.' : 'Time ran out! Try again.');
          return;
        }
      }

      if (this.missionTargets.length > 0) {
        const current = this.missionTargets[this.missionCheckpointsDone];
        if (current) {
          current.marker.rotation.y += dt * 1.5;
          if (Math.hypot(current.x - px, current.z - pz) < 4.5) {
            current.marker.visible = false;
            this.missionCheckpointsDone += 1;
            this.activeMission.progress = this.missionCheckpointsDone;
            soundEngine.playAction('pickup');
            if (this.missionCheckpointsDone >= this.missionCheckpointsTotal) {
              this.completeMission();
            } else {
              this.missionTargets[this.missionCheckpointsDone].marker.visible = true;
            }
          }
        }
      }
    }
  }

  private updateWantedSystem(dt: number) {
    soundEngine.setPoliceSiren(this.wantedStars > 0 && !this.isWasted);
    if (this.wantedStars <= 0) {
      this.wantedHideTimer = 0;
      return;
    }
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    let nearCop = false;
    for (const v of this.vehicles) {
      if (v.isPolice && !v.isTraffic && !v.exploded && Math.hypot(v.x - px, v.z - pz) < 36) {
        nearCop = true;
        break;
      }
    }
    for (const p of this.peds) {
      if (p.isPolice && !p.dead && Math.hypot(p.x - px, p.z - pz) < 36) {
        nearCop = true;
        break;
      }
    }
    if (!nearCop) {
      this.wantedHideTimer += dt / 11;
      if (this.wantedHideTimer >= 1) {
        this.wantedStars = 0;
        this.wantedHideTimer = 0;
        soundEngine.setPoliceSiren(false);
        this.showBanner(this.language === 'ar' ? 'هربت من الشرطة بسلام!' : 'Escaped the Heat!', 'success', 2.5);
      }
    } else {
      this.wantedHideTimer = Math.max(0, this.wantedHideTimer - dt * 0.15);
    }
  }

  private damagePlayer(amt: number) {
    if (this.isWasted) return;
    if (this.armor > 0) {
      const absorb = Math.min(this.armor, amt);
      this.armor -= absorb;
      this.health -= amt - absorb;
    } else {
      this.health -= amt;
    }
    if (this.health <= 0) {
      this.health = 0;
      this.isWasted = true;
      soundEngine.stopEngine();
      soundEngine.setPoliceSiren(false);
      this.emitHud();
    }
  }

  private updateCamera(dt: number) {
    const px = this.getPlayerPosX();
    const py = this.drivenVehicle ? this.drivenVehicle.y : this.playerY;
    const pz = this.getPlayerPosZ();

    const inCar = Boolean(this.drivenVehicle);

    if (inCar && this.drivenVehicle) {
      const v = this.drivenVehicle;
      const speedRatio = Math.min(1, Math.abs(v.speed) / 34);

      if (!this.draggingCam) {
        if (this.driveCamRecenterDelay > 0) {
          this.driveCamRecenterDelay -= dt;
        } else if (Math.abs(v.speed) > 1.2) {
          this.driveCamRelYaw = THREE.MathUtils.damp(this.driveCamRelYaw, 0, 2.8, dt);
        }
      }

      if (this.driveCamMode === 'hood') {
        const targetFov = 72 + speedRatio * 10;
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
        this.camera.updateProjectionMatrix();

        const hoodDist = v.kind === 'bike' ? 0.25 : 0.65;
        const hoodY = py + (v.kind === 'bike' ? 1.55 : 1.48);
        _vec3A.set(px + Math.sin(v.yaw) * hoodDist, hoodY, pz + Math.cos(v.yaw) * hoodDist);
        this.camera.position.lerp(_vec3A, 1 - Math.exp(-22 * dt));

        const lookYaw = v.yaw - this.driveCamRelYaw * 0.45;
        _vec3B.set(
          px + Math.sin(lookYaw) * 24,
          hoodY - Math.sin(this.cameraPitch) * 3.5 + 0.15,
          pz + Math.cos(lookYaw) * 24,
        );
        this.camera.lookAt(_vec3B);
        return;
      }

      const targetDriveYaw = v.yaw + Math.PI + this.driveCamRelYaw;
      let yawDiff = targetDriveYaw - this.smoothedDriveCamYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.smoothedDriveCamYaw += yawDiff * (1 - Math.exp(-(this.draggingCam ? 18 : 7.5) * dt));

      const isWide = this.driveCamMode === 'wide';
      const targetFov = (isWide ? 72 : 64) + speedRatio * 10;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();

      const dist = (isWide ? 12.6 : 8.9) + speedRatio * 1.8;
      const height = isWide ? 5.1 : 3.45;
      const desiredX = px + Math.sin(this.smoothedDriveCamYaw) * dist;
      const desiredZ = pz + Math.cos(this.smoothedDriveCamYaw) * dist;
      const desiredY = py + height + Math.sin(this.cameraPitch) * 1.9;

      _vec3A.set(desiredX, desiredY, desiredZ);
      this.camera.position.lerp(_vec3A, 1 - Math.exp(-10 * dt));
      _vec3B.set(px, py + 1.15, pz);
      this.camera.lookAt(_vec3B);
      return;
    }

    // On-Foot Camera (Over-the-shoulder ADS aiming + Indoor containment!)
    const aiming = this.isAimActive();
    const indoors = Boolean(this.currentInterior);
    const targetFov = aiming ? 46 : indoors ? 56 : 60;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 8, dt);
    this.camera.updateProjectionMatrix();

    const dist = indoors ? (aiming ? 2.4 : 3.1) : aiming ? 3.2 : 5.4;
    const height = indoors ? 1.85 : aiming ? 1.78 : 2.65;
    const rightX = Math.cos(this.cameraOrbitYaw);
    const rightZ = -Math.sin(this.cameraOrbitYaw);
    const shoulderOffset = aiming ? 0.62 : 0.22;

    let desiredX = px + Math.sin(this.cameraOrbitYaw) * dist + rightX * shoulderOffset;
    let desiredZ = pz + Math.cos(this.cameraOrbitYaw) * dist + rightZ * shoulderOffset;
    let desiredY = py + height + Math.sin(this.cameraPitch) * (aiming ? 1.3 : 1.8);

    if (this.currentInterior) {
      const b = this.currentInterior.bounds;
      desiredX = THREE.MathUtils.clamp(desiredX, b.minX + 0.55, b.maxX - 0.55);
      desiredZ = THREE.MathUtils.clamp(desiredZ, b.minZ + 0.55, b.maxZ - 0.55);
      desiredY = THREE.MathUtils.clamp(desiredY, 1.3, 4.05);
    }

    _vec3A.set(desiredX, desiredY, desiredZ);
    this.camera.position.lerp(_vec3A, 1 - Math.exp(-(aiming ? 15 : 10) * dt));

    const lookHeight = aiming ? 1.48 : 1.38;
    _vec3B.set(px + rightX * shoulderOffset, py + lookHeight, pz + rightZ * shoulderOffset);
    this.camera.lookAt(_vec3B);
  }

  private emitHud() {
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();

    let nearbyVehiclePrompt: string | null = null;
    if (!this.drivenVehicle) {
      for (const v of this.vehicles) {
        if (!v.exploded && Math.hypot(v.x - px, v.z - pz) < 4.8) {
          nearbyVehiclePrompt = v.name;
          break;
        }
      }
    }

    const interiorPrompt = this.getActiveInteriorPrompt();

    let nearbyRestaurantPrompt: HudSnapshot['nearbyRestaurantPrompt'] = null;
    if (!this.drivenVehicle && !interiorPrompt) {
      for (const r of this.city.restaurants) {
        if (Math.hypot(r.x - px, r.z - pz) < 3.4) {
          nearbyRestaurantPrompt = { name: r.name, cost: r.cost, heal: r.heal };
          break;
        }
      }
    }

    let availableMissionPrompt: HudSnapshot['availableMissionPrompt'] = null;
    if (!this.activeMission) {
      for (const m of this.city.missionSpots) {
        if (Math.hypot(m.x - px, m.z - pz) < 5.2) {
          availableMissionPrompt = { title: m.title, reward: m.reward, isStory: m.isStory, isCoop: m.isCoop };
          break;
        }
      }
    }

    const blips: MinimapBlip[] = [];
    this.vehicles.forEach((v) => {
      if (v === this.drivenVehicle || v.exploded) return;
      blips.push({
        x: v.x,
        z: v.z,
        type: v.isPolice && !v.isTraffic ? 'police' : 'vehicle',
      });
    });
    this.peds.forEach((ped) => {
      if (!ped.dead && (ped.isHostile || ped.isPolice)) {
        blips.push({ x: ped.x, z: ped.z, type: ped.isPolice ? 'police' : 'hostile' });
      }
    });
    if (this.buddyNpc && !this.drivenVehicle) {
      blips.push({ x: this.buddyNpc.x, z: this.buddyNpc.z, type: 'buddy' });
    }
    this.city.interiors.forEach((interior) => {
      blips.push({
        x: interior.doorSpot.x,
        z: interior.doorSpot.z,
        type: interior.isSafehouse ? 'house' : 'shop',
      });
    });
    this.city.garagePads.forEach((g) => blips.push({ x: g.x, z: g.z, type: 'shop' }));
    this.city.restaurants.forEach((r) => blips.push({ x: r.x, z: r.z, type: 'food' }));
    this.city.pickups.forEach((pk) => {
      if (pk.cooldown <= 0) blips.push({ x: pk.x, z: pk.z, type: 'pickup' });
    });
    if (!this.activeMission) {
      this.city.missionSpots.forEach((m) =>
        blips.push({ x: m.x, z: m.z, type: m.isStory ? 'story' : m.isCoop ? 'coop' : 'mission' }),
      );
    } else if (this.missionTargets[this.missionCheckpointsDone]) {
      const t = this.missionTargets[this.missionCheckpointsDone];
      blips.push({ x: t.x, z: t.z, type: 'target' });
    }

    this.onHudUpdate({
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      armor: Math.round(this.armor),
      cash: this.cash,
      respect: this.respect,
      level: this.currentLevel,
      wantedStars: this.wantedStars,
      inVehicle: Boolean(this.drivenVehicle),
      vehicleName: this.drivenVehicle?.name ?? '',
      vehicleKind: this.drivenVehicle?.kind ?? null,
      vehicleSpeedKmh: this.drivenVehicle ? Math.round(Math.abs(this.drivenVehicle.speed) * 3.8) : 0,
      vehicleHp: this.drivenVehicle ? Math.round(this.drivenVehicle.hp) : 100,
      activeWeapon: this.activeWeapon,
      radioStation: this.radioStation,
      timeOfDay: this.timeOfDay,
      storyChapter: this.storyChapter,
      buddyActive: this.buddyActive,
      completedMissionIds: [...this.completedMissionIds],
      activeMission: this.activeMission ? { ...this.activeMission } : null,
      availableMissionPrompt,
      nearbyRestaurantPrompt,
      nearbyVehiclePrompt,
      insideBuildingName: this.currentInterior?.name ?? null,
      interiorPrompt,
      aimLocked: Boolean(this.aimTarget),
      aimTargetName: this.aimTarget?.label ?? null,
      isAiming: this.isAimActive(),
      driveCamMode: this.driveCamMode,
      bannerMessage: this.bannerMessage,
      subtitle: this.subtitle,
      playerX: px,
      playerZ: pz,
      playerYaw: this.playerYaw,
      blips,
      buildingsForMap: this.city.buildings,
      isWasted: this.isWasted,
      stats: { ...this.stats },
    });
  }

  public dispose() {
    this.disposed = true;
    this.triggerAutoSave();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    soundEngine.stopEngine();
    soundEngine.setPoliceSiren(false);

    this.postFx?.dispose();
    this.postFx = null;
    this.sky?.dispose();
    this.reflection?.dispose();
    this.reflection = null;

    // Properly dispose pooled geometries, materials, and all textures to prevent memory leaks
    this.sharedParticleGeo.dispose();
    this.sharedBulletGeo.dispose();
    this.sharedRocketGeo.dispose();
    this.particlePool.forEach((p) => (p.mesh.material as THREE.Material).dispose());
    this.projectilePool.forEach((p) => (p.mesh.material as THREE.Material).dispose());
    this.city.pool.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
