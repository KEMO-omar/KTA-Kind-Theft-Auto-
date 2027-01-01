import * as THREE from 'three';
import { maybeYield, resetSlice, workStepCount } from './cooperative';
import { perfBegin, perfCount, perfEnd, perfFrameStart, perfOn, perfSample } from './perf';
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
import { buildOfficerOffice, OFFICE_ROOM, OfficerOffice } from './office';
// [new-city] The Corniche and downtown batch. It builds into its own group and
// registers its colliders here, so the district is part of the live world
// instead of a folder nothing calls.
import { buildNewCity } from './newCity/build';
import { createParkedCarRig, loadParkedCarTemplate } from './parkedCars';
import { buildPlanGround } from './newCity/planGround';
import { PLAN_CORNICHE, PLAN_ISLAND, PLAN_PIER } from './planFrame';
import type { BuildingCollider, MissionSpot } from './city';
import { buildPlanBuildings } from './newCity/planBuildings';
import { buildPlanPierIsland } from './newCity/planPierIsland';
import { buildPlanKiosks } from './newCity/planKiosks';
import { buildCityEdge } from './newCity/cityEdge';
import { buildPlanMissionInteriors } from './newCity/planMissionInteriors';
import { buildPrintWorks } from './newCity/printWorks';
import { mergeStaticGeometry, setStaticMergeEnabled, type StaticMergeResult } from './staticMerge';
import { attachVehicleAnimation, preloadVehicleAssets, updateVehicleAnimation, vehicleAnimationState } from './vehicleAnim';

/**
 * [new-city] Where the new district stands in the live world, and the frame it
 * has to be read in. The batch is authored with +X along the Corniche and +Z
 * out to sea; the live map has its sea on +X, so the district is rotated a half
 * turn (group.rotation.y = PI) and dropped on the empty ground north of the old
 * town. Colliders go through the same transform, so the street is solid where
 * it is drawn.
 */
/** Seconds of mission time between the periodic mid-mission saves. */
const MISSION_AUTOSAVE_SECONDS = 10;

/**
 * How close an officer has to be to count as having eyes on the player.
 *
 * It was 36 m for a cruiser and 42 m for a helicopter, and the pursuit also
 * teleported cruisers to 58 m around the player whenever they fell behind, so
 * there was always a unit inside 36 m: five stars could not be escaped at all.
 * A cruiser or an officer on foot now has to be within 26 m, which is about one
 * street over. The helicopter keeps the longest sight in the game at 34 m - it
 * is what makes an escape hard, not what makes it impossible.
 */
/** How fast he can turn on the spot, radians per second. */
const MAX_TURN_RATE = 9.5;

const COP_SIGHT_RADIUS = 26;
const HELI_SIGHT_RADIUS = 34;

/**
 * How long the player has to stay out of every officer's sight to shake the
 * chase off completely. The meter that used to take 11 s now takes 15 s, so a
 * clean escape lands in the twenty-to-thirty second window even for a player
 * who breaks away in a straight line in a fast car.
 */
const ESCAPE_SECONDS = 15;

/**
 * How fast the police helicopter can actually fly, in metres per second.
 *
 * It used to be moved by a lerp toward a point 22 m from the player, which is a
 * speed limit only in name: the aircraft tracked a car doing 30 m/s without
 * losing a metre, so once a chopper was up nobody could ever be out of sight.
 * 24 m/s is faster than a cruiser and slower than a sports car, which is the
 * right shape for "hard to escape, not impossible".
 */
const HELI_MAX_SPEED = 24;
const NEW_CITY_ORIGIN = { x: -260, z: 0 };
const NEW_CITY_TO_WORLD = (x: number, z: number) => ({ x: -z + NEW_CITY_ORIGIN.x, z: x + NEW_CITY_ORIGIN.z });

/**
 * Where a new run starts: the east pavement of the district Corniche, half a
 * block from the junction. Written once because the player, the buddy who
 * stands beside him and anything else placed relative to the spawn all read it.
 */
const SPAWN_X = -254.0;
const SPAWN_Z = 28;


/**
 * [new-city] Aseela's café on the Corniche, and the spot chapter 1 sends the
 * player to.
 *
 * The Corniche frontage is a continuous run of imported buildings with no free
 * plot, so the café stands on the empty ground at the junction corner, on the
 * district side of the connector, facing that street's pavement. The numbers
 * here are world metres and are the single place the café's position is
 * written: the building, its apron, its ring and the mission checkpoint all
 * read them, so moving the café moves the chapter with it.
 */
const CORNICHE_CAFE = {
  x: -230,
  z: -20,
  /** Centre of the doorway on the +Z face. */
  door: { x: -230, z: -15.6 },
  /** Where the story's first checkpoint fires and where the ring stands. */
  arrival: { x: -230, z: -12.4 },
};

/**
 * Where chapter 2's five ambushers stand: the street and the apron in front of
 * the door, never inside its walls.
 *
 * Derived from the door rather than typed again. They used to be pinned to a
 * literal z of -5, so the day the cafe moved north or south the five of them
 * would have spawned in the street where it used to be, with no error anywhere
 * and no way to see it except by standing in the right place at the right time.
 */
const CAFE_AMBUSH = {
  x: CORNICHE_CAFE.x,
  centreZ: CORNICHE_CAFE.door.z + 10.6,
  spreadX: 20,
  spreadZ: 12,
};

/**
 * The cafe's apron, its kitchen annex and its two terrace rails, as offsets
 * from CORNICHE_CAFE.
 *
 * These were absolute metres written beside the constant, which is the same
 * trap as the ambush one level down: the cafe moves, the apron stays behind,
 * and the player walks to a door with no pavement in front of it. The offsets
 * are the shape; the constant is the position. Every number below reproduces
 * the metres the cafe was built to, so this commit changes no pixel.
 */
const CAFE_PARTS = {
  /** The apron: 16 by 15.6 m, stopping 5.5 m west of the cafe's centre. */
  apron: { minX: -5.5, maxX: 10.5, minZ: -6, maxZ: 9.6 },
  annex: { dx: 7.5, dz: -2.5 },
  railEast: { dx: 10.2, dz: 1.8, w: 0.18, d: 15.4 },
  railBack: { dx: 2.35, dz: -5.9, w: 15.7, d: 0.18 },
} as const;
import { GUN_SPECS, MELEE } from './weaponSpecs';
import {
  COOL_PER_SECOND,
  HEAT,
  HEAT_SOURCE_COOLDOWN,
  QUIET_BEFORE_COOLING,
  heatFloorForStars,
  starsForHeat,
} from './wanted';
import { StealthRun, createConeMesh, type StealthGuard } from './stealth';
import { MISSION_09, guardVision } from '../data/mission09NameInFile';
import { CORNICHE_SPAWNS } from './cornicheSpawns';
import {
  BLOCK_CENTERS,
  buildCityWorld,
  BuiltCity,
  CITY_BOUNDS,
  ISLAND_BOUNDS,
  isRoadRemoved,
  MAINLAND_SHORE_X,
  ROAD_CENTERS,
  registerSurfaceRect,
  surfaceTopAt,
  TOWER_LIFT,
  WORLD_LIMIT,
  WORLD_LIMIT_Z,
  WORLD_MAX_X,
  WORLD_MIN_X,
} from './city';
import { applyEdgeWear } from './materials';
import { VoicePlayer, type VoiceCharacterId } from './voices';

/**
 * The speed the walk cycle was authored at, in metres per second. Street
 * pedestrians move at this times their own scale; anything else makes the clip
 * play at a speed it was not recorded for and the feet slide.
 */
const WALK_SPEED = 1.35;

/**
 * How far the touch stick must leave its centre before it counts as input.
 *
 * 0.18 of the stick's radius, about 8 px on the 44 px thumbstick: far enough
 * that a resting thumb is silence, small enough that a deliberate push is
 * always read.
 */
const STICK_DEADZONE = 0.18;

export interface VoiceLine {
  character: VoiceCharacterId;
  line: number;
}
import {
  CharacterRig,
  createCafeSet,
  createEnterableInteriorBuilding,
  createCharacterMesh,
  setModelDetail,
  createPickupMesh,
  createPoliceHelicopterMesh,
  createVehicleMesh,
  EnterableInteriorResult,
  HelicopterRig,
  VehicleRig,
} from './models';
import { soundEngine } from './audio';
import {
  CharacterInstance,
  CharacterModelId,
  attachInstanceToRig,
  createCharacterInstance,
  applyLook,
  CHARACTER_LOOKS,
  type CharacterLook,
  loadCharacterModel,
  type LoadedModel,
  prefetchCharacterModel,
} from './characters';
import { calculateLevel, markOpeningFilmSeen, openingFilmSeen } from './saveSystem';
import {
  MISSION_9_BACKROOM,
  MISSION_9_OFFICE,
  SPEAKER_COLOR,
  SPEAKER_NAME,
  type ScriptLine,
} from '../data/voiceLines';
import {
  campaignMissionInfo,
  type CampaignGameplay,
  type CampaignMission,
  type CampaignWitness,
  type CampaignWitnessState,
} from '../data/campaignMission';
import {
  MISSION_PREREQUISITE,
  dialogueForMission,
  missionIsUnlocked,
  registerDialogueScript,
  resolveMissionGameplay,
  scriptFromLines,
} from '../dialogue/missions';
import {
  currentDialogue,
  dialogueIsMounted,
  dialogueIsOpen,
  discardDialogue,
  openDialogue,
  type DialogueResult,
} from '../dialogue/bridge';
import { deliverMissionOrder, deliverPlanNote } from '../phone/messages';
import { BeforeMissionFilm, type FilmHost } from '../cinema/beforeMission';
import { VideoFilm, type VideoFilmHost } from '../cinema/videoFilm';
import { buildFilm, type FilmDefinition, type StageMap } from '../cinema/timeline';
import { closeCinema, openCinema, patchCinema } from '../cinema/bridge';
import { FILM_CAN_BE_SKIPPED, FILM_ON_RESUME, campaignEndFilm, filmDefinitionForMission } from '../data/films';
import { videoForMission, videoUrl, type VideoFilmEntry } from '../data/films/videos';
import {
  CAMPAIGN_FINAL_MISSION_ID,
  CAMPAIGN_MISSION_IDS,
  CAMPAIGN_MISSION_TOTAL,
  campaignIsComplete,
  campaignMissionsDone,
} from '../data/campaign';
import { legacyStoryRingVisible } from '../data/legacyStoryRing';
import { OPENING_FILM_ID, OPENING_FILM_SEEN_KEY, openingFilmFor } from '../data/films/opening';
import { PRELUDE_CAFE } from '../data/preludeCafe';
import { MISSION_01 } from '../data/mission01LeftOfTheCafe';
import { MISSION_02 } from '../data/mission02PrintWorksCameras';
import { MISSION_05 } from '../data/mission05ClearTheNeighbourhood';
import { MISSION_06 } from '../data/mission06PrintWorksDoor';
import { MISSION_07 } from '../data/mission07BigBilal';
import { MISSION_08 } from '../data/mission08TheirMoney';
import { MISSION_10 } from '../data/mission10TowerKeeper';
import { MISSION_11 } from '../data/mission11HajSelim';
import { MISSION_12 } from '../data/mission12SecondPulse';
import { MISSION_03 } from '../data/mission03ExpressDelivery';
import { isTouchScheme } from './device';
import { MISSION_04 } from '../data/mission04WhoHeardWhat';
import { playWeaponFire, playWeaponReload, updateWeaponAnimations } from './weaponModels';
import { PostFx } from './postfx';
import { SkySystem, SkyPalette } from './sky';
import { PlanarReflection } from './reflection';
import { AdaptiveQuality, createQualityProfile, isHandheldDevice, QualityProfile } from './quality';
import { CHEAT_CODES, CheatId, findCheatByInput } from '../data/cheats';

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
  maxHp: number;
  exploded: boolean;
  smokeTimer: number;
  deployedCops: number;
  isTraffic: boolean;
  isPolice: boolean;
  isTank?: boolean;
  trafficDir: number;
  flashTimer: number;
  turretYaw: number;
  barrelPitch: number;
  barrelRecoil: number;
  shootCooldown: number;
  trafficRider?: CharacterRig;
  /** Cached tyre radius, measured once from the wheel geometry. */
  wheelRadius?: number;
  /** Last frame's yaw, so the front wheels can steer into a turn. */
  prevYaw?: number;
  /** Heading a traffic car is turning towards, instead of snapping to it. */
  turnTarget?: number;
  /** Which road axis this car is committed to: 'x' travels along x, 'z' along z. */
  laneAxis?: 'x' | 'z';
  /** A kerbside car: solid, enterable, and never moved by the traffic AI. */
  isParked?: boolean;
}

interface PedEntity {
  id: string;
  rig: CharacterRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** This pedestrian's multiple of the authored 1.35 m/s walk, 0.85 to 1.15. */
  walkScale: number;
  walkPhase: number;
  hp: number;
  dead: boolean;
  fallProgress: number;
  deadTimer: number;
  isHostile: boolean;
  isPolice: boolean;
  isPartner?: boolean;
  isBuddy?: boolean;
  stationed?: boolean;
  isPrisoner?: boolean;
  shootCooldown: number;
  fleeTimer: number;
  turnTimer: number;
}

interface PoliceHeliEntity {
  id: string;
  rig: HelicopterRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  orbitAngle: number;
  shootCooldown: number;
  flashTimer: number;
  smokeTimer: number;
  crashed: boolean;
  crashTimer: number;
  vy: number;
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

interface PooledShockwave {
  active: boolean;
  fireball: THREE.Mesh;
  ring: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

const VEHICLE_NAMES: Record<VehicleKind, { en: string; ar: string }> = {
  sports: { en: 'Veloce GT', ar: 'سبورت فيلوتشي GT' },
  muscle: { en: 'Dominator V8', ar: 'دومينيتور V8' },
  police: { en: 'KTA PD Interceptor', ar: 'دورية الشرطة' },
  taxi: { en: 'Cairo Bay Cab', ar: 'تاكسي المدينة' },
  suv: { en: 'Titan 4x4', ar: 'دفع رباعي تايتان' },
  bike: { en: 'Hayabusa R1', ar: 'موتوسيكل هايابوزا' },
  tank: { en: 'M1A2 Battle Tank', ar: 'دبابة قتالية ثقيلة' },
  heli: { en: 'KTA Gunship Helicopter', ar: 'طيارة هليكوبتر قتالية' },
  hatch: { en: 'Nasr 1100 Hatch', ar: 'نصر ١١٠٠ هاتشباك' },
  pickup: { en: 'El-Torky Pickup', ar: 'بيك أب التركي' },
  minibus: { en: 'Cairo Microbus', ar: 'ميكروباص القاهرة' },
  tuktuk: { en: 'Tuk-Tuk', ar: 'توكتوك' },
  sedan: { en: 'Fiat 128 Sedan', ar: 'فيات ١٢٨' },
};

const VEHICLE_MASS: Record<VehicleKind, number> = {
  bike: 0.45,
  sports: 1.0,
  taxi: 1.05,
  muscle: 1.2,
  police: 1.4,
  suv: 1.65,
  heli: 2.6,
  tank: 6.2,
  hatch: 0.8,
  pickup: 1.5,
  minibus: 2.2,
  tuktuk: 0.34,
  sedan: 1.05,
};

const MAX_PARTICLES = 120;
const MAX_PROJECTILES = 56;
const MAX_SHOCKWAVES = 6;

// Module-level reusable math helpers (Zero GC allocations per frame)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _cullSphere = new THREE.Sphere(new THREE.Vector3(), 5.5);
const _projScreenMatrix = new THREE.Matrix4();
const _frustum = new THREE.Frustum();

/** Which part of the world build is running, for the loading screen. */
export type BuildPhase = 'fetch' | 'textures' | 'city' | 'pools' | 'player' | 'shaders' | 'ready' | 'failed';

/** How far the build has got, as the engine actually measures it. */
export interface BuildProgress {
  /**
   * How many of the new district's buildings have been placed, and how many it
   * plans to place. Present only while the district is still arriving, which is
   * the stretch that used to show a bare hero on an empty plane.
   */
  placed?: number;
  expected?: number;
  phase: BuildPhase;
  /** 0-1 through the current phase. */
  fraction: number;
  /** 0-1 through the whole build. */
  overall: number;
}

/**
 * The two words the objective counter prints, per kind of thing counted.
 *
 * Kareem's own shape: «ملف 0/1 … العصابة 3/0». A label is a noun, never the
 * mission's sentence - the sentence is on the phone, and a sentence over the
 * play area is the clutter he asked to be rid of. A mission that counts
 * something these do not name passes its own `counterLabel`.
 */
const COUNTER = {
  file: { ar: 'ملف', en: 'File' },
  gang: { ar: 'العصابة', en: 'Gang' },
  places: { ar: 'المواقع', en: 'Places' },
  place: { ar: 'المكان', en: 'Place' },
  hack: { ar: 'الهاك', en: 'Hack' },
  points: { ar: 'نقاط', en: 'Points' },
  jumps: { ar: 'نطات', en: 'Jumps' },
  exit: { ar: 'الخروج', en: 'Exit' },
} as const;

export class KtaGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  /** Phone or tablet: the profile that keeps the frame rate above the picture. */
  public readonly isHandheld: boolean;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  /**
   * The build, as work done rather than time passed.
   *
   * The texture and city passes call cooperative.maybeYield() once per step, so
   * counting those calls counts finished steps. The two totals are read off the
   * files (65 yields in textures.ts, 350 in city.ts): if either gains or loses
   * yields the bar finishes early or late, never backwards, and the phase change
   * still carries it on to the next phase.
   */
  private static readonly BUILD_PHASES: Array<{ phase: BuildPhase; weight: number; steps: number }> = [
    { phase: 'fetch', weight: 0.05, steps: 7 },
    { phase: 'textures', weight: 0.2, steps: 65 },
    { phase: 'city', weight: 0.6, steps: 350 },
    { phase: 'pools', weight: 0.04, steps: 0 },
    { phase: 'player', weight: 0.08, steps: 0 },
    { phase: 'shaders', weight: 0.08, steps: 0 },
  ];
  private buildPhase: BuildPhase = 'fetch';
  // The Corniche district is built asynchronously and lands after the first
  // playable frame, so the cover stays up until it reports back rather than
  // dropping the player onto bare ground to watch it assemble around him.
  private newCityPlanned = 0;
  private newCityPlaced = 0;
  private newCityState: 'pending' | 'done' | 'failed' = 'pending';
  private prefetchDone = 0;
  private buildPhaseStart = 0;
  /** True once the loop is running: work held back for the first frame may start. */
  private worldReady = false;
  private pendingNpcModels: Array<{
    rig: CharacterRig;
    modelId: CharacterModelId;
    height: number;
    ped?: PedEntity;
    look?: CharacterLook;
  }> = [];
  private deferredBuilds: Array<() => void> = [];
  /** When the world became playable, so a late-queued build cannot wait forever. */
  private worldReadyAt = 0;
  /** The build-failure notice, when the world failed to build. */
  private buildErrorEl: HTMLElement | null = null;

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
  /**
   * True when the only pointer is a finger. The HUD already decides this the
   * same way to show its touch controls, so a hint and the control it points at
   * cannot disagree about what the player has.
   */
  private readonly touchOnly = isTouchScheme();
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onPauseRequest: () => void;
  private onAutoSave?: (state: SavedGameState) => void;
  private onOpeningFilmEnd?: () => void;

  private playerRig!: CharacterRig;
  private playerLight?: THREE.PointLight;
  /** Six street lights that follow the player, so the light count never changes. */
  private streetLights: THREE.PointLight[] = [];
  /**
   * Interior lamps, adopted out of the scene and served by a fixed pool.
   *
   * Every interior used to add its own lights to the world and leave them
   * there: police HQ nine, the office five, the cafe, the market, the print
   * works and the street furniture on top. Standing outside on the corniche the
   * scene held 56 lights, 55 of them lit, and three renders forward - so every
   * lit pixel of every material ran a 55-iteration loop. On a phone that is the
   * frame cost that reads as a hang.
   *
   * The fix is the same shape as the street lamp pool that already worked: a
   * fixed number of lights, created once, never added or removed, moved onto
   * whichever interior lamps are nearest the player. The count is constant, so
   * no material ever recompiles.
   */
  private interiorLightSpots: Array<{
    x: number;
    y: number;
    z: number;
    color: number;
    intensity: number;
    distance: number;
    decay: number;
  }> = [];
  private interiorLightPool: THREE.PointLight[] = [];
  /** Time-of-day sun and sky strengths, before the indoor cut scales them. */
  private baseSunIntensity = 2.9;
  private baseHemiIntensity = 1.25;
  /** The sky's image-based ambient, before the indoor cut scales it. */
  private baseEnvIntensity = 1.2;
  /** 0 outdoors, 1 fully indoors; damped so a doorway does not snap. */
  private indoorMix = 0;
  private lampHeads: THREE.Vector3[] = [];
  private heroCharacter: CharacterInstance | null = null;
  /** Rigged bodies for NPCs, with the primitive rig as the far LOD. */
  private npcModels: { instance: CharacterInstance; rig: CharacterRig; ped?: PedEntity }[] = [];
  /** The rigged model behind each ped, so the ped's state can pick its pose. */
  private pedInstances = new Map<PedEntity, CharacterInstance>();
  private npcModelCursor = 0;
  private static readonly NPC_MODEL_IDS: CharacterModelId[] = [
    'ped_casual',
    'ped_hoodie',
    'ped_beach',
    'ped_worker',
    'ped_female_worker',
  ];
  /**
   * How far a pedestrian keeps its full model instead of the primitive body.
   *
   * The frame-cost patch that came with this one halved this to 30 m. It is not
   * taken: Kareem's complaint this morning was that the street looked empty, and
   * halving the distance at which people are drawn makes it emptier. Frame cost
   * is real, but it is bought elsewhere - the HUD cadence, the frustum culling
   * and the lamp pool in this same patch - and not by thinning the street.
   */
  private static readonly NPC_MODEL_RANGE = 62;
  /** Fixed interior lamp pool: constant count, so no material ever recompiles. */
  private static readonly INTERIOR_LIGHT_POOL = 8;
  /**
   * Gap between warmed cast bodies: one per quiet moment, never a burst.
   *
   * Three seconds, not a tight loop. Each parse is 80 to 130 ms on a fast
   * desktop and several times that on a phone, so warming the whole cast is
   * twelve short stalls either way - spaced out, and only while nothing is
   * happening, they are far cheaper than one of them landing in the middle of a
   * scene. It also never runs during a mission or a film: those are the moments
   * he is watching.
   */
  private static readonly CAST_WARM_GAP_MS = 3000;
  /**
   * Story actors: the same range, kept as its own name because a film's camera
   * sits far from the actor it is shooting, and a wide shot must never swap
   * Aseela or the buddy for the primitive body. Equal to the pedestrian range on
   * purpose, so the per-entry choice has nothing to choose.
   */
  private static readonly NPC_STORY_MODEL_RANGE = 62;
  // [new-city] The player starts on the Corniche, in front of the new frontage,
  // facing it. The old district is a short walk east along the same street.
  /** The plan's own building colliders, for checks. */
  planBuildingColliders: BuildingCollider[] = [];

  /** Where a mission script should aim in the new interiors. */
  planMissionSpots: ReturnType<typeof buildPlanMissionInteriors>['spots'] | null = null;
  /** The print works, where missions 2, 6 and 7 stand. */
  printWorksSpots: ReturnType<typeof buildPrintWorks>['spots'] | null = null;
  staticMerge: StaticMergeResult | null = null;
  /**
   * How much of the camera trail the static city leaves clear, 0 to 1.
   *
   * `pointInsideBuilding` knows the city's buildings and nothing else, so an
   * awning, a shopfront canopy or a bridge parapet is invisible to it: stand
   * under one and the camera goes inside it and the frame fills with the back
   * of the canopy. The merged static meshes are exactly the geometry with no
   * collider of its own, and a ray against them is the honest test. It is one
   * ray, re-cast every fourth frame and held between casts, because the camera
   * moves smoothly enough that a stale answer cannot be seen.
   */
  private cameraRay = new THREE.Raycaster();
  private cameraClearFraction = 1;
  private cameraOcclusionTick = 0;
  /**
   * The height of whatever is directly over his head, or 0 when nothing is
   * within reach. A canopy is never between the camera and his head, so neither
   * trail cast sees it: stand him under one with the camera level with the
   * slab's edge and the frame fills with its underside while the occlusion test
   * reports the trail clear. The camera is kept a metre below this instead.
   */
  private cameraCeilingY = 0;

  /** Turn the static merge on or off at runtime, for A/B walks and frames. */
  setStaticMerge(enabled: boolean): void {
    if (this.staticMerge) setStaticMergeEnabled(this.staticMerge, enabled);
  }

  private playerX = SPAWN_X;
  private playerY = 0.2;
  private playerZ = SPAWN_Z;
  private playerVx = 0;
  private playerVy = 0;
  private liftPromptKey = 0;
  private hospitalPatient: THREE.Group | null = null;
  private liftCooldown = 0;
  private playerVz = 0;
  private deathX = Number.NaN;
  private deathZ = Number.NaN;
  // [new-city] He starts on the pavement half a block from the junction, looking
  // at the cross street that leads back to the old town.
  private playerYaw = 2.51;
  // A mission can ask for a closer, tighter camera without touching how the
  // city or a car follows the player. Null means the built-in behaviour.
  private cameraProfile: { trail: number; height: number } | null = null;
  // [mission-9] The officer's office: new geometry from `office.ts`, and the
  // furniture's solid parts join the city's collision list.
  private officerOffice: OfficerOffice | null = null;
  // Mission 9's attempt: the guards, their eyes, and where a restart puts him.
  private stealth: StealthRun | null = null;
  private stealthStage: 'in' | 'scene' | 'out' = 'in';
  private stealthClock = 0;
  /** True once the spotted warning has fired for the sighting in progress. */
  private spottedWarned = false;
  private stealthGuards: Array<{ guard: StealthGuard; ped: PedEntity }> = [];
  private walkPhase = 0;
  private health = 100;
  private maxHealth = 100;
  private armor = 50;
  private cash = 600;
  private respect = 100;
  private currentLevel = 1;
  private wantedStars = 0;
  private crimeHeat = 0;
  /** Seconds since the last crime; heat only comes off while this is long. */
  private heatIdle = 0;
  /** Per-kind gates, so a burst of bullets is not a burst of heat. */
  private heatCooldowns: Record<string, number> = {};
  /** Whether any officer can see the player, refreshed once per frame. */
  /** How fast he is turning right now, radians per second; drives the lean. */
  private playerTurnRate = 0;
  private pursuitSeen = false;
  /** Where the pursuit is heading: him while he is in sight, else where he was. */
  private pursuitX = 0;
  private pursuitZ = 0;
  private pursuitKnown = false;
  private wantedHideTimer = 0;
  private isWasted = false;
  private actionCooldown = 0;
  private muzzleFlashTimer = 0;
  private muzzleFlashMesh!: THREE.Mesh;
  private activeWeapon: WeaponId = 'pistol';
  private radioStation: RadioStationId = 'cairo';
  private timeOfDay: TimeOfDay = 'sunset';

  private vehicles: VehicleEntity[] = [];
  /**
   * The kerbside cars.
   *
   * Kept out of `vehicles` on purpose: the 26-car cap in the cheat spawner and
   * the traffic AI both walk that list, and twenty-three parked cars would sit
   * in both for no reason. They are solid and enterable, and a car that gets
   * entered is promoted into `vehicles` where all the driving code already is.
   */
  private parkedCars: VehicleEntity[] = [];
  /** Abqarino's car, waiting at the exit for as long as the attempt lasts. */
  private mission09Car: VehicleEntity | null = null;
  private peds: PedEntity[] = [];
  /** Counts down between pedestrian streaming passes; see streamPedestrians. */
  private pedStreamTimer = 0;
  private policeHelis: PoliceHeliEntity[] = [];
  private partnerNpc: PedEntity | null = null;
  private buddyNpc: PedEntity | null = null;
  private buddyActive = false;
  private buddyCalloutCooldown = 0;

  private particlePool: PooledParticle[] = [];
  private particleCursor = 0;
  private projectilePool: PooledProjectile[] = [];
  private projectileCursor = 0;
  private shockwavePool: PooledShockwave[] = [];
  private shockwaveCursor = 0;
  private sharedBulletGeo!: THREE.BoxGeometry;
  private sharedRocketGeo!: THREE.SphereGeometry;
  private sharedParticleGeo!: THREE.BoxGeometry;
  private sharedFireballGeo!: THREE.SphereGeometry;
  private sharedShockRingGeo!: THREE.RingGeometry;

  private drivenVehicle: VehicleEntity | null = null;
  private cameraShakeTimer = 0;
  private cameraShakeAmp = 0;
  private damageFlashTimer = 0;
  private speedBumpCooldown = 0;

  private cameraOrbitYaw = 0;
  // On foot the camera settles in behind him while he walks forward. A drag or
  // Q takes the view for a moment, then this timer hands it back.
  private onFootCamOverride = 0;
  // The keys keep meaning the world direction they meant when they were pressed,
  // so the camera can come round behind him without steering him: the input is
  // read against the camera yaw captured when the direction last changed.
  private inputRefYaw = 0;
  private lastInputDirYaw = 0;
  private inputDirHeld = false;
  private cameraPitch = 0.28;
  /**
   * Place the camera on its target this frame instead of easing towards it.
   *
   * True at start-up and after a film, because both are moments where the
   * camera has no business travelling: at start-up it used to sit at the world
   * origin and fly 250 m to the player, and after a film it flew back from
   * wherever the last shot left it, straight through whatever stood between.
   */
  private cameraSnap = true;
  private draggingCam = false;
  private camPointerId: number | null = null;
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
  private aimTargetScreen: { x: number; y: number } | null = null;
  private playerScreenBox: { left: number; right: number; top: number; bottom: number } | null = null;
  private activeCampaign: CampaignMission | null = null;
  /** [dialogue-hook] The mission whose scene the dialogue layer is playing. */
  private dialogueMission: CampaignMission | null = null;
  private campaignFightActive = false;
  /** The fight this campaign mission resolved to, once the path is known. */
  private activeCampaignGameplay: CampaignGameplay | null = null;
  /** A stand-still objective: inside the circle the clock runs, outside it resets. */
  private campaignHold: { x: number; z: number; radius: number; seconds: number } | null = null;
  private campaignGuards = new Set<PedEntity>();
  /**
   * The men a street mission (the sweep, the co-op raid) actually spawned.
   *
   * Roughly every seventh ambient pedestrian is hostile, so counting any
   * hostile's death let a player start the sweep, drive away, and watch it
   * finish itself when a car or an explosion killed somebody he never touched.
   * Only these count.
   */
  private streetMissionGuards = new Set<PedEntity>();
  private campaignReach: { x: number; z: number; y?: number; radius?: number } | null = null;
  /**
   * A run's clock before the first checkpoint: the seconds the mission holds
   * until the player touches it. 0 means the clock is not waiting.
   */
  private campaignClockPending = 0;
  /** The vehicle a delivery run is watched on. Losing it fails the mission. */
  private campaignDeliveryVehicle: VehicleEntity | null = null;
  /** The people a campaign mission has to talk to, and what each one has done. */
  private campaignWitnesses: Array<{ def: CampaignWitness; ped: PedEntity; state: CampaignWitnessState }> | null =
    null;

  private driveCamMode: DriveCameraMode = 'chase';
  private driveCamRelYaw = 0;
  private driveCamRecenterDelay = 0;
  private smoothedDriveCamYaw = 0;

  private currentInterior: EnterableInteriorResult | null = null;
  private announcedInteriorId: string | null = null;
  private driftSmokeTimer = 0;

  private storyChapter = 1;
  private completedMissionIds: string[] = [];
  /**
   * The end of the campaign.
   *
   * `campaignComplete` and `campaignEndingShown` are the save: the first says
   * all twelve missions are done, the second says the ending has been seen and
   * must never run again. `pending` and `active` are this run's memory of the
   * sequence - waiting to play, and on screen right now - and are never saved:
   * a game closed in the middle of the ending comes back owing the ending.
   */
  private campaignComplete = false;
  private campaignEndingShown = false;
  private campaignEndingPending = false;
  private campaignEndingActive = false;
  /** The ending is on its card, not on the film that may come before it. */
  private campaignEndingOnCard = false;
  /** The mission id the last autosave was written for, so a start saves once. */
  private lastAutoSavedMissionId: string | null = null;
  /** Seconds since the last periodic save while a mission runs. */
  private missionAutoSaveClock = 0;
  private activeMission: MissionInfo | null = null;
  private missionTargets: Array<{ x: number; z: number; marker: THREE.Mesh; radius?: number }> = [];
  private missionCheckpointsTotal = 0;
  private missionCheckpointsDone = 0;
  private missionStuntStartCount = 0;

  private bannerMessage: HudSnapshot['bannerMessage'] = null;
  /** What the interact control shows, and how long it lingers after the target goes. */
  private lastInteract: HudSnapshot['interact'] = null;
  private interactHoldTimer = 0;
  private bannerTimer = 0;
  private subtitle: DialogueSubtitle | null = null;
  private voices = new VoicePlayer();
  /** A recorded story scene: who speaks next, and how long the current take runs. */
  /**
   * `awaitingTake` is the scene holding still while a recorded line loads.
   *
   * Without it the scene advanced on the next frame, because a take's length
   * only arrives with its metadata: `timer` was still the previous line's
   * (already spent) value, so three lines could fire inside fifty milliseconds
   * and each one cut the one before it. Measured on the live build: four
   * speakers' lines started within 50 ms of each other at the top of mission 1.
   */
  private storyScene: { lines: ScriptLine[]; index: number; timer: number; awaitingTake?: boolean } | null = null;
  private storyActors: THREE.Group[] = [];
  /**
   * The actors a film spawned, and the gameplay bodies it hid, so both can be
   * put back the moment the film ends. Without this a cast scene leaves its
   * stand-ins standing in the street for ever - which is how a second, frozen
   * Kimo ended up next to the real one.
   */
  private filmActors: Array<{ group: THREE.Group; spot: string }> = [];
  private filmHidden: Array<{ object: THREE.Object3D; visible: boolean }> = [];
  /** Story actors a campaign mission has already put in the world, by character and spot. */
  private campaignCastSpawned = new Set<string>();
  private subtitleTimer = 0;
  private hudEmitTimer = 0;
  private autoSaveTimer = 0;
  private lodUpdateTimer = 0;
  private paused = false;
  /**
   * World-space gameplay markers: interaction rings, mission rings, checkpoint
   * columns. They are affordances for a player, and a film has no player, so they
   * come out of the frame while control is away and come back with it.
   *
   * Collected once, by tag, instead of each system handing its own objects over:
   * a marker added later only has to set `userData.gameplayMarker`.
   */
  private gameplayMarkers: THREE.Object3D[] = [];
  private gameplayMarkersCollected = false;
  // [cinema] The film in front of the current mission, if one is registered for
  // it. While this is set the world is paused and the film owns the camera.
  /**
   * Either runner: a scene played live, or a recorded film played back.
   *
   * Both answer the same questions - running, elapsed, duration, progress,
   * tick, skip - so nothing outside this field has to know which one it is
   * holding. That is what lets a mission with a recording and a mission with
   * only a scene go through the same `beginFilm` and the same finished event.
   */
  private film: BeforeMissionFilm | VideoFilm | null = null;
  /** The recording on screen while a video film plays. */
  private filmVideo: HTMLVideoElement | null = null;
  /** The recording's last frame, held over the world until the mission draws. */
  private filmFreeze: HTMLCanvasElement | null = null;
  private filmFreezeFrames = 0;
  /** The mission whose film just ended: its start is let through without a film. */
  private filmBypass: string | null = null;
  /**
   * The mission a film just opened, whether it played to the end or the player
   * cut it short. The mission starts without its own dialogue lines: the film
   * was the opening, and playing both is the duplicate Kareem hit on 31 Dec
   * 2026 («كده كده الحوار بيتعاد و تاني مرة مش محتاجينه شيلوه»).
   */
  private filmOpenedMission: string | null = null;
  private filmUiClock = 0;
  private filmLodClock = 0;
  /** [dev] The film's clock, held still so a still frame can be taken of it. */
  private filmHold = false;
  /**
   * [cinema] The opening film: the one that plays once, after the character is
   * picked and before the player is let into the world.
   *
   * It is not a mission film. Nothing starts when it ends, and it runs before
   * any mission is in reach. What it shares with a mission film is the whole
   * path - the same scene format, the same runner, the same camera, the same
   * overlay - which is the point: there is no second way to play a film.
   *
   * Prepared behind the loading cover (its bodies parsed, its hero attached) and
   * started by the app at the moment the cover comes down, so its first frame is
   * the first thing the player sees.
   */
  private openingFilm: FilmDefinition | null = null;
  private openingFilmState: 'idle' | 'playing' | 'done' = 'idle';
  /** Resolves when the hero's own body is attached, or when it never will be. */
  private heroBodyReady: Promise<void> = Promise.resolve();
  /**
   * How long the opening film waits for the hero's body before going on without
   * it. The body is downloaded during the city build and parsed as soon as it
   * arrives, so this is almost always already done; the cap is for the case
   * where it never arrives, where a film with a box in it still beats a game
   * that never opens.
   */
  private static readonly HERO_BODY_WAIT_MS = 6000;
  private airTime = 0;
  private activeCheats = new Set<CheatId>();
  private chaosTimer = 0;
  private currentPlayerScale = 1.0;
  private flightTrailTimer = 0;
  private regenTimer = 0;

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
    /**
     * The opening film is over - watched, skipped or abandoned. The app opens
     * the start screen on this and nothing else.
     */
    onOpeningFilmEnd?: () => void;
  }) {
    this.container = options.container;
    this.character = options.character;
    this.language = options.language;
    this.onHudUpdate = options.onHudUpdate;
    this.onPauseRequest = options.onPauseRequest;
    this.onAutoSave = options.onAutoSave;
    this.onOpeningFilmEnd = options.onOpeningFilmEnd;
    this.maxHealth = options.character.stats.maxHealth;
    this.health = this.maxHealth;

    this.isHandheld = isHandheldDevice();
    // ?gl=hardware exercises the desktop/handheld rendering path on a software
    // renderer, so the measurement harness can see what a phone would get.
    const forceHardware = (() => {
      try {
        return new URLSearchParams(window.location.search).get('gl') === 'hardware';
      } catch {
        return false;
      }
    })();
    this.isSoftwareGl = forceHardware ? false : (() => {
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

    this.quality = createQualityProfile(this.isSoftwareGl, this.isHandheld);
    this.renderScale = this.quality.renderScale;
    setModelDetail(this.quality.modelDetail);
    // Vehicle bodies are small GLBs with a clip per part; warming them here
    // means the street is not waiting on a fetch when it spawns its traffic.
    preloadVehicleAssets();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.quality.postFx,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    // A phone at devicePixelRatio 3 draws nine times the pixels of one at 1 for
    // the same picture, and on a handheld that is the whole budget. Handhelds
    // render at 1; desktops keep the cap they had.
    // The cap comes from the tier instead of a flat 1 for every handheld: a
    // phone at devicePixelRatio 1.5 was being drawn at 1 and read as pixelated.
    // Software GL still renders at 1, and the adaptive stepper drops the cap
    // back to 1 if the device cannot hold the frame.
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.quality.pixelRatioCap),
    );
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // A handheld draws half the distance: everything past it is hidden by the
    // fog anyway, and the far plane is what decides how much of the city the
    // renderer has to consider at all.
    this.camera = new THREE.PerspectiveCamera(
      62,
      (this.container.clientWidth || window.innerWidth) / (this.container.clientHeight || window.innerHeight),
      0.2,
      this.isHandheld ? 260 : 480,
    );

    this.sky = new SkySystem(this.renderer);
    this.scene.add(this.sky.dome);

    this.setupLighting();
    // A rejected build is the one failure the player cannot report and the
    // console cannot show by itself, so it is caught and put on screen.
    void this.buildWorld(options).catch((err: unknown) => this.reportBuildFailure(err));
  }

  /**
   * How far the world build has got.
   *
   * Read by the loading screen; it reflects finished work, so a slow phone
   * shows a slow bar rather than a bar on a timer.
   */
  public buildProgress(): BuildProgress {
    if (this.buildPhase === 'failed') return { phase: 'failed', fraction: 0, overall: 0 };
    if (this.buildPhase === 'ready') {
      if (this.newCityState === 'pending') {
        // The cover ends when the district exists, not when the hero first
        // stands. The bar is driven by buildings that are actually placed, so a
        // slow phone shows a slow bar instead of one stuck at its minimum.
        const expected = Math.max(this.newCityPlanned, this.newCityPlaced);
        const fraction = expected > 0 ? Math.min(0.98, this.newCityPlaced / expected) : 0;
        return {
          phase: 'city',
          fraction,
          overall: Math.min(0.99, 0.9 + 0.09 * fraction),
          placed: this.newCityPlaced,
          expected: expected || undefined,
        };
      }
      return { phase: 'ready', fraction: 1, overall: 1 };
    }
    const plan = KtaGameEngine.BUILD_PHASES;
    const idx = plan.findIndex((entry) => entry.phase === this.buildPhase);
    const entry = plan[idx < 0 ? 0 : idx];
    const done = entry.phase === 'fetch' ? this.prefetchDone : workStepCount() - this.buildPhaseStart;
    const fraction = entry.steps > 0 ? Math.min(0.99, Math.max(0, done / entry.steps)) : 0;
    let overall = 0;
    for (const phase of plan) {
      if (phase.phase === entry.phase) break;
      overall += phase.weight;
    }
    return { phase: this.buildPhase, fraction, overall: Math.min(1, overall + entry.weight * fraction) };
  }

  /**
   * Download the models the world will need, without parsing them.
   *
   * Each finished download counts as a build step, so the loading screen shows
   * this work instead of hiding it behind the city.
   */
  private startCharacterPrefetch() {
    const look = CHARACTER_LOOKS[this.character.id] ?? CHARACTER_LOOKS.aseela;
    const ids = new Set<CharacterModelId>([look.modelId, ...KtaGameEngine.NPC_MODEL_IDS]);
    // Aseela is mission 9's, but her file is small and her scene is a load
    // screen of its own if it has to fetch then.
    ids.add('asila');
    for (const id of ids) {
      void prefetchCharacterModel(id)
        .then(() => {
          this.prefetchDone += 1;
        })
        .catch(() => {
          // A failed download is not a failed build: the loader will try again
          // when the model is actually needed.
          this.prefetchDone += 1;
        });
    }
  }

  private beginBuildPhase(phase: BuildPhase) {
    this.buildPhase = phase;
    this.buildPhaseStart = workStepCount();
  }

  /**
   * Everything that was kept off the critical path, run once the player can see
   * the world: the interiors nobody is standing in, and the character models for
   * the street. Nothing here blocks the first frame.
   */
  /**
   * Drain the deferred build when the player is close enough to see the gap.
   *
   * The print works and the plan interiors are the only things in the queue, and
   * the print works is where missions 2, 6 and 7 stand. A player who walks up to
   * block 72 must never find a hole because a timer did not fire, so proximity
   * is the last trigger: it costs one distance check per frame while the queue
   * is non-empty and nothing at all once it is drained.
   */
  private flushDeferredIfNear() {
    if (this.deferredBuilds.length === 0) return;
    // Whatever queued this, it has waited long enough once the world is
    // playable and a second has passed: the first-frame timers have already
    // fired by then, so a queue that is still full means it was filled after
    // they ran. That was the real bug behind the missing print works - the
    // queue was populated later than the drain, so every trigger found it empty
    // and it never drained at all.
    if (this.worldReady && performance.now() - this.worldReadyAt > 1000) {
      this.flushDeferredWork();
      return;
    }
    const toPrintWorks = Math.hypot(this.playerX + 125, this.playerZ + 28);
    const toPlanInteriors = Math.hypot(this.playerX + 8, this.playerZ - 58);
    if (toPrintWorks < 70 || toPlanInteriors < 70) this.flushDeferredWork();
  }

  /**
   * Parse and compile the cast bodies a mission can put on screen, before a
   * mission does.
   *
   * The boot downloads every character file but only parses the player's model,
   * the pedestrian rigs and Aseela - those are the ones that spawn at once.
   * Everything else in CHARACTER_LOOKS is parsed the first time that character
   * appears, which for a mission character means in the middle of a scene, on
   * the main thread, in front of the player: a measured 82 to 129 ms on a fast
   * desktop for one body, and several times that on a phone.
   *
   * So the rest of the cast is walked here, after the world is playable, one
   * body at a time with a gap between them, and each body is drawn once off
   * screen so its shader programs compile now instead of the first time he
   * looks at it. The gap is the point: one body per quiet moment, never a
   * burst, and nothing here runs before the player is in control.
   */
  private startCastWarmup() {
    const alreadyParsed = new Set<CharacterModelId>([...KtaGameEngine.NPC_MODEL_IDS, 'asila']);
    const playerLook = CHARACTER_LOOKS[this.character.id] ?? CHARACTER_LOOKS.aseela;
    alreadyParsed.add(playerLook.modelId);
    const queue = [...new Set(Object.values(CHARACTER_LOOKS).map((look) => look.modelId))].filter(
      (id) => !alreadyParsed.has(id),
    );
    if (queue.length === 0) return;

    const step = () => {
      if (this.disposed) return;
      // Never while he is watching something: a mission, a film or a dialogue.
      if (this.activeMission || this.film || this.paused) {
        window.setTimeout(step, KtaGameEngine.CAST_WARM_GAP_MS);
        return;
      }
      const id = queue.shift();
      if (!id) return;
      void loadCharacterModel(id)
        .then((model) => this.warmBodyPrograms(model))
        .catch(() => {
          // A body that will not load here will be tried again when it is
          // actually needed; a warm-up must never break the game.
        })
        .finally(() => {
          if (!this.disposed) window.setTimeout(step, KtaGameEngine.CAST_WARM_GAP_MS);
        });
    };
    // Two seconds in: the first painted frames and the deferred world build are
    // the player's first impression and must not compete with this.
    window.setTimeout(step, 2000);
  }

  /**
   * Compile a warmed body's shaders off screen.
   *
   * The body is put in the real scene - the programs three builds depend on the
   * lights, fog and shadow state of the scene it will actually be drawn in, so
   * a stand-in scene would compile the wrong variant - and parked far below the
   * world for the moment it takes to compile, then taken back out.
   */
  private warmBodyPrograms(model: LoadedModel): Promise<void> {
    if (this.disposed) return Promise.resolve();
    // A throwaway copy, not the model's own scene. The scene is shared: a film's
    // cast spawning while a warm-up is in flight builds its body from this very
    // object, and a body cloned from one parked at y -600 stands 600 m under the
    // street for the rest of its life - correctly positioned rig group, nothing
    // in shot, nothing thrown, nothing logged. The copy shares geometry and
    // materials, so it compiles the same programs the real body will draw with.
    const probe = model.scene.clone(true);
    probe.position.set(0, -600, 0);
    this.scene.add(probe);
    probe.updateMatrixWorld(true);
    const done = () => {
      this.scene.remove(probe);
    };
    const compile = this.renderer.compileAsync?.(this.scene, this.camera);
    if (compile && typeof compile.then === 'function') return compile.then(done, done);
    this.renderer.compile(this.scene, this.camera);
    done();
    return Promise.resolve();
  }

  private flushDeferredWork() {
    if (this.disposed) return;
    const builds = this.deferredBuilds;
    this.deferredBuilds = [];
    for (const run of builds) {
      try {
        run();
      } catch (err) {
        console.error('[build] deferred world build failed', err);
      }
    }
    // The deferred interiors and the print works added colliders after the
    // first grid was built.
    this.rebuildBuildingGrid();
    // The story ring and the café are created in here, and the HUD only emits
    // when something asks it to. Without this the mission hint keeps whatever
    // it picked before those spots existed - at spawn that was a mission 230 m
    // away while the story ring stood 18 m off, and it stayed wrong until some
    // unrelated event refreshed the snapshot.
    this.emitHud();
    const models = this.pendingNpcModels;
    this.pendingNpcModels = [];
    for (const queued of models) {
      this.loadNpcModel(queued.rig, queued.modelId, queued.height, queued.ped, queued.look);
    }
    // The deferred builds that just ran added their own lamps. Take them now,
    // before the next frame draws, so the light count settles as soon as the
    // world does instead of staying high for the rest of the session.
    this.adoptInteriorLights();
    this.updateInteriorLightPool();
  }

  /**
   * The build threw. Say so on screen instead of leaving a black canvas.
   *
   * Kept out of the React tree on purpose: the engine owns its container, and a
   * build failure has to be visible even if the surrounding UI never mounts.
   */
  private reportBuildFailure(err: unknown): void {
    console.error('[build] the world failed to build', err);
    if (this.disposed) return;
    // Without this the loading screen never hears about it: buildProgress() only
    // reports a phase it knows, so a failed build read as "fetch, 0%" forever,
    // the loading cover stayed up, and the panel below was painted behind it.
    this.buildPhase = 'failed';
    const detail = err instanceof Error ? (err.stack ?? err.message) : String(err);
    const el = document.createElement('div');
    el.setAttribute('data-kta-build-error', '');
    el.style.cssText =
      'position:absolute;left:12px;right:12px;bottom:12px;z-index:60;padding:12px 14px;' +
      'border-radius:10px;background:#7f1d1d;color:#fee2e2;border:1px solid #ef4444;' +
      'font:13px/1.5 system-ui,sans-serif;max-height:45vh;overflow:auto;white-space:pre-wrap;';
    const detailEl = document.createElement('div');
    detailEl.style.whiteSpace = 'pre-wrap';
    detailEl.textContent = `تعذّر بناء المدينة.\nThe city failed to build.\n\n${detail}`;
    // A way back. The panel used to end the session: the cover stayed up over
    // it and there was nothing to press. A build that fails is a dead end a
    // player can walk out of by reloading, and reloading is the retry - the
    // world is built from scratch every time the page loads.
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.setAttribute('data-kta-build-retry', '');
    retry.textContent = 'جرّب تاني';
    retry.style.cssText =
      'margin-top:10px;padding:9px 16px;border-radius:9px;border:1px solid #fca5a5;' +
      'background:#fecaca;color:#450a0a;font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;';
    retry.addEventListener('click', () => window.location.reload());
    el.append(detailEl, retry);
    if (getComputedStyle(this.container).position === 'static') {
      this.container.style.position = 'relative';
    }
    this.container.appendChild(el);
    this.buildErrorEl = el;
  }

  /**
   * Everything the world needs before its first frame, run in slices.
   *
   * This used to run inside the constructor: several seconds of meshes,
   * materials and shader compiles in one task, so the tap that started the game
   * got no frame and the game read as frozen. Yielding between the phases lets
   * the browser paint and take input while the city goes up. The order is
   * unchanged, so the world is identical when it finishes.
   */
  private async buildWorld(options: {
    container: HTMLElement;
    character: CharacterProfile;
    language: Language;
    initialSave?: SavedGameState | null;
    onHudUpdate: (snapshot: HudSnapshot) => void;
    onPauseRequest: () => void;
    onAutoSave?: (state: SavedGameState) => void;
  }): Promise<void> {
    resetSlice();
    // The bytes for the cast download while the city is built: the network is
    // idle through all of it, and the parse still waits for the first frame.
    this.beginBuildPhase('fetch');
    this.startCharacterPrefetch();
    this.beginBuildPhase('textures');
    this.textures = await createCityTextures(this.renderer);
    await maybeYield();
    if (this.disposed) return;
    this.beginBuildPhase('city');
    const cityBuildStarted = performance.now();
    this.city = await buildCityWorld(this.scene, this.textures, {
      normalMaps: this.quality.normalMaps,
      decals: this.quality.decals,
      instancing: this.quality.instancing,
      displacement: this.quality.displacement,
      volumetricLamps: this.quality.volumetricLamps,
      detail: this.quality.modelDetail,
    });
    if (perfOn) perfSample('buildCity', performance.now() - cityBuildStarted);
    await maybeYield();
    if (this.disposed) return;
    this.city.buildingMats.forEach((m) => applyEdgeWear(m, 0.45));
    this.rebuildBuildingGrid();
    this.beginBuildPhase('pools');
    await this.initObjectPools();
    await maybeYield();

    // [mission-9] The officer's office in the HQ's north-west room. Built here
    // so nothing in the city files has to know the mission exists.
    this.officerOffice = buildOfficerOffice(this.scene);
    this.city.buildings.push(...this.officerOffice.colliders);

    // [plan] The approved plan's street surface, under everything else: the
    // Corniche carriageway, the diagonal arterial sampled from its five bend
    // points, and the alley network, which is the gap between the 110 block
    // plots rather than anything drawn as an alley. Synchronous and cheap, so it
    // is on screen before the GLB city has finished loading.
    const planGround = buildPlanGround(this.scene);
    await maybeYield();
    if (planGround.blocks !== 110) {
      // The table has 110 blocks. If that ever changes the constant was edited
      // rather than the plan, and a silent 109 would be very hard to see.
      console.warn('[plan] block count', planGround.blocks, 'expected 110');
    }

    // [new-city] Wire the Corniche/downtown batch into the live world. It is
    // async because the buildings are GLB manifests, so the street appears a
    // beat after the old city; its colliders join the same list the player
    // already walks against, which is what makes it solid rather than scenery.
    void buildNewCity({
      scene: this.scene,
      focus: { x: this.playerX, z: this.playerZ },
      // The strip builds no lights of its own: the six pooled street lights
      // follow the player along the same heads. Every point light in the scene
      // is a loop iteration in every fragment of every lit material, so sixteen
      // of them cost the same whether the player is near them or not.
      lightBudget: 0,
      onPlanned: (count) => {
        this.newCityPlanned = count;
      },
      onBuilding: () => {
        this.newCityPlaced += 1;
      },
      registerCollider: (collider) => {
        // A quarter turn swaps the box's two horizontal extents as well as
        // moving its centre: width runs along the new Z, depth along the new X.
        const p = NEW_CITY_TO_WORLD(collider.x, collider.z);
        this.city.buildings.push({ ...collider, x: p.x, z: p.z, w: collider.d, d: collider.w });
      },
    })
      .then(async (result) => {
        // [new-city] The district is authored in its own frame (+X along the
        // Corniche, +Z out to sea). The live world has the sea on +X and clamps
        // the player to x[-188,310] z[+-188], so the district is turned half
        // round and set on the empty ground north of the old town: its water
        // then faces away from the map instead of pouring over the old city.
        result.group.rotation.y = -Math.PI / 2;
        result.group.position.set(NEW_CITY_ORIGIN.x, 0, NEW_CITY_ORIGIN.z);
        // The kerbside cars come back as placements, not as meshes: they are
        // vehicles from here on, so they can be walked into and got into.
        void this.spawnParkedCars(result.parkedCars ?? []);
        // The heads are in the district's own frame; the pool needs world space,
        // and the group has just been turned and moved.
        result.group.updateMatrixWorld(true);
        this.lampHeads = result.lampHeads.map((h) => h.clone().applyMatrix4(result.group.matrixWorld));
        this.updateStreetLightPool();
      this.updateInteriorLightPool();
        this.showBanner(
          this.language === 'ar' ? 'الكورنيش الجديد اتفتح' : 'New Corniche open',
          'info',
          2.4,
        );

        // [plan] The buildings on the plan's blocks, built here rather than at
        // start-up: a block must not put a building through one that is already
        // standing, and the district above is registered a beat after the old
        // city. Heights come from the plan's single 2-to-4-floor rule, not from
        // a per-block table, and planBuildings.ts says so where the rule lives.
        const keepClear: Array<{ x: number; z: number }> = [];
        for (const q of [
          ...this.city.pickups,
          ...this.city.missionSpots,
          ...this.city.restaurants,
          ...this.city.interiors,
          ...this.city.atms,
          ...this.city.garagePads,
        ]) {
          const p = q as unknown as { x?: unknown; z?: unknown };
          if (typeof p.x === 'number' && typeof p.z === 'number') keepClear.push({ x: p.x, z: p.z });
        }
        await maybeYield();
        const planBuildings = buildPlanBuildings(this.scene, this.city.buildings, keepClear);
        this.city.buildings.push(...planBuildings.colliders);
        // A block that got no building gives its plot back to the street, so the
        // city stops showing bare cream platforms in the middle of blocks.
        for (const block of planBuildings.emptyBlocks) planGround.hidePlot(block);
        console.info('[plan] furniture', JSON.stringify(planBuildings.furniture));

        // [edge] The inland edge of the built district. The plan is sparse by
        // design - 110 blocks over 668 by 790 m - so a player who walked off the
        // promenade crossed twenty metres of paving and stood in a field with
        // the city behind him, which is the recording. This is one continuous
        // row of buildings along the back of the promenade band: what he can
        // reach now ends in a street wall instead of in nothing, and the plan's
        // own blocks stand behind it so the skyline still reads as a city.
        const cityEdge = buildCityEdge(this.scene, this.city.buildings);
        this.city.buildings.push(...cityEdge.colliders);
        console.info('[edge] district edge', cityEdge.count, 'buildings', cityEdge.skipped, 'slots left to the plan');
        // Kept by reference so a check can tell the plan's buildings from the
        // ones that were already standing without guessing from their heights.
        this.planBuildingColliders = planBuildings.colliders;
        console.info('[plan] buildings', planBuildings.count, 'skipped', planBuildings.skipped);

        // [plan] The pier and the island, section 8: the pier is walkable from
        // the beach, and the island carries the dome and mission 11's wing.
        await maybeYield();
        const pierIsland = buildPlanPierIsland(this.scene);
        this.city.buildings.push(...pierIsland.colliders);

        // [plan] The kiosk row and the palms, section 7: kiosks every 11 m in
        // the 116-133 band, palms every 15 m on the promenade.
        await maybeYield();
        const kiosks = buildPlanKiosks(this.scene);
        this.city.buildings.push(...kiosks.colliders);
        console.info('[plan] kiosks', kiosks.kiosks, 'palms', kiosks.palms);

        // [plan] The three interiors section 10 specifies: the island wing's
        // shaft and landing, block 87's lobby and corridor, block 95's room.
        // Geometry only; no mission logic moves with them.
        //
        // [campaign] The print works on block 72: missions 2, 6 and 7 all stand
        // in this building, so its main door, back door, mezzanine and roof are
        // built here and registered as the same walkable world as the plan's.
        //
        // Neither is needed to reach the first playable frame: nothing reads the
        // spots, and colliders can join the world later without moving anything
        // that already exists. Both wait for flushDeferredWork().
        this.deferredBuilds.push(() => {
          const interiors = buildPlanMissionInteriors(this.scene);
          this.city.buildings.push(...interiors.colliders);
          this.city.rooftops.push(...interiors.rooftops);
          this.planMissionSpots = interiors.spots;
          console.info('[plan] mission interiors', interiors.colliders.length, 'walls');

          const printWorks = buildPrintWorks(this.scene);
          this.city.buildings.push(...printWorks.colliders);
          // Register it as an interior. Missions stand in this building and the
          // player can walk every floor of it, so the engine has to know he is
          // inside: interior music, the interior UI state and the indoor light
          // cut all key off currentInterior, and with no record here the works
          // read as outdoors with a roof over it.
          this.city.interiors.push({
            id: 'print-works',
            kind: 'printworks',
            name: { en: 'Print Works', ar: 'مطبعة النور' },
            roleTitle: { en: 'Print works', ar: 'مطبعة' },
            noWelcome: true,
            group: printWorks.group,
            wallColliders: [],
            bounds: { minX: -135.4, maxX: -114.6, minZ: -38.4, maxZ: -17.6 },
            // Two floors: the hall's ceiling is at 3.93 and the mezzanine deck
            // at 4.3, so the record carries the shell's height and the floor,
            // and the camera clamp rides up with the player.
            ceilingY: 8.4,
            floorY: 0.5,
            interactPoint: { x: -125, z: -26 },
            doorSpot: { x: -125, z: -17.3 },
            options: [],
          });
          this.city.rooftops.push(...printWorks.rooftops);
          this.printWorksSpots = printWorks.spots;
          console.info('[campaign] print works', printWorks.colliders.length, 'walls', printWorks.rooftops.length, 'surfaces');
        });
        // The district's surfaces, in world coordinates, so the player stands on
        // the pavement instead of 18 cm inside it. Values are the heights the
        // strip was built at: pavement and promenade 0.2, carriageway 0.1.
        registerSurfaceRect({ minX: -253, maxX: -237, minZ: -450, maxZ: 450, y: 0.2 });
        registerSurfaceRect({ minX: -267, maxX: -253, minZ: -450, maxZ: 450, y: 0.1 });
        registerSurfaceRect({ minX: -279, maxX: -267, minZ: -450, maxZ: 450, y: 0.2 });
        // The cross street back to the old town, world x -260..-150 at z +-7.
        registerSurfaceRect({ minX: -260, maxX: -174, minZ: -7, maxZ: 7, y: 0.1 });
        registerSurfaceRect({ minX: -260, maxX: -174, minZ: -10.4, maxZ: -7, y: 0.2 });
        registerSurfaceRect({ minX: -260, maxX: -174, minZ: 7, maxZ: 10.4, y: 0.2 });
        // The plan just added colliders to the city: the collision grid has to
        // be rebuilt before anything queries it again.
        this.buildingGrid = null;
        console.info('[new-city] built', result.buildings, 'buildings', result.counts);
        // [new-city] The story starts where the player starts. Additive: the old
        // story marker in the old town stays exactly where it is and still
        // works. This is a second marker for the same mission, on the Corniche,
        // so the first frame offers something to do instead of an empty street.
        if (legacyStoryRingVisible()) {
        const storyRing = new THREE.Mesh(
          new THREE.RingGeometry(2.4, 3.0, 24),
          new THREE.MeshBasicMaterial({
            color: 0xf59e0b,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.5,
          }),
        );
        storyRing.rotation.x = -Math.PI / 2;
        // A ring is an affordance for a player, and a film has no player: tagged
        // the way the city's mission rings are (city.ts), so a film that locks
        // the screen takes it out of the frame with the rest of them.
        storyRing.userData.gameplayMarker = true;
        storyRing.position.set(-246.5, 0.34, 12);
        // Tagged like the cafe's: the films hide gameplay markers, and this
        // ring sits on paving the corniche shots include.
        storyRing.userData.gameplayMarker = true;
        this.scene.add(storyRing);
        this.city.missionSpots.push({
          id: 'story',
          title: { en: 'Story', ar: 'القصة' },
          description: {
            en: 'Start the story from the Corniche',
            ar: 'ابدأ القصة من الكورنيش',
          },
          x: -246.5,
          z: 12,
          reward: 0,
          color: 0xf59e0b,
          isStory: true,
          ringMesh: storyRing,
        });
        }
        // The chapter has to have somewhere to go. The café is built here, on
        // the ground the district left empty, so the first objective is a place
        // the player can drive to, walk into and eat at.
        this.buildCornicheCafe();
        // [perf] One draw call per material look for the city's static meshes.
        // Colliders and walkable surfaces live in their own lists and are not
        // touched: this changes what is drawn, not what is solid.
        this.staticMerge = mergeStaticGeometry(this.scene);
        console.info('[perf] merged', this.staticMerge.merged, 'static meshes into', this.staticMerge.meshes, 'draws');
      })
      .then(() => {
        // The district is standing. Only now does the cover come down.
        this.newCityState = 'done';
      })
      .catch((err) => {
        this.newCityState = 'failed';
        console.error('[new-city] failed', err);
      });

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
    this.adaptive = new AdaptiveQuality(
      this.quality,
      (profile) => this.applyQualityProfile(profile),
      this.isHandheld,
    );
    await maybeYield();

    // Restore saved progress if launched via "Continue Saved Game"
    if (options.initialSave) {
      this.applySaveState(options.initialSave, false);
    } else {
      this.applyTimeOfDay(this.timeOfDay);
    }

    this.beginBuildPhase('player');
    this.spawnPlayer();
    this.spawnPartnerCharacter();
    this.spawnBuddyCharacter();
    this.spawnInitialVehicles();
    this.spawnPedestrians();
    // Aseela in the hospital bed is mission 9's, not the street's: she is
    // spawned when that mission starts instead of on the way to the first frame.
    await maybeYield();
    this.bindEvents();
    await maybeYield();

    // [cinema] The opening film is put together here, behind the cover: its cast
    // bodies parsed and its hero attached, so the shader phase below compiles
    // them and its first frame is drawn warm. Nothing about it is fatal - a film
    // that cannot be prepared leaves the game opening exactly as it did before.
    await this.prepareOpeningFilm();
    await maybeYield();

    this.beginBuildPhase('shaders');
    {
      // A software renderer compiles slowly, which is exactly why this has to
      // happen here, behind the loading screen, instead of mid-play: the same
      // work costs the same time either way, but here it costs a longer bar
      // rather than a freeze. It used to be skipped on that path, and programs
      // then compiled during play - 11.4 s inside getProgramInfoLog in one
      // measured session.
      // Every program compiled up front: on a phone this is the last long block
      // before play. The parallel-compile path builds them while the thread stays
      // free; a driver without it falls back to the blocking compile, as before.
      const compilable = this.renderer as THREE.WebGLRenderer & {
        compileAsync?: (scene: THREE.Object3D, camera: THREE.Camera) => Promise<unknown>;
      };
      // compile(scene) walks every material in the city in one task. That task
      // was the longest single block in the build - seconds with no yield in it,
      // which is exactly what a phone shows as a frozen screen. Compile a few
      // scene children at a time and hand the thread back between batches.
      // compileAsync after that only waits: every program it would build has
      // already been built here.
      // Batching by scene child assumed each child is a small group. In the
      // integrated world one child is the whole district: thousands of meshes
      // sharing a handful of programs, and compiling it was a single 4.7 s task
      // even with a yield after every four children. So a child with many
      // children is compiled one level down, which gives the thread back every
      // few hundred milliseconds instead of every few seconds. Program caching
      // makes the extra passes cheap: a unit whose programs are already built
      // costs a material walk, not a compile.
      const units: THREE.Object3D[] = [];
      for (const root of this.scene.children) {
        if (root.children.length > 8) units.push(...root.children);
        else units.push(root);
      }
      for (const unit of units) {
        // One unit that the driver refuses must not take the whole world down:
        // its programs are compiled again the first time it is drawn, which is
        // what used to happen for every unit. Log it and carry on.
        try {
          this.renderer.compile(unit, this.camera);
        } catch (err) {
          console.warn('[build] a unit failed to pre-compile; it will compile on first draw', err);
        }
        await maybeYield();
        if (this.disposed) return;
      }
      if (typeof compilable.compileAsync === 'function') {
        await compilable.compileAsync(this.scene, this.camera);
      }
    }

    soundEngine.setRadioStation(this.radioStation);
    this.adoptInteriorLights();
    this.emitHud();
    this.startLoop();
    // Playable. What was held back starts now, after one painted frame, so the
    // player is looking at the city while the rest of it arrives.
    this.worldReady = true;
    this.worldReadyAt = performance.now();
    this.buildPhase = 'ready';
    // Deferred means later, never maybe never. Three independent triggers, and
    // flushDeferredWork is idempotent because it takes the queue before running
    // it: the animation frame below for the normal case, a timer that fires even
    // when the document is hidden and rAF is throttled to nothing, and an idle
    // callback for a browser that is happy to spend spare time on it.
    this.startCastWarmup();
    requestAnimationFrame(() => window.setTimeout(() => this.flushDeferredWork(), 0));
    window.setTimeout(() => this.flushDeferredWork(), 1500);
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof idle === 'function') idle(() => this.flushDeferredWork(), { timeout: 3000 });
  }

  private async initObjectPools() {
    this.sharedParticleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (i % 16 === 0) await maybeYield();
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
      if (i % 16 === 0) await maybeYield();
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

    this.sharedFireballGeo = new THREE.SphereGeometry(1, 14, 12);
    this.sharedShockRingGeo = new THREE.RingGeometry(0.7, 1.0, 28);
    this.sharedShockRingGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      if (i % 16 === 0) await maybeYield();
      const fireballMat = new THREE.MeshBasicMaterial({
        color: 0xffedd5,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const fireball = new THREE.Mesh(this.sharedFireballGeo, fireballMat);
      fireball.visible = false;

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(this.sharedShockRingGeo, ringMat);
      ring.visible = false;

      this.scene.add(fireball, ring);
      this.shockwavePool.push({ active: false, fireball, ring, life: 0, maxLife: 0.55, maxRadius: 7 });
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

  // The welcome bubble that used to be spoken here is gone, by Kareem's decision
  // on 31 Dec 2026: nothing is drawn in front of him when he starts playing.
  //
  // It was the one speak() call site in this file with no take (the other 33 all
  // pass one), so it showed as text with no voice - which reads as broken, not
  // as a choice. It could not be wired either: the sentence was assembled at
  // runtime from the hero's and the buddy's names, so no recorded take can ever
  // match it, and any take number here would play different words under these
  // subtitles. The first recorded line the player hears is now the prelude's own
  // opening (asila_001), where the words and the audio are the same take.

  /**
   * Six point lights, created once and never added, removed or hidden.
   *
   * A light that appears or disappears changes the light count the renderer
   * compiles into every material, and that recompiles the whole scene: worse
   * than the lights themselves. So the count is fixed at six and the lights are
   * only ever moved, onto the six lamp heads nearest the player.
   */
  private createStreetLightPool(): void {
    if (this.streetLights.length) return;
    for (let i = 0; i < 6; i++) {
      const light = new THREE.PointLight(0xffd9a0, 0, 34, 2);
      light.castShadow = false;
      light.position.set(0, -1000, 0);
      this.scene.add(light);
      this.streetLights.push(light);
    }
  }

  /** Put the six pooled lights on the six nearest lamp heads. */
  private updateStreetLightPool(): void {
    if (!this.streetLights.length || !this.lampHeads.length) return;
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    const ranked = this.lampHeads
      .map((head) => ({ head, d: (head.x - px) * (head.x - px) + (head.z - pz) * (head.z - pz) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, this.streetLights.length);
    for (let i = 0; i < this.streetLights.length; i++) {
      const pick = ranked[i];
      const light = this.streetLights[i];
      if (!pick) {
        light.intensity = 0;
        continue;
      }
      light.position.copy(pick.head);
      light.intensity = 150;
    }
  }

  /**
   * Take every interior lamp out of the scene and remember where it was.
   *
   * Run once at world-ready and again after each deferred build pass, because
   * the cafe, the market and the print works are built late and bring their own
   * lamps. Nothing is deleted: each lamp's position, colour and reach go into a
   * list, and the pool below serves the nearest of them.
   */
  private adoptInteriorLights() {
    const adopted: typeof this.interiorLightSpots = [];
    const doomed: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      const light = o as THREE.Light;
      if (!light.isLight) return;
      if (light === this.sunLight || light === this.hemiLight || light === this.playerLight) return;
      if (this.streetLights.includes(light as THREE.PointLight)) return;
      // The pool itself is not an interior lamp: adopting it would take the
      // lights that serve the interiors out of the scene and leave nothing.
      if (this.interiorLightPool.includes(light as THREE.PointLight)) return;
      const point = light as THREE.PointLight;
      if (!point.isPointLight && !(light as THREE.SpotLight).isSpotLight) return;
      // A spot and a point cannot share a pool slot, and a narrow cone is rare
      // here. Its reach and colour come across; the cone does not, which is the
      // one visible compromise of this change.
      // An interior's lamps are children of the interior's group, which sits
      // wherever the building does. Their own `position` is in that group's
      // frame, so a room at (-84, 32) recorded its ceiling lights around the
      // world origin and the pool put the light in an empty part of the map:
      // every dressed room was lit by the sky alone and read as a pale box.
      light.updateWorldMatrix(true, false);
      const world = new THREE.Vector3();
      light.getWorldPosition(world);
      adopted.push({
        x: world.x,
        y: world.y,
        z: world.z,
        color: light.color.getHex(),
        intensity: light.intensity,
        distance: point.distance ?? 0,
        decay: point.decay ?? 2,
      });
      doomed.push(light);
    });
    for (const light of doomed) light.parent?.remove(light);
    if (adopted.length) this.interiorLightSpots.push(...adopted);

    // The pool is created once, on the first adoption, so the count it adds is
    // the count that stays for the rest of the session.
    if (this.interiorLightPool.length) return;
    for (let i = 0; i < KtaGameEngine.INTERIOR_LIGHT_POOL; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 18, 2);
      light.castShadow = false;
      light.position.set(0, -1000, 0);
      this.scene.add(light);
      this.interiorLightPool.push(light);
    }
  }

  /**
   * Put the pooled interior lights on the nearest adopted lamps.
   *
   * Distance fades the light in and out rather than switching it, so crossing a
   * doorway brightens the room instead of popping it on.
   */
  private updateInteriorLightPool() {
    if (!this.interiorLightPool.length) return;
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    // Inside a room, only that room's lamps light it. Ranking the whole list by
    // distance filled all eight slots with the nearest street and plaza lamps
    // the moment he stepped through the door - they are a few metres away - and
    // the room was lit from outside, over-exposed and flat, with its own
    // fittings drowned.
    const room = this.currentInterior;
    const b = room?.bounds;
    const candidates = b
      ? this.interiorLightSpots.filter(
          (spot) => spot.x > b.minX - 0.6 && spot.x < b.maxX + 0.6 && spot.z > b.minZ - 0.6 && spot.z < b.maxZ + 0.6,
        )
      : this.interiorLightSpots;
    const ranked = candidates
      .map((spot) => ({ spot, d: Math.hypot(spot.x - px, spot.z - pz) }))
      .sort((a, b2) => a.d - b2.d)
      .slice(0, this.interiorLightPool.length);
    for (let i = 0; i < this.interiorLightPool.length; i++) {
      const light = this.interiorLightPool[i];
      const hit = ranked[i];
      if (!hit) {
        light.intensity = 0;
        continue;
      }
      const fade = hit.d < 14 ? 1 : Math.max(0, 1 - (hit.d - 14) / 18);
      light.position.set(hit.spot.x, hit.spot.y, hit.spot.z);
      light.color.setHex(hit.spot.color);
      light.distance = hit.spot.distance;
      light.decay = hit.spot.decay;
      light.intensity = hit.spot.intensity * fade;
    }
  }

  private setupLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xfde68a, 0x1e293b, 0.78);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffd7a3, 1.85);
    this.sunLight.position.copy(this.sunOffset);
    this.sunLight.castShadow = this.quality.shadows;
    this.createStreetLightPool();
    // The shadow camera now follows the player, so a much tighter frustum gives
    // crisper contact shadows at the same texel budget.
    const size = this.quality.shadowMapSize;
    this.sunLight.shadow.mapSize.set(size, size);
    const span = this.quality.tier === 'high' ? 68 : 88;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 400;
    this.sunLight.shadow.camera.left = -span;
    this.sunLight.shadow.camera.right = span;
    this.sunLight.shadow.camera.top = span;
    this.sunLight.shadow.camera.bottom = -span;
    this.sunLight.shadow.bias = -0.0002;
    this.sunLight.shadow.radius = 3.5;
    // Shade is lit by the sky, not switched off: without this the buildings'
    // shadows read as holes cut in the road.
    (this.sunLight.shadow as unknown as { intensity: number }).intensity = 0.38;
    this.sunLight.shadow.normalBias = 0.018;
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
        // Golden hour, not an orange wash. Blue overhead grading to a warm but
        // desaturated band at the horizon: the sun does the warming on the
        // surfaces, the sky does not tint the whole frame.
        zenith: 0x35699f,
        // The dome's visible band takes the horizon colour almost everywhere at
        // eye level, so the horizon itself has to be cool: the warmth belongs to
        // the sun's halo, which is directional, not to a full-sky wash.
        horizon: 0x93aec9,
        ground: 0x1b2230,
        sun: 0xffd9a8,
        sunIntensity: 14,
        sunHalo: 0.55,
        cloud: 0xf6d7bd,
        cloudCoverage: 0.42,
        haze: 0.16,
        envIntensity: 1,
      };
      fogColor = 0xb0aca6;
      fogDensity = 0.003;
      this.sunOffset.set(142, 34, 54);
      this.sunLight.color.setHex(0xffd7b4);
      this.sunLight.intensity = 2.9;
      // Sunset keeps a real fill: the street is still readable, not a silhouette.
      // Shade at golden hour is sky-lit and generous: at 0.7 a street facing
      // away from the sun went nearly black and read as night.
      this.hemiLight.color.setHex(0xa9bed6);
      this.hemiLight.groundColor.setHex(0x50433a);
      this.hemiLight.intensity = 1.25;
      this.setGrade({
        exposure: 1.2,
        bloom: 0.22,
        bloomThreshold: 1.34,
        rays: 0.34,
        contrast: 1.12,
        saturation: 0.9,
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
        sunIntensity: 20,
        sunHalo: 0.22,
        cloud: 0xffffff,
        cloudCoverage: 0.4,
        haze: 0.22,
        envIntensity: 1,
      };
      fogColor = 0xb2c3d2;
      fogDensity = 0.0034;
      // Late-morning sun, about 38 degrees up. It was at 22 and that put the
      // whole street in the shadow of the buildings along it: the road came out
      // near black in daylight. This still throws a real shadow, but the road
      // is lit.
      this.sunOffset.set(-124, 170, 92);
      this.sunLight.color.setHex(0xfff4e6);
      this.sunLight.intensity = 3.7;
      // Shade is sky-lit, so it is cool, but not blue enough to tint the road.
      this.hemiLight.color.setHex(0xc6ccd2);
      this.hemiLight.groundColor.setHex(0x5d594f);
      this.hemiLight.intensity = 2.6;
      this.setGrade({
        exposure: 1.06,
        bloom: 0.1,
        bloomThreshold: 1.55,
        rays: 0.1,
        contrast: 1.18,
        saturation: 0.93,
        vignette: 0.24,
        grain: 0.012,
        lift: [0, 0, 0],
        gamma: 1.0,
        gain: [1.0, 1.0, 1.0],
        tint: [1.0, 1.0, 1.02],
      });
    } else {
      palette = {
        // A Cairo corniche at night is not black. The city throws a warm haze up
        // from the street, so the dome runs from a very dark blue overhead to a
        // dull warm brown-grey at the horizon, and the fog carries the same
        // colour so the sea meets the sky without a seam.
        zenith: 0x060a18,
        // The horizon has to glow: a city of this size throws its own light up,
        // and that band is what says the lights carry on past the edge of the
        // frame. At 0x2b2723 it was too dark to read as glow and the sky came
        // out a flat grey slab behind a lit street.
        horizon: 0x4c4032,
        ground: 0x07080c,
        sun: 0xa9bcff,
        sunIntensity: 4.5,
        cloud: 0x2b3452,
        cloudCoverage: 0.3,
        haze: 0.46,
        envIntensity: 1,
        zenithPower: 0.62,
      };
      fogColor = 0x2c2721;
      fogDensity = 0.0029;
      this.sunOffset.set(-80, 90, -60);
      this.sunLight.color.setHex(0xbfc8e2);
      this.sunLight.intensity = 1.35;
      // Neutral, not blue: at 0x585f6b the unlit road came back (25.5, 28.9, 42.7),
      // a blue surface rather than dark asphalt with a cool cast.
      this.hemiLight.color.setHex(0x60605c);
      this.hemiLight.groundColor.setHex(0x26251f);
      this.hemiLight.intensity = 1.06; // 0.92 * 1.15: a person in a lamp gap has to read

      this.setGrade({
        exposure: 1.72,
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

    if (this.playerLight) {
      this.playerLight.intensity = mode === 'night' ? 7 : mode === 'sunset' ? 1.2 : 0;
    }

    this.sunLight.position.copy(this.sunOffset);
    // The handheld's shorter far plane has to be hidden by haze, or the city
    // visibly ends at a hard line.
    this.scene.fog = new THREE.FogExp2(fogColor, fogDensity * (this.isHandheld ? 1.8 : 1));
    this.scene.background = new THREE.Color(fogColor);

    this.sky.apply(palette, this.sunDir.set(this.sunOffset.x, this.sunOffset.y, this.sunOffset.z).normalize(), fogColor);
    if (this.sky.envMap) {
      this.scene.environment = this.sky.envMap;
      // The procedural sky is dimmer than a studio HDRI, so lift the ambient
      // contribution to keep surfaces readable instead of muddy.
      this.scene.environmentIntensity = mode === 'night' ? 0.86 : mode === 'day' ? 1.05 : 1.2;
      this.baseEnvIntensity = this.scene.environmentIntensity;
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
    this.city?.lampBulbMats.forEach((m) => (m.emissiveIntensity = mode === 'day' ? 0 : mode === 'sunset' ? 1.6 : 2.6));
    this.city?.neonMats.forEach((m) => (m.emissiveIntensity = mode === 'day' ? 0.45 : 1.8));
    // Interior lights: dim in daylight, warm at dusk, brightest at night.
    if (this.city?.lightPoolMat) {
      this.city.lightPoolMat.opacity = mode === 'day' ? 0 : mode === 'sunset' ? 0.16 : 0.42;
    }
    if (this.city?.shopPoolMat) {
      this.city.shopPoolMat.opacity = mode === 'day' ? 0 : mode === 'sunset' ? 0.18 : 0.5;
    }
    if (this.city?.roadPoolMat) {
      this.city.roadPoolMat.opacity = mode === 'day' ? 0 : mode === 'sunset' ? 0.1 : 0.17;
    }
    if (this.city?.lampGlowMat) {
      this.city.lampGlowMat.opacity = mode === 'day' ? 0 : mode === 'sunset' ? 0.35 : 0.95;
      // Opacity alone left the quads visible against the sky, so hide them outright.
      if (this.city.lampGlowMesh) this.city.lampGlowMesh.visible = mode !== 'day';
    }
    // Night asphalt is lifted to a dark blue-grey so the road keeps its detail
    // instead of reading as a black void next to lit pavement.
    if (this.city?.roadMats) {
      const roadColor = mode === 'night' ? 0x3d4454 : mode === 'sunset' ? 0xb4b5b3 : 0x9aa0a2;
      this.city.roadMats.forEach((m) => {
        m.color.setHex(roadColor);
        // A touch of self-illumination keeps the asphalt readable at night
        // without lifting the whole scene.
        m.emissive.setHex(mode === 'night' ? 0x23262c : 0x000000);
        m.emissiveIntensity = mode === 'night' ? 0.55 : 0;
      });
    }
    // Pavement keeps its daylight albedo otherwise, which is why the kerb read
    // as a bright grey ribbon at night. Tint the material, not the map.
    if (this.city?.sidewalkMat) {
      this.city.sidewalkMat.color.setHex(mode === 'night' ? 0x4f545d : 0xffffff);
    }
    if (this.city?.windowLitMat) {
      this.city.windowLitMat.emissiveIntensity = mode === 'day' ? 0.18 : mode === 'sunset' ? 0.62 : 0.85;
    }
    this.vehicles.forEach((v) => {
      v.rig.headlights.emissiveIntensity = mode === 'day' ? 0.2 : mode === 'sunset' ? 1.0 : 1.8;
      v.rig.taillights.emissiveIntensity = mode === 'day' ? 0.4 : 1.5;
    });

    // The sky lights the street. Indoors it should be what leaks in through the
    // doorway, not the light that defines the room. These are the strengths the
    // time of day just set, kept so the indoor cut can scale them without
    // throwing away the hour.
    this.baseSunIntensity = this.sunLight.intensity;
    this.baseHemiIntensity = this.hemiLight.intensity;
    this.baseEnvIntensity = this.scene.environmentIntensity ?? this.baseEnvIntensity;
    this.applyIndoorLightMix(this.indoorMix);
  }

  /**
   * Take the sky down inside a room so its own fittings light it.
   *
   * Without this a room is lit by the same even sky as the street: no falloff,
   * no pools, no shadow, and a white room clips to near-white however much
   * furniture stands in it. The cut is a mix so the change happens over the
   * doorway rather than at the threshold.
   */
  private applyIndoorLightMix(mix: number): void {
    if (!this.sunLight || !this.hemiLight) return;
    this.sunLight.intensity = this.baseSunIntensity * (1 - 0.86 * mix);
    this.hemiLight.intensity = this.baseHemiIntensity * (1 - 0.7 * mix);
    // The sky's image-based ambient is most of what a PBR surface sees, so
    // cutting the sun and the sky light alone left the room as bright as the
    // street. This is the one that actually takes the top off a white wall.
    this.scene.environmentIntensity = this.baseEnvIntensity * (1 - 0.72 * mix);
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
    // The stepper can change the pixel ratio, so re-apply it here or the canvas
    // keeps the resolution it was created with.
    const ratio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap);
    if (Math.abs(this.renderer.getPixelRatio() - ratio) > 0.01) this.renderer.setPixelRatio(ratio);
    this.handleResize();
  }

  private spawnPlayer() {
    this.playerRig = createCharacterMesh({ ...this.character.outfitColors, castShadow: true });
    this.playerRig.group.position.set(this.playerX, 0, this.playerZ);
    this.scene.add(this.playerRig.group);
    // Real rigged body for the hero; the primitive rig stays as the fallback and
    // keeps owning movement, collision and the weapon mount. The body follows the
    // character the player actually picked instead of always loading Asila.
    const look = CHARACTER_LOOKS[this.character.id] ?? CHARACTER_LOOKS.aseela;
    // Kept as a promise as well as a body: the opening film waits for it before
    // its first frame, so the hero in the opening shot is the real model rather
    // than the primitive rig under him. Attaching it here also means the boot's
    // shader phase compiles it, instead of the first frame that draws him.
    this.heroBodyReady = loadCharacterModel(look.modelId)
      .then((model) => {
        if (this.disposed) return;
        const instance = createCharacterInstance(model, look.height);
        attachInstanceToRig(this.playerRig.group, instance, this.playerRig.weaponMount);
        applyLook(instance, look);
        this.heroCharacter = instance;
      })
      .catch(() => {
        /* keep the primitive body if the model cannot load */
      });

    this.playerLight = new THREE.PointLight(0xffd9a8, 0, 11, 2);
    this.playerLight.position.set(0, 2.1, 0.4);
    this.playerRig.group.add(this.playerLight);

    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xfef08a }),
    );
    this.muzzleFlashMesh.visible = false;
    this.muzzleFlashMesh.position.set(0, 0.05, 0.55);
    this.playerRig.weaponMount.add(this.muzzleFlashMesh);

    this.syncEquippedWeaponMesh();
  }

  /**
   * Swap an NPC's primitive body for a rigged model. The primitive meshes stay
   * hidden underneath as the far LOD and as the fallback if a model cannot load.
   */
  private attachNpcModel(
    rig: CharacterRig,
    modelId: CharacterModelId,
    height = 1.78,
    ped?: PedEntity,
    look?: CharacterLook,
  ) {
    // Nothing on the street needs a rigged body to reach the first frame, and
    // the street asks for six models at once. They load behind the player
    // instead of in front of him; the primitive body is what shows until then.
    if (!this.worldReady) {
      this.pendingNpcModels.push({ rig, modelId, height, ped, look });
      return;
    }
    this.loadNpcModel(rig, modelId, height, ped, look);
  }

  private loadNpcModel(
    rig: CharacterRig,
    modelId: CharacterModelId,
    height = 1.78,
    ped?: PedEntity,
    look?: CharacterLook,
  ) {
    void loadCharacterModel(modelId)
      .then((model) => {
        if (this.disposed) return;
        // A character whose Run clip is unusable on the street passes
        // { canRun: false } here - the old man with the cane is the case, when
        // his model lands - and the animation then stays on walk whatever his
        // speed becomes, without depending on the 6.5 threshold in characters.ts.
        const instance = createCharacterInstance(model, height);
        attachInstanceToRig(rig.group, instance, rig.weaponMount);
        if (look) applyLook(instance, look);
        this.npcModels.push({ instance, rig, ped });
        if (ped) this.pedInstances.set(ped, instance);
      })
      .catch(() => {
        /* primitive body stays */
      });
  }

  private nextNpcModelId(): CharacterModelId {
    const list = KtaGameEngine.NPC_MODEL_IDS;
    const id = list[this.npcModelCursor % list.length];
    this.npcModelCursor += 1;
    return id;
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
    this.attachNpcModel(rig, partnerIsAseela ? 'ped_female_worker' : 'char_bouncer', 1.74);
    const px = 76;
    const pz = -29;
    rig.group.position.set(px, 0.22, pz);
    rig.group.rotation.y = Math.PI;
    this.scene.add(rig.group);

    this.partnerNpc = {
      id: 'partner-npc',
      rig,
      x: px,
      y: 0.22,
      walkScale: 1,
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
    // model attached below once the rig exists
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
    // The buddy wears the same build and clothes as the character he is, so the
    // two leads never look like generic bodies.
    const buddyLook = buddyIsAbqarino ? CHARACTER_LOOKS.abqarino : CHARACTER_LOOKS.kimo;
    this.attachNpcModel(rig, buddyLook.modelId, buddyLook.height, undefined, buddyLook);
    // Beside the player, where the opening line says he is: "your mate
    // Abqarino is standing next to you". He used to stand at the old town's
    // -22, -46, which is 240 m from the Corniche spawn the player now starts
    // on, so the line pointed at nobody and the spawn frame had him alone.
    // Derived from the spawn itself, so moving the spawn moves the buddy.
    const bx = SPAWN_X + 1.7;
    const bz = SPAWN_Z + 1.4;
    rig.group.position.set(bx, 0, bz);
    this.scene.add(rig.group);

    this.buddyNpc = {
      id: 'buddy-abqarino',
      rig,
      x: bx,
      y: 0,
      walkScale: 1,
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
    extra?: { y?: number; isPolice?: boolean; hp?: number },
  ): VehicleEntity {
    const brandSlot =
      kind === 'police' || kind === 'tank' || kind === 'heli'
        ? undefined
        : brandIdx % 2 === 0
          ? this.textures.brandAssets.logoA
          : this.textures.brandAssets.logoE;

    const rig = createVehicleMesh(kind, color, this.city.pool, brandSlot);
    // The GLB body carries the wheels and their clips. The procedural rig stays
    // underneath it for the physics, the seat mounts and the contact shadow.
    attachVehicleAnimation(rig, kind, color);
    const startY = extra?.y ?? this.getSupportingSurfaceY(x, z, 0.25, 1.5);
    rig.group.position.set(x, startY, z);
    rig.group.rotation.y = yaw;
    this.scene.add(rig.group);

    const spec = {
      sports: { maxSpeed: 31, accel: 12.5, hp: 100 },
      muscle: { maxSpeed: 29, accel: 11.5, hp: 110 },
      police: { maxSpeed: 30, accel: 12.0, hp: 130 },
      taxi: { maxSpeed: 25, accel: 9.5, hp: 100 },
      suv: { maxSpeed: 24, accel: 9.0, hp: 140 },
      bike: { maxSpeed: 34, accel: 14.5, hp: 75 },
      tank: { maxSpeed: 18, accel: 8.5, hp: 360 },
      heli: { maxSpeed: 34, accel: 15.0, hp: 220 },
      hatch: { maxSpeed: 21, accel: 8.0, hp: 75 },
      pickup: { maxSpeed: 22, accel: 7.5, hp: 120 },
      minibus: { maxSpeed: 19, accel: 6.0, hp: 150 },
      tuktuk: { maxSpeed: 14, accel: 6.5, hp: 45 },
      sedan: { maxSpeed: 22, accel: 8.0, hp: 100 },
    }[kind];

    const finalHp = extra?.hp ?? spec.hp;

    let trafficRider: CharacterRig | undefined;
    if (kind === 'bike' && isTraffic && rig.riderMount) {
      // Every moving traffic motorcycle always has a visible biker riding it!
      const riderColors = [0x0ea5e9, 0x10b981, 0xf59e0b, 0xf43f5e, 0x334155];
      trafficRider = createCharacterMesh({
        jacket: riderColors[brandIdx % riderColors.length],
        shirt: 0x0f172a,
        pants: 0x1e293b,
        skin: 0xd49a6a,
        hair: 0x111827,
        sunglasses: true,
        hat: 'cap',
      });
      this.poseRigSeated(trafficRider, 'bike');
      rig.riderMount.add(trafficRider.group);
    }

    const ent: VehicleEntity = {
      id,
      kind,
      name: VEHICLE_NAMES[kind][this.language],
      rig,
      x,
      y: startY,
      z,
      vy: 0,
      yaw,
      speed: 0,
      prevSpeed: 0,
      chassisPitch: 0,
      chassisRoll: 0,
      maxSpeed: spec.maxSpeed,
      accel: spec.accel,
      hp: finalHp,
      maxHp: finalHp,
      exploded: false,
      smokeTimer: 0,
      deployedCops: 0,
      isTraffic,
      isPolice: extra?.isPolice ?? kind === 'police',
      isTank: kind === 'tank',
      trafficDir,
      flashTimer: 0,
      turretYaw: 0,
      barrelPitch: 0,
      barrelRecoil: 0,
      shootCooldown: 0.8 + Math.random() * 0.8,
      trafficRider,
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
    // Parked Police Patrol, Heavy Battle Tank & Helipad Gunships across City, Police HQ & Palm Island!
    this.createVehicle('precinct-cruiser', 'police', 0x0f172a, -17, 72, Math.PI, false, 0, 0);
    this.createVehicle('hq-tank', 'tank', 0x4d5d38, -38, 71, Math.PI, false, 0, 0);
    this.createVehicle('hq-roof-heli', 'heli', 0x0f172a, -28, 90, Math.PI, false, 0, 0, { y: 6.78 });
    this.createVehicle('stunt-heli', 'heli', 0x1e293b, 28, 86, Math.PI, false, 0, 0, { y: 0.24 });
    this.createVehicle('hospital-rescue', 'suv', 0xf8fafc, -72, 16, Math.PI, false, 0, 1);
    this.createVehicle('island-gt', 'sports', 0x06b6d4, 264, -32, 0, false, 0, 0);
    this.createVehicle('island-heli', 'heli', 0x0f172a, 276, -24, 0, false, 0, 0, { y: 0.16 });
    this.createVehicle('island-tank', 'tank', 0x3f4e2d, 276, 36, 0, false, 0, 0, { y: 0.16 });

    const palette = [0xef4444, 0x3b82f6, 0x10b981, 0xeab308, 0xa855f7, 0xf8fafc, 0x64748b];
    // The street should look like a Cairo street, not a car show: mostly small
    // hatchbacks and minibuses, a pickup or two, tuk-tuks weaving through, and
    // only the odd sports car.
    const kinds: VehicleKind[] = [
      'hatch',
      'minibus',
      'hatch',
      'tuktuk',
      'pickup',
      'hatch',
      'minibus',
      'taxi',
      'tuktuk',
      'suv',
      'hatch',
      'pickup',
      'muscle',
      'sports',
    ];
    // The east row's waterfront road is gone (see isRoadRemoved): a car put on
    // it would sit on the plan's sand, so the list it picks from leaves it out.
    const trafficRoads = ROAD_CENTERS.filter((v) => !isRoadRemoved(v));
    for (let i = 0; i < 14; i++) {
      const roadVal = trafficRoads[i % trafficRoads.length];
      const along = -152 + ((i * 43) % 304);
      const horizontal = i % 2 === 0;
      const dir = horizontal ? (i % 4 === 0 ? 1 : 3) : i % 4 === 1 ? 0 : 2;
      const laneOffset = dir === 0 || dir === 3 ? -2.8 : 2.8;
      const x = horizontal ? along : roadVal + laneOffset;
      const z = horizontal ? roadVal + laneOffset : along;
      const yaw = [0, Math.PI / 2, Math.PI, -Math.PI / 2][dir];
      const kind = kinds[i % kinds.length];
      this.createVehicle(`traffic-${i}`, kind, palette[i % palette.length], x, z, yaw, true, dir, i);
    }

    // [district] Twelve more on the Corniche the player spawns on. The stock set
    // is all old-town streets, so the road he stands in had its nearest moving
    // car 86 m away and read as empty - which is what he filmed. Additive: the
    // fourteen above are untouched, and these are placed on the district's two
    // lane centres (x -263.5 northbound, -256.5 southbound) heading along the
    // street, never at an angle, so a car is never born on a kerb.
    for (const row of CORNICHE_SPAWNS) {
      this.createVehicle(row.id, row.kind, row.color, row.x, row.z, row.yaw, true, row.dir, row.brand);
    }

    // [plan] Traffic on the plan's own roads, section 2. The Corniche is a
    // straight 17 m carriageway along z at x 104, so it fits the lane model as
    // it stands: two lanes, one each way, at +-2.8 from the centre. The
    // arterial is a curve through five bend points, so its cars are put on the
    // straight run of one segment with that segment's own heading and drive it
    // until they meet a block, which is how every other traffic car turns.
    // Nothing here invents a connector: the plan draws no road between the
    // arterial's end at (-137, 82.5) and the Corniche at x 104, so no car
    // travels between them.
    const cornicheLanes: Array<[number, number, number]> = [
      // [x, z, yaw]
      [PLAN_CORNICHE.roadCentreX + 2.8, -300, 0],
      [PLAN_CORNICHE.roadCentreX + 2.8, 40, 0],
      [PLAN_CORNICHE.roadCentreX + 2.8, 300, 0],
      [PLAN_CORNICHE.roadCentreX - 2.8, -300, Math.PI],
      [PLAN_CORNICHE.roadCentreX - 2.8, 40, Math.PI],
      [PLAN_CORNICHE.roadCentreX - 2.8, 300, Math.PI],
    ];
    cornicheLanes.forEach(([x, z, yaw], i) => {
      const kind = kinds[(i + 3) % kinds.length];
      // The lanes are written in the district's frame; the engine drives in the
      // world's. Without this the Corniche's cars sat ~400 m off the road they
      // belong to, which is why the street he plays on had no moving traffic.
      const world = NEW_CITY_TO_WORLD(x, z);
      this.createVehicle(
        `plan-corniche-${i}`,
        kind,
        palette[(i + 2) % palette.length],
        world.x,
        world.z,
        yaw - Math.PI / 2,
        true,
        yaw === 0 ? 1 : 3,
        20 + i,
      );
    });

    const arterial: Array<[number, number]> = [
      [-313, -292.5], [-284, -224.5], [-256, -149.5], [-213, -52.5], [-137, 82.5],
    ];
    for (let s = 0; s < arterial.length - 1; s += 1) {
      const [ax, az] = arterial[s];
      const [bx, bz] = arterial[s + 1];
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      const heading = Math.atan2(bx - ax, bz - az);
      const kind = kinds[(s + 1) % kinds.length];
      // A car born inside a block spins on the spot, turning a quarter turn
      // every frame: settleSpawn moves it clear first.
      const spot = this.settleSpawn(mx, mz, 0, 2.2);
      const world = NEW_CITY_TO_WORLD(spot.x, spot.z);
      this.createVehicle(`plan-arterial-${s}`, kind, palette[(s + 4) % palette.length], world.x, world.z, heading - Math.PI / 2, true, 0, 30 + s);
    }
  }

  /**
   * The nearest clear spot to a spawn point.
   *
   * Uses the same building resolver the player and the buddy use, then walks a
   * ring outwards so a spawn in the middle of a block lands beside it instead
   * of inside it.
   */
  private settleSpawn(x: number, z: number, y = 0, radius = 0.75): { x: number; z: number } {
    const first = this.resolveBuildingCollision(x, z, radius, y);
    if (!first.hit) return { x, z };
    for (const radius of [2.5, 5, 7.5, 10, 13]) {
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const cx = x + Math.cos(angle) * radius;
        const cz = z + Math.sin(angle) * radius;
        if (!this.resolveBuildingCollision(cx, cz, radius, y).hit) return { x: cx, z: cz };
      }
    }
    return { x: first.x, z: first.z };
  }

  /**
   * The district's kerbside cars, as vehicles.
   *
   * The plan hands back where each car stands, in its own frame; the body is
   * the delivered sedan GLB, cloned and painted. They go into `parkedCars`, not
   * `vehicles`, so the traffic AI and the cheat spawner's 26-car cap never see
   * them - and the moment one is entered it is promoted into `vehicles` and
   * driven like any other car.
   */
  private async spawnParkedCars(placements: Array<{ x: number; z: number; yaw: number; paint: number }>) {
    if (!placements.length) return;
    const tpl = await loadParkedCarTemplate();
    if (this.disposed || !tpl) return;
    for (let i = 0; i < placements.length; i += 1) {
      const p = placements[i];
      const world = NEW_CITY_TO_WORLD(p.x, p.z);
      const ground = this.getSupportingSurfaceY(world.x, world.z, 0.25, 1.5);
      const yaw = p.yaw - Math.PI / 2;
      const rig = createParkedCarRig(tpl, p.paint);
      rig.group.position.set(world.x, ground - tpl.minY, world.z);
      rig.group.rotation.y = yaw;
      this.scene.add(rig.group);
      this.parkedCars.push({
        id: `parked-${i}`,
        kind: 'sedan',
        name: VEHICLE_NAMES.sedan[this.language],
        rig,
        x: world.x,
        y: ground - tpl.minY,
        z: world.z,
        vy: 0,
        yaw,
        speed: 0,
        prevSpeed: 0,
        chassisPitch: 0,
        chassisRoll: 0,
        maxSpeed: 22,
        accel: 8.0,
        hp: 100,
        maxHp: 100,
        exploded: false,
        smokeTimer: 0,
        deployedCops: 0,
        isTraffic: false,
        isPolice: false,
        trafficDir: 0,
        flashTimer: 0,
        turretYaw: 0,
        barrelPitch: 0,
        barrelRecoil: 0,
        shootCooldown: 0,
        isParked: true,
      });
    }
  }

  /** Body radius a walker has to get past, per kind. */
  private vehicleBodyRadius(kind: VehicleKind) {
    if (kind === 'bike') return 0.85;
    if (kind === 'tank') return 2.45;
    if (kind === 'heli') return 2.6;
    return 1.75;
  }

  /**
   * Walking into a car stops you.
   *
   * Every vehicle the game spawns used to be walk-through on foot: collision
   * existed only between vehicles and against buildings. A parked car is the
   * worst case (it never moves out of the way), but a moving one is no better,
   * so this runs against both lists.
   */
  private resolvePlayerAgainstVehicles() {
    const radius = 0.45 * Math.max(0.7, this.currentPlayerScale);
    for (const list of [this.vehicles, this.parkedCars]) {
      for (const v of list) {
        if (v.exploded) continue;
        if (Math.abs(v.y - this.playerY) > 2.2) continue;
        const dx = this.playerX - v.x;
        const dz = this.playerZ - v.z;
        const minDist = this.vehicleBodyRadius(v.kind) + radius;
        const dist = Math.hypot(dx, dz);
        if (dist >= minDist) continue;
        const nx = dist > 0.001 ? dx / dist : 1;
        const nz = dist > 0.001 ? dz / dist : 0;
        this.playerX = v.x + nx * minDist;
        this.playerZ = v.z + nz * minDist;
        // Kill the part of the motion that pushed him into the car, so he
        // slides along a flank instead of jittering against it.
        const into = this.playerVx * nx + this.playerVz * nz;
        if (into < 0) {
          this.playerVx -= into * nx;
          this.playerVz -= into * nz;
        }
      }
    }
  }

  /**
   * Walking into a person stops you, the same way a car does.
   *
   * The walker resolved buildings and vehicles and nothing else, so every
   * pedestrian in the city was a ghost: the player walked through the people on
   * the pavement, which is exactly what he reported. Peds have no velocity of
   * their own worth pushing back on, so the player is moved out of the body and
   * keeps only the part of his motion that runs along it.
   */
  private resolvePlayerAgainstPeds() {
    const radius = 0.45 * Math.max(0.7, this.currentPlayerScale);
    const minDist = 0.42 + radius;
    for (const p of this.peds) {
      if (p.dead) continue;
      if (Math.abs(p.y - this.playerY) > 2.0) continue;
      const dx = this.playerX - p.x;
      const dz = this.playerZ - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist >= minDist) continue;
      const nx = dist > 0.001 ? dx / dist : 1;
      const nz = dist > 0.001 ? dz / dist : 0;
      this.playerX = p.x + nx * minDist;
      this.playerZ = p.z + nz * minDist;
      const into = this.playerVx * nx + this.playerVz * nz;
      if (into < 0) {
        this.playerVx -= into * nx;
        this.playerVz -= into * nz;
      }
    }
  }

  private spawnSingleNpc(
    idx: number,
    options?: {
      isHostile?: boolean;
      isPolice?: boolean;
      nearX?: number;
      nearZ?: number;
      nearY?: number;
      yaw?: number;
      stationed?: boolean;
      isPrisoner?: boolean;
    },
  ): PedEntity {
    const isPolice = Boolean(options?.isPolice);
    const isPrisoner = Boolean(options?.isPrisoner);
    const isHostile = Boolean(options?.isHostile) || (!isPolice && !isPrisoner && idx % 7 === 0);

    // 6 diverse realistic citizen archetypes (Executive Suit, Construction Worker, Medic, Streetwear, Tourist, Local)
    const archetype = idx % 6;
    const skins = [0xe8be94, 0xd49a6a, 0xb57a4c, 0x8d5524, 0xc68652];
    const hairColors = [0x1c1917, 0x451a03, 0x09090b, 0x78350f, 0x57534e];
    const streetJackets = [0x0ea5e9, 0xf43f5e, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xe2e8f0, 0xd946ef];
    const pantsColors = [0x1e293b, 0x334155, 0x475569, 0x0f172a, 0x292524];

    let x = options?.nearX;
    let z = options?.nearZ;
    if (x === undefined || z === undefined) {
      if (idx % 9 === 8) {
        // Palm Island citizens & tourists
        x = 256 + ((idx * 7) % 24);
        z = -100 + ((idx * 31) % 200);
      } else {
        const walkRoads = ROAD_CENTERS.filter((v) => !isRoadRemoved(v));
        const road = walkRoads[idx % walkRoads.length];
        const side = idx % 2 === 0 ? 7.6 : -7.6;
        const posAlong = -158 + ((idx * 37) % 316);
        const horizontal = idx % 3 !== 0;
        x = horizontal ? posAlong : road + side;
        z = horizontal ? road + side : posAlong;
      }
    }
    const y = options?.nearY ?? 0;

    // A ped dropped on a building's footprint stays inside it: nothing in the
    // walker resolves collision against the building it was born in, so a guard
    // spawned in the tower is stuck there until the clock runs out. Put every
    // spawn clear of the geometry, trying a ring around the spot before giving
    // up on it.
    const settled = this.settleSpawn(x, z, y);
    x = settled.x;
    z = settled.z;

    let jacket = streetJackets[idx % streetJackets.length];
    let shirt = 0xf8fafc;
    let pants = pantsColors[idx % pantsColors.length];
    let hat: 'cap' | 'hardhat' | 'beret' | 'none' = 'none';
    let vest = false;
    let tie = false;

    if (isPolice) {
      jacket = 0x1e3a8a;
      shirt = 0x0f172a;
      pants = 0x0f172a;
      hat = 'cap';
    } else if (isPrisoner) {
      jacket = 0xf97316;
      shirt = 0xfed7aa;
      pants = 0xea580c;
    } else if (isHostile) {
      jacket = 0x7f1d1d;
      shirt = 0x18181b;
    } else if (archetype === 0) {
      // Business Executive with tie & suit
      jacket = idx % 2 === 0 ? 0x1e293b : 0x334155;
      shirt = 0xf8fafc;
      pants = 0x0f172a;
      tie = true;
    } else if (archetype === 1) {
      // Construction Worker with high-vis vest & yellow hardhat
      jacket = 0x334155;
      shirt = 0xe2e8f0;
      vest = true;
      hat = 'hardhat';
    } else if (archetype === 2) {
      // Doctor / Medical Staff
      jacket = 0xf8fafc;
      shirt = 0x0ea5e9;
      pants = 0x0284c7;
    } else if (archetype === 3) {
      // Stylish Youth with Cap or Beret
      hat = idx % 2 === 0 ? 'cap' : 'beret';
      jacket = streetJackets[(idx + 2) % streetJackets.length];
    } else if (archetype === 4) {
      // Beach / Palm Island Tourist
      jacket = 0xfbbf24;
      shirt = 0xfef08a;
      pants = 0x0ea5e9;
    }

    const npcScale = isPolice || isHostile ? 1.0 : 0.94 + (idx % 5) * 0.032;
    const rig = createCharacterMesh({
      jacket,
      shirt,
      pants,
      skin: skins[idx % skins.length],
      hair: hairColors[idx % hairColors.length],
      sunglasses: archetype === 0 || archetype === 4 || isHostile || isPolice,
      beard: !isPolice && archetype !== 2 && idx % 3 === 1,
      hat,
      vest,
      tie,
      scale: npcScale,
      isHostile,
      isPolice,
    });
    if (isHostile || isPolice) {
      rig.weaponMeshes.pistol.visible = true;
    }
    const initYaw = options?.yaw ?? Math.random() * Math.PI * 2;
    rig.group.position.set(x, y, z);
    rig.group.rotation.y = initYaw;
    const pedModelId = this.nextNpcModelId();

    this.scene.add(rig.group);
    // 1.35 m/s is what the walk cycle was authored at; k is this pedestrian's
    // own variation on it, kept on the entity so a later pass can set it from
    // the measured stride instead of a formula.
    const walkScale = 0.85 + (idx % 4) * 0.1;
    const ped: PedEntity = {
      id: `ped-${Date.now()}-${idx}-${Math.random()}`,
      rig,
      x,
      y,
      z,
      yaw: initYaw,
      // A street pedestrian walks; he does not jog. The clip is authored at
      // 1.35 m/s, so speed and stride both come from 1.35 times this
      // pedestrian's own k, and the animation's timeScale works out to the same
      // k (characters.ts divides by the authored speed). k spreads 0.85 to 1.15
      // for variety; tune it per pedestrian once the delivered clips are in.
      speed: isPolice ? 4.4 : WALK_SPEED * walkScale,
      walkScale,
      walkPhase: Math.random() * 10,
      hp: isPolice ? 95 : isHostile ? 80 : 48,
      dead: false,
      fallProgress: 0,
      deadTimer: 0,
      isHostile,
      isPolice,
      stationed: Boolean(options?.stationed),
      isPrisoner,
      shootCooldown: 1.1,
      fleeTimer: 0,
      turnTimer: 2 + Math.random() * 4,
    };
    this.peds.push(ped);
    this.attachNpcModel(rig, pedModelId, 1.72 + (idx % 3) * 0.04, ped);
    return ped;
  }

  private spawnPedestrians() {
    for (let i = 0; i < 40; i++) {
      this.spawnSingleNpc(i);
    }

    // 10 Stationed Police HQ Officers + 1 Jailed Prisoner across the 5 HQ Rooms & Courtyard!
    const hqStaff: Array<{ x: number; y: number; z: number; yaw: number; isPrisoner?: boolean }> = [
      // Captain inside Captain's Briefing Office (Room 1)
      { x: -18.8, y: 0.34, z: 83.0, yaw: 0 },
      // Armory Guard inside Armory Vault (Room 2)
      { x: -18.8, y: 0.34, z: 96.2, yaw: Math.PI },
      // Interrogator Officer inside Interrogation Room (Room 4)
      { x: -37.2, y: 0.34, z: 97.4, yaw: Math.PI },
      // Jail Wing Hallway Guard (Room 3)
      { x: -34.2, y: 0.34, z: 84.2, yaw: -Math.PI / 2 },
      // Jailed Inmate inside Cell #2
      { x: -37.6, y: 0.34, z: 84.2, yaw: Math.PI / 2, isPrisoner: true },
      // Main Lobby Security Officers
      { x: -25.4, y: 0.34, z: 86.2, yaw: Math.PI },
      { x: -30.6, y: 0.34, z: 86.2, yaw: Math.PI },
      // Courtyard Patrol Guards outside Police HQ
      { x: -32.0, y: 0.24, z: 75.0, yaw: Math.PI },
      { x: -24.0, y: 0.24, z: 75.0, yaw: Math.PI },
      { x: -35.0, y: 0.24, z: 66.5, yaw: Math.PI },
      { x: -21.0, y: 0.24, z: 66.5, yaw: Math.PI },
    ];
    hqStaff.forEach((s, idx) => {
      this.spawnSingleNpc(600 + idx, {
        isPolice: !s.isPrisoner,
        isPrisoner: s.isPrisoner,
        nearX: s.x,
        nearY: s.y,
        nearZ: s.z,
        yaw: s.yaw,
        stationed: true,
      });
    });

    // Citywide Beat Patrol Cops across major districts
    const cityBeats = [
      { x: -64, z: -48 },
      { x: 48, z: -48 },
      { x: 64, z: 48 },
      { x: -104, z: -48 },
      { x: 256, z: -42 },
    ];
    cityBeats.forEach((b, idx) => {
      this.spawnSingleNpc(700 + idx, {
        isPolice: true,
        nearX: b.x,
        nearZ: b.z,
      });
    });

    // The Corniche and the corner the player starts on.
    //
    // The forty street pedestrians above are spread over the old town; measured
    // from the spawn the nearest was 96 m away, so the street he stands in had
    // nobody in it and read as dead however many people were walking out of
    // sight. These are in the district's own frame and go through the same
    // plan-to-world mapping as everything else that stands there.
    const cornichePeds: Array<[number, number]> = [
      // around the spawn
      [20, -10], [36, -2], [12, -18], [44, -12], [25, 6], [34, 12],
      // along the Corniche kerb, both directions from the spawn corner
      [100, -200], [108, -160], [100, -120], [108, -60], [100, 40], [108, 90], [100, 140], [108, 200],
      // The pavement he walks on, both ways from the spawn corner. These stand
      // where the old instanced crowd stood: that crowd was static, had no
      // collider and belonged to the pre-rebuild art, so it is gone - and the
      // street keeps its people because they are these, walking.
      [-60, -6], [-40, -9], [-20, -4], [0, -8], [8, -11], [52, -6], [64, -9], [76, -4],
      [88, -7], [120, -5], [140, -9], [160, -6],
      // and the promenade on the water side
      [-30, 12], [0, 14], [40, 11], [70, 15], [110, 12], [150, 14],
    ];
    cornichePeds.forEach(([px, pz], idx) => {
      const world = NEW_CITY_TO_WORLD(px, pz);
      this.spawnSingleNpc(900 + idx, { nearX: world.x, nearZ: world.z });
    });
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    // Camera drags start anywhere on the game surface, not just on the canvas:
    // on a phone the thumb often lands on a HUD panel or a toast, and those used
    // to swallow the touch so the view could not be turned at all.
    window.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointercancel', this.handlePointerCancel);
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
      // A film owns the screen: the pause menu would hand the controls back
      // half way through it.
      if (this.film) return;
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
    else if (code === 'KeyX') playWeaponReload(this.playerRig.weaponMeshes[this.activeWeapon]);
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
    // Real controls keep their own touches; everything else turns the camera.
    const target = e.target as HTMLElement | null;
    if (target && typeof target.closest === 'function' && target.closest('button, a, input, select, textarea, [data-ui-block]')) return;
    if (this.camPointerId !== null) return;
    this.camPointerId = e.pointerId;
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
    // Only the finger that started the drag turns the camera; a second thumb on
    // the stick or the fire button must not fight it.
    if (this.camPointerId !== null && e.pointerId !== this.camPointerId) return;
    const dx = e.clientX - this.pointerDownX;
    const dy = e.clientY - this.pointerDownY;
    if (Math.hypot(dx, dy) > 5) this.pointerMoved = true;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;

    if (this.drivenVehicle) {
      this.driveCamRelYaw -= dx * 0.0085;
      this.driveCamRecenterDelay = 2.0;
      const minPitch = this.drivenVehicle.kind === 'tank' || this.drivenVehicle.kind === 'heli' ? -0.45 : 0.05;
      this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * 0.0038, minPitch, 0.85);
    } else {
      const sens = this.isAimActive() ? 0.0052 : 0.0082;
      this.cameraOrbitYaw -= dx * sens;
      this.onFootCamOverride = 1.6;
      this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * (sens * 0.55), -0.95, 0.95);
    }
  };

  private handlePointerCancel = (e: PointerEvent) => {
    if (this.camPointerId !== null && e.pointerId !== this.camPointerId) return;
    this.camPointerId = null;
    this.draggingCam = false;
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (this.camPointerId !== null && e.pointerId === this.camPointerId) this.camPointerId = null;
    if (e.button === 2) {
      this.rightMouseAiming = false;
      this.draggingCam = false;
      this.emitHud();
      return;
    }
    if (
      this.draggingCam &&
      !this.pointerMoved &&
      e.pointerType !== 'touch' &&
      (!this.drivenVehicle || this.drivenVehicle.kind === 'tank' || this.drivenVehicle.kind === 'heli') &&
      !this.paused &&
      !this.isWasted
    ) {
      this.triggerAction();
    }
    this.draggingCam = false;
    this.mouseFiring = false;
  };

  public toggleBuddyFollow() {
    this.buddyActive = !this.buddyActive;
    const bName = this.getBuddyName();
    if (this.buddyActive && this.buddyNpc) {
      if (this.drivenVehicle) {
        this.mountBuddyInVehicle(this.drivenVehicle);
      } else {
        this.detachBuddyFromVehicle(this.playerX, this.playerY, this.playerZ, this.playerYaw);
      }
      this.speak(
        bName,
        this.language === 'ar' ? 'جيتلك يا صاحبي! ضهرك في أمان دلوقتي، يلا بينا!' : 'Right behind you, partner! Let’s handle this together!',
        '#14b8a6',
        3.5,
      );
    } else {
      if (this.drivenVehicle && this.buddyNpc) {
        this.detachBuddyFromVehicle(
          this.drivenVehicle.x + Math.cos(this.drivenVehicle.yaw) * 2.4,
          this.drivenVehicle.y,
          this.drivenVehicle.z - Math.sin(this.drivenVehicle.yaw) * 2.4,
          this.drivenVehicle.yaw,
        );
      }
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
      campaignComplete: this.campaignComplete,
      campaignEndingShown: this.campaignEndingShown,
      playerX: Math.round(this.getPlayerPosX() * 10) / 10,
      playerZ: Math.round(this.getPlayerPosZ() * 10) / 10,
      stats: { ...this.stats },
      activeCheats: Array.from(this.activeCheats),
      activeMissionId: this.activeMission?.id ?? null,
      activeMissionProgress: this.activeMission?.progress ?? 0,
      activeMissionTimeLeft: this.activeMission?.timeLeft ?? 0,
      activeMissionCheckpointsDone: this.missionCheckpointsDone,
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
    // A load is not a continuation of a sequence: whatever was on screen is
    // gone with the world it was drawn over, and the ending is owed again only
    // if the save says it has never been seen.
    this.campaignEndingActive = false;
    this.campaignEndingOnCard = false;
    this.campaignEndingShown = save.campaignEndingShown === true;
    this.campaignComplete = save.campaignComplete === true || campaignIsComplete(this.completedMissionIds);
    this.campaignEndingPending = this.campaignComplete && !this.campaignEndingShown;
    this.applyTimeOfDay(save.timeOfDay);

    // Restore cheat toggles that were on at save time. Unknown ids and the
    // one-shot chaos mode are dropped, so an old save can never resurrect a
    // cheat that no longer exists.
    this.activeCheats.clear();
    (save.activeCheats ?? []).forEach((id) => {
      const known = CHEAT_CODES.find((c) => c.id === id);
      if (known?.isToggle && id !== 'chaosmode') this.activeCheats.add(known.id);
    });

    const col = this.resolveBuildingCollision(save.playerX, save.playerZ, 0.65);
    this.playerX = col.x;
    this.playerZ = col.z;

    if (relocatePlayer) {
      if (this.drivenVehicle) {
        this.detachPlayerFromVehicle();
        this.detachBuddyFromVehicle(this.playerX, 0, this.playerZ, this.playerYaw);
        this.drivenVehicle = null;
      }
      this.playerRig.group.position.set(this.playerX, 0, this.playerZ);
      this.syncEquippedWeaponMesh();
      soundEngine.setRadioStation(this.radioStation);
      this.emitHud();
    }

    // A mission that was running at save time is picked up again rather than
    // lost: the same mission restarts from its marker, so a reload can neither
    // drop it nor leave it half-started.
    this.resumeSavedMission(save.activeMissionId ?? null, save);
  }

  /**
   * [new-city] Aseela's café on the Corniche.
   *
   * The old café is a place the player can eat and a place chapter 1 arrives
   * at. This is the same place, on the map the player now spawns on: an
   * enterable interior with a counter and two menu options, a restaurant ring
   * outside the door, and a paved apron so the walk from the connector's
   * pavement to the doorway is a surface rather than bare ground.
   *
   * Additive in both directions. Nothing here stands on an existing building,
   * prop, kerb or carriageway: the plot is the empty corner ground between the
   * frontage's back wall and the connector, and the old café, its building and
   * its ring are untouched.
   */
  private buildCornicheCafe() {
    const CX = CORNICHE_CAFE.x;
    const CZ = CORNICHE_CAFE.z;

    // The apron. 0.2 is the height of the district's pavement, so the doorway
    // and the walk to it are at the same level as the street the player arrives
    // on. Registered as a surface, not just drawn: a player standing on it has
    // his feet at 0.2 instead of sunk to the terrain under it.
    // The apron's west edge is 5.5 m west of the cafe's centre, which at this
    // position is the imported block's own east wall: it stops there rather
    // than running under a building that is already standing, and its south
    // edge meets the connector's pavement.
    const apronMinX = CX + CAFE_PARTS.apron.minX;
    const apronMaxX = CX + CAFE_PARTS.apron.maxX;
    const apronMinZ = CZ + CAFE_PARTS.apron.minZ;
    const apronMaxZ = CZ + CAFE_PARTS.apron.maxZ;
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(apronMaxX - apronMinX, 0.2, apronMaxZ - apronMinZ),
      new THREE.MeshStandardMaterial({ color: 0x9a9186, roughness: 0.88 }),
    );
    apron.position.set((apronMinX + apronMaxX) / 2, 0.1, (apronMinZ + apronMaxZ) / 2);
    apron.receiveShadow = true;
    this.scene.add(apron);
    registerSurfaceRect({ minX: apronMinX, maxX: apronMaxX, minZ: apronMinZ, maxZ: apronMaxZ, y: 0.2 });

    const cafe = createEnterableInteriorBuilding({
      id: 'aseela-cafe-corniche',
      kind: 'cafe',
      cx: CX,
      cz: CZ,
      facing: 'south',
      name: { en: "Aseela's Corniche Café", ar: 'كافيه ومطعم أصيلة على الكورنيش' },
      roleTitle: { en: 'Barista Counter & Fresh Grill', ar: 'كاشير الكافيه والمشروبات السخنة' },
      signTitleAr: 'كافيه ومطعم أصيلة',
      signSubAr: 'أجمد قهوة وقاعدة بحر · ادخل اطلب من جوا',
      accentColor: 0xec4899,
      accentHex: '#f472b6',
      bgHex: '#0f172a',
      wallColor: 0x334155,
      floorColor: 0x78350f,
      logoSlot: this.textures.brandAssets.logoE,
      signSlot: this.textures.brandAssets.signAseelaCafe,
      nightMats: this.city.neonMats,
      interiorPosterSlot: this.textures.brandAssets.signAseelaCafe,
      pool: this.city.pool,
      options: [
        {
          id: 'cafe-coffee',
          label: { en: 'Turkish Coffee & Pastry', ar: 'قهوة مظبوطة + كرواسون' },
          cost: 30,
          effectLabel: { en: '+45 HP', ar: '+45 صحة' },
        },
        {
          id: 'cafe-feast',
          label: { en: "Aseela's Special Sea Grill", ar: 'وجبة أصيلة البحرية الكاملة' },
          cost: 65,
          effectLabel: { en: '+100 HP', ar: 'صحة 100%' },
        },
      ],
    });
    this.scene.add(cafe.group);
    this.city.interiors.push(cafe);
    this.city.buildings.push(...cafe.wallColliders.map((wc) => ({ ...wc, roofY: 5.18 })));

    // The kitchen annex, off the back corner. It is the piece that stops the
    // café reading as a rectangle dropped on a corner: the footprint the player
    // sees is an L, the same way the old block's is not a box. Solid, with its
    // own collider, and no door of its own.
    const annexW = 4.0;
    const annexD = 3.6;
    const annexX = CX + CAFE_PARTS.annex.dx;
    const annexZ = CZ + CAFE_PARTS.annex.dz;
    const annex = new THREE.Mesh(
      new THREE.BoxGeometry(annexW, 3.2, annexD),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.82 }),
    );
    annex.position.set(annexX, 1.8, annexZ);
    annex.castShadow = true;
    annex.receiveShadow = true;
    this.scene.add(annex);
    const annexRoof = new THREE.Mesh(
      new THREE.BoxGeometry(annexW + 0.5, 0.24, annexD + 0.5),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 }),
    );
    annexRoof.position.set(annexX, 3.5, annexZ);
    this.scene.add(annexRoof);
    this.city.buildings.push({
      x: annexX,
      z: annexZ,
      w: annexW,
      d: annexD,
      h: 3.6,
      roofY: 3.6,
      isHouse: true,
    });

    // The terrace rail: two low runs along the apron's open edges, with the gap
    // left where the player walks in from the pavement. Same kit the promenade
    // railings use, so it belongs to the street rather than to a new vocabulary.
    const railMat = new THREE.MeshStandardMaterial({ color: 0xb9b6ad, roughness: 0.7, metalness: 0.2 });
    // East and back only. The west side is the imported block's wall and the
    // south side is the open entrance from the pavement.
    const railRuns: Array<{ x: number; z: number; w: number; d: number }> = [
      {
        x: CX + CAFE_PARTS.railEast.dx,
        z: CZ + CAFE_PARTS.railEast.dz,
        w: CAFE_PARTS.railEast.w,
        d: CAFE_PARTS.railEast.d,
      },
      {
        x: CX + CAFE_PARTS.railBack.dx,
        z: CZ + CAFE_PARTS.railBack.dz,
        w: CAFE_PARTS.railBack.w,
        d: CAFE_PARTS.railBack.d,
      },
    ];
    railRuns.forEach((run) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(run.w, 1.0, run.d), railMat);
      rail.position.set(run.x, 0.7, run.z);
      rail.castShadow = true;
      this.scene.add(rail);
      this.city.buildings.push({ x: run.x, z: run.z, w: run.w, d: run.d, h: 1.2 });
    });

    // The ring outside the door: what chapter 1 is measured against, and where
    // the player eats. Green, like the old café's, because it is the same job.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 2.0, 20),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
    );
    ring.rotation.x = -Math.PI / 2;
    // Same as the story ring and the city's mission rings: a marker, not scenery,
    // so it is not lit through a film. The opening film looks straight at this
    // door, and an untagged ring sat glowing on the pavement in the middle of it.
    ring.userData.gameplayMarker = true;
    ring.position.set(CORNICHE_CAFE.arrival.x, 0.26, CORNICHE_CAFE.arrival.z);
    // A gameplay marker, not scenery: the films hide everything tagged this
    // way, and this ring sits on paving that half the corniche shots include.
    ring.userData.gameplayMarker = true;
    this.scene.add(ring);
    this.city.restaurants.push({
      id: 'aseela-cafe-corniche',
      name: { en: "Aseela's Corniche Café", ar: 'كافيه أصيلة على الكورنيش' },
      x: CORNICHE_CAFE.arrival.x,
      z: CORNICHE_CAFE.arrival.z,
      cost: 40,
      heal: 55,
      ringMesh: ring,
    });

    // Two patio sets on the apron, clear of the doorway and of the ring.
    const patioA = createCafeSet(0xec4899);
    patioA.position.set(CX - 4.6, 0.2, CZ + 7.2);
    const patioB = createCafeSet(0xf59e0b);
    patioB.position.set(CX + 4.6, 0.2, CZ + 7.2);
    this.scene.add(patioA, patioB);

    console.info('[new-city] café built at', CX, CZ, 'arrival', CORNICHE_CAFE.arrival);
  }

  /**
   * Which marker starts a mission, given the id the mission runs under.
   *
   * The two are not the same thing: a story chapter runs as 'story-1',
   * 'story-2' or 'story-3', and every one of them is started from the story
   * marker. Chapter 2 used to run as 'sweep', which is also a ring's id, so
   * finishing the chapter marked the ring done. This
   * used to be assumed identical, which is why a reload silently dropped the
   * mission: the lookup found no marker with the mission's id and gave up.
   */
  private missionStartSpotId(missionId: string): string | null {
    // A story chapter is started by the story id itself, not by whichever ring
    // happens to be nearest: the rings carry their own unlock rules, and one of
    // them (the old town's return marker) is locked until chapter 1 is done.
    // Resuming through it would refuse the mission the player was already in.
    if (missionId === 'story-1' || missionId === 'story-2' || missionId === 'story-3') return 'story';
    const spots = this.city?.missionSpots ?? [];
    return spots.some((m) => m.id === missionId) ? missionId : null;
  }

  private resumeSavedMission(missionId: string | null, saved?: SavedGameState) {
    if (!missionId) return;
    if (this.activeMission) return;
    if (this.completedMissionIds.includes(missionId)) return;
    const spotId = this.missionStartSpotId(missionId);
    if (!spotId) return;
    // A resume is not a start: whether the film plays again here is the open
    // question in `data/films/index.ts`, and this is the one place it is read.
    this.startMission(spotId, { replayFilm: FILM_ON_RESUME });
    // The mission is back; put its clock and its checkpoints where the save left
    // them, so a reload costs the walk back, not the progress.
    const mission = this.activeMission as MissionInfo | null;
    if (!mission) return;
    const done = Math.max(0, Math.min(saved?.activeMissionCheckpointsDone ?? 0, this.missionTargets.length));
    this.missionCheckpointsDone = done;
    mission.progress = Math.min(mission.total, Math.max(mission.progress, done));
    if (typeof saved?.activeMissionTimeLeft === 'number' && saved.activeMissionTimeLeft > 0) {
      mission.timeLeft = saved.activeMissionTimeLeft;
    }
    this.missionTargets.forEach((t, i) => { t.marker.visible = i === done; });
    this.lastAutoSavedMissionId = mission.id;
  }

  /**
   * A mission that starts is a mission worth saving.
   *
   * Nothing used to be written while a mission ran, so a reload had no save to
   * resume from and the mission was simply gone. Watching the id here catches
   * every start path in the engine instead of one call per branch.
   */
  private autoSaveOnMissionChange() {
    const id = this.activeMission?.id ?? null;
    if (id === this.lastAutoSavedMissionId) return;
    this.lastAutoSavedMissionId = id;
    this.triggerAutoSave();
  }

  private triggerAutoSave() {
    // Mid-build there is no world to export yet.
    if (!this.city) return;
    if (this.onAutoSave) {
      this.onAutoSave(this.exportSaveState());
    }
  }

  /**
   * Why the world is paused. A menu pause belongs to the player and stays until
   * he closes it; a scene pause belongs to a scene, and a scene that never drew
   * is not allowed to hold the world still.
   */
  private pauseReason: 'menu' | 'scene' | null = null;

  public setPaused(p: boolean) {
    this.applyPaused(p, p ? 'menu' : null);
  }

  /** Pause for a scene. Watched, so a scene that fails to draw cannot freeze. */
  private setScenePaused(p: boolean) {
    this.applyPaused(p, p ? 'scene' : null);
    if (p) this.armScenePauseWatchdog();
  }

  /**
   * Take the gameplay markers out of the frame, or put them back.
   *
   * Called from `applyPaused`, which is the one place control leaves and returns:
   * a film locking the screen, the pause menu, a scene, a resume, a save load.
   * Wiring it there means every path gets it, including the ones nobody has
   * thought of, and a skip cannot leave a ring glowing on the pavement.
   */
  private setGameplayMarkersVisible(visible: boolean) {
    if (!this.gameplayMarkersCollected) {
      this.gameplayMarkersCollected = true;
      this.scene.traverse((object) => {
        if (object.userData && object.userData.gameplayMarker === true) {
          this.gameplayMarkers.push(object);
        }
      });
    }
    for (const marker of this.gameplayMarkers) marker.visible = visible;
  }

  private applyPaused(p: boolean, reason: 'menu' | 'scene' | null) {
    this.paused = p;
    this.pauseReason = reason;
    this.setGameplayMarkersVisible(!p);
    if (p) {
      this.keys.clear();
      this.mouseFiring = false;
      this.touchFiring = false;
      soundEngine.stopEngine();
      this.triggerAutoSave();
    }
  }

  /**
   * The last line of defence: a world paused for a scene, with no scene drawn and
   * no menu open, unpauses itself.
   *
   * The 800 ms fallbacks below already handle the scene that never mounted. This
   * covers the path that got past them - a scene discarded by something else
   * before its fallback fired, which used to leave the game frozen with nothing
   * on screen and no way out.
   */
  private armScenePauseWatchdog() {
    window.setTimeout(() => {
      if (this.disposed) return;
      if (!this.paused || this.pauseReason !== 'scene') return;
      // The campaign-complete card is a scene that draws no dialogue. It owns
      // its pause until the player dismisses it.
      if (this.campaignEndingActive) return;
      if (currentDialogue()) return;
      console.warn('[pause] scene pause with no dialogue drawn - unpausing');
      this.applyPaused(false, null);
      this.emitHud();
    }, 1200);
  }

  /**
   * A mission's own camera: a shorter trail and a lower height while it runs,
   * or null to hand the camera back to the built-in behaviour. Missions set it
   * on start and clear it when they close, so nothing else changes.
   */
  public setCameraProfile(profile: { trail: number; height: number } | null) {
    this.cameraProfile = profile;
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

  /**
   * The pavement pads and lawns stand about 0.2 above the road, and a vehicle
   * sits on the road surface. A car or bike placed half on a kerb therefore
   * sinks a wheel and reads as tilted, so spawns keep to open road.
   */
  private isOnPavement(x: number, z: number): boolean {
    for (const bx of BLOCK_CENTERS) {
      if (Math.abs(x - bx) > 22.2) continue;
      for (const bz of BLOCK_CENTERS) {
        if (Math.abs(z - bz) <= 22.2) return true;
      }
    }
    return false;
  }

  /** Nearest open road around the player, clear of buildings and of the player himself. */
  private findVehicleSpawnSpot(yaw: number, radius: number): { x: number; z: number } {
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    const fallback = {
      x: px + Math.sin(yaw) * 5.8,
      z: pz + Math.cos(yaw) * 5.8,
    };
    const angles = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.9, -1.9, 2.6, -2.6, Math.PI];
    for (const dist of [5.8, 7.2, 8.8, 10.5]) {
      for (const a of angles) {
        const cx = px + Math.sin(yaw + a) * dist;
        const cz = pz + Math.cos(yaw + a) * dist;
        if (this.isOnPavement(cx, cz)) continue;
        const col = this.resolveBuildingCollision(cx, cz, radius, 0);
        if (col.hit) continue;
        // Never drop it in the player's lap: he must be able to walk round it.
        if (Math.hypot(col.x - px, col.z - pz) < 3.6) continue;
        return { x: col.x, z: col.z };
      }
    }
    return fallback;
  }

  private spawnCheatVehicle(kind: VehicleKind, color: number) {
    // Keep vehicle count bounded for smooth 60+ FPS on mobile
    if (this.vehicles.length >= 26) {
      const idx = this.vehicles.findIndex(
        (v) => v !== this.drivenVehicle && (v.exploded || v.id.startsWith('cheat-')),
      );
      if (idx !== -1) {
        const old = this.vehicles[idx];
        this.scene.remove(old.rig.group);
        this.vehicles.splice(idx, 1);
      }
    }

    const yaw = this.drivenVehicle ? this.drivenVehicle.yaw : this.playerYaw;
    const col = this.findVehicleSpawnSpot(yaw, kind === 'bike' ? 1.1 : 2.0);
    const spawned = this.createVehicle(
      `cheat-${kind}-${Date.now()}`,
      kind,
      color,
      col.x,
      col.z,
      yaw + Math.PI / 2,
      false,
      0,
      Math.floor(Math.random() * 2),
    );
    this.spawnBurst(spawned.x, 1.0, spawned.z, color, 14, 7);
  }

  public activateCheat(rawOrId: string): { ok: boolean; toggled?: boolean; label?: string } {
    const byId = CHEAT_CODES.find((c) => c.id === rawOrId);
    const cheat = byId ?? findCheatByInput(rawOrId);
    if (!cheat) {
      return { ok: false };
    }

    let toggledState: boolean | undefined;
    if (cheat.isToggle) {
      if (this.activeCheats.has(cheat.id)) {
        this.activeCheats.delete(cheat.id);
        toggledState = false;
      } else {
        this.activeCheats.add(cheat.id);
        toggledState = true;
      }
    }

    switch (cheat.id) {
      case 'giantheight':
        if (toggledState) {
          this.activeCheats.delete('minisize');
          this.spawnBurst(this.getPlayerPosX(), this.playerY + 1.8, this.getPlayerPosZ(), 0x38bdf8, 14, 9);
        }
        break;
      case 'minisize':
        if (toggledState) {
          this.activeCheats.delete('giantheight');
          this.spawnBurst(this.getPlayerPosX(), this.playerY + 0.8, this.getPlayerPosZ(), 0xa855f7, 10, 6);
        }
        break;
      case 'skyflight':
        if (toggledState && !this.drivenVehicle) {
          this.playerVy = Math.max(this.playerVy, 7.5);
          this.spawnBurst(this.playerX, this.playerY + 0.3, this.playerZ, 0x38bdf8, 12, 8);
        }
        break;
      case 'superjump':
      case 'flashrun':
      case 'titanstomp':
      case 'explosiveammo':
      case 'regenmagnet':
      case 'turbocar':
      case 'lowgravity':
      case 'superpunch':
        break;
      case 'hesoyam':
        this.health = this.maxHealth;
        this.armor = 100;
        this.cash += 5000;
        break;
      case 'cashboost':
        this.cash += 25000;
        break;
      case 'godmode':
        if (toggledState) {
          this.health = this.maxHealth;
          this.armor = 100;
        }
        break;
      case 'respectmax':
        this.addRespect(1000);
        break;
      case 'clearwanted':
        this.wantedStars = 0;
        this.crimeHeat = 0;
        this.wantedHideTimer = 0;
        this.clearPoliceHelicopters();
        soundEngine.setPoliceSiren(false);
        break;
      case 'wantedmax':
        this.crimeHeat = 720;
        this.addWanted(5);
        break;
      case 'givesmg':
        this.setWeapon('smg');
        break;
      case 'giveshotgun':
        this.setWeapon('shotgun');
        break;
      case 'giverifle':
        this.setWeapon('rifle');
        break;
      case 'giverpg':
        this.setWeapon('rpg');
        break;
      case 'spawnsports':
        this.spawnCheatVehicle('sports', 0xf97316);
        break;
      case 'spawnbike':
        this.spawnCheatVehicle('bike', 0xef4444);
        break;
      case 'spawntank':
        this.spawnCheatVehicle('tank', 0x4d5d38);
        break;
      case 'spawnheli':
        this.spawnCheatVehicle('heli', 0x0f172a);
        break;
      case 'spawnhatch':
        this.spawnCheatVehicle('hatch', 0xd6d3ca);
        break;
      case 'spawnpickup':
        this.spawnCheatVehicle('pickup', 0x6b7f8f);
        break;
      case 'spawnminibus':
        this.spawnCheatVehicle('minibus', 0xf4f1e8);
        break;
      case 'spawntuktuk':
        this.spawnCheatVehicle('tuktuk', 0x1f7a5c);
        break;
      case 'fixcar': {
        let target = this.drivenVehicle;
        if (!target) {
          const px = this.getPlayerPosX();
          const pz = this.getPlayerPosZ();
          let bestD = 14;
          for (const v of this.vehicles) {
            const d = Math.hypot(v.x - px, v.z - pz);
            if (d < bestD) {
              bestD = d;
              target = v;
            }
          }
        }
        if (target) {
          target.hp = target.maxHp;
          target.exploded = false;
          const colors = [0xef4444, 0x0ea5e9, 0x10b981, 0xf59e0b, 0xa855f7, 0xec4899];
          const nextHex = colors[Math.floor(Math.random() * colors.length)];
          target.rig.bodyMat.color.setHex(nextHex);
          this.spawnBurst(target.x, 1.1, target.z, nextHex, 14, 7);
        }
        break;
      }
      case 'toggleweather':
        this.cycleTimeOfDay();
        break;
      case 'callsquad':
        this.buddyActive = true;
        this.health = Math.min(this.maxHealth, this.health + 40);
        this.armor = Math.min(100, this.armor + 40);
        if (this.buddyNpc) {
          if (this.drivenVehicle) {
            this.mountBuddyInVehicle(this.drivenVehicle);
          } else {
            this.detachBuddyFromVehicle(this.getPlayerPosX() + 2.5, this.playerY, this.getPlayerPosZ() + 2.5, this.playerYaw);
          }
        }
        this.speak(
          this.getBuddyName(),
          this.language === 'ar' ? 'جيتلك بسرعة الصاروخ يا زميلي! إحنا مسيطرين!' : 'Arrived on turbo backup, partner! Let’s dominate!',
          '#14b8a6',
          3.4,
        );
        break;
      case 'bigboom': {
        const px = this.getPlayerPosX();
        const pz = this.getPlayerPosZ();
        this.triggerCameraShake(0.65, 0.45);
        for (const v of this.vehicles) {
          if (v === this.drivenVehicle || v.exploded) continue;
          if (Math.hypot(v.x - px, v.z - pz) < 30) {
            this.damageVehicle(v, 150);
          }
        }
        for (const ped of this.peds) {
          if (!ped.dead && !ped.isPartner && !ped.isBuddy) {
            const d = Math.hypot(ped.x - px, ped.z - pz);
            if (d < 24) this.damagePed(ped, 160, (ped.x - px) / (d + 0.1), (ped.z - pz) / (d + 0.1));
          }
        }
        for (const h of this.policeHelis) {
          if (!h.crashed && Math.hypot(h.x - px, h.z - pz) < 55) {
            this.damagePoliceHeli(h, 250);
          }
        }
        this.spawnBurst(px, this.playerY + 1.5, pz, 0xf97316, 20, 16, 8);
        break;
      }
      case 'chaosmode':
        if (toggledState) {
          const px = this.getPlayerPosX();
          const pz = this.getPlayerPosZ();
          for (const ped of this.peds) {
            if (!ped.dead && !ped.isPartner && !ped.isBuddy) {
              ped.fleeTimer = 8;
            }
          }
          for (let i = 0; i < 3; i++) {
            this.spawnSingleNpc(400 + i, {
              isHostile: true,
              nearX: px + (Math.random() - 0.5) * 26,
              nearZ: pz + (Math.random() - 0.5) * 26,
            });
          }
          this.addWanted(2);
        }
        break;
    }

    soundEngine.playAction('mission');
    const label = cheat.title[this.language];
    const bannerText = cheat.isToggle
      ? this.language === 'ar'
        ? `${label}: ${toggledState ? 'شغالة ✅' : 'مقفولة'}`
        : `${label}: ${toggledState ? 'ON' : 'OFF'}`
      : this.language === 'ar'
        ? `تم تفعيل الشفرة: ${label}`
        : `Cheat Activated: ${label}`;
    this.showBanner(bannerText, toggledState === false ? 'info' : 'gold', 2.8);
    this.triggerAutoSave();
    this.emitHud();
    return { ok: true, toggled: toggledState, label };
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

    for (const atm of this.city.atms) {
      if (atm.cooldown <= 0 && Math.hypot(atm.x - px, atm.z - pz) < 2.8) {
        return {
          shopId: atm.id,
          shopName: { en: 'City ATM Kiosk', ar: 'ماكينة صراف آلي (ATM)' },
          roleTitle: { en: 'Quick Cash Withdrawal', ar: 'سحب رصيد نقدي سريع' },
          options: [
            {
              id: 'atm-withdraw',
              label: { en: 'Withdraw Cash Bonus', ar: 'اسحب رصيدك من الماكينة' },
              cost: 0,
              effectLabel: { en: '+$250 Cash', ar: '+$250 كاش' },
            },
          ],
        };
      }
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

    if (shopId.startsWith('atm-') && optionId === 'atm-withdraw') {
      const atm = this.city.atms.find((a) => a.id === shopId);
      if (atm && atm.cooldown <= 0) {
        atm.cooldown = 45;
        this.cash += 250;
        soundEngine.playAction('pickup');
        this.showBanner(this.language === 'ar' ? 'سحبت +$250 من الـ ATM!' : 'Withdrew +$250 from ATM!', 'gold', 2.4);
        this.triggerAutoSave();
        this.emitHud();
      }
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
      this.crimeHeat = 0;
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
    } else if (optionId === 'hospital-heal') {
      this.health = this.maxHealth;
      soundEngine.playAction('pickup');
      this.showBanner(this.language === 'ar' ? 'تم علاجك 100% في المستشفى!' : 'Hospital Treatment 100% Complete!', 'success', 2.6);
      this.speak(
        this.language === 'ar' ? 'دكتور الطوارئ' : 'ER Doctor',
        this.language === 'ar' ? 'سلامتك يا بطل، صحتك دلوقتي حديد 100%.' : 'Good as new! Stay safe out on the streets.',
        '#f87171',
        3.2,
      );
    } else if (optionId === 'hospital-pack') {
      this.health = this.maxHealth;
      this.armor = Math.min(100, this.armor + 60);
      soundEngine.playAction('pickup');
      this.showBanner(this.language === 'ar' ? 'إسعاف كامل 100% + 60 درع!' : 'Full Heal + 60 Armor!', 'success', 2.6);
    } else if (optionId === 'police-bail') {
      this.wantedStars = 0;
      this.crimeHeat = 0;
      this.wantedHideTimer = 0;
      soundEngine.setPoliceSiren(false);
      soundEngine.playAction('mission');
      this.showBanner(this.language === 'ar' ? 'دفعت الكفالة واتمسح اسمك من المطاردة!' : 'Bail Paid! Wanted Record Cleared!', 'success', 2.8);
      this.speak(
        this.language === 'ar' ? 'الضابط النوبتجي' : 'Desk Sergeant',
        this.language === 'ar' ? 'تم تسوية المحضر ودفع الكفالة، اتفضل مع السلامة.' : 'Bail processed. Keep your record clean, citizen.',
        '#60a5fa',
        3.4,
      );
    } else if (optionId === 'police-vest') {
      this.armor = 100;
      soundEngine.playAction('pickup');
      this.showBanner(this.language === 'ar' ? 'درع تكتيكي ثقيل 100%!' : 'Tactical Riot Armor 100%!', 'info', 2.5);
    }

    this.triggerAutoSave();
    this.emitHud();
  }

  public handleInteractKey() {
    // Reach-and-use pose, but only when something is actually in reach: lastInteract
    // is what the HUD is offering right now.
    if (this.lastInteract) this.heroCharacter?.setPose('interaction');
    if (this.tryUseTowerLift()) return;
    if (this.stealth && this.stealthStage === 'in' && this.mission09FileInReach()) {
      this.takeMission09File();
      return;
    }
    const prompt = this.getActiveInteriorPrompt();
    if (prompt && prompt.options.length > 0) {
      this.executeShopOption(prompt.shopId, prompt.options[0].id);
      return;
    }
    if (this.tryBuyFood()) return;
    if (this.activeMission) {
      this.showBanner(
        this.language === 'ar' ? 'المهمة شغالة، كمّل على العلامة' : 'Mission in progress, follow the marker',
        'info',
        1.8,
      );
      return;
    }
    this.tryStartNearbyMission();
    if (this.activeMission) return;
    this.showBanner(
      this.language === 'ar'
        ? 'مفيش حاجة هنا، قرّب من محل أو مهمة'
        : 'Nothing here, get closer to a shop or a mission',
      'info',
      1.8,
    );
  }

  /** The lift that makes the tower's climb a climb: ground door <-> 16th floor. */
  private updateTowerLift(dt: number) {
    this.liftCooldown = Math.max(0, this.liftCooldown - dt);
    if (this.liftCooldown > 0) return;
    const key = this.liftZone();
    if (key !== this.liftPromptKey && key !== 0) {
      // On a phone there is no E, and this hint used to sit right next to the
      // lift button telling the player to press one.
      this.showBanner(
        this.touchOnly
          ? this.language === 'ar'
            ? 'المصعد قدامك — دوس الزرار'
            : 'The lift is here — tap the button'
          : this.language === 'ar'
            ? 'اضغط E للمصعد'
            : 'Press E for the service lift',
        'info',
        2.0,
      );
    }
    this.liftPromptKey = key;
  }

  private liftZone(): number {
    const atGround =
      this.playerY < 3 &&
      Math.hypot(this.playerX - TOWER_LIFT.doorX, this.playerZ - TOWER_LIFT.doorZ) < 2.8;
    if (atGround) return 1;
    const atTop =
      this.playerY > 27 &&
      Math.hypot(this.playerX - TOWER_LIFT.topX, this.playerZ - TOWER_LIFT.topZ) < 3.4;
    return atTop ? 2 : 0;
  }

  public tryUseTowerLift(): boolean {
    if (this.drivenVehicle || this.liftCooldown > 0) return false;
    const zone = this.liftZone();
    if (zone === 0) return false;
    const up = zone === 1;
    this.playerX = up ? TOWER_LIFT.landingX : TOWER_LIFT.groundX;
    this.playerY = up ? TOWER_LIFT.landingY : TOWER_LIFT.groundY;
    this.playerZ = up ? TOWER_LIFT.landingZ : TOWER_LIFT.groundZ;
    this.playerVy = 0;
    this.playerYaw = up ? -Math.PI / 2 : Math.PI;
    this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.group.rotation.set(0, this.playerYaw, 0);
    this.liftCooldown = 2.2;
    this.liftPromptKey = 0;
    soundEngine.playAction('repair');
    this.showBanner(
      up
        ? this.language === 'ar'
          ? 'الدور الستاشر. السلم قدامك، وفوقه دور واحد.'
          : 'Floor 16. The stairs are ahead, the top floor is one above.'
        : this.language === 'ar'
          ? 'أرضي.'
          : 'Ground floor.',
      'info',
      3.0,
    );
    return true;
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

  private poseRigSeated(rig: CharacterRig, kind: VehicleKind, scale = 0.88) {
    rig.group.visible = true;
    rig.group.position.set(0, 0, 0);
    (Object.keys(rig.weaponMeshes) as WeaponId[]).forEach((wid) => {
      rig.weaponMeshes[wid].visible = false;
    });

    if (kind === 'bike') {
      rig.group.scale.setScalar(0.95);
      rig.group.rotation.set(0.22, 0, 0);
      rig.leftLeg.rotation.set(-0.92, 0, 0.24);
      rig.rightLeg.rotation.set(-0.92, 0, -0.24);
      rig.leftKnee.rotation.set(1.28, 0, 0);
      rig.rightKnee.rotation.set(1.28, 0, 0);
      rig.leftArm.rotation.set(-1.12, 0, -0.15);
      rig.rightArm.rotation.set(-1.12, 0, 0.15);
      rig.leftForearm.rotation.set(-0.32, 0, 0);
      rig.rightForearm.rotation.set(-0.32, 0, 0);
    } else {
      rig.group.scale.setScalar(scale);
      rig.group.rotation.set(0, 0, 0);
      rig.leftLeg.rotation.set(-1.38, 0, 0.08);
      rig.rightLeg.rotation.set(-1.38, 0, -0.08);
      rig.leftKnee.rotation.set(1.42, 0, 0);
      rig.rightKnee.rotation.set(1.42, 0, 0);
      rig.leftArm.rotation.set(-0.78, 0, -0.1);
      rig.rightArm.rotation.set(-0.78, 0, 0.1);
      rig.leftForearm.rotation.set(-0.45, 0, 0);
      rig.rightForearm.rotation.set(-0.45, 0, 0);
    }
  }

  private resetRigPose(rig: CharacterRig) {
    rig.group.scale.setScalar(1);
    rig.group.rotation.set(0, 0, 0);
    rig.leftLeg.rotation.set(0, 0, 0);
    rig.rightLeg.rotation.set(0, 0, 0);
    rig.leftKnee.rotation.set(0, 0, 0);
    rig.rightKnee.rotation.set(0, 0, 0);
    rig.leftArm.rotation.set(0, 0, 0);
    rig.rightArm.rotation.set(0, 0, 0);
    rig.leftForearm.rotation.set(0, 0, 0);
    rig.rightForearm.rotation.set(0, 0, 0);
  }

  private mountPlayerInVehicle(v: VehicleEntity) {
    const mount = v.kind === 'bike' ? v.rig.riderMount : v.rig.driverMount;
    if (mount) {
      mount.add(this.playerRig.group);
      const seatScale = v.kind === 'tank' ? 0.85 : v.kind === 'heli' ? 0.82 : 0.84;
      this.poseRigSeated(this.playerRig, v.kind, seatScale);
      // A model with its own driving clip is already folded and at real size, so
      // the 0.84 that compensates for a folded standing body is not applied to it.
      const clipped = this.heroCharacter?.setSeated(v.kind !== 'bike') ?? false;
      if (clipped) {
        this.playerRig.group.scale.setScalar(1);
        // No vehicle in this game has an interior: the seated body would be drawn
        // inside a solid shell. The pose still runs underneath, so a cockpit or
        // cutscene camera later only has to make this body visible again.
        this.heroCharacter!.root.visible = false;
      }
    } else {
      this.playerRig.group.visible = false;
    }
  }

  private mountBuddyInVehicle(v: VehicleEntity) {
    if (!this.buddyActive || !this.buddyNpc) return;
    if (v.rig.passengerMount) {
      v.rig.passengerMount.add(this.buddyNpc.rig.group);
      const seatScale = v.kind === 'tank' ? 0.85 : v.kind === 'heli' ? 0.82 : 0.84;
      this.poseRigSeated(this.buddyNpc.rig, v.kind, seatScale);
      const buddyModel = this.npcModels.find((entry) => entry.rig === this.buddyNpc?.rig);
      if (buddyModel && buddyModel.instance.setSeated(v.kind !== 'bike')) {
        this.buddyNpc.rig.group.scale.setScalar(1);
      }
      if (v.kind === 'bike') {
        this.buddyNpc.rig.leftArm.rotation.set(-0.92, 0, 0.14);
        this.buddyNpc.rig.rightArm.rotation.set(-0.92, 0, -0.14);
      }
      this.buddyNpc.x = v.x;
      this.buddyNpc.y = v.y;
      this.buddyNpc.z = v.z;
    } else {
      this.buddyNpc.rig.group.visible = false;
    }
  }

  private detachBuddyFromVehicle(refX: number, refY: number, refZ: number, refYaw: number) {
    if (!this.buddyNpc) return;
    if (this.buddyNpc.rig.group.parent !== this.scene) {
      this.scene.add(this.buddyNpc.rig.group);
    }
    this.resetRigPose(this.buddyNpc.rig);
    this.npcModels.find((entry) => entry.rig === this.buddyNpc?.rig)?.instance.setSeated(false);
    this.buddyNpc.rig.weaponMeshes.smg.visible = true;
    const col = this.resolveBuildingCollision(
      refX + Math.cos(refYaw) * 2.2,
      refZ - Math.sin(refYaw) * 2.2,
      0.5,
      refY,
    );
    this.buddyNpc.x = col.x;
    this.buddyNpc.y = refY;
    this.buddyNpc.z = col.z;
    this.buddyNpc.yaw = refYaw;
    this.buddyNpc.rig.group.visible = true;
    this.buddyNpc.rig.group.position.set(col.x, refY, col.z);
    this.buddyNpc.rig.group.rotation.y = refYaw;
  }

  private detachPlayerFromVehicle() {
    if (this.playerRig.group.parent !== this.scene) {
      this.scene.add(this.playerRig.group);
    }
    this.resetRigPose(this.playerRig);
    this.heroCharacter?.setSeated(false);
    if (this.heroCharacter) this.heroCharacter.root.visible = true;
    this.playerRig.group.visible = true;
    this.playerRig.group.rotation.set(0, this.playerYaw, 0);
    this.syncEquippedWeaponMesh();
  }

  private ejectFromBike(v: VehicleEntity, impactSpeed: number) {
    this.detachPlayerFromVehicle();
    const fwdX = Math.sin(v.yaw);
    const fwdZ = Math.cos(v.yaw);
    const ejectCol = this.resolveBuildingCollision(v.x + fwdX * 1.4, v.z + fwdZ * 1.4, 0.55, v.y + 1.0);
    this.playerX = ejectCol.x;
    this.playerZ = ejectCol.z;
    this.playerY = v.y + 1.1;
    this.playerYaw = v.yaw;
    this.playerVx = fwdX * Math.min(20, impactSpeed * 0.62);
    this.playerVz = fwdZ * Math.min(20, impactSpeed * 0.62);
    this.playerVy = 8.4;
    this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);

    if (this.buddyActive && this.buddyNpc) {
      this.detachBuddyFromVehicle(v.x, v.y, v.z, v.yaw);
    }

    v.speed = -v.speed * 0.25;
    this.drivenVehicle = null;
    soundEngine.stopEngine();
    this.damagePlayer(Math.min(32, Math.round(impactSpeed * 0.85)));
    this.showBanner(
      this.language === 'ar' ? 'حادثة قوية! طرت من على الموتوسيكل!' : 'Hard Crash! Ejected from bike!',
      'alert',
      2.6,
    );
    this.emitHud();
  }

  public toggleVehicleEntry() {
    if (this.drivenVehicle) {
      const v = this.drivenVehicle;
      this.detachPlayerFromVehicle();
      const exitCol = this.resolveBuildingCollision(v.x - Math.cos(v.yaw) * 2.4, v.z + Math.sin(v.yaw) * 2.4, 0.55, v.y);
      this.playerX = exitCol.x;
      this.playerZ = exitCol.z;
      this.playerY = v.y;
      this.playerYaw = v.yaw;
      if (v.kind === 'heli' && v.y > 2.2) {
        this.playerVy = -1.5;
      }
      this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);

      if (this.buddyActive && this.buddyNpc) {
        this.detachBuddyFromVehicle(v.x, v.y, v.z, v.yaw);
      }

      v.speed *= 0.5;
      this.drivenVehicle = null;
      soundEngine.playAction('door');
      soundEngine.stopEngine();
      this.emitHud();
      return;
    }

    let best: VehicleEntity | null = null;
    let bestDist = 5.5;
    // Kerbside cars are candidates too: standing beside one and being told to
    // come closer was the whole complaint.
    for (const v of [...this.vehicles, ...this.parkedCars]) {
      if (v.exploded) continue;
      if (v.isPolice && v.isTank && !v.isTraffic && this.wantedStars >= 5 && v.id.startsWith('army-tank-')) {
        continue;
      }
      const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
      const heightOk = Math.abs(v.y - this.playerY) < 4.5;
      if (heightOk && d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    if (!best) {
      this.showBanner(
        this.language === 'ar' ? 'قرّب من العربية الأول' : 'Get closer to a vehicle first',
        'info',
        1.6,
      );
      return;
    }

    // A car that is entered must not start inside a collider.
    //
    // The drive loop sub-steps the move and breaks on the first hit, so a car
    // whose hull is already inside a wall - or outside the world box the
    // resolver clamps to - integrates its speed and never translates: the revs,
    // the speed reading and the wheels all run while the body sits still.
    // settleSpawn walks a ring outwards until it finds clear ground, and returns
    // the point untouched when there was nothing in the way.
    const entryRadius = best.kind === 'bike' ? 1.05 : best.kind === 'tank' ? 2.35 : 1.85;
    const settled = this.settleSpawn(best.x, best.z, best.y, entryRadius);
    if (settled.x !== best.x || settled.z !== best.z) {
      best.x = settled.x;
      best.z = settled.z;
      best.rig.group.position.set(best.x, best.y, best.z);
    }

    // If hijacking a traffic bike, eject its visible rider onto the street as a fleeing NPC!
    if (best.trafficRider) {
      if (best.trafficRider.group.parent) {
        best.trafficRider.group.parent.remove(best.trafficRider.group);
      }
      best.trafficRider = undefined;
      const exCol = this.resolveBuildingCollision(best.x + 1.8, best.z + 1.8, 0.45, best.y);
      const exRider = this.spawnSingleNpc(Math.floor(Math.random() * 50) + 10, {
        nearX: exCol.x,
        nearZ: exCol.z,
        nearY: best.y,
      });
      exRider.fleeTimer = 5.5;
      exRider.yaw = Math.atan2(exCol.x - best.x, exCol.z - best.z);
    }

    // A kerbside car that gets entered stops being scenery and joins the
    // vehicle list, where every driving system already looks for it.
    if (best.isParked) {
      best.isParked = false;
      const idx = this.parkedCars.indexOf(best);
      if (idx !== -1) this.parkedCars.splice(idx, 1);
      this.vehicles.push(best);
    }

    if (best.isTraffic) {
      best.isTraffic = false;
      this.addCrimeHeat(HEAT.stealCar);
      this.speak(
        this.language === 'ar' ? 'سواق الغلابة' : 'Angry Driver',
        this.language === 'ar' ? 'يا عم انت بتسحب عربيتي كده عادي؟!' : 'Hey! You just took my ride!',
        '#f87171',
        3.2,
      );
    } else if (best.kind === 'tank') {
      this.speak(
        this.character.name[this.language],
        this.language === 'ar' ? 'ركبت الدبابة! صوّب بالماوس واضرب مدفع الجحيم!' : 'Armored up! Aim turret and fire heavy shells!',
        '#a3e635',
        3.2,
      );
    } else if (best.kind === 'heli') {
      this.speak(
        this.character.name[this.language],
        this.language === 'ar' ? 'في الجو يا بطل! Space للصعود و Shift للهبوط وضرب النار بالرشاش!' : 'Airborne! Space to climb, Shift to descend, Fire to engage!',
        '#38bdf8',
        3.5,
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

    this.mountPlayerInVehicle(best);
    if (this.buddyActive && this.buddyNpc) {
      this.mountBuddyInVehicle(best);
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
      const v = this.drivenVehicle;
      if (v.kind === 'tank') {
        this.actionCooldown = 0.85;
        soundEngine.playWeaponFire('rpg');
        const fireYaw = v.yaw + v.turretYaw;
        const sx = v.x + Math.sin(fireYaw) * 4.2;
        const sy = v.y + 2.05;
        const sz = v.z + Math.cos(fireYaw) * 4.2;
        let pitchSlope = -v.barrelPitch * 0.85;
        if (this.aimTarget) {
          const dx = this.aimTarget.x - sx;
          const dy = this.aimTarget.y - sy;
          const dz = this.aimTarget.z - sz;
          const horiz = Math.max(1.0, Math.hypot(dx, dz));
          pitchSlope = dy / horiz;
        }
        const shellSpeed = 64;
        const vy = THREE.MathUtils.clamp(pitchSlope * shellSpeed, -34, 34);
        this.spawnBurst(sx, sy, sz, 0xf97316, 8, 9);
        this.triggerCameraShake(0.32, 0.22);
        v.barrelRecoil = 0.45;
        this.spawnPooledProjectile(
          sx,
          sy,
          sz,
          Math.sin(fireYaw) * shellSpeed,
          vy,
          Math.cos(fireYaw) * shellSpeed,
          fireYaw,
          2.2,
          170,
          0xf97316,
          true,
          false,
          false,
        );
        this.addCrimeHeat(HEAT.tankShell);
        return;
      }

      if (v.kind === 'heli') {
        this.actionCooldown = 0.14;
        soundEngine.playWeaponFire('rifle');
        const camFwdYaw = this.smoothedDriveCamYaw + Math.PI;
        const fireYaw = this.aimTarget
          ? Math.atan2(this.aimTarget.x - v.x, this.aimTarget.z - v.z)
          : camFwdYaw;
        const sx = v.x + Math.sin(fireYaw) * 3.1;
        const sy = v.y + 0.65;
        const sz = v.z + Math.cos(fireYaw) * 3.1;
        let pitchSlope = -Math.sin(this.cameraPitch) * 0.48;
        if (this.aimTarget) {
          const dx = this.aimTarget.x - sx;
          const dy = this.aimTarget.y - sy;
          const dz = this.aimTarget.z - sz;
          const horiz = Math.max(1.0, Math.hypot(dx, dz));
          pitchSlope = dy / horiz;
        }
        const spd = 76;
        const vy = THREE.MathUtils.clamp(pitchSlope * spd, -42, 42);
        const isRocket = Math.random() < 0.22;
        this.spawnBurst(sx, sy, sz, isRocket ? 0xef4444 : 0x38bdf8, 3, 5);
        this.spawnPooledProjectile(
          sx,
          sy,
          sz,
          Math.sin(fireYaw) * spd,
          vy,
          Math.cos(fireYaw) * spd,
          fireYaw,
          1.9,
          isRocket ? 115 : 34,
          isRocket ? 0xef4444 : 0x38bdf8,
          isRocket,
          false,
          false,
        );
        this.addCrimeHeat(HEAT.heliGun, 'heliGun');
        return;
      }

      this.honkHorn();
      return;
    }

    soundEngine.playWeaponFire(this.activeWeapon);
    this.playerRig.rightArm.rotation.x = -1.48;
    // The rig ships both; the primitive arm snap above stays as the fallback for
    // characters whose model has no punch or shoot clip.
    this.heroCharacter?.setPose(this.activeWeapon === 'melee' ? 'punch' : 'shoot');

    const dmgMul =
      (this.character.stats.damageMultiplier ?? 1.0) *
      (this.activeCheats.has('superpunch') ? 5.0 : 1.0);

    // Face aimed target or camera crosshair direction before shooting
    const camFwdYaw = this.cameraOrbitYaw + Math.PI;
    if (this.aimTarget) {
      this.playerYaw = Math.atan2(this.aimTarget.x - this.playerX, this.aimTarget.z - this.playerZ);
    } else if (this.isAimActive() || this.mouseFiring || this.touchFiring) {
      this.playerYaw = camFwdYaw;
    }

    if (this.activeWeapon === 'melee') {
      // A swing, not a shot. It used to be a radius with no direction and 38
      // damage - enough to take three swings at a civilian who had already
      // walked away, which is why it read as "مبتضربش حد". Now it is a cone in
      // front of him, it hits everything inside it at once, it staggers what it
      // hits, and a swing drops a civilian where he stands.
      this.actionCooldown = MELEE.cd;
      playWeaponFire(this.playerRig.weaponMeshes.melee);
      this.heroCharacter?.setPose('swing');
      const reach = MELEE.reach * Math.max(1, this.currentPlayerScale * 0.78);
      const facingX = Math.sin(this.playerYaw);
      const facingZ = Math.cos(this.playerYaw);
      const arcCos = Math.cos(MELEE.arc / 2);
      let landed = false;
      for (const ped of this.peds) {
        if (ped.dead || ped.isPartner || ped.isBuddy) continue;
        const dx = ped.x - this.playerX;
        const dz = ped.z - this.playerZ;
        const d = Math.hypot(dx, dz);
        if (d > reach) continue;
        // Behind him is not in the swing. A body standing on top of him has no
        // usable direction, so that one always counts.
        if (d > 0.4 && (dx * facingX + dz * facingZ) / d < arcCos) continue;
        const push = this.activeCheats.has('superpunch') ? 5.0 : 1.15;
        this.damagePed(ped, Math.round(MELEE.dmg * dmgMul), (dx / (d || 1)) * push, (dz / (d || 1)) * push);
        // He has to be able to see that the swing connected.
        this.pedInstances.get(ped)?.setPose('hit');
        landed = true;
      }
      // A car takes a dent from a swing; it does not shrug it off entirely.
      for (const v of this.vehicles) {
        if (v === this.drivenVehicle || v.exploded) continue;
        const dx = v.x - this.playerX;
        const dz = v.z - this.playerZ;
        const d = Math.hypot(dx, dz);
        if (d > MELEE.vehicleReach) continue;
        if (d > 0.4 && (dx * facingX + dz * facingZ) / d < arcCos) continue;
        this.damageVehicle(v, MELEE.vehicleDmg);
        this.spawnBurst(v.x, v.y + 1, v.z, 0xfbbf24, 4, 6);
        landed = true;
      }
      if (landed) soundEngine.playAction('crash');
      if (this.activeCheats.has('superpunch')) {
        for (const v of this.vehicles) {
          if (v === this.drivenVehicle || v.exploded) continue;
          const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
          if (d < 5.2) {
            v.vy = Math.max(v.vy, 9.5);
            v.y = Math.max(v.y, 0.3);
            v.speed = 18;
            v.yaw = this.playerYaw;
            this.damageVehicle(v, 75);
            this.spawnBurst(v.x, v.y + 1, v.z, 0xfbbf24, 10, 12);
          }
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

    const s = GUN_SPECS[this.activeWeapon];
    this.actionCooldown = s.cd;
    playWeaponFire(this.playerRig.weaponMeshes[this.activeWeapon]);
    this.muzzleFlashTimer = 0.06;
    this.muzzleFlashMesh.visible = true;

    const sy = this.playerY + 1.32 * this.currentPlayerScale;
    const sx = this.playerX + Math.sin(this.playerYaw) * 0.95 * this.currentPlayerScale;
    const sz = this.playerZ + Math.cos(this.playerYaw) * 0.95 * this.currentPlayerScale;
    this.spawnBurst(sx, sy, sz, s.color, 3, 4);
    if (!s.explosive) {
      this.spawnBurst(
        this.playerX + Math.cos(this.playerYaw) * 0.35 * this.currentPlayerScale,
        sy + 0.05,
        this.playerZ - Math.sin(this.playerYaw) * 0.35 * this.currentPlayerScale,
        0xfacc15,
        1,
        3.2,
        16,
      );
    }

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
      const vy = THREE.MathUtils.clamp(pitchSlope * horizSpeed, -42, 42);
      this.spawnPooledProjectile(
        sx,
        sy,
        sz,
        Math.sin(yaw) * horizSpeed,
        vy,
        Math.cos(yaw) * horizSpeed,
        yaw,
        // Flight time is the weapon's reach, in seconds: a pistol bullet dies
        // at 55 m and a rifle bullet carries to 95 m. Every gun used to get the
        // same 1.85 s, which put a pistol round 100 m down the street.
        s.range / s.speed,
        Math.round(s.dmg * dmgMul),
        s.color,
        s.explosive || this.activeCheats.has('explosiveammo'),
        false,
        false,
      );
    }

    if (this.activeWeapon === 'rpg' || this.activeCheats.has('explosiveammo')) {
      this.addCrimeHeat(HEAT.rpgShot);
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
    this.spawnBurst(ped.x, ped.y + 1.25, ped.z, 0xef4444, 5, 7);

    if (ped.hp <= 0) {
      ped.dead = true;
      ped.fallProgress = 0;
      ped.deadTimer = 9.0;
      // The model dies where it falls; the primitive fall-over below is only for
      // bodies whose model is not on screen.
      this.pedInstances.get(ped)?.setPose('death');
      this.stats.takedowns += 1;
      this.addRespect(ped.isHostile || ped.isPolice ? 55 : 15);
      if (ped.isPolice) {
        this.addCrimeHeat(HEAT.killPolice);
      } else if (!ped.isHostile) {
        this.addCrimeHeat(HEAT.killCivilian);
      }

      const dropMesh = createPickupMesh('cash');
      dropMesh.position.set(ped.x, ped.y + 0.65, ped.z);
      this.scene.add(dropMesh);
      this.city.pickups.push({
        id: `drop-${Date.now()}-${Math.random()}`,
        kind: 'cash',
        x: ped.x,
        y: ped.y + 0.65,
        z: ped.z,
        mesh: dropMesh,
        cooldown: 0,
        temporary: true,
        value: ped.isPolice ? 180 : ped.isHostile ? 140 : 65,
      });

      const mission = this.activeMission;
      // A kill counts for a street-mission ring when the dead body was spawned
      // for it. That used to be spelled as a list of two ids ('sweep',
      // 'coop-hack'), so chapter 2's five ambushers - which spawn into the same
      // guard set - were killed and never counted: Kareem's "قتلت الخمسة ومحسبهاش".
      // The set itself is the answer, so a ring added later cannot fall into the
      // same hole.
      const countsForStreetMission = Boolean(mission && ped.isHostile && this.streetMissionGuards.has(ped));
      const countsForCampaign = this.campaignFightActive && ped.isHostile && this.campaignGuards.has(ped);
      if (mission && (countsForStreetMission || countsForCampaign)) {
        mission.progress += 1;
        if (mission.progress >= mission.total) {
          if (countsForCampaign) this.finishCampaignStage();
          else this.completeMission();
        }
      }
    } else {
      ped.x += dirX * 0.45;
      ped.z += dirZ * 0.45;
      if (ped.isPolice) {
        this.addCrimeHeat(HEAT.hitPolice, 'hitPolice');
      } else if (!ped.isHostile) {
        ped.fleeTimer = 5.0;
        ped.yaw = Math.atan2(ped.x - this.playerX, ped.z - this.playerZ);
        this.addCrimeHeat(HEAT.hitCivilian, 'hitCivilian');
      }
    }
  }

  private triggerCameraShake(amp: number, duration: number) {
    this.cameraShakeAmp = Math.max(this.cameraShakeAmp, amp);
    this.cameraShakeTimer = Math.max(this.cameraShakeTimer, duration);
  }

  private damageVehicle(v: VehicleEntity, amount: number) {
    if (v.exploded) return;
    v.hp = Math.max(0, v.hp - amount);
    if (v.hp <= 0) {
      v.exploded = true;
      v.speed = 0;
      v.vy = 8.2;
      v.y = Math.max(v.y, 0.25);
      v.rig.bodyMat.color.setHex(0x18181b);
      v.rig.headlights.emissiveIntensity = 0;
      if (v.trafficRider && v.trafficRider.group.parent) {
        v.trafficRider.group.parent.remove(v.trafficRider.group);
        v.trafficRider = undefined;
      }
      if (v.isPolice) {
        this.addCrimeHeat(v.isTank ? HEAT.destroyTank : HEAT.destroyPoliceVehicle);
      } else {
        this.addCrimeHeat(HEAT.destroyCivilianVehicle);
      }
      this.triggerExplosion(v.x, v.z, v.y + 1.0);
      if (this.drivenVehicle === v) {
        this.damagePlayer(45);
        this.toggleVehicleEntry();
      }
    }
  }

  private triggerExplosion(x: number, z: number, y = 0.8) {
    soundEngine.playExplosion();

    // Volumetric expanding Fireball + Ground Shockwave Ring
    const sw = this.shockwavePool[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % MAX_SHOCKWAVES;
    sw.active = true;
    sw.life = sw.maxLife;
    sw.maxRadius = 8.5;
    sw.fireball.position.set(x, Math.max(1.3, y), z);
    sw.fireball.scale.setScalar(0.8);
    (sw.fireball.material as THREE.MeshBasicMaterial).color.setHex(0xfff7ed);
    (sw.fireball.material as THREE.MeshBasicMaterial).opacity = 0.95;
    sw.fireball.visible = true;
    sw.ring.position.set(x, Math.max(0.16, y * 0.2), z);
    sw.ring.scale.setScalar(0.6);
    (sw.ring.material as THREE.MeshBasicMaterial).opacity = 0.9;
    sw.ring.visible = true;

    // Proximity-scaled Camera Shake
    const distToPlayer = Math.hypot(this.getPlayerPosX() - x, this.getPlayerPosZ() - z);
    if (distToPlayer < 45) {
      this.triggerCameraShake(THREE.MathUtils.clamp((1 - distToPlayer / 45) * 0.72, 0.15, 0.72), 0.45);
    }

    // Multi-layered embers, flames, smoke plumes, and debris chunks
    this.spawnBurst(x, Math.max(1.2, y), z, 0xffedd5, 14, 16, 12);
    this.spawnBurst(x, Math.max(1.5, y + 0.3), z, 0xf97316, 18, 13, 10);
    this.spawnBurst(x, Math.max(2.2, y + 0.8), z, 0xef4444, 10, 9, 6);
    this.spawnBurst(x, Math.max(2.4, y + 1.0), z, 0x334155, 12, 7, -3);

    for (const h of this.policeHelis) {
      if (h.crashed) continue;
      if (Math.hypot(h.x - x, h.y - y, h.z - z) < 9.5) {
        this.damagePoliceHeli(h, 135);
      }
    }

    for (const ped of this.peds) {
      if (ped.dead || ped.isPartner || ped.isBuddy || ped.isPrisoner) continue;
      const d = Math.hypot(ped.x - x, ped.z - z);
      if (d < 9.5 && Math.abs(ped.y + 1.0 - y) < 8.5) {
        this.damagePed(ped, 125, (ped.x - x) / (d + 0.1), (ped.z - z) / (d + 0.1));
      }
    }

    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < 10.5 && !v.exploded && Math.abs(v.y + 1.0 - y) < 8.5) {
        v.vy = Math.max(v.vy, (1 - d / 10.5) * 9.5);
        v.y = Math.max(v.y, 0.2);
        if (d < 7.0 && v.hp > 0) {
          this.damageVehicle(v, v.kind === 'tank' ? 42 : 75);
        }
      }
    }
  }

  /**
   * Add police heat for a crime.
   *
   * `source` names a kind of crime that can repeat faster than it should count:
   * a burst of bullets into one car used to add 75 heat per bullet, so nine
   * bullets - under a second of SMG fire - were a five-star lockdown. A source
   * with an entry in HEAT_SOURCE_COOLDOWN cannot add heat again until its gate
   * has run out.
   */
  private addCrimeHeat(heatDelta: number, source?: string) {
    if (heatDelta <= 0) return;
    if (source) {
      const gate = HEAT_SOURCE_COOLDOWN[source] ?? 0;
      if (gate > 0) {
        if ((this.heatCooldowns[source] ?? 0) > 0) return;
        this.heatCooldowns[source] = gate;
      }
    }
    this.crimeHeat = Math.min(1000, this.crimeHeat + heatDelta);
    this.heatIdle = 0;
    this.wantedHideTimer = 0;

    const targetStars = starsForHeat(this.crimeHeat);
    // A crime in progress means they know where he is: the pursuit picks him up
    // again from his current position, even if he had slipped away.
    this.pursuitSeen = true;
    this.pursuitKnown = false;

    if (targetStars > this.wantedStars) {
      this.addWanted(targetStars - this.wantedStars);
    }
  }

  private addWanted(delta: number) {
    if (delta <= 0) return;
    const prev = this.wantedStars;
    const next = Math.min(5, this.wantedStars + delta);
    this.crimeHeat = Math.max(this.crimeHeat, heatFloorForStars(next));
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
      } else if (next === 5) {
        this.showBanner(
          this.language === 'ar' ? 'إنذار 5 نجوم! الجيش والدبابات والهليكوبتر في كل مكان!' : '5-STAR LOCKDOWN! Tanks, Choppers & Police Everywhere!',
          'alert',
          4.0,
        );
        this.speak(
          this.language === 'ar' ? 'قيادة العمليات العليا' : 'Joint Tactical Command',
          this.language === 'ar'
            ? 'الوضع خرج عن السيطرة! ابعتوا الدبابات وطيارتين الهليكوبتر وكل الدوريات فوراً!'
            : 'Code Red! Deploy Battle Tanks, dual Choppers, and every squad across the city!',
          '#ef4444',
          4.5,
        );
      }
    }
  }

  private ensurePolicePursuit() {
    if (this.wantedStars <= 0) return;
    // No reinforcements while he is out of sight: the units already hunting him
    // keep working the last place he was seen. Without this the pursuit refilled
    // itself around the player every frame and an escape was impossible.
    if (!this.pursuitSeen) return;
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    const activeCruisers = this.vehicles.filter((v) => v.isPolice && !v.isTank && !v.isTraffic && !v.exploded);
    const neededCruisers = Math.min(6, this.wantedStars + 1);

    for (let i = activeCruisers.length; i < neededCruisers; i++) {
      const angle = (i / Math.max(1, neededCruisers)) * Math.PI * 2 + 0.45;
      const dist = 48 + (i % 3) * 14;
      // Placed inside the built city, not the player's box: the box is 300 m
      // wider than the streets, and a cruiser spawned against it would land on
      // empty ground and drive at nothing.
      const sx = THREE.MathUtils.clamp(px + Math.cos(angle) * dist, CITY_BOUNDS.minX + 12, CITY_BOUNDS.maxX - 12);
      const sz = THREE.MathUtils.clamp(pz + Math.sin(angle) * dist, CITY_BOUNDS.minZ + 12, CITY_BOUNDS.maxZ - 12);
      const col = this.resolveBuildingCollision(sx, sz, 2.0);
      this.createVehicle(`cop-${Date.now()}-${i}`, 'police', 0x0f172a, col.x, col.z, Math.atan2(px - col.x, pz - col.z), false);
    }

    // At 5 stars: Army/Police Heavy Battle Tanks deploy from multiple directions!
    if (this.wantedStars >= 5) {
      const activeTanks = this.vehicles.filter((v) => v.isPolice && v.isTank && !v.exploded && v !== this.drivenVehicle).length;
      const neededTanks = 2;
      for (let i = activeTanks; i < neededTanks; i++) {
        const angle = (i === 0 ? 0.2 : Math.PI + 0.2);
        const sx = THREE.MathUtils.clamp(px + Math.cos(angle) * 62, CITY_BOUNDS.minX + 14, CITY_BOUNDS.maxX - 14);
        const sz = THREE.MathUtils.clamp(pz + Math.sin(angle) * 62, CITY_BOUNDS.minZ + 14, CITY_BOUNDS.maxZ - 14);
        const col = this.resolveBuildingCollision(sx, sz, 2.5);
        this.createVehicle(
          `army-tank-${Date.now()}-${i}`,
          'tank',
          0x3f4e2d,
          col.x,
          col.z,
          Math.atan2(px - col.x, pz - col.z),
          false,
          0,
          0,
          { isPolice: true, hp: 360 },
        );
      }
    }

    // Police Helicopters ("طيارات هليكوبتر للشرطة") scramble at Wanted >= 2!
    if (this.wantedStars >= 2) {
      const activeHelis = this.policeHelis.filter((h) => !h.crashed).length;
      const neededHelis = this.wantedStars >= 4 ? 2 : 1;
      for (let i = activeHelis; i < neededHelis; i++) {
        const rig = createPoliceHelicopterMesh(this.city.pool);
        const angle = i * Math.PI + Math.random() * 1.4;
        const hx = px + Math.cos(angle) * 65;
        const hz = pz + Math.sin(angle) * 65;
        const hy = 28 + i * 5;
        rig.group.position.set(hx, hy, hz);
        this.scene.add(rig.group);
        this.policeHelis.push({
          id: `heli-${Date.now()}-${i}`,
          rig,
          x: hx,
          y: hy,
          z: hz,
          yaw: 0,
          hp: 180,
          maxHp: 180,
          orbitAngle: angle,
          shootCooldown: 1.5,
          flashTimer: 0,
          smokeTimer: 0,
          crashed: false,
          crashTimer: 3.5,
          vy: 0,
        });
      }
      if (activeHelis === 0) {
        this.showBanner(
          this.language === 'ar' ? 'انتبه! طيارة هليكوبتر شرطة في السماء!' : 'Police Chopper Airborne!',
          'alert',
          3.0,
        );
      }
    }
  }

  private clearPoliceHelicopters() {
    for (const h of this.policeHelis) {
      this.scene.remove(h.rig.group);
    }
    this.policeHelis = [];
  }

  private damagePoliceHeli(h: PoliceHeliEntity, dmg: number) {
    if (h.crashed) return;
    h.hp -= dmg;
    this.spawnBurst(h.x, h.y + 1.2, h.z, 0xfbbf24, 5, 8);
    if (h.hp <= 0) {
      h.crashed = true;
      h.vy = -4.5;
      h.rig.spotlightBeam.visible = false;
      h.rig.bodyMat.color.setHex(0x18181b);
      this.cash += 500;
      this.addRespect(120);
      this.addCrimeHeat(HEAT.chopperDown);
      soundEngine.playExplosion();
      this.spawnBurst(h.x, h.y + 1.4, h.z, 0xf97316, 18, 15, 6);
      this.showBanner(
        this.language === 'ar' ? 'عاش يا بطل! ضربت طيارة الشرطة +$500' : 'Police Chopper Down! +$500',
        'gold',
        3.2,
      );
    } else {
      this.addCrimeHeat(HEAT.hitChopper, 'hitChopper');
    }
  }

  private updatePoliceHelicopters(dt: number) {
    const px = this.getPlayerPosX();
    const py = this.drivenVehicle ? this.drivenVehicle.y : this.playerY;
    const pz = this.getPlayerPosZ();

    for (let i = this.policeHelis.length - 1; i >= 0; i--) {
      const h = this.policeHelis[i];
      if (h.crashed) {
        h.vy -= 20 * dt;
        h.y += h.vy * dt;
        h.yaw += dt * 4.5;
        h.rig.mainRotor.rotation.y += dt * 6;
        h.rig.group.position.set(h.x, h.y, h.z);
        h.rig.group.rotation.set(0.35, h.yaw, 0.25);

        h.smokeTimer -= dt;
        if (h.smokeTimer <= 0) {
          h.smokeTimer = 0.08;
          this.spawnBurst(h.x, h.y + 1.2, h.z, 0x334155, 3, 4, -4);
        }

        const groundY = this.getSupportingSurfaceY(h.x, h.z, h.y, 1.5);
        if (h.y <= groundY + 0.4) {
          h.y = groundY + 0.4;
          h.vy = 0;
          if (h.crashTimer > 2.8) {
            this.triggerExplosion(h.x, h.z, h.y + 0.8);
          }
          h.crashTimer -= dt;
          if (h.crashTimer <= 0) {
            this.scene.remove(h.rig.group);
            this.policeHelis.splice(i, 1);
          }
        }
        continue;
      }

      if (this.wantedStars < 2) {
        // Patrol chopper climbs away cleanly once heat drops
        h.y += 14 * dt;
        h.x += Math.sin(h.yaw) * 20 * dt;
        h.z += Math.cos(h.yaw) * 20 * dt;
        h.rig.mainRotor.rotation.y += dt * 24;
        h.rig.tailRotor.rotation.x += dt * 30;
        h.rig.group.position.set(h.x, h.y, h.z);
        if (h.y > 75) {
          this.scene.remove(h.rig.group);
          this.policeHelis.splice(i, 1);
        }
        continue;
      }

      // The chopper works the last place he was seen like everything else, so a
      // player who slips away can outrun the search instead of the aircraft.
      h.orbitAngle += dt * 0.55;
      const targetX = this.pursuitX + Math.cos(h.orbitAngle) * 22;
      const targetZ = this.pursuitZ + Math.sin(h.orbitAngle) * 22;
      const targetY = Math.max(24, py + 17);

      // Fly, do not teleport: a capped speed is what lets a fast car pull away
      // from the chopper and break the sight that keeps the chase alive.
      const toX = targetX - h.x;
      const toZ = targetZ - h.z;
      const toDist = Math.hypot(toX, toZ);
      const step = Math.min(toDist, HELI_MAX_SPEED * dt);
      if (toDist > 1e-3) {
        h.x += (toX / toDist) * step;
        h.z += (toZ / toDist) * step;
      }
      h.y = THREE.MathUtils.lerp(h.y, targetY, Math.min(1, dt * 2.2));

      const lookYaw = Math.atan2(this.pursuitX - h.x, this.pursuitZ - h.z);
      let diff = lookYaw - h.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      h.yaw += diff * Math.min(1, dt * 3.5);

      h.rig.mainRotor.rotation.y += dt * 26;
      h.rig.tailRotor.rotation.x += dt * 34;
      h.flashTimer += dt * 12;
      const flip = Math.sin(h.flashTimer) > 0;
      h.rig.sirenRed.emissiveIntensity = flip ? 2.5 : 0.2;
      h.rig.sirenBlue.emissiveIntensity = !flip ? 2.5 : 0.2;
      h.rig.spotlightBeam.visible = true;

      h.rig.group.position.set(h.x, h.y, h.z);
      h.rig.group.rotation.set(0.14, h.yaw, 0);

      // Fire downward tracer shots at wantedStars >= 3, and only at a player it
      // can actually see.
      const dist = Math.hypot(px - h.x, pz - h.z);
      const heliSees = this.pursuitSeen && dist < HELI_SIGHT_RADIUS;
      h.shootCooldown -= dt;
      if (this.wantedStars >= 3 && heliSees && dist < 44 && h.shootCooldown <= 0 && !this.isWasted) {
        h.shootCooldown = this.wantedStars >= 5 ? 0.85 : 1.35;
        const dx = px - h.x;
        const dy = py + 1.0 - h.y;
        const dz = pz - h.z;
        const len = Math.max(1, Math.hypot(dx, dy, dz));
        const spd = 42;
        this.spawnPooledProjectile(
          h.x,
          h.y + 0.5,
          h.z,
          (dx / len) * spd,
          (dy / len) * spd,
          (dz / len) * spd,
          h.yaw,
          1.4,
          8,
          0x38bdf8,
          false,
          true,
          false,
        );
      }
    }
  }

  public tryStartNearbyMission() {
    if (!this.city || this.activeMission) return;
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    // A finished mission stays unlocked so it can be replayed, but a new one in
    // reach must win: standing at the café after the conversation, the prelude
    // ring is the nearest one, so the tap used to restart a mission that only
    // answers "already done" instead of opening mission 1.
    let fresh: MissionSpot | null = null;
    let done: MissionSpot | null = null;
    for (const m of this.city.missionSpots) {
      if (!missionIsUnlocked(m.id, this.completedMissionIds)) continue;
      // A ring drawn on a roof is only offered at roof height: standing in the
      // room eight metres under it is not standing on it.
      if (m.y !== undefined && Math.abs(m.y - this.playerY) > 3) continue;
      if (Math.hypot(m.x - px, m.z - pz) >= 5.2) continue;
      if (this.completedMissionIds.includes(m.id)) {
        if (!done) done = m;
        continue;
      }
      fresh = m;
      break;
    }
    const target = fresh ?? done;
    if (target) this.startMission(target.id);
  }

  /**
   * [cinema] The film in front of a mission.
   *
   * Returns true when a film exists for this mission and has taken over the
   * screen. The mission is not started here and is not scheduled here: the film
   * calls back when its own clock reaches the end of its last lane, and that
   * finished event is what starts the mission. Nothing in this path counts down
   * to a mission, which is the sequencing mistake the spec is blunt about.
   *
   * The film's cast is put in the world first, through the same
   * `spawnStoryActor` a campaign scene uses, and through the same
   * `campaignCastSpawned` set — so the mission that follows does not spawn a
   * second Counsellor on the same square metre.
   */
  private startBeforeMissionFilm(missionId: string, allowFilm: boolean): boolean {
    if (this.filmBypass === missionId) {
      this.filmBypass = null;
      return false;
    }
    if (!allowFilm || this.film) return false;
    const definition = filmDefinitionForMission(missionId, this.storyChapter, this.character.id);
    if (!definition) return false;
    const stage = this.castFilm(definition, { showHero: false });
    // A film that cannot be built is not an opening. `beginFilm` throws before
    // it hides or opens anything when the scene is wrong, so the mission falls
    // through to its own dialogue lines - the fallback - instead of leaving the
    // player standing in a mission that never began.
    try {
      return this.beginFilm(definition, stage, { showHero: false }, () => {
        this.filmBypass = missionId;
        // The film was this mission's opening. Skipped or played through, the
        // mission starts without playing its lines a second time underneath
        // (Kareem, 31 Dec 2026: «الحوار بيتعاد و تاني مرة مش محتاجينه شيلوه»).
        this.filmOpenedMission = missionId;
        // The finished event is the only thing that starts the mission.
        this.startMission(missionId);
      });
    } catch (err) {
      console.error('[cinema] failed to start', missionId, err);
      this.setPaused(false);
      this.cameraSnap = true;
      return false;
    }
  }

  /**
   * Put a film's cast in the world, and work out where everyone stands.
   *
   * The player is a subject like any of the cast: a film can open on him
   * wherever he stepped onto the ring. A cast entry that names his own character
   * is him, not a second, frozen copy of him.
   *
   * The film's own cast stands in for the gameplay bodies while it plays, and
   * every one of them goes back in the same bookkeeping the mission cast uses
   * (`campaignCastSpawned`), so the mission that follows does not spawn a second
   * Counsellor on the same square metre.
   */
  private castFilm(definition: FilmDefinition, options: { showHero: boolean }): StageMap {
    const stage: StageMap = {
      player: {
        pos: { x: this.getPlayerPosX(), y: this.playerY, z: this.getPlayerPosZ() },
        yaw: this.playerYaw,
      },
    };
    this.filmActors = [];
    for (const actor of definition.cast) {
      if (actor.key === this.character.id) {
        stage.player = { pos: { x: actor.x, y: 0, z: actor.z }, yaw: actor.yaw };
        // A film that shows the hero stands him where the scene puts him, and
        // he keeps his own body: the one in the shot is the one the player
        // drives a moment later, not a stand-in wearing his clothes.
        if (options.showHero) this.placePlayerForFilm(actor.x, actor.z, actor.yaw);
        continue;
      }
      const spot = `${actor.key}@${actor.x},${actor.z}`;
      if (!this.campaignCastSpawned.has(spot)) {
        this.campaignCastSpawned.add(spot);
        this.spawnStoryActor(actor.key, actor.x, actor.z, actor.yaw);
        const spawned = this.storyActors[this.storyActors.length - 1];
        if (spawned) this.filmActors.push({ group: spawned, spot });
      }
      stage[actor.key] = { pos: { x: actor.x, y: 0, z: actor.z }, yaw: actor.yaw };
    }
    return stage;
  }

  /** Stand the player where a film wants him, before its first frame. */
  private placePlayerForFilm(x: number, z: number, yaw: number) {
    this.playerX = x;
    this.playerZ = z;
    this.playerYaw = yaw;
    this.playerRig.group.position.set(x, this.playerY, z);
    this.playerRig.group.rotation.set(0, yaw, 0);
  }

  /**
   * Run one film through the one runner.
   *
   * Shared by the film in front of a mission and the opening film: the cast is
   * already standing, the film is built against the stage it was given, the
   * gameplay bodies come out of the shot, the frame opens, and the runner plays.
   * `onFinished` is what the film's own finished event does - start the mission,
   * or hand control back after the opening - and the teardown both need has
   * already happened by the time it runs.
   *
   * Throws if the film cannot be built (a scene pointing at someone who is not
   * in it): the caller owns the cast it spawned, and nothing has been hidden or
   * opened yet when this throws.
   */
  private beginFilm(
    definition: FilmDefinition,
    stage: StageMap,
    options: { showHero: boolean },
    onFinished: () => void,
  ): boolean {
    // A recording wins over the scene it was made from, and the scene stays
    // here as the fallback: an empty manifest is exactly the game as it was
    // before any of this existed, which is what makes the change safe to land
    // before a single film has been recorded.
    const recording = videoForMission(definition.missionId, this.storyChapter, this.character.id);
    if (recording) return this.beginVideoFilm(definition, recording, onFinished);

    const film = buildFilm(definition, stage);
    this.hideGameplayActorsForFilm(options);

    const runner = new BeforeMissionFilm(film, this.filmHost(), (result) => {
      this.film = null;
      // The film took the world's lock when it started and nothing gave it
      // back: the film ended, `paused` stayed true, and every system that runs
      // inside update() - pedestrians, traffic, wheels, the driven car - was
      // frozen for the rest of the session while the camera still moved.
      this.setPaused(false);
      this.endFilmActors();
      // Control is coming back this frame: put the camera on the player rather
      // than easing it in from the film's last shot, which is a flight through
      // whatever the city happens to have between them.
      this.cameraSnap = true;
      // Whatever the film was playing stops with it. A swell that outlived its
      // film would play on under the first mission's own audio.
      soundEngine.stopIntroTheme();
      closeCinema();
      console.log(
        '[cinema] finished',
        JSON.stringify({ ...result, at: new Date().toISOString() }),
      );
      onFinished();
    });
    this.film = runner;
    this.filmUiClock = 0;
    this.filmLodClock = 0;
    // Whatever the game was saying a moment ago - the welcome line, a tip - is
    // not part of the film, and the HUD steps out of the frame entirely.
    this.subtitle = null;
    this.subtitleTimer = 0;
    this.bannerMessage = null;
    this.bannerTimer = 0;
    this.emitHud();
    openCinema(
      {
        filmId: film.id,
        missionId: film.missionId,
        title: film.title,
        locked: true,
        line: null,
        progress: 0,
        canSkip: FILM_CAN_BE_SKIPPED,
        elapsed: 0,
        duration: Math.round(runner.duration * 100) / 100,
        titleCard: false,
        opening: definition.id === OPENING_FILM_ID,
        video: false,
        loading: null,
      },
      () => this.skipMissionFilm(),
    );
    runner.start();
    console.log(
      '[cinema] started',
      JSON.stringify({ filmId: film.id, missionId: film.missionId, plannedSeconds: Math.round(runner.duration * 100) / 100 }),
    );
    return true;
  }

  /**
   * A film that is a recording, played back over the paused world.
   *
   * Same entry, same exit, same finished event as the scene runner: the caller
   * cannot tell which kind of film it got, and the mission starts from the same
   * one place. What differs is what the player sees while it runs - a video
   * element carrying its own picture, its own lines and its own sound, instead
   * of a camera driven through the engine.
   *
   * The overlay is told this is a video film, so it draws the frame and the skip
   * control and leaves the line box alone: the words are in the picture, and
   * drawing them again would print every line twice.
   */
  private beginVideoFilm(definition: FilmDefinition, recording: VideoFilmEntry, onFinished: () => void): boolean {
    const player = new VideoFilm(
      {
        id: definition.id,
        missionId: definition.missionId,
        url: videoUrl(recording),
        duration: recording.duration,
        hasAudio: recording.hasAudio,
        title: definition.title,
      },
      this.videoFilmHost(),
      (result) => {
        this.film = null;
        this.endFilmActors();
        this.cameraSnap = true;
        soundEngine.stopIntroTheme();
        // The overlay is NOT closed here. It goes when the frozen last frame
        // goes, one frame after the mission has drawn its own picture, so the
        // join between a film and its mission is a cut and not a black gap.
        console.log('[cinema] finished', JSON.stringify({ ...result, at: new Date().toISOString() }));
        onFinished();
      },
    );
    this.film = player;
    this.filmUiClock = 0;
    this.filmLodClock = 0;
    this.subtitle = null;
    this.subtitleTimer = 0;
    this.bannerMessage = null;
    this.bannerTimer = 0;
    this.emitHud();
    openCinema(
      {
        filmId: definition.id,
        missionId: definition.missionId,
        title: definition.title,
        locked: true,
        line: null,
        progress: 0,
        canSkip: FILM_CAN_BE_SKIPPED,
        elapsed: 0,
        duration: Math.round(recording.duration * 100) / 100,
        titleCard: false,
        opening: definition.id === OPENING_FILM_ID,
        video: true,
        loading: { filmId: definition.id, title: definition.title, progress: 0 },
      },
      () => this.skipMissionFilm(),
    );
    player.start();
    console.log(
      '[cinema] started',
      JSON.stringify({
        filmId: definition.id,
        missionId: definition.missionId,
        video: recording.file,
        plannedSeconds: recording.duration,
      }),
    );
    return true;
  }

  /** What a video film needs from the game. Smaller than the scene runner's host. */
  private videoFilmHost(): VideoFilmHost {
    return {
      lock: () => this.setPaused(true),
      unlock: () => this.setPaused(false),
      attach: (element) => this.attachFilmVideo(element),
      detach: () => this.detachFilmVideo(),
      loading: (state) => patchCinema({ loading: state, elapsed: 0, progress: state?.progress ?? 0 }),
      notice: (text) => this.showBanner(text, 'info', 3.5),
      log: (event) => {
        console.log('[cinema]', event.event, JSON.stringify({ at: event.at, ...event.detail }));
      },
    };
  }

  /** Put the recording on screen, over the paused world and under the overlay. */
  private attachFilmVideo(element: HTMLVideoElement) {
    this.filmVideo = element;
    element.style.position = 'absolute';
    element.style.inset = '0';
    element.style.width = '100%';
    element.style.height = '100%';
    element.style.objectFit = 'contain';
    element.style.background = '#000';
    // Under the overlay's frame (z-40) and over the canvas.
    element.style.zIndex = '30';
    element.style.pointerEvents = 'none';
    this.container.appendChild(element);
  }

  /**
   * Take the recording off screen, and leave its last frame in its place.
   *
   * The frame is copied to a canvas before the element goes, so the join to the
   * mission is a cut. Two frames of it: the first is the world the film was
   * hiding, the second is the mission's own first picture.
   */
  private detachFilmVideo() {
    const element = this.filmVideo;
    this.filmVideo = null;
    if (!element) {
      // A film that never arrived has no frame to freeze - the element is only
      // attached once it can play. The frame still has to come down, or its
      // bars sit over a mission that has already started.
      closeCinema();
      return;
    }
    const frozen = this.freezeVideoFrame(element);
    element.remove();
    if (frozen) {
      this.filmFreeze = frozen;
      this.filmFreezeFrames = 2;
    } else {
      // Nothing to hold: close the overlay now rather than leaving bars over a
      // mission that has already started.
      closeCinema();
    }
  }

  private freezeVideoFrame(element: HTMLVideoElement): HTMLCanvasElement | null {
    try {
      if (!element.videoWidth || !element.videoHeight) return null;
      const canvas = document.createElement('canvas');
      canvas.width = element.videoWidth;
      canvas.height = element.videoHeight;
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.drawImage(element, 0, 0, canvas.width, canvas.height);
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.objectFit = 'contain';
      canvas.style.background = '#000';
      canvas.style.zIndex = '30';
      canvas.style.pointerEvents = 'none';
      this.container.appendChild(canvas);
      return canvas;
    } catch {
      return null;
    }
  }

  /** Let the frozen last frame go, once the mission has drawn a frame of its own. */
  private releaseFilmFreeze() {
    if (!this.filmFreeze) return;
    this.filmFreezeFrames -= 1;
    if (this.filmFreezeFrames > 0) return;
    this.filmFreeze.remove();
    this.filmFreeze = null;
    // The frame and the overlay go together: bars over a mission, or a mission
    // under a frozen film frame, are both worse than the cut.
    closeCinema();
  }

  // ---------------------------------------------------------------------------
  // [cinema] The opening film
  //
  // The film that plays once, after the character is picked and before the
  // player is let into the world. Same scene format, same runner, same overlay
  // as a mission film; the differences are all in what happens around it.
  // ---------------------------------------------------------------------------

  /**
   * Whether this run gets an opening film at all.
   *
   * Once per player per cut of the film, and that is all. Not "only on a fresh
   * profile": a player whose save was made before the opening existed has never
   * seen it, and a rule that skipped every resume would keep the film from him
   * for ever. The seen flag is keyed to the film's id and version, so a changed
   * cut plays once more and an unchanged one never repeats.
   *
   * This is not a reversal of FILM_ON_RESUME. That rule answers "should a film
   * that was already watched play again on a reload" - no. This answers "has
   * this player ever seen this film" - if not, it plays, save or no save.
   */
  private openingFilmForThisRun(): FilmDefinition | null {
    const definition = openingFilmFor(this.character.id);
    if (!definition) return null;
    if (openingFilmSeen(OPENING_FILM_SEEN_KEY)) return null;
    return definition;
  }

  /**
   * Get the opening film's bodies ready behind the loading cover.
   *
   * The point of the film is that the player sees the game's own characters, so
   * every body it puts on screen has to be parsed and its programs compiled
   * before its first frame: a body that parses mid-shot pops out of a box into a
   * person on the opening frame of the game, which is worse than no film. The
   * cover is the only moment in the game where that cost is free.
   */
  private async prepareOpeningFilm(): Promise<void> {
    const definition = this.openingFilmForThisRun();
    if (!definition) return;
    try {
      await this.waitForHeroBody();
      await this.warmFilmBodies(definition);
      this.openingFilm = definition;
      console.info(
        '[cinema] opening film prepared',
        JSON.stringify({ filmId: definition.id, cast: definition.cast.length }),
      );
    } catch (err) {
      // A film that cannot be prepared is not a game that cannot start.
      console.warn('[cinema] the opening film could not be prepared; the game opens as it did before', err);
      this.openingFilm = null;
    }
  }

  /** Wait for the hero's own body, but not for ever. */
  private async waitForHeroBody(): Promise<void> {
    let timer = 0;
    const cap = new Promise<void>((resolve) => {
      timer = window.setTimeout(resolve, KtaGameEngine.HERO_BODY_WAIT_MS);
    });
    try {
      await Promise.race([this.heroBodyReady, cap]);
    } finally {
      window.clearTimeout(timer);
    }
  }

  /**
   * Parse and compile every body an opening film puts on screen, and no others.
   *
   * The boot already parses the player's model, the five pedestrian rigs and
   * Aseela - those are the ones that spawn at once. Anything else in the cast is
   * cold, and a cold body is a box until its GLB resolves. One at a time, so the
   * loading bar keeps painting between them.
   */
  private async warmFilmBodies(definition: FilmDefinition): Promise<void> {
    const warm = new Set<CharacterModelId>([...KtaGameEngine.NPC_MODEL_IDS, 'asila']);
    const heroLook = CHARACTER_LOOKS[this.character.id] ?? CHARACTER_LOOKS.aseela;
    warm.add(heroLook.modelId);
    const cold = new Set<CharacterModelId>();
    for (const actor of definition.cast) {
      const look = CHARACTER_LOOKS[actor.key];
      if (!look || warm.has(look.modelId)) continue;
      cold.add(look.modelId);
    }
    for (const id of cold) {
      try {
        const model = await loadCharacterModel(id);
        await this.warmBodyPrograms(model);
      } catch (err) {
        console.warn('[cinema] a body the opening film casts could not be parsed', id, err);
      }
      await maybeYield();
    }
  }

  /**
   * Play the opening film. Called by the app when the loading cover comes down.
   *
   * Returns true when the film took the screen. False, with the world exactly as
   * it was, when there is no film for this run, when it has already played, or
   * when it failed to start: the player then goes straight into the game, which
   * is how the game opened before any of this existed.
   */
  public playOpeningFilm(): boolean {
    const definition = this.openingFilm;
    if (!definition || this.openingFilmState !== 'idle' || this.film) return false;
    // The hero is in the shot only when the film casts him. A film that does not
    // name him must not have him standing in the frame by accident, so he comes
    // out of the picture the way he does in a mission film.
    const showHero =
      definition.id === OPENING_FILM_ID && definition.cast.some((actor) => actor.key === this.character.id);
    this.openingFilmState = 'playing';
    try {
      const stage = this.castFilm(definition, { showHero });
      const started = this.beginFilm(definition, stage, { showHero }, () => this.finishOpeningFilm());
      if (!started) {
        this.openingFilmState = 'idle';
        return false;
      }
      return true;
    } catch (err) {
      console.warn('[cinema] the opening film failed to start; the game opens as it did before', err);
      this.abandonOpeningFilm();
      return false;
    }
  }

  /** The opening film's finished event: control comes back, and nothing starts. */
  private finishOpeningFilm() {
    this.openingFilmState = 'done';
    this.openingFilm = null;
    // Watched or skipped, this cut has been seen: a second run is not a second
    // showing.
    markOpeningFilmSeen(OPENING_FILM_SEEN_KEY);
    this.emitHud();
    this.onOpeningFilmEnd?.();
  }

  /** Undo a half-started opening and open the game the way it opened before films. */
  private abandonOpeningFilm() {
    this.openingFilmState = 'done';
    this.openingFilm = null;
    this.film = null;
    closeCinema();
    this.endFilmActors();
    if (this.paused) this.setPaused(false);
    this.cameraSnap = true;
    this.emitHud();
    this.onOpeningFilmEnd?.();
  }

  /** One frame of the film: its clock, its camera, and the city drawn from it. */
  private tickFilm(dt: number) {
    const film = this.film;
    if (!film) return;
    film.tick(dt);
    // The finished event may have run inside that tick, and the mission with it.
    if (this.film !== film) return;

    this.filmUiClock += dt;
    if (this.filmUiClock >= 0.1) {
      this.filmUiClock = 0;
      patchCinema({
        progress: film.progress,
        elapsed: Math.round(film.elapsed * 100) / 100,
        duration: Math.round(film.duration * 100) / 100,
      });
    }
    // Nothing else is moving the LODs while the world is paused, and the film
    // camera is now the eye the city is drawn from.
    this.filmLodClock += dt;
    if (this.filmLodClock >= 0.12) {
      this.filmLodClock = 0;
      this.updateLodAndFrustumCulling();
      this.updateStreetLightPool();
    }
  }

  /**
   * What the film needs from the game, and all it gets. Reuses what was already
   * here: `setPaused` stops the world and takes the keys away, `VoicePlayer`
   * plays the takes, and the camera is the game's own perspective camera.
   */
  private filmHost(): FilmHost {
    return {
      lock: () => this.setPaused(true),
      unlock: () => this.setPaused(false),
      setCamera: (sample) => {
        if (!sample) return;
        this.camera.position.set(sample.pos.x, sample.pos.y, sample.pos.z);
        this.camera.lookAt(sample.look.x, sample.look.y, sample.look.z);
        if (Math.abs(this.camera.fov - sample.fov) > 0.01) {
          this.camera.fov = sample.fov;
          this.camera.updateProjectionMatrix();
        }
      },
      setLine: (line) => patchCinema({ line }),
      playVoice: (voice) => this.voices.play(voice.character, voice.line),
      stopVoice: () => this.voices.stop(),
      music: (cue) => {
        // The only instrument the game has today. A film's own music comes in
        // through this same cue when there is any.
        if (cue.kind === 'swell') soundEngine.playIntroTheme();
        else soundEngine.stopIntroTheme();
      },
      log: (event) => {
        console.log('[cinema]', event.event, JSON.stringify({ at: event.at, ...event.detail }));
        // A film asks for its title card by naming a `title` event on its own
        // beat - the lane for exactly this, and the first thing to use one. The
        // card then stays up to the end of the film.
        if (event.event === 'event' && event.detail?.name === 'title') patchCinema({ titleCard: true });
      },
    };
  }

  /**
   * Cut the current film short.
   *
   * Whether a player may do this is Kareem's decision and is still open, so
   * nothing calls this unless `FILM_CAN_BE_SKIPPED` is turned on in the film
   * registry — at which point the overlay's skip control is already drawn and
   * wired to this method.
   */
  public skipMissionFilm() {
    this.film?.skip();
  }

  /**
   * [dev] Put the running film at a given second, and hold its clock there.
   *
   * For taking a still frame of an exact moment: a software renderer reads a
   * frame back slowly enough that the film would run on for seconds behind it,
   * so the clock is held while the picture is taken and released after. The film
   * is advanced by ticking it, which is what playing it does, so the camera and
   * the lines arrive in the same order they would have.
   *
   * Wired only behind `?debug` in a dev build, like the teleport above it.
   */
  public debugFilmSeek(seconds: number): number | null {
    const film = this.film;
    if (!film) return null;
    this.filmHold = true;
    let guard = 0;
    while (film.running && film.elapsed < seconds && guard < 60 * 600) {
      film.tick(1 / 60);
      guard += 1;
    }
    return film.elapsed;
  }

  /** [dev] Let the film's clock run again. */
  public debugFilmRelease(): boolean {
    this.filmHold = false;
    return true;
  }

  /** What the film is doing right now. For the debug frame and for tests. */
  public get cinematic(): {
    filmId: string;
    elapsed: number;
    duration: number;
    progress: number;
    locked: boolean;
    line: string | null;
  } | null {
    const film = this.film;
    if (!film) return null;
    return {
      filmId: film.film.id,
      elapsed: Math.round(film.elapsed * 100) / 100,
      duration: Math.round(film.duration * 100) / 100,
      progress: film.progress,
      locked: this.paused,
      line: film.line?.text ?? null,
    };
  }

  /** Put one of the story cast in the world, wearing his own clothes. */
  /**
   * Take the gameplay bodies out of the shot while a film plays.
   *
   * The player's own body comes out by default: a film is shot around him, and
   * the cast loop has already turned his key into a stage position. A film that
   * is *about* him keeps him - `showHero` is per film, and only a film that
   * casts him asks for it - so every mission film behaves exactly as it did.
   */
  private hideGameplayActorsForFilm(options: { showHero: boolean } = { showHero: false }): void {
    this.filmHidden = [];
    const hide = (object: THREE.Object3D | undefined | null) => {
      if (!object) return;
      this.filmHidden.push({ object, visible: object.visible });
      object.visible = false;
    };
    if (!options.showHero) {
      hide(this.playerRig?.group);
      hide(this.heroCharacter?.root);
    }
    hide(this.buddyNpc?.rig.group);
  }

  /** Put the gameplay bodies back, and take the film's stand-ins away. */
  private endFilmActors(): void {
    for (const entry of this.filmHidden) entry.object.visible = entry.visible;
    this.filmHidden = [];
    for (const actor of this.filmActors) {
      this.scene.remove(actor.group);
      const index = this.storyActors.indexOf(actor.group);
      if (index >= 0) this.storyActors.splice(index, 1);
      this.campaignCastSpawned.delete(actor.spot);
    }
    this.filmActors = [];
  }

  private spawnStoryActor(key: string, x: number, z: number, yaw: number, y = 0) {
    const look = CHARACTER_LOOKS[key];
    if (!look) return;
    const rig = createCharacterMesh({
      jacket: 0x33383c,
      shirt: 0xdedbd2,
      pants: 0x1e293b,
      skin: 0xd49a6a,
      hair: 0x111827,
      sunglasses: false,
      castShadow: true,
    });
    // The height is the scene's: a story actor on a roof stands on the roof,
    // and every actor before this one is on the street at 0.
    rig.group.position.set(x, y, z);
    rig.group.rotation.y = yaw;
    this.scene.add(rig.group);
    this.attachNpcModel(rig, look.modelId, look.height, undefined, look);
    this.storyActors.push(rig.group);
  }

  /**
   * Dev only: put the player somewhere and make the world follow.
   *
   * A screen test on a headless browser cannot drive a controller, and setting
   * the position fields from outside the engine leaves the camera and the
   * collision world behind, which is how a "walk test" turns into a lie. This
   * does what a landing does: resolves the spot against the built world, drops
   * the player onto the surface under it, and lets the follow camera take over.
   * It is reachable only when the build is a dev build (App.tsx registers it
   * behind `import.meta.env.DEV`), so it cannot ship in the normal bundle.
   */
  debugTeleport(x: number, z: number, y?: number): { x: number; y: number; z: number } {
    const height = y ?? this.playerY;
    const col = this.resolveBuildingCollision(x, z, 0.65, height);
    this.playerX = col.x;
    this.playerZ = col.z;
    this.playerY = y ?? this.getSupportingSurfaceY(col.x, col.z, height + 0.4);
    this.playerVx = 0;
    this.playerVz = 0;
    this.playerVy = 0;
    if (this.drivenVehicle) {
      this.detachPlayerFromVehicle();
      this.drivenVehicle = null;
    }
    this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.emitHud();
    return { x: this.playerX, y: this.playerY, z: this.playerZ };
  }

  /**
   * Dev only: start a mission by id, for a frame test.
   *
   * A headless run cannot walk to a mission ring and press interact, and the
   * film in front of a mission would eat the frames. This skips both and is
   * reachable only behind `import.meta.env.DEV`, so it is not in the shipped
   * bundle.
   */
  public debugStartMission(id: string): boolean {
    if (!this.city) return false;
    const needed = MISSION_PREREQUISITE[id];
    if (needed && !this.completedMissionIds.includes(needed)) this.completedMissionIds.push(needed);
    this.filmBypass = id;
    this.startMission(id);
    return true;
  }

  /**
   * Dev-only: what the vehicle body under the player is doing right now.
   * Also reachable behind `import.meta.env.DEV` in App.tsx, next to the
   * teleport, so a headless run can read the wheels instead of trusting a
   * screenshot.
   */
  debugVehicleAnimation() {
    const v = this.drivenVehicle;
    if (!v) return null;
    return {
      id: v.id,
      kind: v.kind,
      speed: v.speed,
      anim: vehicleAnimationState(v.rig),
    };
  }

  /** Start a recorded scene: each line plays in order, then the mission ends. */
  private startStoryScene(lines: ScriptLine[]) {
    // A line from whatever was playing before does not get to talk over the
    // scene that is starting.
    this.voices.stop();
    this.storyScene = { lines, index: -1, timer: 0.8, awaitingTake: false };
  }

  /** How long to hold a line nobody recorded, so it can be read. */
  private readingTime(text: string): number {
    return Math.min(4.6, Math.max(1.8, 1.2 + text.length * 0.055));
  }

  private tickStoryScene(dt: number) {
    const scene = this.storyScene;
    if (!scene) return;
    // A take whose length is not known yet: the scene waits for it rather than
    // stepping over it. The promise below always settles - a load, an error or
    // the six-second fallback - so this cannot hold a scene for ever.
    if (scene.awaitingTake) return;
    scene.timer -= dt;
    if (scene.timer > 0) return;
    scene.index += 1;
    if (scene.index >= scene.lines.length) {
      this.storyScene = null;
      const fight = this.activeCampaignGameplay;
      if (fight) {
        this.beginCampaignFight(fight);
        return;
      }
      this.completeMission();
      return;
    }
    const line = scene.lines[scene.index];
    const name = this.language === 'ar' ? SPEAKER_NAME[line.speaker].ar : SPEAKER_NAME[line.speaker].en;
    const colour = SPEAKER_COLOR[line.speaker];
    const read = this.readingTime(line.text);
    this.speak(name, line.text, colour, read);
    // A dialogue line is not progress: the counter shows objectives, and the
    // mission's own logic (guards, checkpoints, the reach point) moves it.

    if (line.voice) {
      // The take owns the timing: the next line waits for this one to finish.
      // The scene is held until its length is known, so nothing steps on it.
      const voice = line.voice;
      scene.awaitingTake = true;
      void this.voices.play(voice.character, voice.line).then((seconds) => {
        if (this.storyScene !== scene) return;
        scene.awaitingTake = false;
        // A take that never arrives - a 404, a decode failure, an element that
        // neither loads nor errors - must not cut the line short. The player
        // always resolves (0 on error, and after six seconds regardless), so
        // the scene cannot hang; on 0 the line falls back to its reading time,
        // the same hold a text-only line gets, instead of 1.1 s whatever its
        // length.
        scene.timer = seconds > 0.2 ? Math.max(1.1, seconds + 0.55) : Math.max(1.1, read + 0.25);
      });
    } else {
      scene.timer = read + 0.25;
    }
  }

  /** Aseela in the hospital bed for mission 12: lying on her back, head west. */
  private spawnAseelaInWard() {
    if (this.campaignCastSpawned.has('aseela@bed')) return;
    this.campaignCastSpawned.add('aseela@bed');
    this.spawnStoryActor('aseela', -86.4, 14.85, 0);
    const rig = this.storyActors[this.storyActors.length - 1];
    if (!rig) return;
    const wrapper = new THREE.Group();
    wrapper.position.set(-86.4, 0.98, 14.85);
    wrapper.rotation.y = -Math.PI / 2;
    this.scene.remove(rig);
    rig.rotation.set(-Math.PI / 2, 0, 0);
    rig.position.set(0, 0, 0);
    wrapper.add(rig);
    this.scene.add(wrapper);
    this.hospitalPatient = wrapper;
  }

  /** Play a campaign mission as a recorded scene, the way mission 9 plays. */
  private startCampaignMission(mission: CampaignMission) {
    const cast = typeof mission.cast === 'function' ? mission.cast({ characterId: this.character.id }) : mission.cast;
    cast.forEach((actor) => {
      const spot = `${actor.key}@${actor.x},${actor.z}`;
      if (this.campaignCastSpawned.has(spot)) return;
      this.campaignCastSpawned.add(spot);
      this.spawnStoryActor(actor.key, actor.x, actor.z, actor.yaw, actor.y);
    });
    const ctx = { characterId: this.character.id };
    const lines = mission.lines(ctx);
    // The fight, resolved once: a mission whose two paths play differently
    // hands this a function and each path gets its own.
    this.activeCampaignGameplay =
      typeof mission.gameplay === 'function' ? (mission.gameplay(ctx) ?? null) : (mission.gameplay ?? null);
    this.activeCampaign = mission;
    this.campaignFightActive = false;
    this.activeMission = campaignMissionInfo(mission, lines);
    // [cinema] A film just opened this mission, so its own lines are not played
    // again. The film is the opening; the lines below stay on the mission as
    // the fallback for a film that cannot run at all (no scene wired, or the
    // film threw on the way up - `startBeforeMissionFilm` lets the mission
    // through in that case, and then this branch is not taken).
    if (this.takeFilmOpenedMission(mission.id)) {
      this.beginMissionAfterFilm();
      return;
    }
    // [dialogue-hook] A mission with a script plays it instead of the flat
    // subtitle scene; the same lines are still in `lines` as the fallback.
    if (this.startMissionDialogue(mission.id, mission, lines)) return;
    this.startStoryScene(lines);
    this.emitHud();
  }

  /**
   * Whether the film just opened this mission. Reads and clears the mark, so a
   * second start of the same mission (a replay from its ring) gets its opening
   * from whatever runs next.
   */
  private takeFilmOpenedMission(missionId: string): boolean {
    if (this.filmOpenedMission !== missionId) return false;
    this.filmOpenedMission = null;
    return true;
  }

  /**
   * The opening is already on screen: go straight to what the mission does.
   *
   * This is the same step `tickStoryScene` takes when a scene runs out of
   * lines - the fight, or the mission itself when it has no gameplay - so a
   * mission whose opening came from a film ends up in exactly the state a
   * mission whose opening came from subtitles does.
   */
  private beginMissionAfterFilm() {
    const fight = this.activeCampaignGameplay;
    if (fight) {
      this.beginCampaignFight(fight);
      return;
    }
    this.completeMission();
  }

  /** The story mission the marker will start right now, chapter by chapter. */
  private storyMissionPrompt(): { title: { en: string; ar: string }; reward: number } {
    const partnerName = this.getPartnerName();
    if (this.storyChapter === 2) {
      return {
        title: { en: `Chapter 2: Protect ${partnerName}`, ar: `القصة 2: احمي ${partnerName}` },
        reward: 1400,
      };
    }
    if (this.storyChapter >= 3) {
      return {
        title: { en: 'Chapter 3: Coastal Villa Escape', ar: 'القصة 3: الهروب لفيلا الساحل' },
        reward: 2200,
      };
    }
    return {
      title: { en: `Chapter 1: Meet ${partnerName}`, ar: `القصة 1: ميعاد مع ${partnerName}` },
      reward: 900,
    };
  }

  /**
   * After a campaign scene: put the armed guards in the world and hand the
   * player the objective the mission has been talking about. Uses the same
   * hostile and kill machinery the Sweep and Co-op missions already use.
   */
  private beginCampaignFight(fight: CampaignGameplay) {
    if (!this.activeMission) return;
    this.campaignGuards.clear();
    this.campaignReach = null;
    this.campaignClockPending = 0;
    this.campaignDeliveryVehicle = null;
    this.campaignWitnesses = null;
    // A run of checkpoints, or a list of people to talk to, is not a fight:
    // the mission's stages own the world until the counter is full.
    if (fight.checkpoints?.length || fight.witnesses?.length) {
      this.beginCampaignStages(fight);
      return;
    }
    this.campaignHold = null;
    if (fight.hold) {
      // Stand still while the clock runs: the mission ends when the clock does.
      this.campaignHold = fight.hold;
      this.campaignFightActive = false;
      this.activeMission.objective = fight.objective;
      this.activeMission.progress = 0;
      this.activeMission.total = 1;
      this.activeMission.counterLabel = fight.counterLabel ?? COUNTER.hack;
      this.activeMission.timeLeft = fight.hold.seconds;
      const banner = fight.startBanner;
      if (banner) this.sendMissionLine(banner);
      this.emitHud();
      return;
    }
    if (fight.reach) {
      // No guards: the player has to get somewhere before the clock runs out.
      this.campaignReach = fight.reach;
      this.campaignFightActive = true;
      this.activeMission.objective = fight.objective;
      this.activeMission.progress = 0;
      this.activeMission.total = 1;
      this.activeMission.counterLabel = fight.counterLabel ?? COUNTER.place;
      this.activeMission.timeLeft = fight.timeLimit ?? 0;
      const banner = fight.startBanner;
      if (banner) this.sendMissionLine(banner);
      this.emitHud();
      return;
    }
    if (!fight.hostiles) return;
    // Only these six count. Other armed men already in the world are not the
    // gate guards, and killing one must not tick the objective.
    for (let i = 0; i < fight.hostiles.count; i++) {
      const guard = this.spawnSingleNpc(200 + i, {
        isHostile: true,
        nearX: fight.hostiles.x + (Math.random() - 0.5) * fight.hostiles.spread,
        nearZ: fight.hostiles.z + (Math.random() - 0.5) * fight.hostiles.spread,
        // A roof fight spawns on the deck; a street fight leaves the height at
        // the pavement, which is what every mission before this one did.
        ...(fight.hostiles.y === undefined ? {} : { nearY: fight.hostiles.y }),
        ...(fight.hostiles.stationed ? { stationed: true } : {}),
      });
      this.campaignGuards.add(guard);
    }
    this.campaignFightActive = true;
    this.activeMission.objective = fight.objective;
    this.activeMission.progress = 0;
    this.activeMission.total = fight.hostiles.count;
    this.activeMission.counterLabel = fight.counterLabel ?? COUNTER.gang;
    this.activeMission.timeLeft = fight.timeLimit ?? 0;
    const banner = fight.startBanner;
    if (banner) this.sendMissionLine(banner);
    this.emitHud();
  }

  /**
   * A campaign mission that is more than one place: checkpoints in order and
   * then the gate, or a list of people to talk to. The engine's own markers
   * and pedestrians do the work; this only decides what counts as done.
   *
   * `reach` is the last checkpoint of a checkpoint run, so "three checkpoints
   * and then the gate" is four things on the counter and the gate cannot be
   * touched before the third one.
   */
  private beginCampaignStages(fight: CampaignGameplay) {
    if (!this.activeMission) return;
    this.campaignFightActive = true;
    this.activeMission.objective = fight.objective;
    this.activeMission.progress = 0;

    const checkpoints = fight.checkpoints ?? [];
    const witnesses = fight.witnesses ?? [];
    const points = [...checkpoints, ...(fight.reach ? [fight.reach] : [])];
    this.activeMission.total = points.length + witnesses.length;
    this.activeMission.counterLabel =
      fight.counterLabel ?? (witnesses.length && !points.length ? COUNTER.place : COUNTER.places);

    if (points.length) this.spawnMissionCheckpoints(points, 0x0ea5e9);

    // The clock starts here, or waits for the first checkpoint. Mission 3's
    // sheet counts its ninety seconds from the first checkpoint, not from the
    // last line of the scene.
    if (fight.clockFromFirstCheckpoint && fight.timeLimit) {
      this.campaignClockPending = fight.timeLimit;
      this.activeMission.timeLeft = 0;
    } else {
      this.activeMission.timeLeft = fight.timeLimit ?? 0;
    }

    if (fight.deliveryVehicle) {
      const spec = fight.deliveryVehicle;
      this.campaignDeliveryVehicle = this.createVehicle(
        `campaign-delivery-${this.activeMission.id}`,
        spec.kind,
        spec.color ?? 0xef4444,
        spec.x,
        spec.z,
        spec.yaw ?? 0,
        false,
        0,
        1,
      );
    }

    if (witnesses.length) {
      this.campaignWitnesses = witnesses.map((def, i) => {
        const ped = this.spawnSingleNpc(260 + i, {
          nearX: def.x,
          nearZ: def.z,
          yaw: 0,
          // A witness who runs has to be free to move; the others stand where
          // the mission put them.
          stationed: !def.runs,
        });
        return { def, ped, state: 'waiting' as CampaignWitnessState };
      });
    }

    const banner = fight.startBanner;
    if (banner) this.sendMissionLine(banner);
    this.emitHud();
  }

  /**
   * [dialogue-hook] Hand a mission's scene to the dialogue layer.
   *
   * Returns true when a script exists and took over, so the caller skips the
   * flat subtitle scene. The dialogue layer calls back into
   * `finishMissionDialogue` with the flags the player's choices left behind,
   * and that is what decides which fight runs next.
   */
  private startMissionDialogue(
    missionId: string,
    mission: CampaignMission | null,
    lines?: readonly ScriptLine[],
  ): boolean {
    // A hand-written scene wins and is already in the registry the overlay
    // reads. Otherwise the mission's own lines are played in the dialogue
    // runner, so a campaign mission behaves like 9-12 instead of falling
    // through to the flat subtitle path. A script built here is not in the
    // registry yet, so it is registered before it is opened: the overlay
    // receives the id and looks the script up, and an unregistered id draws
    // nothing at all.
    let script = dialogueForMission(missionId);
    if (!script && lines) {
      script = scriptFromLines(missionId, mission, lines);
      if (script) registerDialogueScript(script);
    }
    if (!script) return false;
    this.dialogueMission = mission;
    // The world holds still while the player is reading: the scene runs over a
    // paused game, the same way the pause menu does.
    this.setScenePaused(true);
    openDialogue(
      { scriptId: script.id, missionId, context: { player: this.character.id } },
      (result) => this.finishMissionDialogue(result),
    );
    this.emitHud();
    // A paused world with nothing to read is the worst of the failure modes, so
    // the pause is only kept if the overlay has drawn the scene. If it has not,
    // drop the scene and play the lines as subtitles instead of freezing.
    const openedId = script.id;
    window.setTimeout(() => {
      // Disposal is what ends a disposed engine's pause; the timer must not.
      if (this.disposed) return;
      const current = currentDialogue();
      // Another scene owns the screen now: this one is over, and it must not
      // touch a pause that scene is holding.
      if (current && current.scriptId !== openedId) {
        this.dialogueMission = null;
        return;
      }
      if (current && dialogueIsMounted(openedId)) return;
      // Nothing is drawn: the overlay never mounted, or the scene was discarded
      // before this fired. Either way the world does not stay paused.
      console.warn('[dialogue] overlay did not draw', openedId, '- falling back to subtitles');
      if (current) discardDialogue();
      this.dialogueMission = null;
      this.setScenePaused(false);
      this.startStoryScene(lines ? [...lines] : []);
      this.emitHud();
    }, 800);
    return true;
  }

  /**
   * A campaign stage is done: play the next stage's scene and start its play, or
   * end the mission when the mission has no next stage.
   *
   * A mission written as scene, fight, scene, run, scene is one mission, and the
   * document's 07 and 08 are written exactly that way. Nothing here invents a
   * new mission type: the next stage is the same `CampaignGameplay` the first one
   * was, started by the same `beginCampaignFight`.
   */
  private finishCampaignStage() {
    const next = this.activeCampaignGameplay?.then;
    if (!this.activeCampaign || !next) {
      this.completeMission();
      return;
    }
    // The stage's world goes with it: its guards, its markers, its clock.
    this.campaignFightActive = false;
    this.campaignHold = null;
    this.campaignReach = null;
    this.campaignClockPending = 0;
    this.campaignWitnesses = null;
    this.campaignDeliveryVehicle = null;
    this.campaignGuards.clear();
    this.clearMissionMarkers();
    this.missionCheckpointsDone = 0;
    this.missionCheckpointsTotal = 0;
    this.activeCampaignGameplay = next.play ?? null;
    // The clock belongs to the stage that was running. Left where it was, the
    // HUD keeps showing the finished stage's time - 15 seconds of bag clock
    // ticking nothing while the escape scene plays. The next stage sets its own
    // when it starts.
    if (this.activeMission) this.activeMission.timeLeft = 0;
    this.emitHud();
    // Mission 8: the three stars arrive the moment the bag leaves the ground,
    // which is the line the scene is written around.
    if (next.wantedStars) this.addWanted(next.wantedStars);
    if (next.scene?.length) {
      this.playCampaignStageScene(next.scene);
      return;
    }
    this.continueCampaignStage();
  }

  /** How many mid-mission scenes this run has opened, for their script ids. */
  private campaignStageSceneCount = 0;

  /**
   * A scene in the middle of a mission. It plays over a paused world exactly like
   * the opening scene, and when it ends the next stage starts.
   */
  private playCampaignStageScene(lines: ScriptLine[]) {
    const mission = this.activeCampaign;
    if (!mission) {
      this.completeMission();
      return;
    }
    this.campaignStageSceneCount += 1;
    const script = scriptFromLines(`${mission.id}-stage-${this.campaignStageSceneCount}`, mission, lines);
    if (!script) {
      this.continueCampaignStage();
      return;
    }
    registerDialogueScript(script);
    this.setScenePaused(true);
    const openedId = script.id;
    let continued = false;
    openDialogue(
      { scriptId: openedId, missionId: mission.id, context: { player: this.character.id } },
      () => {
        if (continued) return;
        continued = true;
        this.setScenePaused(false);
        this.continueCampaignStage();
      },
    );
    this.emitHud();
    // Same guard as the opening scene: a paused world with nothing to read is
    // worse than subtitles, so the flat path takes over if the overlay is blind.
    window.setTimeout(() => {
      if (continued || this.disposed) return;
      const current = currentDialogue();
      if (current && current.scriptId !== openedId) {
        continued = true;
        return;
      }
      if (current && dialogueIsMounted(openedId)) return;
      console.warn('[dialogue] stage overlay did not draw', openedId, '- falling back to subtitles');
      if (current) discardDialogue();
      continued = true;
      this.setScenePaused(false);
      // The flat scene ends by starting the next stage's fight, or the mission.
      this.startStoryScene([...lines]);
      this.emitHud();
    }, 800);
  }

  /** After a stage's scene: the next stage's play, or the end of the mission. */
  private continueCampaignStage() {
    if (!this.activeMission) return;
    if (this.activeCampaignGameplay) {
      this.beginCampaignFight(this.activeCampaignGameplay);
      return;
    }
    this.completeMission();
  }

  /** [dialogue-hook] The player is done reading: run the fight the choices chose. */
  private finishMissionDialogue(result: DialogueResult) {
    this.setScenePaused(false);
    // The scene is over and the world runs again: write what it said. A paused
    // world does not tick, so the mission clock's autosave cannot reach the
    // lines that arrived while it was held still.
    this.triggerAutoSave();
    const mission = this.dialogueMission;
    this.dialogueMission = null;
    if (!this.activeMission) return;
    // Mission 9: the scene is the middle of the attempt, not the end of it.
    if (this.stealth && this.activeMission.id === 'name-in-file') {
      this.beginMission09Escape();
      return;
    }
    const gameplay = resolveMissionGameplay(mission, result.flags, { characterId: this.character.id });
    if (gameplay) {
      this.beginCampaignFight(gameplay);
      return;
    }
    this.completeMission();
  }

  /**
   * Mission 9, first half: the officers go on the floor and the attempt starts.
   * The scene does not open here - it opens when the file is in Kimo's hand,
   * which is where the writing puts it.
   */
  private beginMission09() {
    // The patient in the ward is this mission's, so she arrives with it.
    this.spawnAseelaInWard();
    this.stealthStage = 'in';
    this.stealthClock = 0;
    this.spottedWarned = false;
    this.setCameraProfile(MISSION_09.camera);
    this.activeMission = {
      id: 'name-in-file',
      isStory: false,
      title: { en: 'A Name in a File', ar: 'اسم في ملف' },
      objective: MISSION_09.objective.steal,
      progress: 0,
      total: 1,
      counterLabel: COUNTER.file,
      timeLeft: 0,
      rewardCash: 1600,
    };
    // The city spawns a police officer inside the HQ, and one of them stands in
    // this room: he ends up inside the follow camera, a head in the near plane.
    // The room is the mission's, so the mission moves him out to the hall.
    for (const ped of this.peds) {
      if (
        ped.x > OFFICE_ROOM.minX && ped.x < OFFICE_ROOM.maxX &&
        ped.z > OFFICE_ROOM.minZ && ped.z < OFFICE_ROOM.maxZ
      ) {
        ped.x = -28.5;
        ped.z = 86.5;
        ped.rig.group.position.set(ped.x, 0.02, ped.z);
      }
    }

    const run = new StealthRun();
    this.stealthGuards = [];
    MISSION_09.guards.forEach((spec, i) => {
      const guard = { x: spec.x, z: spec.z, yaw: spec.yaw, vision: guardVision(spec), detection: 0 };
      const cone = createConeMesh(guard.vision);
      this.scene.add(cone);
      const patrol = spec.patrol
        ? {
            route: { points: spec.patrol.points, speed: spec.patrol.speed, waitAt: spec.patrol.waitAt },
            index: 0,
            waitLeft: 0,
            lookYaw: spec.yaw,
          }
        : undefined;
      const sg = run.add(guard, cone, patrol);
      const ped = this.spawnSingleNpc(900 + i, {
        isPolice: true,
        nearX: spec.x,
        nearZ: spec.z,
        nearY: 0,
        yaw: spec.yaw,
        stationed: true,
      });
      this.stealthGuards.push({ guard: sg, ped });
    });
    this.stealth = run;
    // A fresh attempt finds the file on the desk again: the last attempt took
    // it, and the player who comes back has not.
    this.refreshMission09File();
  }

  /**
   * The folder on the desk, there until it is in the player's hand. Visibility
   * is the attempt's stage, not a switch: the stage is what every path out of a
   * failure already restores, so a checkpoint return cannot leave the desk empty
   * on a run that never took the file.
   */
  private setMission09FileVisible(visible: boolean) {
    if (this.officerOffice) this.officerOffice.fileProp.visible = visible;
  }

  /** Put the folder back only if this attempt has not taken it yet. */
  private refreshMission09File() {
    this.setMission09FileVisible(this.stealthStage === 'in');
  }

  /** Whether the drawer is within reach of the interact button. */
  private mission09FileInReach(): boolean {
    const d = Math.hypot(this.getPlayerPosX() - MISSION_09.file.x, this.getPlayerPosZ() - MISSION_09.file.z);
    return d <= MISSION_09.fileRadius;
  }

  /** The file is taken: the scene plays, then the way out starts. */
  private takeMission09File() {
    this.stealthStage = 'scene';
    this.setMission09FileVisible(false);
    this.showBanner(this.language === 'ar' ? MISSION_09.banners.taken.ar : MISSION_09.banners.taken.en, 'success', 2.4);
    if (this.startMissionDialogue('name-in-file', null)) return;
    // No script is a content fault, not a gameplay one: fall through to the way
    // out rather than stranding the player in a room with no next step.
    this.beginMission09Escape();
  }

  /** After the scene: two minutes and the car. The clock is Abqarino's own. */
  private beginMission09Escape() {
    this.stealthStage = 'out';
    this.stealthClock = MISSION_09.escapeSeconds;
    if (this.activeMission) {
      this.activeMission.objective = MISSION_09.objective.escape;
      this.activeMission.timeLeft = Math.ceil(this.stealthClock);
      // The file is in his hand; what is left is the door. The counter says so
      // instead of sitting at 1/1 over a mission that is not finished.
      this.activeMission.progress = 0;
      this.activeMission.total = 1;
      this.activeMission.counterLabel = COUNTER.exit;
    }
    this.clearMission09Car();
    this.spawnMission09Car();
    this.emitHud();
  }

  /**
   * The way out has wheels. Two minutes on the clock with nothing at the corner
   * read as an unfinished street, so the car is put there when the way out
   * starts and taken away with the mission.
   */
  private spawnMission09Car() {
    this.mission09Car = this.createVehicle(
      'mission09-exit-car',
      'muscle',
      0x0f766e,
      MISSION_09.exit.x,
      MISSION_09.exit.z + 5.0,
      -Math.PI / 2,
      false,
    );
  }

  /** The car leaves with the mission, unless the player already drove off in it. */
  private clearMission09Car() {
    const car = this.mission09Car;
    if (!car) return;
    if (this.drivenVehicle === car) {
      this.mission09Car = null;
      return;
    }
    this.mission09Car = null;
    const idx = this.vehicles.indexOf(car);
    if (idx !== -1) this.vehicles.splice(idx, 1);
    this.scene.remove(car.rig.group);
  }

  /** Spotted or out of time: back to the last checkpoint, scene never replayed. */
  private failMission09(banner: { en: string; ar: string }) {
    const run = this.stealth;
    if (!run) return;
    run.reset();
    MISSION_09.guards.forEach((spec, i) => {
      const sg = this.stealthGuards[i];
      if (!sg) return;
      sg.guard.guard.x = spec.x;
      sg.guard.guard.z = spec.z;
      sg.guard.guard.yaw = spec.yaw;
      sg.guard.guard.detection = 0;
      if (sg.guard.patrol) {
        sg.guard.patrol.index = 0;
        sg.guard.patrol.waitLeft = 0;
      }
    });
    const spot = this.stealthStage === 'out' ? MISSION_09.checkpointOut : MISSION_09.checkpointIn;
    this.playerX = spot.x;
    this.playerZ = spot.z;
    this.playerY = 0;
    this.playerYaw = spot.yaw;
    this.playerRig.group.position.set(spot.x, 0, spot.z);
    this.playerRig.group.rotation.set(0, spot.yaw, 0);
    if (this.stealthStage === 'out') {
      this.stealthClock = MISSION_09.escapeSeconds;
      if (this.activeMission) this.activeMission.timeLeft = Math.ceil(this.stealthClock);
    }
    // Back on the checkpoint: a run that never reached the desk finds the file
    // on it again; a run that already has the file does not.
    this.refreshMission09File();
    this.showBanner(this.language === 'ar' ? banner.ar : banner.en, 'alert', 2.6);
    this.emitHud();
  }

  /** The car: pay, clear the guards' eyes and hand the camera back. */
  private finishMission09() {
    const run = this.stealth;
    if (run) run.guards.forEach((g) => this.scene.remove(g.cone));
    this.clearMission09Car();
    this.stealth = null;
    this.stealthGuards = [];
    this.setCameraProfile(null);
    this.completeMission();
  }

  /** One frame of the attempt: the guards' eyes, the alarm, the clock. */
  private updateMission09(dt: number) {
    const run = this.stealth;
    if (!run || !this.activeMission || this.paused) return;
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    // The cones lie on the floor the player is standing on: passing 0 put them
    // under the HQ's raised floor, where nobody could see what a guard could see.
    const frame = run.update(dt, { x: px, z: pz }, this.city.buildings, this.playerY);
    for (const g of this.stealthGuards) {
      const guard = g.guard.guard;
      g.ped.x = guard.x;
      g.ped.z = guard.z;
      g.ped.yaw = guard.yaw;
      g.ped.rig.group.position.set(guard.x, 0.02, guard.z);
      g.ped.rig.group.rotation.y = guard.yaw;
    }
    // A guard who is half sure has not caught him yet. Say so before the alarm
    // rings, or the first the player hears of being seen is the failure banner
    // and he never learns which cone he walked into.
    // An edge, not a timer: warn once as the meter crosses 0.45 on the way up,
    // and re-arm only when it has fallen back below it. A cooldown longer than
    // the whole catch cycle (fill, grace, ring) would swallow the second
    // sighting, which is the one a player is most likely to walk into.
    if (frame.level > 0.45) {
      if (!this.spottedWarned && this.stealthStage !== 'scene' && frame.alarmState !== 'ringing') {
        this.spottedWarned = true;
        const spotted = MISSION_09.banners.spotted;
        this.showBanner(this.language === 'ar' ? spotted.ar : spotted.en, 'alert', 2.2);
      }
    } else {
      this.spottedWarned = false;
    }
    if (frame.alarmState === 'ringing') {
      this.failMission09(MISSION_09.banners.alarm);
      return;
    }
    // The file is taken with the interact button, like every other thing in the
    // game: standing near it is not enough, or a player could take it by
    // accident on the way past the desk.
    if (this.stealthStage === 'in') return;
    if (this.stealthStage === 'out') {
      this.stealthClock = Math.max(0, this.stealthClock - dt);
      this.activeMission.timeLeft = Math.ceil(this.stealthClock);
      if (this.stealthClock <= 0) {
        this.failMission09(MISSION_09.banners.outOfTime);
        return;
      }
      const dx = px - MISSION_09.exit.x;
      const dz = pz - MISSION_09.exit.z;
      if (Math.hypot(dx, dz) <= MISSION_09.exit.radius) this.finishMission09();
    }
  }

  private startMission(id: string, options: { replayFilm?: boolean } = {}) {
    // Whatever the game was saying when it loaded - the welcome line, a tip -
    // comes down here. On a phone that bubble sits over the movement stick, and
    // a player who starts a mission straight after loading would be steering
    // through it.
    this.subtitle = null;
    this.subtitleTimer = 0;
    if (!missionIsUnlocked(id, this.completedMissionIds)) {
      this.showBanner(
        this.language === 'ar' ? 'المهمة دي لسه مش وقته. خلّص اللي قبلها.' : 'Not yet. Finish the one before this.',
        'info',
        2.4,
      );
      this.emitHud();
      return;
    }
    // [cinema] The film in front of this mission, when one is registered. It
    // returns true when it took over: the mission then waits for the film's own
    // finished event, which calls back into this method with the film bypassed.
    if (this.startBeforeMissionFilm(id, options.replayFilm !== false)) return;

    this.clearMissionMarkers();
    const partnerName = this.getPartnerName();
    const buddyName = this.getBuddyName();

    // [new-city] Both story rings launch the same chapter flow: the Corniche
    // one carries the 'story' id, the old town's return marker its own.
    if (id === 'story' || id === 'story-oldtown') {
      if (this.storyChapter === 1) {
        // [new-city] Chapter 1's destination is the Corniche café. The old
        // café, its building and its restaurant ring stay exactly as they are;
        // what moves is the spot the chapter's arrival is measured against.
        this.spawnMissionCheckpoints([{ x: CORNICHE_CAFE.arrival.x, z: CORNICHE_CAFE.arrival.z }], 0xec4899);
        this.activeMission = {
          id: 'story-1',
          isStory: true,
          title: { en: `Chapter 1: Meet ${partnerName}`, ar: `القصة 1: ميعاد مع ${partnerName}` },
          objective: { en: `Drive to ${partnerName}'s Corniche Café`, ar: `روح عند ${partnerName} في كافيه الكورنيش` },
          progress: 0,
          total: 1,
          counterLabel: COUNTER.place,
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
        // The ambush is at the Corniche café now, because that is where the
        // chapter's text and chapter 1 both leave the player. They stand in the
        // street and on the apron in front of it, never inside its walls, and
        // the band is read from CAFE_AMBUSH so it follows the cafe if it moves.
        this.streetMissionGuards.clear();
        for (let i = 0; i < 5; i++) {
          this.streetMissionGuards.add(
            this.spawnSingleNpc(200 + i, {
              isHostile: true,
              nearX: CAFE_AMBUSH.x + (Math.random() - 0.5) * CAFE_AMBUSH.spreadX,
              nearZ: CAFE_AMBUSH.centreZ + (Math.random() - 0.5) * CAFE_AMBUSH.spreadZ,
            }),
          );
        }
        this.activeMission = {
          // Its own id, not 'sweep': that string is the Neighborhood Sweep
          // ring's, and a chapter that runs under it marks the ring done.
          id: 'story-2',
          isStory: true,
          title: { en: `Chapter 2: Protect ${partnerName}`, ar: `القصة 2: احمي ${partnerName}` },
          objective: { en: 'Defeat the 5 rival gang ambushers!', ar: 'خلّص على الـ 5 بلطجية اللي محاصرين الكافيه!' },
          progress: 0,
          total: 5,
          counterLabel: COUNTER.gang,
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

    if (id === PRELUDE_CAFE.id) {
      this.startCampaignMission(PRELUDE_CAFE);
      return;
    }

    if (id === MISSION_01.id) {
      this.startCampaignMission(MISSION_01);
      return;
    }

    if (id === MISSION_02.id) {
      this.startCampaignMission(MISSION_02);
      return;
    }

    if (id === MISSION_03.id) {
      this.startCampaignMission(MISSION_03);
      return;
    }

    if (id === MISSION_05.id) {
      this.startCampaignMission(MISSION_05);
      return;
    }

    if (id === MISSION_06.id) {
      this.startCampaignMission(MISSION_06);
      return;
    }

    if (id === MISSION_07.id) {
      this.startCampaignMission(MISSION_07);
      return;
    }

    if (id === MISSION_08.id) {
      this.startCampaignMission(MISSION_08);
      return;
    }

    if (id === MISSION_10.id) {
      this.startCampaignMission(MISSION_10);
      return;
    }

    if (id === MISSION_11.id) {
      this.startCampaignMission(MISSION_11);
      return;
    }

    if (id === MISSION_12.id) {
      this.startCampaignMission(MISSION_12);
      return;
    }

    if (id === MISSION_04.id) {
      this.startCampaignMission(MISSION_04);
      return;
    }

    if (id === 'name-in-file') {
      // Mission 9, "A Name in a File": the attempt comes first, the scene
      // second, the way out last. The scene is unchanged when it plays.
      if (!this.storyActors.length) {
        this.spawnStoryActor('tamer', -28.4, 78.2, Math.PI);
        this.spawnStoryActor('refai', -26.6, 77.4, Math.PI * 0.85);
        this.spawnStoryActor('bilal', -30.2, 77.6, -Math.PI * 0.85);
      }
      this.activeMission = {
        id: 'name-in-file',
        isStory: false,
        title: { en: 'A Name in a File', ar: 'اسم في ملف' },
        objective: {
          en: 'Stand and listen: the officer, then Refa\'i and Bilal.',
          ar: 'اقف اتفرج: المأمور، وبعده رفاعي وبلال.',
        },
        progress: 0,
        // One objective, not one per line: the counter is what the player does,
        // never how many lines the scene has.
        total: 1,
        counterLabel: COUNTER.file,
        timeLeft: 0,
        rewardCash: 1600,
      };
      // The scene opens later, when the file is in his hand. Until then this
      // is a room with two officers in it and a drawer to reach.
      this.beginMission09();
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
      this.streetMissionGuards.clear();
      for (let i = 0; i < 6; i++) {
        this.streetMissionGuards.add(
          this.spawnSingleNpc(250 + i, {
            isHostile: true,
            nearX: 28 + (Math.random() - 0.5) * 32,
            nearZ: 28 + (Math.random() - 0.5) * 32,
          }),
        );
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
        counterLabel: COUNTER.gang,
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
        objective: { en: 'Reach all 3 golden checkpoints', ar: 'عدي على الـ 3 نقاط الذهبية قبل الوقت ما يخلص' },
        progress: 0,
        total: 3,
        counterLabel: COUNTER.points,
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
      this.streetMissionGuards.clear();
      for (let i = 0; i < 5; i++) {
        this.streetMissionGuards.add(
          this.spawnSingleNpc(100 + i, {
            isHostile: true,
            nearX: -28 + (Math.random() - 0.5) * 44,
            nearZ: 28 + (Math.random() - 0.5) * 44,
          }),
        );
      }
      this.activeMission = {
        id,
        title: { en: 'Neighborhood Sweep', ar: 'تطهير الحارة' },
        objective: { en: 'Take out 5 armed gang troublemakers', ar: 'خلّص على 5 من العصابة المسلحة' },
        progress: 0,
        total: 5,
        counterLabel: COUNTER.gang,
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
        counterLabel: COUNTER.jumps,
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

  private spawnMissionCheckpoints(pts: Array<{ x: number; z: number; radius?: number }>, color: number) {
    this.missionCheckpointsTotal = pts.length;
    this.missionCheckpointsDone = 0;
    pts.forEach((p, idx) => {
      const marker = new THREE.Mesh(
        new THREE.CylinderGeometry(3.2, 3.2, 7.5, 16, 1, true),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
      );
      marker.userData.gameplayMarker = true;
      marker.position.set(p.x, 3.75, p.z);
      marker.visible = idx === 0;
      this.scene.add(marker);
      this.missionTargets.push({ x: p.x, z: p.z, marker, radius: p.radius });
    });
  }

  private clearMissionMarkers() {
    this.missionTargets.forEach((t) => this.scene.remove(t.marker));
    this.missionTargets = [];
  }

  /**
   * The mission the game wants him to do next, and how far it is.
   *
   * One answer for the three places that need it: the arrow the HUD turns, the
   * marker the map highlights, and the note the phone gets when a mission ends.
   * A finished ring is never "next" - replaying is a choice he can make, not
   * the thing the game is asking for.
   */
  private nextMissionSpot(): { spot: MissionSpot; distance: number } | null {
    if (!this.city) return null;
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    const distanceTo = (m: MissionSpot) => Math.hypot(m.x - px, m.z - pz);

    // The story first: the twelve are a chain, and "what do I do next" after a
    // mission is the next link in it - not whichever side job happens to be
    // nearer. A player following the campaign is never sent to a stunt show.
    for (const id of CAMPAIGN_MISSION_IDS) {
      if (!missionIsUnlocked(id, this.completedMissionIds)) continue;
      if (this.completedMissionIds.includes(id)) continue;
      const spot = this.city.missionSpots.find((m) => m.id === id);
      if (spot) return { spot, distance: distanceTo(spot) };
    }

    // No story link left: the nearest ring he has not played.
    let best: { spot: MissionSpot; distance: number } | null = null;
    for (const m of this.city.missionSpots) {
      if (!missionIsUnlocked(m.id, this.completedMissionIds)) continue;
      if (this.completedMissionIds.includes(m.id)) continue;
      const distance = distanceTo(m);
      if (!best || distance < best.distance) best = { spot: m, distance };
    }
    return best;
  }

  private completeMission() {
    if (!this.activeMission) return;
    this.activeCampaign = null;
    this.campaignFightActive = false;
    this.campaignHold = null;
    this.activeCampaignGameplay = null;
    this.campaignGuards.clear();
    this.campaignReach = null;
    this.campaignClockPending = 0;
    this.campaignDeliveryVehicle = null;
    this.campaignWitnesses = null;
    const wasStory = Boolean(this.activeMission.isStory);
    const wasCoop = Boolean(this.activeMission.isCoop);
    const missionId = this.activeMission.id;
    const missionTitle = this.activeMission.title;
    const reward = Math.round(this.activeMission.rewardCash * this.character.stats.cashBonus);
    // A mission pays once. Replaying one is allowed - the player may want the
    // scene again - but it does not pay the reward a second time.
    const alreadyDone = this.completedMissionIds.includes(missionId);
    if (!alreadyDone) {
      this.cash += reward;
      this.addRespect(180);
      this.stats.missionsDone += 1;
      this.completedMissionIds.push(missionId);
    }

    soundEngine.playAction('mission');
    this.showBanner(
      alreadyDone
        ? this.language === 'ar'
          ? 'عاش يا بطل! دي إعادة للمهمة · بدون مكافأة'
          : 'Replay done! No reward the second time'
        : reward > 0
          ? this.language === 'ar'
            ? `عاش يا بطل! المهمة تمت +$${reward}`
            : `Mission Passed! +$${reward}`
          : this.language === 'ar'
            ? 'عاش يا بطل! المهمة تمت'
            : 'Mission Passed!',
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
        // The campaign ends at chapter 3. It used to drop back to 1 here, so
        // finishing the last chapter rewound the whole story and started
        // paying chapter 1 again on the next play.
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

    // What to do next, on the phone: the one place a mission speaks now. It is
    // unread on purpose, so the phone's own badge is what tells him something
    // arrived - and nothing about it is drawn over the play area.
    const nextUp = this.nextMissionSpot();
    const finishedTitle = this.language === 'ar' ? missionTitle.ar : missionTitle.en;
    if (nextUp) {
      const metres = Math.round(nextUp.distance);
      deliverPlanNote({
        text: {
          ar: `خلصت «${finishedTitle}». الجاية: «${nextUp.spot.title.ar}» · على بعد ${metres} م`,
          en: `Done with “${finishedTitle}”. Next: “${nextUp.spot.title.en}”, ${metres} m away`,
        },
        where: { x: nextUp.spot.x, z: nextUp.spot.z },
      });
    } else if (this.campaignComplete) {
      deliverPlanNote({
        text: {
          ar: `خلصت «${finishedTitle}». مفيش مهمة جاية: الحملة كلها خلصت.`,
          en: `Done with “${finishedTitle}”. Nothing after it: the campaign is finished.`,
        },
      });
    }

    this.activeMission = null;
    this.clearMissionMarkers();
    // The campaign's last line has just been said, or one of its twelve is done.
    // Judge the campaign from the missions themselves, not from this call: the
    // ending belongs to the whole story, and it must never be handed out for
    // finishing a side mission that happens to be the twelfth of something.
    this.settleCampaignCompletion(missionId);
    this.triggerAutoSave();
    this.emitHud();
  }

  /**
   * The campaign, judged from the missions that are actually done.
   *
   * Called at the end of every mission. All twelve is the only thing that makes
   * a campaign complete; the last mission of the chain is the only thing that
   * hands over to the ending from inside a mission. A save that finished the
   * story some other way - an older build, a repaired chain - is caught by the
   * pending check in `update()`, which runs on a still world instead of in the
   * middle of a mission's own teardown.
   */
  private settleCampaignCompletion(finishedMissionId: string) {
    if (!campaignIsComplete(this.completedMissionIds)) return;
    this.campaignComplete = true;
    if (finishedMissionId !== CAMPAIGN_FINAL_MISSION_ID) return;
    if (this.campaignEndingShown) return;
    this.campaignEndingPending = true;
  }

  /**
   * Start the end of the campaign, if one is owed and the world is still.
   *
   * "Still" is the whole condition: no mission, no film, no dialogue, no menu.
   * That is what lets the same code path serve the natural finish - the frame
   * after the last hospital line - and a launch that opens on a save which
   * finished the story before the ending existed.
   */
  private startCampaignEndingIfPending() {
    if (!this.campaignEndingPending || this.campaignEndingActive) return;
    if (this.activeMission || this.film || this.paused || dialogueIsOpen()) return;
    this.startCampaignEnding();
  }

  /**
   * The ending: the campaign-end film once, then the card.
   *
   * The film is optional and comes from the other side. When it is there it
   * plays first, and the card is what its finished event does - watched through
   * or skipped, exactly once. When it is not, the card goes up straight away,
   * which is why the end state can ship before the film does.
   */
  private startCampaignEnding() {
    this.campaignEndingPending = false;
    this.campaignEndingActive = true;
    this.campaignEndingOnCard = false;
    this.emitHud();
    if (this.playCampaignEndingFilm()) return;
    this.showCampaignEndCard();
  }

  /** The campaign-end film, if one has been delivered. */
  private playCampaignEndingFilm(): boolean {
    const definition = campaignEndFilm(this.storyChapter, this.character.id);
    if (!definition) return false;
    try {
      const stage = this.castFilm(definition, { showHero: false });
      const started = this.beginFilm(definition, stage, { showHero: false }, () => this.showCampaignEndCard());
      if (!started) return false;
      console.log('[campaign] ending film started', JSON.stringify({ filmId: definition.id }));
      return true;
    } catch (err) {
      // A film that cannot be built is not a story without an ending: the card
      // takes the screen on its own, the way it does when no film exists.
      console.warn('[campaign] the ending film could not start; the card goes up without it', err);
      return false;
    }
  }

  /** The card: the story is over, and the player is told so once. */
  private showCampaignEndCard() {
    if (this.campaignEndingShown) {
      this.campaignEndingActive = false;
      this.campaignEndingOnCard = false;
      this.emitHud();
      return;
    }
    this.campaignEndingActive = true;
    this.campaignEndingOnCard = true;
    // The world holds still under the card, and the scene pause is the one that
    // knows to let go if nothing draws. The watchdog is told the card is a
    // drawing scene, or it would unpause the world 1.2 s in.
    this.setScenePaused(true);
    this.emitHud();
  }

  /**
   * "Back to the street": the card goes, and the ending is never owed again.
   *
   * Idempotent on purpose. A second tap, a double event or a dismissal that
   * races the button must not write the save twice or take the pause off a menu
   * that has opened on top.
   */
  public finishCampaignEnding() {
    if (!this.campaignEndingActive) return;
    this.campaignEndingActive = false;
    this.campaignEndingOnCard = false;
    this.campaignEndingPending = false;
    this.campaignEndingShown = true;
    this.campaignComplete = true;
    if (this.pauseReason === 'scene') this.setScenePaused(false);
    this.cameraSnap = true;
    this.triggerAutoSave();
    this.emitHud();
  }

  /**
   * Drop the running mission. Used by a failure and by a death: a mission that
   * outlives the player comes back with the player, on a clock that stopped
   * where they fell.
   */
  private clearMissionState() {
    this.clearMission09Car();
    this.activeMission = null;
    this.activeCampaign = null;
    this.campaignFightActive = false;
    this.campaignHold = null;
    this.activeCampaignGameplay = null;
    this.campaignGuards.clear();
    this.streetMissionGuards.clear();
    this.campaignReach = null;
    this.campaignClockPending = 0;
    this.campaignDeliveryVehicle = null;
    this.campaignWitnesses = null;
    this.clearMissionMarkers();
  }

  private failMission(reason: string) {
    this.clearMissionState();
    this.showBanner(reason, 'alert', 3.5);
    this.emitHud();
  }

  /**
   * The mission's order, as a message on Kimo's phone.
   *
   * A mission says what it wants once, and says it again when it moves to its
   * next stage; that is the same text the HUD card shows, sent by the mission
   * itself rather than by a character. Keyed on the text, so the many HUD
   * emits a mission causes while it runs do not turn into a stream of
   * identical messages.
   */
  private phoneOrderKey = '';

  private sendMissionOrderToPhone() {
    const mission = this.activeMission;
    if (!mission) {
      this.phoneOrderKey = '';
      return;
    }
    const key = `${mission.id}:${mission.objective.ar}`;
    if (key === this.phoneOrderKey) return;
    this.phoneOrderKey = key;
    deliverMissionOrder({
      missionId: mission.id,
      title: mission.title,
      text: mission.objective,
    });
  }

  /**
   * A line the mission says, sent to the phone instead of the centre of the
   * screen. Mission 8's "three men, and they know the café" is part of the
   * mission, not a notice about the world, and the play area stays clear for
   * everything that belongs to the story.
   */
  private sendMissionLine(text: { ar: string; en: string }) {
    const mission = this.activeMission;
    if (!mission) return;
    deliverMissionOrder({ missionId: mission.id, title: mission.title, text });
  }

  private showBanner(text: string, tone: NonNullable<HudSnapshot['bannerMessage']>['tone'], sec = 3) {
    this.bannerMessage = { text, tone };
    this.bannerTimer = sec;
  }

  /** Play one recorded line outside a scene; returns the take's length in seconds. */
  public playVoice(character: VoiceCharacterId, line: number): Promise<number> {
    return this.voices.play(character, line);
  }

  /** Which recorded line is playing right now, for tests and for the debug HUD. */
  public get voiceNow(): string | null {
    return this.voices.playingKey;
  }

  /**
   * What each witness of the running mission has done, by key. For the debug
   * frame and for tests; null when the mission has no witnesses.
   */
  public get witnessStates(): Record<string, CampaignWitnessState> | null {
    if (!this.campaignWitnesses) return null;
    const states: Record<string, CampaignWitnessState> = {};
    for (const w of this.campaignWitnesses) states[w.def.key] = w.state;
    return states;
  }

  private speak(speaker: string, text: string, color: string, sec = 3.5, voice?: VoiceLine) {
    this.subtitle = { speaker, text, color };
    this.subtitleTimer = sec;
    // A recorded line owns the subtitle timing: it stays up for as long as the
    // take runs, not for a guessed three and a half seconds.
    if (voice) {
      void this.voices.play(voice.character, voice.line).then((seconds) => {
        if (seconds > 0.2) this.subtitleTimer = Math.max(seconds, 1);
      });
    }
  }

  private spawnBurst(x: number, y: number, z: number, color: number, count: number, speed = 8, gravity = 14) {
    // The quality tier's particle budget, finally read: it was declared per tier
    // (1 / 0.8 / 0.6) and nothing consumed it, so every device threw the same
    // number of particles. A burst keeps at least one particle, so a low tier
    // still shows the hit.
    const particles = Math.max(1, Math.round(count * this.quality.particleScale));
    for (let i = 0; i < particles; i++) {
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
    // The death clip clamps on its last frame and holds it. Nothing cleared it
    // on respawn, so he came back lying on the ground and only stood up when a
    // jump cleared the pose: "بيرجع نايم على الأرض ... مش بيتحرك الا لما اخليه
    // ينط". Every held pose goes, so the first frame back is a standing body.
    this.heroCharacter?.clearPose();
    this.heroCharacter?.setSeated(false);
    this.heatIdle = 0;
    this.heatCooldowns = {};
    this.health = this.maxHealth;
    this.armor = 50;
    this.wantedStars = 0;
    this.crimeHeat = 0;
    this.damageFlashTimer = 0;
    this.detachPlayerFromVehicle();
    this.drivenVehicle = null;
    this.clearPoliceHelicopters();
    soundEngine.setPoliceSiren(false);

    // Dying on the street puts you back on the street. Coming round inside a
    // hospital corridor was wrong: nothing but a hospital flow should ever put
    // the player indoors, and a player who never went in should not be told
    // they are walking out. The player stands where they fell, pushed clear of
    // any building, so the camera has open air behind it and the first frame is
    // not inside a wall.
    const dx = Number.isFinite(this.deathX) ? this.deathX : this.playerX;
    const dz = Number.isFinite(this.deathZ) ? this.deathZ : this.playerZ;
    const clear = this.resolveBuildingCollision(dx, dz, 1.1, 0);
    let sx = clear.hit ? clear.x : dx;
    let sz = clear.hit ? clear.z : dz;
    if (!Number.isFinite(sx) || !Number.isFinite(sz) || (sx === 0 && sz === 0)) {
      sx = -84;
      sz = 52;
    }
    this.playerX = sx;
    this.playerY = 0;
    this.playerZ = sz;
    this.playerVx = 0;
    this.playerVy = 0;
    this.playerVz = 0;
    // Face the open side of the street so the follow camera lands in clear air.
    this.playerYaw = this.clearRespawnYaw(sx, sz);
    this.playerRig.group.position.set(this.playerX, 0, this.playerZ);
    if (this.buddyActive && this.buddyNpc) {
      this.detachBuddyFromVehicle(this.playerX + 2.2, 0, this.playerZ + 1.8, this.playerYaw);
    }
    this.emitHud();
  }

  // Pick a heading whose follow-camera anchor (behind the player) is out of
  // every building footprint, so a respawn never starts with the camera buried.
  private clearRespawnYaw(x: number, z: number) {
    const camDist = 4.6;
    for (let i = 0; i < 8; i++) {
      const yaw = (i * Math.PI) / 4;
      // Camera sits behind the player: forward is (sin yaw, cos yaw).
      const cx = x - Math.sin(yaw) * camDist;
      const cz = z - Math.cos(yaw) * camDist;
      const probe = this.resolveBuildingCollision(cx, cz, 0.6, 2.2);
      if (!probe.hit) return yaw;
    }
    return this.playerYaw;
  }

  private getPlayerPosX() {
    return this.drivenVehicle ? this.drivenVehicle.x : this.playerX;
  }

  private getPlayerPosZ() {
    return this.drivenVehicle ? this.drivenVehicle.z : this.playerZ;
  }

  /**
   * Every building, bucketed by the 24 m squares it covers.
   *
   * The old resolve walked all 682 colliders on every call, and it is called
   * for the player, the traffic and every bullet, every frame. A point query
   * now touches the handful of buckets its own square has.
   */
  private buildingGrid: Map<string, BuildingCollider[]> | null = null;
  private static readonly GRID_CELL = 24;

  private rebuildBuildingGrid() {
    if (!this.city) {
      this.buildingGrid = null;
      return;
    }
    const cell = KtaGameEngine.GRID_CELL;
    const grid = new Map<string, BuildingCollider[]>();
    for (const b of this.city.buildings) {
      const x0 = Math.floor((b.x - b.w / 2) / cell);
      const x1 = Math.floor((b.x + b.w / 2) / cell);
      const z0 = Math.floor((b.z - b.d / 2) / cell);
      const z1 = Math.floor((b.z + b.d / 2) / cell);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const key = `${cx},${cz}`;
          const bucket = grid.get(key);
          if (bucket) bucket.push(b);
          else grid.set(key, [b]);
        }
      }
    }
    this.buildingGrid = grid;
  }

  /** The buildings a circle of this radius can touch. Linear scan if unbuilt. */
  private buildingsNear(x: number, z: number, radius: number): BuildingCollider[] {
    if (!this.buildingGrid) this.rebuildBuildingGrid();
    const grid = this.buildingGrid;
    if (!grid) return this.city.buildings;
    const cell = KtaGameEngine.GRID_CELL;
    const x0 = Math.floor((x - radius) / cell);
    const x1 = Math.floor((x + radius) / cell);
    const z0 = Math.floor((z - radius) / cell);
    const z1 = Math.floor((z + radius) / cell);
    const out: BuildingCollider[] = [];
    const seen = new Set<BuildingCollider>();
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const bucket = grid.get(`${cx},${cz}`);
        if (!bucket) continue;
        for (const b of bucket) {
          if (seen.has(b)) continue;
          seen.add(b);
          out.push(b);
        }
      }
    }
    return out;
  }

  private resolveBuildingCollision(x: number, z: number, radius: number, y = 0): { x: number; z: number; hit: boolean } {
    let rx = x;
    let rz = z;
    let hit = false;
    // The widest collider is under 60 m, so a 3x3 query window around the point
    // covers everything that can reach it.
    for (const b of this.buildingsNear(rx, rz, radius + 30)) {
      const roofTop = b.roofY ?? b.h + 0.6;
      // Allow walking/driving cleanly on top of any building roof without side collision push
      if (y >= roofTop - 0.55) continue;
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
    if (rx < WORLD_MIN_X || rx > WORLD_MAX_X || rz < -WORLD_LIMIT_Z || rz > WORLD_LIMIT_Z) {
      hit = true;
    }
    rx = THREE.MathUtils.clamp(rx, WORLD_MIN_X, WORLD_MAX_X);
    rz = THREE.MathUtils.clamp(rz, -WORLD_LIMIT_Z, WORLD_LIMIT_Z);
    return { x: rx, z: rz, hit };
  }

  private resolveVehicleToVehicleCollisions() {
    for (let i = 0; i < this.vehicles.length; i++) {
      const a = this.vehicles[i];
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const b = this.vehicles[j];
        if (Math.abs(a.y - b.y) > 2.8) continue;
        const radiusA = a.kind === 'bike' ? 1.2 : a.kind === 'tank' ? 2.45 : a.kind === 'heli' ? 2.6 : 1.75;
        const radiusB = b.kind === 'bike' ? 1.2 : b.kind === 'tank' ? 2.45 : b.kind === 'heli' ? 2.6 : 1.75;
        const minDist = radiusA + radiusB;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minDist) {
          const nx = dist > 0.01 ? dx / dist : 1;
          const nz = dist > 0.01 ? dz / dist : 0;
          const overlap = minDist - dist;

          // Realistic mass ratio weighting (Tank > SUV/Police > Sedan > Bike)
          const massA = VEHICLE_MASS[a.kind];
          const massB = VEHICLE_MASS[b.kind];
          const totalMass = massA + massB;
          const pushA = massB / totalMass;
          const pushB = massA / totalMass;

          a.x -= nx * overlap * pushA;
          a.z -= nz * overlap * pushA;
          b.x += nx * overlap * pushB;
          b.z += nz * overlap * pushB;

          const relSpeed = Math.abs(a.speed - b.speed);
          if (relSpeed > 5.5) {
            soundEngine.playAction('crash');
            const mx = (a.x + b.x) * 0.5;
            const mz = (a.z + b.z) * 0.5;
            const heavyImpact = relSpeed > 15;
            this.spawnBurst(mx, Math.max(a.y, b.y) + 0.9, mz, 0xfbbf24, heavyImpact ? 14 : 6, heavyImpact ? 13 : 9);

            if (a === this.drivenVehicle || b === this.drivenVehicle) {
              const driven = a === this.drivenVehicle ? a : b;
              const other = a === this.drivenVehicle ? b : a;

              if (driven.kind === 'tank' && other.kind !== 'tank') {
                // Heavy Tank crushes & launches smaller cars cleanly with no self-damage
                other.vy = Math.max(other.vy, 6.2);
                other.y = Math.max(other.y, 0.25);
                other.speed = -other.speed * 0.35;
                driven.speed *= 0.88;
                this.triggerCameraShake(0.24, 0.16);
                this.damageVehicle(other, 145);
                this.addCrimeHeat(other.isPolice ? HEAT.ramPolice : HEAT.ramCivilian, 'ram');
              } else {
                a.speed *= 0.45 * (1 - pushA * 0.35);
                b.speed *= 0.45 * (1 - pushB * 0.35);
                if (heavyImpact) {
                  if (pushA > pushB) a.vy = Math.max(a.vy, 3.2);
                  else b.vy = Math.max(b.vy, 3.2);
                }

                const sizePenalty = VEHICLE_MASS[other.kind] > VEHICLE_MASS[driven.kind] ? 1.65 : 1.0;
                this.triggerCameraShake(heavyImpact ? 0.44 : 0.2, heavyImpact ? 0.32 : 0.16);
                this.damageVehicle(driven, Math.round(relSpeed * 0.55 * sizePenalty));
                this.damageVehicle(other, Math.round(relSpeed * 0.45));

                if (heavyImpact && driven.kind === 'bike') {
                  this.ejectFromBike(driven, relSpeed);
                } else if (heavyImpact) {
                  this.damagePlayer(Math.round((relSpeed - 12) * 0.85 * sizePenalty));
                  this.showBanner(
                    this.language === 'ar' ? 'تصادم عنيف!' : 'Heavy Impact!',
                    'alert',
                    1.8,
                  );
                }
                if (a.isPolice || b.isPolice) this.addCrimeHeat(HEAT.ramPolice, 'ram');
              }
            } else {
              a.speed *= 0.45 * (1 - pushA * 0.35);
              b.speed *= 0.45 * (1 - pushB * 0.35);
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

  private getBridgeHeightAt(x: number, z: number, currentY: number): number {
    let bestY = 0;
    for (const br of this.city.bridges) {
      const along = br.axis === 'x' ? x - br.centerX : z - br.centerZ;
      const across = br.axis === 'x' ? z - br.centerZ : x - br.centerX;
      const halfFlat = br.flatLen * 0.5;
      if (Math.abs(across) > br.width * 0.54 || Math.abs(along) > halfFlat + br.rampLen) continue;

      let deckY = br.deckY;
      if (Math.abs(along) > halfFlat) {
        const t = 1 - (Math.abs(along) - halfFlat) / br.rampLen;
        deckY = THREE.MathUtils.clamp(t, 0, 1) * br.deckY;
      }
      if (currentY >= deckY - 1.45 && deckY > bestY) {
        bestY = deckY;
      }
    }
    return bestY;
  }

  private getRooftopHeightAt(x: number, z: number, currentY: number, stepLimit = 1.25): number {
    let bestY = 0;
    for (const r of this.city.rooftops) {
      if (Math.abs(x - r.x) <= r.w * 0.5 && Math.abs(z - r.z) <= r.d * 0.5) {
        if (currentY >= r.y - stepLimit && r.y > bestY) {
          bestY = r.y;
        }
      }
    }
    return bestY;
  }

  private getSupportingSurfaceY(x: number, z: number, currentY: number, stepLimit = 1.25): number {
    // Ask the city what it draws here instead of keeping a second copy of the
    // heights. The old copy said 0 on the mainland and 0.16 on the island, so
    // every vehicle and pedestrian on a block stood 20 cm inside the pavement
    // and everything on the park lawn stood 28 cm inside the grass.
    let baseY = surfaceTopAt(x, z);
    if (this.currentInterior && currentY < 2.2) {
      baseY = Math.max(baseY, 0.34);
    }
    const rampY = this.getRampHeightAt(x, z);
    const bridgeY = this.getBridgeHeightAt(x, z, currentY);
    const roofY = this.getRooftopHeightAt(x, z, currentY, stepLimit);
    return Math.max(baseY, rampY, bridgeY, roofY);
  }

  private isInWaterChannel(x: number, z: number, y: number): boolean {
    if (y > 0.25) return false;
    // The plan's island and its pier are land and deck, not water: without
    // these two the player is rescued the moment they step off the beach.
    if (x >= PLAN_ISLAND.minX - 1 && x <= PLAN_ISLAND.maxX + 1
      && z >= PLAN_ISLAND.minZ - 1 && z <= PLAN_ISLAND.maxZ + 1) return false;
    if (x > PLAN_PIER.rootX - 1 && x < PLAN_PIER.tipX
      && Math.abs(z - PLAN_PIER.centreZ) <= PLAN_PIER.width / 2 + 0.5) return false;
    if (x > MAINLAND_SHORE_X + 1.5 && x < ISLAND_BOUNDS.minX - 1.5) return true;
    // The island's flanks, and now the open sea beyond its far edge as well:
    // the player's box reaches x 650, and without the last term the 17 m of
    // water past the island would be walkable.
    if (
      x >= ISLAND_BOUNDS.minX - 1.5 &&
      (z < ISLAND_BOUNDS.minZ - 1 || z > ISLAND_BOUNDS.maxZ + 1 || x > ISLAND_BOUNDS.maxX + 1)
    ) {
      return true;
    }
    return false;
  }

  /**
   * Where a body that went into the water is put back on dry land: the side it
   * fell in from. The mainland channel returns you to the beach or the island;
   * the district's channel returns you to its promenade; the sea past the
   * island returns you to the island's far shore.
   */
  private waterRecoverySpot(x: number, z: number, inset: number): { x: number; z: number } {
    const span = (lo: number, hi: number) => THREE.MathUtils.clamp(z, lo, hi);
    // The mainland shore is a straight line along z, so a player who goes in at
    // z -350 comes back out at z -350. The old +-120 here was the width of the
    // district's beach; on the plan's shore it surfaced them 230 m down the sand
    // from where they fell in, with nothing visibly wrong.
    if (x < 215) {
      return { x: MAINLAND_SHORE_X - 2 - inset, z: span(-WORLD_LIMIT_Z + 2, WORLD_LIMIT_Z - 2) };
    }
    if (x > ISLAND_BOUNDS.maxX) {
      return { x: ISLAND_BOUNDS.maxX - inset, z: span(ISLAND_BOUNDS.minZ + 8, ISLAND_BOUNDS.maxZ - 8) };
    }
    return { x: ISLAND_BOUNDS.minX + inset, z: span(-120, 120) };
  }

  private startLoop() {
    // With the probe on, the renderer's counters are reset once per frame
    // instead of once per render call, so the numbers cover the whole frame -
    // every post-processing pass, not just the last one.
    if (perfOn) this.renderer.info.autoReset = false;
    const tick = () => {
      if (this.disposed) return;
      perfFrameStart();
      if (perfOn) this.renderer.info.reset();
      const rawDt = this.clock.getDelta();
      const dt = Math.min(0.05, rawDt);
      // [cinema] A film runs on its own clock, which is why it is ticked outside
      // the pause: the world is frozen for it, not with it. It follows the wall
      // clock rather than the 1/20 s physics step, so a slow device plays the
      // film slowly instead of stretching it to twice its length. The half-second
      // cap is the floor: a stalled tab must not eat the film in one frame.
      if (this.film && !this.filmHold) this.tickFilm(Math.min(1, rawDt));
      if (!this.paused) {
        if (perfOn) perfBegin('update');
        this.update(dt);
        if (perfOn) perfEnd('update');
      }
      updateWeaponAnimations(dt);
      if (perfOn) perfBegin('render');
      // The frame rate is measured from the wall clock, not from `dt`: that is
      // the physics step, clamped to 50 ms so a stalled tab does not teleport
      // the world. Feeding the clamp to the fps counter meant a device running
      // at 0.9 fps was told it was running at 20, and AdaptiveQuality believed
      // it - so the one device that needed the load cut never asked for it.
      this.renderFrame(rawDt);
      if (perfOn) perfEnd('render');
      this.releaseFilmFreeze();
      if (this.isSoftwareGl) this.afterDraw(tick);
      else this.frameId = requestAnimationFrame(tick);
    };
    this.frameId = requestAnimationFrame(tick);
  }

  /** One frame: sky + reflections + the HDR post chain (or a plain render). */
  private renderFrame(frameDt: number) {
    const elapsed = this.clock.elapsedTime;

    this.fpsTimer += frameDt;
    this.fpsFrames++;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = this.fpsFrames / this.fpsTimer;
      this.adaptive?.update(this.fpsTimer, this.currentFps);
      this.fpsTimer = 0;
      this.fpsFrames = 0;
    }

    if (perfOn) perfBegin('sky');
    this.sky.update(elapsed, this.camera.position);
    this.updateSunScreen();
    if (perfOn) perfEnd('sky');

    const wu = this.city.waterUniforms;
    wu.uTime.value = elapsed;
    (wu.uSunDir.value as THREE.Vector3).copy(this.sunDir);
    wu.uHasReflect.value = 0;

    if (this.reflection && this.quality.planarReflection) {
      const nearWater = this.camera.position.x > -30;
      this.reflection.enabled = nearWater;
      if (nearWater) {
        if (perfOn) perfBegin('reflection');
        const matrix = this.reflection.update(this.scene, this.camera, this.city.waterMesh.position.y, [
          this.city.waterMesh,
        ]);
        if (matrix) {
          (wu.uTextureMatrix.value as THREE.Matrix4).copy(matrix);
          wu.uReflect.value = this.reflection.texture;
          wu.uHasReflect.value = 1;
        }
        if (perfOn) perfEnd('reflection');
      }
    }

    if (this.postFx && this.quality.postFx) {
      const speed = this.drivenVehicle ? Math.min(1, Math.abs(this.drivenVehicle.speed) / 40) : 0;
      if (perfOn) perfBegin('draw');
      this.postFx.render(this.scene, this.camera, {
        sunScreen: this.sunScreen,
        sunVisible: this.sunVisible,
        speed,
        time: elapsed,
      });
      if (perfOn) perfEnd('draw');
    } else {
      if (perfOn) perfBegin('draw');
      this.renderer.render(this.scene, this.camera);
      if (perfOn) perfEnd('draw');
    }
    const info = this.renderer.info.render;
    if (perfOn) perfCount('drawCalls', info.calls);
    if (perfOn) perfCount('triangles', info.triangles);
    if (perfOn) perfCount('geometries', this.renderer.info.memory.geometries);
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
        // The fence is the guard: it says the rasteriser has finished this
        // frame, so the next one can start. A fixed 80 ms sleep on top of it
        // was not a guard, it was a ceiling - 12.5 fps however fast the
        // rasteriser actually was.
        this.frameId = window.setTimeout(cb, 0);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number) {
    // The end of the campaign waits for a still world, then takes it: the frame
    // after the last hospital line, or the first frame after a load that owes
    // the ending.
    this.startCampaignEndingIfPending();
    if (perfOn) perfBegin('deferredBuild');
    this.flushDeferredIfNear();
    if (perfOn) perfEnd('deferredBuild');
    this.updateMission09(dt);
    this.autoSaveOnMissionChange();
    // A mission that runs also writes as it goes, so a reload costs the last
    // few seconds of the walk rather than the whole walk back to the start.
    if (this.activeMission) {
      this.missionAutoSaveClock += dt;
      if (this.missionAutoSaveClock >= MISSION_AUTOSAVE_SECONDS) {
        this.missionAutoSaveClock = 0;
        this.triggerAutoSave();
      }
    } else {
      this.missionAutoSaveClock = 0;
    }
    if (this.actionCooldown > 0) this.actionCooldown -= dt;
    if (this.interactHoldTimer > 0) this.interactHoldTimer = Math.max(0, this.interactHoldTimer - dt);
    if (this.buddyCalloutCooldown > 0) this.buddyCalloutCooldown -= dt;
    if (this.speedBumpCooldown > 0) this.speedBumpCooldown -= dt;
    if (this.damageFlashTimer > 0) this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    if (this.cameraShakeTimer > 0) {
      this.cameraShakeTimer -= dt;
      if (this.cameraShakeTimer <= 0) this.cameraShakeAmp = 0;
    }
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

    this.tickStoryScene(dt);

    for (const atm of this.city.atms) {
      if (atm.cooldown > 0) atm.cooldown = Math.max(0, atm.cooldown - dt);
    }

    if (this.keys.has('KeyQ')) {
      if (this.drivenVehicle) {
        this.driveCamRelYaw += 2.0 * dt;
        this.driveCamRecenterDelay = 1.6;
      } else {
        this.cameraOrbitYaw += 1.9 * dt;
        this.onFootCamOverride = 1.6;
      }
    }

    const canContinuousFire = this.drivenVehicle
      ? this.drivenVehicle.kind === 'heli'
      : this.activeWeapon === 'smg' || this.activeWeapon === 'rifle';
    if ((this.touchFiring || (this.mouseFiring && !this.pointerMoved)) && !this.isWasted && canContinuousFire) {
      this.triggerAction();
    }

    this.updateAimTarget();

    if (this.activeCheats.has('chaosmode')) {
      this.chaosTimer -= dt;
      if (this.chaosTimer <= 0) {
        this.chaosTimer = 4.5;
        for (const ped of this.peds) {
          if (!ped.dead && !ped.isHostile && !ped.isPolice && !ped.isPartner && !ped.isBuddy) {
            ped.fleeTimer = 6;
          }
        }
      }
    }

    // Smoothly interpolate character scale for Giant / Mini superpowers
    const targetScale = this.activeCheats.has('giantheight') ? 2.2 : this.activeCheats.has('minisize') ? 0.55 : 1.0;
    this.currentPlayerScale = THREE.MathUtils.damp(this.currentPlayerScale, targetScale, 8, dt);
    if (!this.drivenVehicle) {
      this.playerRig.group.scale.setScalar(this.currentPlayerScale);
    } else {
      this.playerRig.group.scale.setScalar(1.0);
    }

    // Auto-Heal + Armor Regen superpower
    if (this.activeCheats.has('regenmagnet') && !this.isWasted) {
      this.regenTimer += dt;
      if (this.regenTimer >= 0.25) {
        this.regenTimer = 0;
        this.health = Math.min(this.maxHealth, this.health + 2.5);
        this.armor = Math.min(100, this.armor + 1.0);
      }
    }

    if (!this.isWasted) {
      if (this.drivenVehicle) this.updateDrivenVehicle(dt);
      else this.updatePlayerOnFoot(dt);
    }

    this.updateInteriorState(dt);
    this.updateTowerLift(dt);
    if (perfOn) perfBegin('traffic');
    this.updateTrafficAndPolice(dt);
    if (perfOn) perfEnd('traffic');
    if (perfOn) perfBegin('helis');
    this.updatePoliceHelicopters(dt);
    if (perfOn) perfEnd('helis');
    if (perfOn) perfBegin('collisions');
    this.resolveVehicleToVehicleCollisions();
    if (perfOn) perfEnd('collisions');
    this.updateBreakableProps(dt);
    if (perfOn) perfBegin('peds');
    this.updatePedestrians(dt);
    if (perfOn) perfEnd('peds');
    this.updateNpcModels(dt);
    this.updateBuddyNpc(dt);
    this.updateProjectiles(dt);
    if (perfOn) perfBegin('particles');
    this.updateParticles(dt);
    this.updateShockwaves(dt);
    if (perfOn) perfEnd('particles');
    this.updatePickupsAndMissions(dt);
    this.updateWantedSystem(dt);
    if (perfOn) perfBegin('camera');
    this.updateCamera(dt);
    if (perfOn) perfEnd('camera');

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
      if (perfOn) perfBegin('lodCulling');
      this.updateLodAndFrustumCulling();
      if (perfOn) perfEnd('lodCulling');
      // The six pooled street lights follow the player on the same clock as the
      // LODs: 0.12 s is far below the distance at which a lamp moving is visible.
      this.updateStreetLightPool();
      // The interior lamps are pooled the same way, and this is the only place
      // that moves them. It used to run once, when the new city finished
      // building, so every room kept the light it had from wherever the player
      // stood at that moment: the pool sat at intensity 0 in every interior he
      // walked into, and a room full of furniture read as a pale showroom.
      this.updateInteriorLightPool();
    }

    this.autoSaveTimer += dt;
    if (this.autoSaveTimer >= 20) {
      this.autoSaveTimer = 0;
      this.triggerAutoSave();
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.2) {
      this.hudEmitTimer = 0;
      if (perfOn) perfBegin('hudEmit');
      this.emitHud();
      if (perfOn) perfEnd('hudEmit');
    }
  }

  private updateAimTarget() {
    const inArmedVehicle =
      this.drivenVehicle && (this.drivenVehicle.kind === 'tank' || this.drivenVehicle.kind === 'heli');
    if (this.isWasted || (this.drivenVehicle && !inArmedVehicle)) {
      this.aimTarget = null;
      return;
    }

    const aiming = this.isAimActive() || Boolean(inArmedVehicle);
    const maxRange = inArmedVehicle ? 95 : aiming ? 65 : 42;
    const minDot = inArmedVehicle ? 0.78 : aiming ? 0.82 : 0.88;

    const ox = this.drivenVehicle ? this.drivenVehicle.x : this.playerX;
    const oy = this.drivenVehicle
      ? this.drivenVehicle.y + (this.drivenVehicle.kind === 'tank' ? 2.1 : 1.0)
      : this.playerY + 1.4;
    const oz = this.drivenVehicle ? this.drivenVehicle.z : this.playerZ;

    const camFwdYaw = this.drivenVehicle ? this.smoothedDriveCamYaw + Math.PI : this.cameraOrbitYaw + Math.PI;
    const aimPitch = -Math.sin(this.cameraPitch) * (inArmedVehicle ? 0.65 : 0.55);
    const rawFx = Math.sin(camFwdYaw);
    const rawFy = aimPitch;
    const rawFz = Math.cos(camFwdYaw);
    const fLen = Math.hypot(rawFx, rawFy, rawFz) || 1;
    const fx = rawFx / fLen;
    const fy = rawFy / fLen;
    const fz = rawFz / fLen;

    let bestScore = -9999;
    let best: typeof this.aimTarget = null;

    // 1. Lock onto Airborne Police Helicopters (from foot, tank, or gunship heli!)
    for (const h of this.policeHelis) {
      if (h.crashed) continue;
      const dx = h.x - ox;
      const dy = h.y + 1.1 - oy;
      const dz = h.z - oz;
      const dist3 = Math.hypot(dx, dy, dz);
      if (dist3 < 2 || dist3 > 125) continue;
      const dot = (dx * fx + dy * fy + dz * fz) / dist3;
      if (dot < 0.76) continue;
      const pct = Math.max(0, Math.round((h.hp / h.maxHp) * 100));
      const score = 210 + dot * 110 - dist3 * 0.75;
      if (score > bestScore) {
        bestScore = score;
        best = {
          x: h.x,
          y: h.y + 1.1,
          z: h.z,
          label: this.language === 'ar' ? `هليكوبتر الشرطة (${pct}%)` : `Police Chopper (${pct}%)`,
          isEnemy: true,
        };
      }
    }

    // 2. Lock onto Pedestrians / Hostiles / Police Officers when on foot or in Tank/Heli
    for (const ped of this.peds) {
      if (ped.dead || ped.isPartner || ped.isBuddy || ped.isPrisoner) continue;
      const dx = ped.x - ox;
      const dy = ped.y + 1.28 - oy;
      const dz = ped.z - oz;
      const dist3 = Math.hypot(dx, dy, dz);
      if (dist3 < 0.8 || dist3 > maxRange) continue;
      const dot = (dx * fx + dy * fy + dz * fz) / dist3;
      if (dot < minDot) continue;

      const isPriority = ped.isHostile || ped.isPolice;
      const score = (isPriority ? 140 : 40) + dot * 85 - dist3 * 1.1;
      if (score > bestScore) {
        bestScore = score;
        best = {
          x: ped.x,
          y: ped.y + 1.28,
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

    // 3. Lock onto Vehicles / Enemy Tanks / Police Cruisers
    for (const v of this.vehicles) {
      if (v === this.drivenVehicle || v.exploded) continue;
      const dx = v.x - ox;
      const dy = v.y + 1.0 - oy;
      const dz = v.z - oz;
      const dist3 = Math.hypot(dx, dy, dz);
      if (dist3 < 2.2 || dist3 > maxRange) continue;
      const dot = (dx * fx + dy * fy + dz * fz) / dist3;
      if (dot < (inArmedVehicle ? 0.82 : 0.91)) continue;
      const priority = v.isTank ? 180 : v.isPolice ? 120 : 10;
      const score = priority + dot * 80 - dist3 * 1.1;
      if (score > bestScore) {
        bestScore = score;
        best = { x: v.x, y: v.y + 1.0, z: v.z, label: v.name, isEnemy: Boolean(v.isPolice || v.isTank) };
      }
    }

    // A target behind a wall is not a target. Without this the reticle names a
    // tank parked on the far side of the building the player is standing in,
    // and inside a room that label is the only thing on screen.
    if (best) {
      const steps = 12;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        if (this.pointInsideBuilding(ox + (best.x - ox) * t, oy + (best.y - oy) * t, oz + (best.z - oz) * t)) {
          best = null;
          break;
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

    // Mission 9 is a stealth attempt: the welcome toast and the vehicle prompt
    // have no business on screen while he is sneaking past an officer. The shop
    // itself stays shut for the same reason.
    const quietInterior = Boolean(this.stealth);
    if (found && found.id !== this.announcedInteriorId) {
      this.announcedInteriorId = found.id;
      if (quietInterior || found.noWelcome) {
        this.currentInterior = found;
      } else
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

    // Keep the interior lamps on the player. This runs from the interior tick
    // rather than the LOD tick because the LOD pass is not guaranteed to run
    // while a room is on screen, and a room whose lamps never get a pool slot
    // is lit by the sky alone - which is what made a dressed room still read as
    // a pale box.
    this.updateInteriorLightPool();

    // Indoors the room's own fittings do the lighting; outside the sky does.
    const indoorTarget = this.currentInterior ? 1 : 0;
    if (Math.abs(this.indoorMix - indoorTarget) > 0.002) {
      this.indoorMix = THREE.MathUtils.damp(this.indoorMix, indoorTarget, 5, dt);
      this.applyIndoorLightMix(this.indoorMix);
    }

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
        _cullSphere.center.set(p.x, p.y + 1, p.z);
        _cullSphere.radius = 2.5;
        p.rig.group.visible = _frustum.intersectsSphere(_cullSphere);
      }
    }
  }

  private updatePlayerOnFoot(dt: number) {
    let moveX = this.touchInput.x;
    let moveZ = this.touchInput.y;
    // A thumb resting on the stick is not a command. The touch stick has no
    // deadzone of its own, and any input above 0.05 is normalised to full speed
    // further down, so a few pixels of drift both walked him and failed the
    // standing test the aim pose makes, which cleared the aim pose every frame
    // while the HUD still reported he was aiming. Below the threshold the stick
    // reads as centred; the keys are added after this, so keyboard input is
    // untouched.
    if (Math.hypot(moveX, moveZ) < STICK_DEADZONE) {
      moveX = 0;
      moveZ = 0;
    }
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    const aiming = this.isAimActive();
    // There is no aim-while-walking clip in the rig, so the aim pose only holds
    // while standing still; moving while aimed keeps the locomotion clip.
    if (aiming && Math.hypot(moveX, moveZ) <= 0.05) this.heroCharacter?.setPose('aim');
    else this.heroCharacter?.clearPose('aim');
    const sprinting = !aiming && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.boost);
    const flashMul = this.activeCheats.has('flashrun') ? 2.05 : 1.0;
    const sizeSpeedBonus = this.activeCheats.has('giantheight') ? 1.28 : 1.0;
    const isFlying = this.activeCheats.has('skyflight') && (this.playerY > 0.35 || this.keys.has('Space'));
    // On foot he moves at what his locomotion clips can cover. At the old 6.9
    // (8.14 for Kimo) his run clip, which covers 0.97 m/s of ground, could only
    // be run 2.2x before the old ceiling cut it, so his feet slid 3.8x under him
    // and every step read as a skate. 30% slower, with the stride ceiling raised
    // to match, keeps the planted foot still on the ground.
    // 3.0 walking, 4.5 sprinting, chosen from what the rig's clips can carry.
    //
    // The run clip covers 0.971 m of ground per second of clip time - a jog
    // with a half-metre step, not a sprint. At the old 4.83 the clip had to
    // play at 4.97x to keep the feet planted: eight strides a second, which
    // reads as a scurry, and the player said so twice. These numbers are base
    // speeds: the character's own speedMultiplier scales them, so Kimo's 1.18
    // puts walking at 3.54 in the world and the sprint at 5.31, which is 5.47x
    // on the run clip - inside the 6.5 ceiling, so nothing slides, and it keeps
    // a hard sprint from reading as the same scurry at a higher cadence. The
    // cost is traversal time, accepted: the cars are the point of this game.
    const baseSpeed =
      (isFlying ? 19.5 : aiming ? 3.08 : sprinting ? 4.5 : 3.0) *
      this.character.stats.speedMultiplier *
      flashMul *
      sizeSpeedBonus;

    const len = Math.hypot(moveX, moveZ);
    let targetVx = 0;
    let targetVz = 0;

    if (len > 0.05) {
      // Re-read the camera only when the direction the player is asking for
      // changes. Holding the same keys keeps the same world direction even while
      // the camera swings round behind him.
      const dirYaw = Math.atan2(moveX, -moveZ);
      let dirDiff = dirYaw - this.lastInputDirYaw;
      while (dirDiff > Math.PI) dirDiff -= Math.PI * 2;
      while (dirDiff < -Math.PI) dirDiff += Math.PI * 2;
      if (!this.inputDirHeld || Math.abs(dirDiff) > 0.18) {
        this.inputRefYaw = this.cameraOrbitYaw;
        this.lastInputDirYaw = dirYaw;
      }
      this.inputDirHeld = true;
    } else {
      this.inputDirHeld = false;
    }

    if (len > 0.05) {
      const nx = moveX / len;
      const nz = moveZ / len;
      const sin = Math.sin(this.inputRefYaw);
      const cos = Math.cos(this.inputRefYaw);
      const wx = nx * cos + nz * sin;
      const wz = -nx * sin + nz * cos;
      targetVx = wx * baseSpeed;
      targetVz = wz * baseSpeed;

      if (!aiming && !this.mouseFiring && !this.touchFiring) {
        const targetYaw = Math.atan2(wx, wz);
        let diff = targetYaw - this.playerYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        // A body has a top turning speed. The old line turned him by up to 13
        // times the remaining angle per second, so a change of direction was a
        // swivel on the spot: 180 degrees in a fifth of a second, feet planted.
        // 9.5 rad/s is a hard pivot a person can actually make, and the roll he
        // leans into it with is what makes the turn read as his body moving.
        const wanted = diff * Math.min(1, dt * 13);
        const capped = THREE.MathUtils.clamp(wanted, -MAX_TURN_RATE * dt, MAX_TURN_RATE * dt);
        this.playerYaw += capped;
        this.playerTurnRate = dt > 0 ? capped / dt : 0;
      } else {
        this.playerTurnRate = 0;
      }
    }

    if (aiming || this.mouseFiring || this.touchFiring) {
      const targetYaw = this.aimTarget
        ? Math.atan2(this.aimTarget.x - this.playerX, this.aimTarget.z - this.playerZ)
        : this.cameraOrbitYaw + Math.PI;
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const wanted = diff * Math.min(1, dt * 16);
      const capped = THREE.MathUtils.clamp(wanted, -MAX_TURN_RATE * dt, MAX_TURN_RATE * dt);
      this.playerYaw += capped;
      this.playerTurnRate = dt > 0 ? capped / dt : 0;
    }

    // Lean into the turn, and settle back when he is not turning.
    this.heroCharacter?.setLean(-THREE.MathUtils.clamp(this.playerTurnRate / MAX_TURN_RATE, -1, 1) * 0.11);

    // Follow camera. Walking forward swings the view around behind him, so the
    // camera looks down the street he is actually heading down instead of always
    // facing the same way. Strafe and backpedal leave the view alone, aiming and
    // firing keep it locked, and a mission's own camera profile always wins.
    this.onFootCamOverride = Math.max(0, this.onFootCamOverride - dt);
    if (
      moveZ < -0.2 &&
      this.onFootCamOverride <= 0 &&
      !this.draggingCam &&
      !aiming &&
      !this.mouseFiring &&
      !this.touchFiring &&
      !this.cameraProfile
    ) {
      const targetCamYaw = this.playerYaw + Math.PI;
      let camDiff = targetCamYaw - this.cameraOrbitYaw;
      while (camDiff > Math.PI) camDiff -= Math.PI * 2;
      while (camDiff < -Math.PI) camDiff += Math.PI * 2;
      // Cap the swing so steering with A or D turns the view gently instead of
      // chasing the input round in circles.
      const camStep = Math.min(Math.abs(camDiff) * 2.2, 0.6) * dt;
      this.cameraOrbitYaw += Math.sign(camDiff) * camStep;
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
        0.52 * Math.max(0.7, this.currentPlayerScale),
        this.playerY,
      );
      if (col.hit) {
        this.playerVx *= 0.35;
        this.playerVz *= 0.35;
      }
      this.playerX = col.x;
      this.playerZ = col.z;
      this.resolvePlayerAgainstVehicles();
      this.resolvePlayerAgainstPeds();

      this.walkPhase += dt * Math.max(5.5, actualSpeed * 1.28);
      this.heroCharacter?.update(dt, actualSpeed);
      const amp = THREE.MathUtils.clamp(actualSpeed / 9.5, 0.28, 0.78);
      const swing = Math.sin(this.walkPhase) * amp;
      this.playerRig.leftLeg.rotation.x = swing;
      this.playerRig.rightLeg.rotation.x = -swing;
      this.playerRig.leftKnee.rotation.x = Math.max(0, -swing * 0.95);
      this.playerRig.rightKnee.rotation.x = Math.max(0, swing * 0.95);
      this.playerRig.leftArm.rotation.x = -swing * 0.72;
      this.playerRig.rightArm.rotation.x = aiming
        ? -1.42
        : THREE.MathUtils.lerp(this.playerRig.rightArm.rotation.x, swing * 0.38, 0.25);
    } else {
      const idleBreath = Math.sin(this.clock.elapsedTime * 2.4) * 0.03;
      this.playerRig.leftLeg.rotation.x = THREE.MathUtils.lerp(this.playerRig.leftLeg.rotation.x, 0, 0.22);
      this.playerRig.rightLeg.rotation.x = THREE.MathUtils.lerp(this.playerRig.rightLeg.rotation.x, 0, 0.22);
      this.playerRig.leftKnee.rotation.x = THREE.MathUtils.lerp(this.playerRig.leftKnee.rotation.x, 0, 0.22);
      this.playerRig.rightKnee.rotation.x = THREE.MathUtils.lerp(this.playerRig.rightKnee.rotation.x, 0, 0.22);
      this.playerRig.leftArm.rotation.x = THREE.MathUtils.lerp(this.playerRig.leftArm.rotation.x, idleBreath, 0.18);
      this.playerRig.rightArm.rotation.x = THREE.MathUtils.lerp(
        this.playerRig.rightArm.rotation.x,
        aiming ? -1.42 : -0.22 + idleBreath,
        0.2,
      );
      // A standing player still has a mixer to advance: without this the model
      // freezes on whatever frame it stopped on, so the idle never breathes and
      // the aim pose is set but never plays.
      this.heroCharacter?.update(dt, 0);
    }

    const groundY = this.getSupportingSurfaceY(this.playerX, this.playerZ, this.playerY, 1.35);

    if (this.activeCheats.has('skyflight')) {
      this.flightTrailTimer -= dt;
      if (this.keys.has('Space')) {
        this.playerVy = THREE.MathUtils.damp(this.playerVy, 17.5, 9, dt);
        if (this.flightTrailTimer <= 0) {
          this.flightTrailTimer = 0.07;
          this.spawnBurst(this.playerX, this.playerY + 0.3, this.playerZ, 0x38bdf8, 2, 3.5, 2);
        }
      } else if (this.playerY > groundY + 0.2) {
        // Gentle hover glide when releasing jump mid-air
        this.playerVy = Math.max(-3.2, this.playerVy - 7.5 * dt);
      } else {
        this.playerVy = 0;
      }
    } else {
      if (this.keys.has('Space') && this.playerY <= groundY + 0.08) {
        this.playerVy = this.activeCheats.has('superjump') ? 21.5 : 8.2;
      }
      this.playerVy -= (this.activeCheats.has('lowgravity') ? 9.5 : 24) * dt;
    }

    const prevVy = this.playerVy;
    this.playerY += this.playerVy * dt;
    if (this.playerY <= groundY) {
      if (this.activeCheats.has('titanstomp') && prevVy < -8.5) {
        this.triggerCameraShake(0.45, 0.32);
        this.spawnBurst(this.playerX, groundY + 0.2, this.playerZ, 0x38bdf8, 16, 14, 10);
        for (const ped of this.peds) {
          if (!ped.dead && !ped.isPartner && !ped.isBuddy) {
            const d = Math.hypot(ped.x - this.playerX, ped.z - this.playerZ);
            if (d < 11) this.damagePed(ped, 110, (ped.x - this.playerX) / (d + 0.1), (ped.z - this.playerZ) / (d + 0.1));
          }
        }
        for (const v of this.vehicles) {
          if (!v.exploded && Math.hypot(v.x - this.playerX, v.z - this.playerZ) < 11) {
            v.vy = Math.max(v.vy, 8.0);
            v.y = Math.max(v.y, 0.25);
            this.damageVehicle(v, 55);
          }
        }
        soundEngine.playAction('crash');
      } else if (prevVy < -7.5) {
        this.spawnBurst(this.playerX, groundY + 0.1, this.playerZ, 0xd6d3d1, 4, 2.5, 4);
      }
      this.playerY = groundY;
      this.playerVy = 0;
    }

    // A jump is a jump. It used to play `fall` on the way down - a body going
    // over onto its back - which is Kareem's "كيمو لما ببنط بيتقلب على ضهرو".
    // The tucked jump pose covers the arc; `fall` is kept for a long drop, where
    // the body really is falling and not coming back up.
    const airborne = this.playerY > groundY + 0.25;
    if (airborne && this.playerVy < -16) {
      this.heroCharacter?.clearPose('jump');
      this.heroCharacter?.setPose('fall');
    } else if (airborne) {
      this.heroCharacter?.clearPose('fall');
      this.heroCharacter?.setPose('jump');
    } else {
      this.heroCharacter?.clearPose('fall');
      this.heroCharacter?.clearPose('jump');
    }

    // Water channel safety rescue (keeps player safely on bridges or beach!)
    if (this.isInWaterChannel(this.playerX, this.playerZ, this.playerY)) {
      this.spawnBurst(this.playerX, 0.4, this.playerZ, 0x38bdf8, 10, 6);
      const spot = this.waterRecoverySpot(this.playerX, this.playerZ, 6);
      this.playerX = spot.x;
      this.playerZ = spot.z;
      this.playerY = 0.25;
      this.playerVy = 0;
      this.showBanner(this.language === 'ar' ? 'الميه عميقة! رجعت للشط' : 'Deep water! Back to shore', 'info', 1.8);
    }

    this.playerRig.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.group.rotation.y = this.playerYaw;
    soundEngine.updateEngine(false, 0);
  }

  private updateDrivenVehicle(dt: number) {
    const v = this.drivenVehicle!;
    // The on-foot loop is the one that advances the hero's mixer, so a mounted
    // driver would freeze on frame 0 of its driving clip without this.
    this.heroCharacter?.update(dt, 0);

    // Flyable Armed Gunship Helicopter Flight Physics
    if (v.kind === 'heli') {
      let throttle = -this.touchInput.y;
      let steer = -this.touchInput.x;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;

      const ascend = this.keys.has('Space');
      const descend = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.boost;
      const targetVy = ascend ? 13.5 : descend ? -11.5 : 0;
      v.vy = THREE.MathUtils.damp(v.vy, targetVy, 5.5, dt);

      const topSpeed = v.maxSpeed * (this.activeCheats.has('turbocar') ? 1.4 : 1.0);
      if (throttle > 0.05) v.speed = Math.min(topSpeed, v.speed + v.accel * dt);
      else if (throttle < -0.05) v.speed = Math.max(-topSpeed * 0.45, v.speed - v.accel * dt);
      else v.speed *= Math.pow(0.42, dt);

      v.yaw += steer * 2.1 * dt;

      const col = this.resolveBuildingCollision(
        v.x + Math.sin(v.yaw) * v.speed * dt,
        v.z + Math.cos(v.yaw) * v.speed * dt,
        2.5,
        v.y,
      );
      if (col.hit) v.speed *= 0.25;
      v.x = col.x;
      v.z = col.z;

      const surfaceY = this.getSupportingSurfaceY(v.x, v.z, v.y, 2.2);
      v.y = THREE.MathUtils.clamp(v.y + v.vy * dt, surfaceY, 96);
      if (v.y <= surfaceY + 0.05 && v.vy < 0) v.vy = 0;

      if (v.y <= 0.35 && this.isInWaterChannel(v.x, v.z, v.y)) {
        v.y = 4.5;
        v.vy = 5.0;
      }

      const targetPitch = THREE.MathUtils.clamp(v.speed * 0.0085, -0.26, 0.28);
      const targetRoll = steer * 0.28;
      v.chassisPitch = THREE.MathUtils.damp(v.chassisPitch, targetPitch, 6.5, dt);
      v.chassisRoll = THREE.MathUtils.damp(v.chassisRoll, targetRoll, 6.5, dt);

      if (v.rig.heliMainRotor) v.rig.heliMainRotor.rotation.y += dt * 26;
      if (v.rig.heliTailRotor) v.rig.heliTailRotor.rotation.x += dt * 34;

      v.rig.group.position.set(v.x, v.y, v.z);
      v.rig.group.rotation.y = v.yaw;
      v.rig.group.rotation.x = v.chassisPitch;
      v.rig.group.rotation.z = v.chassisRoll;

      this.playerX = v.x;
      this.playerY = v.y;
      this.playerZ = v.z;
      this.playerYaw = v.yaw;
      soundEngine.updateEngine(true, 0.32 + (Math.abs(v.speed) / v.maxSpeed) * 0.5, true);
      return;
    }

    let throttle = -this.touchInput.y;
    let steer = -this.touchInput.x;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;

    const nitro = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.boost;
    const handbrake = this.keys.has('Space');
    const turboMul = this.activeCheats.has('turbocar') ? 1.55 : 1.0;
    const topSpeed = v.maxSpeed * this.character.stats.speedMultiplier * (nitro ? 1.18 : 1.0) * turboMul;
    const accel = v.accel * (nitro ? 1.25 : 1.0) * (this.activeCheats.has('turbocar') ? 1.65 : 1.0);

    v.prevSpeed = v.speed;
    if (throttle > 0) v.speed = Math.min(topSpeed, v.speed + accel * dt);
    else if (throttle < 0) v.speed = Math.max(-topSpeed * 0.42, v.speed - accel * 1.15 * dt);
    else v.speed *= Math.pow(0.35, dt);

    if (handbrake) v.speed *= Math.pow(0.22, dt);

    const steerRate =
      (v.kind === 'tank' ? 1.45 : handbrake ? 2.6 : 1.95) *
      this.character.stats.handlingMultiplier *
      THREE.MathUtils.clamp(Math.abs(v.speed) / 8, v.kind === 'tank' ? 0.55 : 0.3, 1.0);
    if (Math.abs(v.speed) > 0.25 || (v.kind === 'tank' && Math.abs(steer) > 0.1)) {
      v.yaw += steer * steerRate * (v.speed >= -0.2 ? 1 : -1) * dt;
    }

    // Sub-stepped horizontal movement prevents wall tunneling
    const stepRadius = v.kind === 'bike' ? 1.05 : v.kind === 'tank' ? 2.35 : 1.85;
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
      const impactSpeed = Math.abs(v.speed);
      const heavyCrash = impactSpeed > 18.5 && v.kind !== 'tank';
      soundEngine.playAction('crash');
      this.spawnBurst(
        v.x + Math.sin(v.yaw) * 1.6,
        v.y + 0.8,
        v.z + Math.cos(v.yaw) * 1.6,
        0xfbbf24,
        heavyCrash ? 14 : 8,
        heavyCrash ? 14 : 10,
      );
      this.triggerCameraShake(heavyCrash ? 0.45 : 0.18, heavyCrash ? 0.34 : 0.15);
      if (v.kind !== 'tank') {
        this.damageVehicle(v, impactSpeed * (heavyCrash ? 0.85 : 0.35));
      }

      if (heavyCrash && v.kind === 'bike') {
        this.ejectFromBike(v, impactSpeed);
        v.rig.group.position.set(v.x, v.y, v.z);
        return;
      }
      if (heavyCrash) {
        this.damagePlayer(Math.round((impactSpeed - 15) * 1.35));
        this.showBanner(
          this.language === 'ar' ? 'خبطة جامدة في المبنى!' : 'Heavy Wall Impact!',
          'alert',
          1.8,
        );
      }
      v.speed = -v.speed * 0.25;
    } else if (hitWall) {
      v.speed *= 0.4;
    }

    // Tank Turret 360-degree tracking & Barrel elevation/recoil
    if (v.kind === 'tank' && v.rig.tankTurret) {
      const desiredWorldYaw = this.aimTarget
        ? Math.atan2(this.aimTarget.x - v.x, this.aimTarget.z - v.z)
        : this.smoothedDriveCamYaw + Math.PI;
      let targetLocalYaw = desiredWorldYaw - v.yaw;
      while (targetLocalYaw > Math.PI) targetLocalYaw -= Math.PI * 2;
      while (targetLocalYaw < -Math.PI) targetLocalYaw += Math.PI * 2;
      let tDiff = targetLocalYaw - v.turretYaw;
      while (tDiff > Math.PI) tDiff -= Math.PI * 2;
      while (tDiff < -Math.PI) tDiff += Math.PI * 2;
      v.turretYaw += tDiff * Math.min(1, dt * 6.5);
      v.rig.tankTurret.rotation.y = v.turretYaw;

      if (v.rig.tankBarrel) {
        let desiredPitch = THREE.MathUtils.clamp(this.cameraPitch * 0.65, -0.45, 0.16);
        if (this.aimTarget) {
          const dx = this.aimTarget.x - v.x;
          const dy = this.aimTarget.y - (v.y + 2.05);
          const dz = this.aimTarget.z - v.z;
          desiredPitch = THREE.MathUtils.clamp(-Math.atan2(dy, Math.max(1, Math.hypot(dx, dz))), -0.52, 0.18);
        }
        v.barrelPitch = THREE.MathUtils.damp(v.barrelPitch, desiredPitch, 8, dt);
        v.rig.tankBarrel.rotation.x = v.barrelPitch;
        v.barrelRecoil = Math.max(0, v.barrelRecoil - dt * 2.2);
        v.rig.tankBarrel.position.z = 1.35 - v.barrelRecoil;
      }
    }

    // Dynamic Brake Lights glow bright when braking/reversing
    v.rig.taillights.emissiveIntensity = throttle < -0.1 || handbrake ? 2.8 : 0.75;

    // Realistic Speed Bump suspension hop ("مطبات الشارع")
    if (this.speedBumpCooldown <= 0 && Math.abs(v.speed) > 6 && v.y <= 0.1 && v.kind !== 'tank') {
      for (const bump of this.city.speedBumps) {
        const hitBump =
          bump.axis === 'z'
            ? Math.abs(v.x - bump.x) < 5.6 && Math.abs(v.z - bump.z) < 0.9
            : Math.abs(v.z - bump.z) < 5.6 && Math.abs(v.x - bump.x) < 0.9;
        if (hitBump) {
          this.speedBumpCooldown = 0.5;
          v.vy = Math.max(v.vy, Math.min(3.5, Math.abs(v.speed) * 0.14));
          v.chassisPitch = -0.06;
          break;
        }
      }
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

    // Heavier grounded gravity + Bridges/Overpasses/Rooftops support
    const groundY = this.getSupportingSurfaceY(v.x, v.z, v.y, 1.55);
    const onStuntRamp = this.getRampHeightAt(v.x, v.z) > 0.35;
    if (v.y <= groundY + 0.08 && onStuntRamp && Math.abs(v.speed) > 13 && v.kind !== 'tank') {
      v.vy = Math.max(v.vy, Math.abs(v.speed) * 0.38);
    }
    v.vy -= (this.activeCheats.has('lowgravity') ? 16 : 38) * dt;
    v.y += v.vy * dt;
    if (v.y <= groundY) {
      if (this.airTime > 0.65 && Math.abs(v.y - groundY) < 0.5) {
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
    } else if (v.y > groundY + 1.2) {
      this.airTime += dt;
    }

    // Water channel safety rescue if vehicle drives off into the sea
    if (this.isInWaterChannel(v.x, v.z, v.y)) {
      this.spawnBurst(v.x, 0.5, v.z, 0x38bdf8, 12, 8);
      const spot = this.waterRecoverySpot(v.x, v.z, 8);
      v.x = spot.x;
      v.z = spot.z;
      v.y = 0.3;
      v.vy = 0;
      v.speed *= 0.25;
    }

    // Realistic suspension pitch (squat/dive) & corner body roll
    const speedDelta = (v.speed - v.prevSpeed) / Math.max(0.01, dt);
    const targetPitch = v.y > 0.25 ? -v.vy * 0.022 : THREE.MathUtils.clamp(-speedDelta * 0.0022, -0.045, 0.055);
    const targetRoll =
      v.kind === 'bike'
        ? -steer * 0.34 * Math.min(1, Math.abs(v.speed) / 14)
        : v.kind === 'tank'
          ? 0
          : steer * 0.055 * Math.min(1, Math.abs(v.speed) / 16);
    v.chassisPitch = THREE.MathUtils.damp(v.chassisPitch, targetPitch, 9, dt);
    v.chassisRoll = THREE.MathUtils.damp(v.chassisRoll, targetRoll, 9, dt);

    v.rig.group.position.set(v.x, v.y, v.z);
    v.rig.group.rotation.y = v.yaw;
    v.rig.group.rotation.x = v.chassisPitch;
    v.rig.group.rotation.z = v.chassisRoll;

    if (v.kind === 'bike' && v.rig.riderMount) {
      this.playerRig.head.rotation.y = steer * 0.25;
    }

    this.rollWheels(v, dt, 0.35);
    // The visible wheels turn at speed / circumference, and the steer clip
    // follows the wheel. Brake lights come on while the car is slowing.
    updateVehicleAnimation(v.rig, dt, v.speed, steer, speedDelta < -1.5);
    v.rig.frontSteerPivots.forEach((p) => (p.rotation.y = steer * 0.42));
    if (v.rig.steeringSpin) v.rig.steeringSpin.rotation.z = steer * 0.55;

    this.playerX = v.x;
    this.playerY = v.y;
    this.playerZ = v.z;
    this.playerYaw = v.yaw;

    soundEngine.updateEngine(true, Math.abs(v.speed) / v.maxSpeed, v.kind === 'bike');
  }

  /**
   * The lane a car belongs in.
   *
   * Cars used to aim at the road centre, so two of them on the same road met
   * head-on. A car now keeps to its own side: the road nearest it is found, the
   * side is the right-hand side of the heading it is already travelling, and it
   * steers back onto that line instead of down the middle. A turn commits it to
   * the new road's lane - the axis it is on decides which road it is following,
   * so a car that has just turned does not go looking for the old one.
   */
  private trafficLane(v: VehicleEntity) {
    const LANE = 2.8;
    // Nearest old-town carriageway, in either direction, plus the Corniche.
    const nearestCentre = (value: number) =>
      ROAD_CENTERS.reduce((best, c) => (Math.abs(c - value) < Math.abs(best - value) ? c : best), ROAD_CENTERS[0]);
    const onCorniche = Math.abs(v.z - PLAN_CORNICHE.roadCentreX) < PLAN_CORNICHE.carriageway / 2 + 6;
    if (onCorniche) {
      // The Corniche runs along x; its lanes are offsets in z.
      const axis: 'x' | 'z' = 'x';
      const heading = Math.sin(v.yaw) >= 0 ? 1 : -1;
      // Facing +x, the right-hand side is +z.
      const targetZ = PLAN_CORNICHE.roadCentreX + heading * LANE;
      return { axis, target: targetZ, current: v.z, along: v.x };
    }
    const alongX = Math.abs(Math.sin(v.yaw)) >= Math.abs(Math.cos(v.yaw));
    if (alongX) {
      const centre = nearestCentre(v.z);
      // Not on an old-town carriageway: the plan's own roads are not in this
      // grid, and pulling a car towards the nearest grid line would drag it
      // a hundred metres off the road it is actually driving.
      if (Math.abs(v.z - centre) > 14) return null;
      const heading = Math.sin(v.yaw) >= 0 ? 1 : -1;
      // Facing +x, right is +z; facing -x, right is -z.
      return { axis: 'x' as const, target: centre + heading * LANE, current: v.z, along: v.x };
    }
    const centre = nearestCentre(v.x);
    if (Math.abs(v.x - centre) > 14) return null;
    const heading = Math.cos(v.yaw) >= 0 ? 1 : -1;
    // Facing +z, right is -x; facing -z, right is +x.
    return { axis: 'z' as const, target: centre - heading * LANE, current: v.x, along: v.z };
  }

  /**
   * What a road is worth, in metres per second.
   *
   * The Corniche is a 17 m carriageway with the sea on one side and takes 11.
   * The old-town grid is 12 m between kerbs with shopfronts, parked cars and
   * people stepping off the pavement, and takes 7. One flat number for both was
   * the reason traffic looked like it was on rails.
   */
  private trafficSpeedLimit(x: number, z: number) {
    // The Corniche runs along world z = roadCentreX, from the plan's fromZ to
    // toZ, which in world x is NEW_CITY_ORIGIN.x - toZ .. NEW_CITY_ORIGIN.x - fromZ.
    const cornicheFromX = NEW_CITY_ORIGIN.x - PLAN_CORNICHE.toZ;
    const cornicheToX = NEW_CITY_ORIGIN.x - PLAN_CORNICHE.fromZ;
    const onCorniche =
      Math.abs(z - PLAN_CORNICHE.roadCentreX) < PLAN_CORNICHE.carriageway / 2 + 6 &&
      x > cornicheFromX &&
      x < cornicheToX;
    if (onCorniche) return 11;
    return 7;
  }

  /**
   * Turn a car's wheels by the distance it covered.
   *
   * The rate is speed / tyre radius, not a fixed constant: a wheel that spins at
   * a rate unrelated to the ground speed reads as a car sliding on ice, and it
   * stops matching the moment the speed changes. The radius is measured once
   * from the wheel geometry, so a bike and a tank are both right.
   *
   * Every car build already returns frontSteerPivots and nothing read them; a
   * turning car now steers its front wheels into the turn instead of sliding
   * round a corner with them straight.
   */
  private rollWheels(v: VehicleEntity, dt: number, steerScale = 0.55) {
    if (!v.rig.wheels.length) return;
    if (v.wheelRadius === undefined) {
      let radius = 0.36;
      for (const wheel of v.rig.wheels) {
        const mesh = wheel.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
        if (mesh?.geometry) {
          mesh.geometry.computeBoundingBox();
          const box = mesh.geometry.boundingBox;
          if (box) {
            const measured = (box.max.y - box.min.y) / 2;
            if (measured > 0.1) {
              radius = measured;
              break;
            }
          }
        }
      }
      v.wheelRadius = radius;
    }
    const dTheta = (v.speed * dt) / v.wheelRadius;
    for (const wheel of v.rig.wheels) wheel.rotation.x += dTheta;

    if (v.rig.frontSteerPivots.length) {
      const yawNow = v.yaw;
      const yawDelta = v.prevYaw === undefined ? 0 : yawNow - v.prevYaw;
      v.prevYaw = yawNow;
      let arc = yawDelta;
      while (arc > Math.PI) arc -= Math.PI * 2;
      while (arc < -Math.PI) arc += Math.PI * 2;
      const wanted = THREE.MathUtils.clamp(dt > 0 ? (arc / dt) * 0.22 * steerScale : 0, -0.5, 0.5);
      for (const pivot of v.rig.frontSteerPivots) {
        pivot.rotation.y = THREE.MathUtils.damp(pivot.rotation.y, wanted, 12, dt);
      }
    }
  }

  private updateTrafficAndPolice(dt: number) {
    const px = this.getPlayerPosX();
    const py = this.drivenVehicle ? this.drivenVehicle.y : this.playerY;
    const pz = this.getPlayerPosZ();

    // One sight test a frame decides where the whole pursuit goes: at the player
    // while anyone can see him, at the place he was last seen once nobody can.
    // That is what makes a side street worth taking.
    const seen = this.wantedStars > 0 && this.policeHaveEyesOn(px, pz);
    this.pursuitSeen = seen;
    if (seen || !this.pursuitKnown) {
      this.pursuitX = px;
      this.pursuitZ = pz;
      this.pursuitKnown = true;
    }
    const tx = this.pursuitX;
    const tz = this.pursuitZ;

    for (const v of this.vehicles) {
      if (v.isPolice && v.rig.sirenRed && v.rig.sirenBlue && !v.exploded) {
        v.flashTimer += dt * 10;
        const flip = Math.sin(v.flashTimer) > 0;
        const activeChase = !v.isTraffic || this.wantedStars > 0;
        v.rig.sirenRed.emissiveIntensity = activeChase && flip ? 2.2 : 0.15;
        v.rig.sirenBlue.emissiveIntensity = activeChase && !flip ? 2.2 : 0.15;
      }

      // Traffic and patrol cars run their own bodies. The car the player is
      // driving is stepped with the steering in updateDrivenVehicle instead.
      if (v !== this.drivenVehicle) updateVehicleAnimation(v.rig, dt, v.speed, 0);

      if (!v.exploded && v.hp < Math.max(45, v.maxHp * 0.42)) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = 0.14;
          const color = v.hp < v.maxHp * 0.2 ? 0xf97316 : 0x334155;
          this.spawnBurst(v.x + Math.sin(v.yaw) * 1.4, v.y + 1.0, v.z + Math.cos(v.yaw) * 1.4, color, 2, 2.2, -3);
        }
      }

      if (v === this.drivenVehicle) continue;

      // Gently land unmanned helicopter if player jumped out mid-flight
      if (v.kind === 'heli') {
        const surfY = this.getSupportingSurfaceY(v.x, v.z, v.y, 2.2);
        if (v.y > surfY + 0.06) {
          v.y = Math.max(surfY, v.y - 7.5 * dt);
          if (v.rig.heliMainRotor) v.rig.heliMainRotor.rotation.y += dt * 14;
          if (v.rig.heliTailRotor) v.rig.heliTailRotor.rotation.x += dt * 20;
          v.rig.group.position.set(v.x, v.y, v.z);
        }
        continue;
      }

      // Smoothly track road, bridge, and overpass decks for all ground AI vehicles
      const supportY = this.getSupportingSurfaceY(v.x, v.z, v.y, 1.65);
      if (v.y > supportY + 0.05 || v.vy !== 0) {
        v.vy -= 38 * dt;
        v.y += v.vy * dt;
        if (v.y <= supportY) {
          v.y = supportY;
          v.vy = 0;
        }
      } else {
        v.y = THREE.MathUtils.lerp(v.y, supportY, Math.min(1, dt * 16));
      }
      v.rig.group.position.y = v.y;

      if (v.exploded) continue;

      // 5-Star Heavy Army Battle Tank AI
      if (v.isPolice && v.isTank && this.wantedStars > 0) {
        const dx = tx - v.x;
        const dz = tz - v.z;
        const dist = Math.hypot(dx, dz);
        const targetYaw = Math.atan2(dx, dz);

        if (dist > 140) {
          const flankAngle = Math.random() * Math.PI * 2;
          const sx = THREE.MathUtils.clamp(px + Math.cos(flankAngle) * 64, CITY_BOUNDS.minX + 14, CITY_BOUNDS.maxX - 14);
          const sz = THREE.MathUtils.clamp(pz + Math.sin(flankAngle) * 64, CITY_BOUNDS.minZ + 14, CITY_BOUNDS.maxZ - 14);
          const col = this.resolveBuildingCollision(sx, sz, 2.5, 0);
          v.x = col.x;
          v.z = col.z;
          v.y = this.getSupportingSurfaceY(v.x, v.z, 0, 1.6);
        }

        let diff = targetYaw - v.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        v.yaw += THREE.MathUtils.clamp(diff, -1.2 * dt, 1.2 * dt);

        if (v.rig.tankTurret) {
          let tDiff = targetYaw - v.yaw - v.turretYaw;
          while (tDiff > Math.PI) tDiff -= Math.PI * 2;
          while (tDiff < -Math.PI) tDiff += Math.PI * 2;
          v.turretYaw += tDiff * Math.min(1, dt * 3.8);
          v.rig.tankTurret.rotation.y = v.turretYaw;
        }
        if (v.rig.tankBarrel && v.barrelRecoil > 0) {
          v.barrelRecoil = Math.max(0, v.barrelRecoil - dt * 2.0);
          v.rig.tankBarrel.position.z = 1.35 - v.barrelRecoil;
        }

        if (dist > 24) {
          v.speed = 11.5;
          const col = this.resolveBuildingCollision(
            v.x + Math.sin(v.yaw) * v.speed * dt,
            v.z + Math.cos(v.yaw) * v.speed * dt,
            2.35,
            v.y,
          );
          if (col.hit) v.yaw += 1.25 * dt;
          v.x = col.x;
          v.z = col.z;
        } else {
          v.speed *= 0.85;
        }

        v.shootCooldown -= dt;
        if (v.shootCooldown <= 0 && dist < 56 && seen && !this.isWasted) {
          v.shootCooldown = 2.9;
          v.barrelRecoil = 0.4;
          const fireYaw = v.yaw + v.turretYaw;
          const sx = v.x + Math.sin(fireYaw) * 4.1;
          const sy = v.y + 2.0;
          const sz = v.z + Math.cos(fireYaw) * 4.1;
          const horiz = Math.max(1, Math.hypot(px - sx, pz - sz));
          const shellSpd = 44;
          const vy = ((py + 1.0 - sy) / horiz) * shellSpd;
          this.spawnBurst(sx, sy, sz, 0xf97316, 6, 8);
          this.spawnPooledProjectile(
            sx,
            sy,
            sz,
            Math.sin(fireYaw) * shellSpd,
            vy,
            Math.cos(fireYaw) * shellSpd,
            fireYaw,
            1.7,
            28,
            0xef4444,
            true,
            true,
            false,
          );
        }

        v.rig.group.position.set(v.x, v.y, v.z);
        v.rig.group.rotation.y = v.yaw;
        this.rollWheels(v, dt);
        continue;
      }

      if (v.isPolice && !v.isTraffic && this.wantedStars > 0) {
        const dx = tx - v.x;
        const dz = tz - v.z;
        const dist = Math.hypot(dx, dz);

        // Spread patrol cars around the player ("في كل حتة") instead of queueing
        // 20 cars behind - but only while he is in sight. A cruiser that has lost
        // him does not get dropped in front of him again; it drives to the last
        // place he was seen like everybody else.
        if (seen && dist > 135) {
          const flankAngle = Math.random() * Math.PI * 2;
          const sx = THREE.MathUtils.clamp(px + Math.cos(flankAngle) * 58, CITY_BOUNDS.minX + 12, CITY_BOUNDS.maxX - 12);
          const sz = THREE.MathUtils.clamp(pz + Math.sin(flankAngle) * 58, CITY_BOUNDS.minZ + 12, CITY_BOUNDS.maxZ - 12);
          const col = this.resolveBuildingCollision(sx, sz, 2.0, 0);
          v.x = col.x;
          v.z = col.z;
          v.y = this.getSupportingSurfaceY(v.x, v.z, 0, 1.5);
          v.yaw = Math.atan2(px - v.x, pz - v.z);
        }

        const targetYaw = Math.atan2(tx - v.x, tz - v.z);
        let diff = targetYaw - v.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        v.yaw += THREE.MathUtils.clamp(diff, -2.2 * dt, 2.2 * dt);

        if (dist > 17) {
          // A hunt is slower than a chase: he has to be able to outrun a search
          // in a car, or breaking line of sight would only buy him a second.
          v.speed = seen ? 20 + this.wantedStars * 1.4 : 15;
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
          this.rollWheels(v, dt);
        } else {
          v.speed *= 0.85;
          if (v.deployedCops < 2) {
            // The cap belongs to the officers hunting him on foot, not to every
            // police ped in the city. It counted the ten officers standing at the
            // precinct as well, and the city already holds fifteen police peds
            // before a pursuit begins, so the gate was shut at every wanted level:
            // cruisers pulled up seventeen metres away and nobody ever got out.
            const huntingCops = this.peds.filter((p) => p.isPolice && !p.dead && !p.stationed).length;
            if (huntingCops < 14) {
              v.deployedCops += 1;
              const side = v.deployedCops === 1 ? 2.4 : -2.4;
              this.spawnSingleNpc(300 + v.deployedCops, {
                isPolice: true,
                nearX: v.x + Math.cos(v.yaw) * side,
                nearZ: v.z - Math.sin(v.yaw) * side,
                nearY: v.y,
              });
            }
          }
        }
        continue;
      }

      if (v.isTraffic) {
        // Traffic that moves like traffic.
        //
        // It used to run at a flat 11 m/s everywhere and snap a quarter turn on
        // the spot whenever a building got in the way, which reads as slot cars
        // rather than a street. Now the speed comes from the road, a turn is
        // driven round at a steering rate instead of teleported, and a walker in
        // the road is braked for.
        const limit = this.trafficSpeedLimit(v.x, v.z);
        if (v.turnTarget !== undefined) {
          let diff = v.turnTarget - v.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const step = Math.min(Math.abs(diff), 2.4 * dt);
          v.yaw += Math.sign(diff) * step;
          if (Math.abs(diff) <= 0.05) v.turnTarget = undefined;
        }

        // Keep to the right-hand lane of the road it is on. A car mid-turn does
        // not chase a lane; it picks the new road up when the turn is done.
        if (v.turnTarget === undefined) {
          const lane = this.trafficLane(v);
          if (lane) v.laneAxis = lane.axis;
          if (!lane) {
            // Off the grid: keep the heading it has and do not chase a lane.
          } else {
          const error = lane.target - lane.current;
          const headingYaw = lane.axis === 'x' ? (Math.sin(v.yaw) >= 0 ? Math.PI / 2 : -Math.PI / 2) : (Math.cos(v.yaw) >= 0 ? 0 : Math.PI);
          const correction = THREE.MathUtils.clamp(error * 0.16, -0.45, 0.45);
          const wanted = headingYaw + correction;
          let diff = wanted - v.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          v.yaw += THREE.MathUtils.clamp(diff, -1.6 * dt, 1.6 * dt);
          }
        }

        let target = limit;
        if (v.turnTarget !== undefined) target = Math.min(target, 4.5);

        // The car in front, in the same lane and the same direction: keep a gap.
        // The look-ahead grows with speed, so a car doing 9 m/s starts easing off
        // before the 14 m it needs to pull up, and the last metres taper instead
        // of asking for a flat 4.5 and then a hard 0.
        const lookAhead = Math.max(14, v.speed * 2.2 + 6);
        for (const other of this.vehicles) {
          if (other === v || !other.isTraffic || other.exploded) continue;
          const dxo = other.x - v.x;
          const dzo = other.z - v.z;
          const gap = Math.hypot(dxo, dzo);
          if (gap > lookAhead || gap < 0.01) continue;
          const ahead = (dxo * Math.sin(v.yaw) + dzo * Math.cos(v.yaw)) / gap;
          if (ahead < 0.75) continue;
          target = Math.min(target, gap < 7 ? 0 : Math.min(4.5, (gap - 7) * 0.8 + 1.5));
          break;
        }
        // Crossing traffic: a car does not drive through the box another car is
        // already in. Same-direction traffic is the gap rule above and head-on
        // traffic is lane keeping's job, so only a car at a wide angle counts.
        // When both are stopped the lower id goes first, which breaks the tie
        // instead of leaving two cars facing each other for ever.
        for (const other of this.vehicles) {
          if (other === v || !other.isTraffic || other.exploded) continue;
          const dxo = other.x - v.x;
          const dzo = other.z - v.z;
          const fwd = dxo * Math.sin(v.yaw) + dzo * Math.cos(v.yaw);
          if (fwd < 0.5 || fwd > 11) continue;
          const side = Math.abs(dxo * Math.cos(v.yaw) - dzo * Math.sin(v.yaw));
          if (side > 2.9) continue;
          const facing = Math.sin(v.yaw) * Math.sin(other.yaw) + Math.cos(v.yaw) * Math.cos(other.yaw);
          if (facing > 0.64 || facing < -0.64) continue;
          if (other.speed < 0.4 && other.id > v.id) continue;
          target = Math.min(target, fwd < 6 ? 0 : 3);
          break;
        }
        // A player on foot in front of the car: brake, and stop if he is close.
        if (!this.drivenVehicle) {
          const toPlayerX = px - v.x;
          const toPlayerZ = pz - v.z;
          const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
          if (distToPlayer > 0.01 && distToPlayer < 16) {
            const ahead = (toPlayerX * Math.sin(v.yaw) + toPlayerZ * Math.cos(v.yaw)) / distToPlayer;
            if (ahead > 0.5) target = Math.min(target, distToPlayer < 9 ? 0 : 4);
          }
        }
        v.speed = THREE.MathUtils.damp(v.speed, target, 2.4, dt);

        const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
        const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
        // The kerb this bounces off is the city's edge, not the world's. Bound
        // to the world box it would turn round 300 m out over empty ground.
        if (nx < CITY_BOUNDS.minX + 12 || nx > CITY_BOUNDS.maxX - 12 || nz < CITY_BOUNDS.minZ + 12 || nz > CITY_BOUNDS.maxZ - 12) {
          if (v.turnTarget === undefined) v.turnTarget = v.yaw + Math.PI;
          v.x = THREE.MathUtils.clamp(v.x, CITY_BOUNDS.minX + 14, CITY_BOUNDS.maxX - 14);
          v.z = THREE.MathUtils.clamp(v.z, CITY_BOUNDS.minZ + 14, CITY_BOUNDS.maxZ - 14);
        } else {
          const col = this.resolveBuildingCollision(nx, nz, 1.8, v.y);
          if (col.hit) {
            if (v.turnTarget === undefined) v.turnTarget = v.yaw + Math.PI / 2;
          } else {
            v.x = col.x;
            v.z = col.z;
          }
        }
        v.rig.group.position.set(v.x, v.y, v.z);
        v.rig.group.rotation.y = v.yaw;
        if (v.trafficRider) {
          v.trafficRider.head.rotation.y = Math.sin(this.clock.elapsedTime * 2 + v.x * 0.1) * 0.15;
        }
        if ((v.x - px) * (v.x - px) + (v.z - pz) * (v.z - pz) < 85 * 85) {
          this.rollWheels(v, dt);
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
    if (!buddy) return;

    // When Abqarino is riding inside player's vehicle, he visibly sits in passengerMount & provides drive-by cover!
    if (this.drivenVehicle) {
      if (!this.buddyActive) return;
      const v = this.drivenVehicle;
      buddy.x = v.x;
      buddy.y = v.y;
      buddy.z = v.z;
      buddy.rig.group.visible = true;

      buddy.shootCooldown -= dt;
      let targetPos: { x: number; y: number; z: number } | null = null;
      let bestD = 34;

      for (const h of this.policeHelis) {
        if (h.crashed) continue;
        const d = Math.hypot(h.x - v.x, h.y - v.y, h.z - v.z);
        if (d < 48 && d < bestD + 14) {
          bestD = d;
          targetPos = { x: h.x, y: h.y + 1.0, z: h.z };
        }
      }
      if (!targetPos) {
        for (const ped of this.peds) {
          if (ped.dead || ped.isPrisoner) continue;
          if (ped.isHostile || (ped.isPolice && this.wantedStars > 0)) {
            const d = Math.hypot(ped.x - v.x, ped.z - v.z);
            if (d < bestD) {
              bestD = d;
              targetPos = { x: ped.x, y: ped.y + 1.25, z: ped.z };
            }
          }
        }
      }

      if (targetPos && buddy.shootCooldown <= 0) {
        buddy.shootCooldown = 0.42;
        const aimYaw = Math.atan2(targetPos.x - v.x, targetPos.z - v.z);
        const sy = v.y + 1.55;
        const sx = v.x + Math.sin(aimYaw) * 1.2;
        const sz = v.z + Math.cos(aimYaw) * 1.2;
        const horiz = Math.max(1, Math.hypot(targetPos.x - sx, targetPos.z - sz));
        const spd = 56;
        const vy = ((targetPos.y - sy) / horiz) * spd;
        buddy.rig.rightArm.rotation.x = -1.4;
        playWeaponFire(buddy.rig.weaponMeshes.smg);
        this.spawnBurst(sx, sy, sz, 0x14b8a6, 2, 4);
        this.spawnPooledProjectile(sx, sy, sz, Math.sin(aimYaw) * spd, vy, Math.cos(aimYaw) * spd, aimYaw, 1.3, 24, 0x14b8a6, false, false, true);
      } else if (!targetPos) {
        buddy.rig.rightArm.rotation.x = -0.65;
      }
      return;
    }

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
              ? this.touchOnly
                ? `أنا صاحبك ${this.getBuddyName()}! المس زرار صاحبك عشان أجي معاك وننضف الشوارع سوا.`
                : `أنا صاحبك ${this.getBuddyName()}! دوس G عشان أجي معاك وننضف الشوارع سوا.`
              : this.touchOnly
                ? 'Tap the buddy button anytime and I will roll with you as your co-op backup!'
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
      const col = this.resolveBuildingCollision(followTargetX, followTargetZ, 0.5, this.playerY);
      buddy.x = col.x;
      buddy.z = col.z;
      buddy.y = this.playerY;
    } else if (distToFollow > 1.3) {
      const moveYaw = Math.atan2(followTargetX - buddy.x, followTargetZ - buddy.z);
      const spd = distToFollow > 8 ? 9.5 : 6.4;
      const col = this.resolveBuildingCollision(
        buddy.x + Math.sin(moveYaw) * spd * dt,
        buddy.z + Math.cos(moveYaw) * spd * dt,
        0.48,
        buddy.y,
      );
      buddy.x = col.x;
      buddy.z = col.z;
      buddy.y = this.getSupportingSurfaceY(buddy.x, buddy.z, Math.max(buddy.y, this.playerY), 1.4);
      buddy.yaw = moveYaw;
      buddy.walkPhase += dt * spd * 1.5;
      const swing = Math.sin(buddy.walkPhase) * 0.65;
      buddy.rig.leftLeg.rotation.x = swing;
      buddy.rig.rightLeg.rotation.x = -swing;
      buddy.rig.leftKnee.rotation.x = Math.max(0, -swing * 0.9);
      buddy.rig.rightKnee.rotation.x = Math.max(0, swing * 0.9);
    } else {
      buddy.y = this.getSupportingSurfaceY(buddy.x, buddy.z, Math.max(buddy.y, this.playerY), 1.4);
      buddy.rig.leftLeg.rotation.x = THREE.MathUtils.lerp(buddy.rig.leftLeg.rotation.x, 0, 0.2);
      buddy.rig.rightLeg.rotation.x = THREE.MathUtils.lerp(buddy.rig.rightLeg.rotation.x, 0, 0.2);
      buddy.rig.leftKnee.rotation.x = THREE.MathUtils.lerp(buddy.rig.leftKnee.rotation.x, 0, 0.2);
      buddy.rig.rightKnee.rotation.x = THREE.MathUtils.lerp(buddy.rig.rightKnee.rotation.x, 0, 0.2);
    }

    // Buddy Auto-Aim & Fire at closest active Hostile / Pursuing Police
    let targetEnemy: PedEntity | null = null;
    let bestD = 26;
    for (const ped of this.peds) {
      if (ped.dead || ped.isPrisoner) continue;
      if (ped.isHostile || (ped.isPolice && this.wantedStars > 0)) {
        const d = Math.hypot(ped.x - buddy.x, ped.z - buddy.z);
        if (d < bestD && this.hasClearShot(buddy.x, buddy.y + 1.32, buddy.z, ped.x, ped.y + 1.2, ped.z)) {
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
        this.spawnBurst(buddy.x + Math.sin(aimYaw) * 0.8, buddy.y + 1.32, buddy.z + Math.cos(aimYaw) * 0.8, 0x14b8a6, 2, 4);
        this.spawnPooledProjectile(
          buddy.x + Math.sin(aimYaw) * 0.85,
          buddy.y + 1.32,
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

    buddy.rig.group.position.set(buddy.x, buddy.y, buddy.z);
    buddy.rig.group.rotation.y = buddy.yaw;
  }

  private updateNpcModels(dt: number) {
    if (!this.npcModels.length) return;
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    for (const entry of this.npcModels) {
      const pos = entry.ped ? entry.ped : null;
      let ex: number;
      let ez: number;
      if (pos) {
        ex = pos.x;
        ez = pos.z;
      } else {
        // A story actor can be re-parented: Aseela lies in the ward's bed inside
        // a wrapper, so her own position is 0,0,0 and the distance taken from it
        // put her 87 m away from a player standing at her door. The LOD then hid
        // the patient and left an empty bed with a sheet over nothing. The
        // distance has to come from where she actually is in the world.
        entry.rig.group.getWorldPosition(_vec3A);
        ex = _vec3A.x;
        ez = _vec3A.z;
      }
      const dist = Math.hypot(ex - px, ez - pz);
      // LOD: animate and show the real model near the player, fall back to the
      // primitive body far away so a street of pedestrians stays cheap.
      const near = dist < KtaGameEngine.NPC_MODEL_RANGE;
      if (entry.instance.root.visible !== near) {
        entry.instance.root.visible = near;
        // The primitive body is hidden while the model is shown; bring it back as
        // the far LOD instead of leaving the character with no body at all.
        entry.instance.setPrimitiveVisible(!near);
      }
      if (!near) continue;
      const speed = pos ? (pos.dead ? 0 : pos.speed) : 0;
      if (pos?.dead) entry.instance.setPose('death');
      entry.instance.update(dt, speed);
    }
  }

  /**
   * Keeps the pavement around the player populated.
   *
   * Pedestrians are placed once, spread over the whole street network, and
   * nothing ever moves them back: walk one block and every civilian is behind
   * you, so the street reads empty while seventy are alive somewhere else in
   * the city. A civilian who has drifted past the far radius is picked up and
   * put back down on a pavement near the player, ahead of them more often than
   * not. Stationed posts, police, partners, buddies and hostiles stay where they
   * are: those belong to a mission or a post, not to the street dressing.
   */
  private streamPedestrians(dt: number, px: number, pz: number) {
    this.pedStreamTimer -= dt;
    if (this.pedStreamTimer > 0) return;
    this.pedStreamTimer = 0.5;

    let moved = 0;
    for (const ped of this.peds) {
      // A handful a second, so a long walk never spends a frame respawning a crowd.
      if (moved >= 6) break;
      if (ped.dead || ped.stationed || ped.isPolice || ped.isPrisoner) continue;
      if (ped.isPartner || ped.isBuddy || ped.isHostile) continue;
      if (Math.hypot(ped.x - px, ped.z - pz) < 95) continue;

      const spot = this.pavementOutOfView(px, pz);
      if (!spot) continue;
      ped.x = spot.x;
      ped.z = spot.z;
      ped.y = this.getSupportingSurfaceY(spot.x, spot.z, 0, 1.2);
      ped.yaw = spot.yaw;
      ped.fleeTimer = 0;
      ped.turnTimer = 2.5 + Math.random() * 4;
      ped.rig.group.position.set(ped.x, ped.y, ped.z);
      ped.rig.group.rotation.y = ped.yaw;
      moved += 1;
    }
  }

  /**
   * A point on a pavement near the player, or null when no road is close enough.
   *
   * The road is the one nearest the player, not a random one: a civilian dropped
   * on a street across the city is no better than the one who walked away, and
   * picking at random keeps the pavement in front of the player exactly as empty
   * as it was.
   */
  /**
   * The road centre line nearest a point, which axis it runs on, and how far the
   * point is from it. The gap is what tells a pavement from a traffic lane.
   */
  private nearestRoad(x: number, z: number): { road: number; alongX: boolean; gap: number } {
    let road = 0;
    let alongX = true;
    let gap = Infinity;
    for (const r of ROAD_CENTERS) {
      if (isRoadRemoved(r)) continue;
      const dz = Math.abs(z - r);
      if (dz < gap) { gap = dz; road = r; alongX = true; }
      const dx = Math.abs(x - r);
      if (dx < gap) { gap = dx; road = r; alongX = false; }
    }
    return { road, alongX, gap };
  }

  /** A pavement spot near the player that is not in the frame he is looking at. */
  private pavementOutOfView(px: number, pz: number): { x: number; z: number; yaw: number } | null {
    let fallback: { x: number; z: number; yaw: number } | null = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const spot = this.pavementNear(px, pz);
      if (!spot) return fallback;
      fallback = spot;
      // Strictly behind the camera, not merely out of the frustum. He turns his
      // head while driving, and a person dropped at the edge of the frame is a
      // person he can turn into. Six metres of margin keeps them out of a glance.
      const forward = new THREE.Vector3();
      this.camera.getWorldDirection(forward);
      const behind =
        (spot.x - this.camera.position.x) * forward.x + (spot.z - this.camera.position.z) * forward.z;
      if (behind < -6) return spot;
    }
    return fallback;
  }

  private pavementNear(px: number, pz: number): { x: number; z: number; yaw: number } | null {
    const roads = ROAD_CENTERS.filter((v) => !isRoadRemoved(v));
    if (roads.length === 0) return null;
    let nearestCross = roads[0];
    let crossGap = Math.abs(pz - roads[0]);
    let nearestAlong = roads[0];
    let alongGap = Math.abs(px - roads[0]);
    for (const road of roads) {
      const dz = Math.abs(pz - road);
      if (dz < crossGap) { crossGap = dz; nearestCross = road; }
      const dx = Math.abs(px - road);
      if (dx < alongGap) { alongGap = dx; nearestAlong = road; }
    }
    // Whichever street the player is standing closer to: the one running past
    // them east to west, or the one running north to south.
    const onCrossStreet = crossGap <= alongGap;
    const along = (Math.random() < 0.5 ? -1 : 1) * (22 + Math.random() * 40);
    const side = Math.random() < 0.5 ? 7.6 : -7.6;
    const x = onCrossStreet ? px + along : nearestAlong + side;
    const z = onCrossStreet ? nearestCross + side : pz + along;
    const yaw = onCrossStreet ? (along > 0 ? Math.PI / 2 : -Math.PI / 2) : (along > 0 ? 0 : Math.PI);
    const settled = this.settleSpawn(x, z, 0, 0.75);
    return { x: settled.x, z: settled.z, yaw };
  }

  private updatePedestrians(dt: number) {
    const px = this.getPlayerPosX();
    const py = this.drivenVehicle ? this.drivenVehicle.y : this.playerY;
    const pz = this.getPlayerPosZ();

    this.streamPedestrians(dt, px, pz);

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
          ped.rig.group.position.y = ped.y + 0.22 * ped.fallProgress;
        }
        // One body, one fall: while the rigged model is on screen its death clip
        // drives the corpse, and tipping the whole rig over on top of that read as
        // dying twice. The old tip-over stays for the far LOD, where the primitive
        // body is what is actually drawn.
        const modelDriving = this.pedInstances.get(ped)?.root.visible ?? false;
        ped.rig.group.rotation.x = modelDriving ? 0 : (Math.PI / 2) * ped.fallProgress;
        ped.deadTimer -= dt;
        if (ped.deadTimer <= 0) {
          this.scene.remove(ped.rig.group);
          this.peds.splice(i, 1);
          if (this.peds.length < 44) {
            this.spawnSingleNpc(Math.floor(Math.random() * 150));
          }
        }
        continue;
      }

      const dToPlayer = Math.hypot(ped.x - px, ped.z - pz);

      const canShoot =
        !ped.isPrisoner &&
        ((ped.isPolice && this.wantedStars > 0 && dToPlayer < 34) ||
          (ped.isHostile &&
            dToPlayer < 24 &&
            (this.activeMission?.id === 'sweep' ||
              this.activeMission?.id === 'story-2' ||
              this.activeMission?.id === 'coop-hack' ||
              // Opt-in: a campaign stage whose hostiles are written to shoot.
              Boolean(this.campaignFightActive && this.activeCampaignGameplay?.hostiles?.fire) ||
              this.wantedStars > 0))) &&
        this.hasClearShot(ped.x, ped.y + 1.32, ped.z, px, py + 1.1, pz);

      // Stand down out of the gun pose once the ped stops shooting.
      if (!canShoot) this.pedInstances.get(ped)?.clearPose('aim');

      if (canShoot) {
        const targetYaw = Math.atan2(px - ped.x, pz - ped.z);
        ped.yaw = targetYaw;
        ped.rig.group.rotation.y = ped.yaw;
        ped.rig.rightArm.rotation.x = -1.45;
        // The model behind the ped holds the gun pose too; without this the visible
        // body kept its idle clip while the hidden primitive arm aimed.
        this.pedInstances.get(ped)?.setPose('aim');
        ped.shootCooldown -= dt;
        if (ped.shootCooldown <= 0 && !this.isWasted) {
          ped.shootCooldown = ped.isPolice ? 1.25 : 1.65;
          playWeaponFire(ped.rig.weaponMeshes.pistol);
          this.pedInstances.get(ped)?.setPose('shoot');
          const horiz = Math.max(1, dToPlayer);
          const spd = 34;
          const vy = ((py + 1.1 - (ped.y + 1.32)) / horiz) * spd;
          this.spawnPooledProjectile(
            ped.x,
            ped.y + 1.32,
            ped.z,
            Math.sin(targetYaw) * spd,
            vy,
            Math.cos(targetYaw) * spd,
            targetYaw,
            1.15,
            ped.isPolice ? 9 : 7,
            ped.isPolice ? 0x38bdf8 : 0xf43f5e,
            false,
            true,
            false,
          );
        }
        if (ped.isPolice && !ped.stationed && dToPlayer > 14) {
          const nx = ped.x + Math.sin(ped.yaw) * ped.speed * dt;
          const nz = ped.z + Math.cos(ped.yaw) * ped.speed * dt;
          const col = this.resolveBuildingCollision(nx, nz, 0.45, ped.y);
          ped.x = col.x;
          ped.z = col.z;
          ped.walkPhase += dt * ped.speed * 3.5;
          const s = Math.sin(ped.walkPhase) * 0.6;
          ped.rig.leftLeg.rotation.x = s;
          ped.rig.rightLeg.rotation.x = -s;
          ped.rig.leftKnee.rotation.x = Math.max(0, -s * 0.9);
          ped.rig.rightKnee.rotation.x = Math.max(0, s * 0.9);
          ped.rig.group.position.set(ped.x, ped.y, ped.z);
        }
        continue;
      }

      // Stationed Police HQ Officers & Jailed Prisoner stay neatly at their assigned room/courtyard posts
      if (ped.stationed) {
        ped.rig.leftLeg.rotation.x = 0;
        ped.rig.rightLeg.rotation.x = 0;
        ped.rig.leftKnee.rotation.x = 0;
        ped.rig.rightKnee.rotation.x = 0;
        ped.rig.rightArm.rotation.x = -0.2;
        if (dToPlayer < 7 && !ped.isPrisoner) {
          ped.rig.head.rotation.y = THREE.MathUtils.clamp(Math.atan2(px - ped.x, pz - ped.z) - ped.yaw, -0.55, 0.55);
        } else {
          ped.rig.head.rotation.y = Math.sin(this.clock.elapsedTime * 1.4 + ped.x) * 0.14;
        }
        ped.rig.group.position.set(ped.x, ped.y, ped.z);
        ped.rig.group.rotation.y = ped.yaw;
        continue;
      }

      // The timed random turn is gone: a civilian who changes direction every few
      // seconds for no reason reads as a bug, not as a person. What turns them now
      // is something in the way - a kerb they were about to step off, a wall ahead.

      if (this.drivenVehicle && dToPlayer < 2.4 && Math.abs(this.drivenVehicle.speed) > 7) {
        this.damagePed(ped, 100, Math.sin(this.drivenVehicle.yaw), Math.cos(this.drivenVehicle.yaw));
        soundEngine.playAction('crash');
        continue;
      }

      const moveSpeed = ped.fleeTimer > 0 ? ped.speed * 2.3 : ped.speed;
      if (ped.fleeTimer > 0) ped.fleeTimer -= dt;

      let nx = ped.x + Math.sin(ped.yaw) * moveSpeed * dt;
      let nz = ped.z + Math.cos(ped.yaw) * moveSpeed * dt;

      // A civilian walks the pavement, not the lane. Nothing in the walker knew a
      // kerb existed: the only geometry test was against buildings, so a step into
      // the roadway was taken like any other and the street filled up with people
      // standing in the traffic. If the next step lands inside the lane, the walker
      // is put back on the pavement it came from and turned to walk along it.
      // Crossing is not modelled, so they keep to their own side.
      const kerb = this.nearestRoad(nx, nz);
      if (kerb.gap < 6.4) {
        // Step back to the pavement instead of being put there. A body moved seven
        // metres in one frame reads as a bug; the same body crossing those metres at
        // 2.4 m/s reads as someone getting out of the road.
        const side = (kerb.alongX ? ped.z : ped.x) >= kerb.road ? 1 : -1;
        const target = kerb.road + side * 7.6;
        const back = 2.4 * dt;
        if (kerb.alongX) {
          const toPavement = target - ped.z;
          ped.z += Math.sign(toPavement) * Math.min(Math.abs(toPavement), back);
          ped.yaw = Math.sin(ped.yaw) >= 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          const toPavement = target - ped.x;
          ped.x += Math.sign(toPavement) * Math.min(Math.abs(toPavement), back);
          ped.yaw = Math.cos(ped.yaw) >= 0 ? 0 : Math.PI;
        }
        nx = ped.x + Math.sin(ped.yaw) * moveSpeed * dt;
        nz = ped.z + Math.cos(ped.yaw) * moveSpeed * dt;
      }

      const col = this.resolveBuildingCollision(nx, nz, 0.45, ped.y);
      const hitSeaEdge =
        (nx > MAINLAND_SHORE_X - 8 && nx < ISLAND_BOUNDS.minX + 4) ||
        (nx >= ISLAND_BOUNDS.minX && (Math.abs(nz) > ISLAND_BOUNDS.maxZ - 8 || nx > ISLAND_BOUNDS.maxX - 4));
      if (col.hit || hitSeaEdge || nx < CITY_BOUNDS.minX + 10 || nz < CITY_BOUNDS.minZ + 10 || nz > CITY_BOUNDS.maxZ - 10) {
        ped.yaw += Math.PI * 0.75;
      } else {
        ped.x = col.x;
        ped.z = col.z;
        ped.y = this.getSupportingSurfaceY(ped.x, ped.z, ped.y, 1.2);
      }

      if (ped.rig.group.visible) {
        ped.walkPhase += dt * moveSpeed * 3.5;
        const s = Math.sin(ped.walkPhase) * 0.6;
        ped.rig.leftLeg.rotation.x = s;
        ped.rig.rightLeg.rotation.x = -s;
        ped.rig.leftKnee.rotation.x = Math.max(0, -s * 0.85);
        ped.rig.rightKnee.rotation.x = Math.max(0, s * 0.85);
        ped.rig.leftArm.rotation.x = ped.fleeTimer > 0 ? -2.4 : -s * 0.6;
        ped.rig.rightArm.rotation.x = ped.fleeTimer > 0 ? -2.4 : ped.isHostile ? -1.1 : s * 0.6;
      }
      ped.rig.group.position.set(ped.x, ped.y, ped.z);
      ped.rig.group.rotation.y = ped.yaw;
    }
  }

  /**
   * Is there a clear line from one chest to another? Walls stop bullets, so a
   * shooter with no line of sight must not fire: that is how a player ends up
   * losing health to a gun they cannot see.
   */
  private hasClearShot(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): boolean {
    const steps = 10;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const z = az + (bz - az) * t;
      if (this.resolveBuildingCollision(x, z, 0.05, y).hit) return false;
    }
    return true;
  }

  private updateProjectiles(dt: number) {
    const px = this.getPlayerPosX();
    const py = this.drivenVehicle ? this.drivenVehicle.y : this.playerY;
    const pz = this.getPlayerPosZ();

    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const p = this.projectilePool[i];
      if (!p.active) continue;

      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);

      const groundY = this.getSupportingSurfaceY(p.x, p.z, p.y, 1.5);
      let hit = p.life <= 0 || p.y <= groundY + 0.08;
      const wallCol = this.resolveBuildingCollision(p.x, p.z, 0.15, p.y);
      if (wallCol.hit) hit = true;

      if (!hit && p.fromEnemy) {
        if (Math.hypot(px - p.x, pz - p.z) < (this.drivenVehicle ? 2.1 : 0.9) && Math.abs(p.y - (py + 1.1)) < 2.2) {
          hit = true;
          this.damagePlayer(p.damage);
        }
      } else if (!hit && !p.fromEnemy) {
        for (const h of this.policeHelis) {
          if (h.crashed) continue;
          if (Math.hypot(h.x - p.x, h.z - p.z) < 4.5 && p.y >= h.y - 1.2 && p.y <= h.y + 3.6) {
            hit = true;
            this.damagePoliceHeli(h, p.damage);
            break;
          }
        }
        if (!hit && !p.fromBuddy) {
          for (const v of this.vehicles) {
            if (v === this.drivenVehicle || v.exploded) continue;
            const hitR = v.kind === 'bike' ? 1.1 : v.kind === 'tank' ? 2.5 : 1.9;
            if (Math.hypot(v.x - p.x, v.z - p.z) < hitR && Math.abs(p.y - (v.y + 1.0)) < 2.4) {
              hit = true;
              this.spawnBurst(p.x, p.y, p.z, 0xfbbf24, 4, 7);
              this.damageVehicle(v, p.damage);
              if (v.isPolice) this.addCrimeHeat(HEAT.bulletOnPoliceVehicle, 'bulletOnPoliceVehicle');
              break;
            }
          }
        }
        if (!hit) {
          for (const ped of this.peds) {
            if (ped.dead || ped.isPrisoner) continue;
            if (p.fromBuddy && !ped.isHostile && !ped.isPolice) continue;
            if (Math.hypot(ped.x - p.x, ped.z - p.z) < 1.15 && Math.abs(p.y - (ped.y + 1.1)) < 2.2) {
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
          this.triggerExplosion(p.x, p.z, p.y);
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

  private updateShockwaves(dt: number) {
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const sw = this.shockwavePool[i];
      if (!sw.active) continue;
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
        sw.fireball.visible = false;
        sw.ring.visible = false;
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      const fbMat = sw.fireball.material as THREE.MeshBasicMaterial;
      const rMat = sw.ring.material as THREE.MeshBasicMaterial;
      const fbScale = 1 + p * 5.2;
      sw.fireball.scale.setScalar(fbScale);
      fbMat.opacity = Math.max(0, (1 - p) * 0.85);
      fbMat.color.setHex(p < 0.25 ? 0xfff7ed : p < 0.6 ? 0xf97316 : 0x475569);

      const ringScale = 0.8 + p * sw.maxRadius;
      sw.ring.scale.setScalar(ringScale);
      rMat.opacity = Math.max(0, (1 - p) * 0.8);
    }
  }

  private updatePickupsAndMissions(dt: number) {
    const px = this.getPlayerPosX();
    const py = this.drivenVehicle ? this.drivenVehicle.y : this.playerY;
    const pz = this.getPlayerPosZ();
    const magnetOn = this.activeCheats.has('regenmagnet');

    for (let i = this.city.pickups.length - 1; i >= 0; i--) {
      const pk = this.city.pickups[i];
      if (pk.cooldown > 0) {
        pk.cooldown -= dt;
        pk.mesh.visible = pk.cooldown <= 0;
        continue;
      }
      if (magnetOn) {
        const dx = px - pk.x;
        const dz = pz - pk.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.2 && d < 22) {
          pk.x += (dx / d) * 14 * dt;
          pk.z += (dz / d) * 14 * dt;
          pk.mesh.position.x = pk.x;
          pk.mesh.position.z = pk.z;
        }
      }
      pk.mesh.rotation.y += dt * 2.2;
      const basePkY = pk.y ?? (pk.temporary ? 0.65 : 1.15);
      pk.mesh.position.y = basePkY + Math.sin(this.clock.elapsedTime * 3 + pk.x) * 0.15;

      if (Math.hypot(pk.x - px, pk.z - pz) < 2.6 && Math.abs(basePkY - (py + 1.0)) < 3.6) {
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
          this.crimeHeat = 0;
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
      m.ringMesh.visible =
        !this.activeMission && !this.campaignEndingActive && missionIsUnlocked(m.id, this.completedMissionIds);
      m.ringMesh.scale.set(pulse, pulse, 1);
    });

    if (this.activeMission) {
      if (this.campaignReach) {
        const r = this.campaignReach;
        const dy = Math.abs(this.playerY - (r.y ?? 0));
        if (Math.hypot(px - r.x, pz - r.z) < (r.radius ?? 5) && dy < 3.5) {
          this.finishCampaignStage();
          return;
        }
      }
      if (this.campaignDeliveryVehicle?.exploded) {
        // The drive went up with the bike. There is nothing left to deliver.
        this.campaignDeliveryVehicle = null;
        this.failMission(
          this.language === 'ar'
            ? 'موتوسيكل التوصيل اتدمر. حاول تاني.'
            : 'The delivery bike was destroyed. Try again.',
        );
        return;
      }
      this.updateCampaignWitnesses();
      // The last witness ends the mission, and a finished mission has no clock.
      if (!this.activeMission) return;
      if (this.campaignHold) {
        const h = this.campaignHold;
        if (Math.hypot(px - h.x, pz - h.z) < h.radius) {
          this.activeMission.timeLeft -= dt;
          if (this.activeMission.timeLeft <= 0) {
            this.finishCampaignStage();
            return;
          }
        } else if (this.activeMission.timeLeft < h.seconds) {
          // Out of the circle: the hack stops, so the clock goes back to the top.
          this.activeMission.timeLeft = h.seconds;
          this.showBanner(
            this.language === 'ar' ? 'ارجع لمكانك. الهاك بيقف وإنت ماشي.' : 'Get back in place. The hack stops when you move.',
            'alert',
            2.5,
          );
          this.emitHud();
        }
      } else if (this.activeMission.timeLeft > 0) {
        this.activeMission.timeLeft -= dt;
        if (this.activeMission.timeLeft <= 0) {
          this.failMission(
            this.campaignReach
              ? this.language === 'ar'
                ? 'الهليكوبتر طلعت! حاول تاني.'
                : 'The helicopter lifted off! Try again.'
              : this.language === 'ar'
                ? 'الوقت خلص! حاول تاني يا بطل.'
                : 'Time ran out! Try again.',
          );
          return;
        }
      }

      if (this.missionTargets.length > 0) {
        const current = this.missionTargets[this.missionCheckpointsDone];
        if (current) {
          current.marker.rotation.y += dt * 1.5;
          if (Math.hypot(current.x - px, current.z - pz) < (current.radius ?? 4.5)) {
            current.marker.visible = false;
            this.missionCheckpointsDone += 1;
            this.activeMission.progress = this.missionCheckpointsDone;
            // A run whose clock waits for the first checkpoint: this is the
            // checkpoint, so the clock starts now and nowhere earlier.
            if (this.campaignClockPending > 0 && this.missionCheckpointsDone === 1) {
              this.activeMission.timeLeft = this.campaignClockPending;
              this.campaignClockPending = 0;
            }
            // Progress is worth keeping: this is the moment a reload would
            // otherwise send the player back to the start of the mission.
            this.triggerAutoSave();
            soundEngine.playAction('pickup');
            if (this.missionCheckpointsDone >= this.missionCheckpointsTotal) {
              this.finishCampaignStage();
            } else {
              this.missionTargets[this.missionCheckpointsDone].marker.visible = true;
            }
          }
        }
      }
    }
  }

  /**
   * The people a campaign mission has to talk to.
   *
   * Reaching one is all it takes to be `heard`; the writing has nothing for
   * them to say, so nothing is put in their mouths. The one who runs bolts when
   * the player comes inside his sight radius, and is steered away from the
   * player for as long as he is running: the street's own flee heading is
   * random, and a witness who runs into the player is not running away.
   */
  private updateCampaignWitnesses() {
    const list = this.campaignWitnesses;
    if (!list || !this.activeMission) return;
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();
    for (const w of list) {
      if (w.state === 'waiting') {
        const d = Math.hypot(px - w.ped.x, pz - w.ped.z);
        const sight = w.def.sightRadius ?? 0;
        if (w.def.runs && sight > 0 && d < sight) {
          w.state = 'fled';
          w.ped.fleeTimer = 26;
          w.ped.turnTimer = 26;
          w.ped.yaw = Math.atan2(w.ped.x - px, w.ped.z - pz);
          w.ped.rig.group.rotation.y = w.ped.yaw;
          this.witnessDone();
        } else if (d < (w.def.radius ?? 2.6)) {
          w.state = 'heard';
          this.witnessDone();
        } else if (w.ped.dead) {
          // Nobody left to ask: the run must not become unwinnable.
          w.state = 'fled';
          this.witnessDone();
        }
        continue;
      }
      if (w.state === 'fled' && !w.ped.dead && w.ped.fleeTimer > 0) {
        w.ped.fleeTimer = Math.max(w.ped.fleeTimer, 1);
        w.ped.turnTimer = Math.max(w.ped.turnTimer, 1);
        w.ped.yaw = Math.atan2(w.ped.x - px, w.ped.z - pz);
      }
    }
  }

  /** One witness is finished: count it, and end the mission on the last one. */
  private witnessDone() {
    const mission = this.activeMission;
    if (!mission) return;
    mission.progress += 1;
    soundEngine.playAction('pickup');
    this.triggerAutoSave();
    if (mission.progress >= mission.total) this.finishCampaignStage();
  }

  private updateWantedSystem(dt: number) {
    soundEngine.setPoliceSiren(this.wantedStars > 0 && !this.isWasted);

    // Repeat gates run down every frame, whether or not anyone is looking.
    for (const key of Object.keys(this.heatCooldowns)) {
      if (this.heatCooldowns[key] > 0) this.heatCooldowns[key] = Math.max(0, this.heatCooldowns[key] - dt);
    }
    this.heatIdle += dt;

    const nearCop = this.pursuitSeen;

    // Heat only comes off while nobody can see him. A chase in progress holds
    // the stars up; breaking line of sight is what starts the meter coming
    // down, and the meter going down is what drops the stars one at a time
    // before the clean escape clears them.
    if (!nearCop && this.heatIdle > QUIET_BEFORE_COOLING && this.crimeHeat > 0) {
      this.crimeHeat = Math.max(0, this.crimeHeat - COOL_PER_SECOND * dt);
      const cooledTo = starsForHeat(this.crimeHeat);
      if (cooledTo < this.wantedStars) {
        this.wantedStars = cooledTo;
        this.emitHud();
      }
    }

    if (this.wantedStars <= 0) {
      this.wantedHideTimer = 0;
      return;
    }

    if (!nearCop) {
      this.wantedHideTimer += dt / ESCAPE_SECONDS;
      if (this.wantedHideTimer >= 1) {
        this.wantedStars = 0;
        this.crimeHeat = 0;
        this.wantedHideTimer = 0;
        soundEngine.setPoliceSiren(false);
        this.showBanner(this.language === 'ar' ? 'هربت من الشرطة بسلام!' : 'Escaped the Heat!', 'success', 2.5);
      }
    } else {
      this.wantedHideTimer = Math.max(0, this.wantedHideTimer - dt * 0.15);
    }
  }

  /**
   * Whether any officer, cruiser or helicopter can see the player right now.
   *
   * One test, used by both halves of the chase: it holds the heat up while he
   * is being watched and it is what the escape timer counts against.
   */
  private policeHaveEyesOn(px: number, pz: number) {
    // Ground units need a clear line: a cruiser one street over cannot see him
    // through a building, which is what makes turning a corner worth doing.
    for (const v of this.vehicles) {
      if (v.isPolice && !v.isTraffic && !v.exploded && Math.hypot(v.x - px, v.z - pz) < COP_SIGHT_RADIUS) {
        if (this.hasLineOfSight(v.x, v.z, px, pz)) return true;
      }
    }
    for (const p of this.peds) {
      if (p.isPolice && !p.dead && Math.hypot(p.x - px, p.z - pz) < COP_SIGHT_RADIUS) {
        if (this.hasLineOfSight(p.x, p.z, px, pz)) return true;
      }
    }
    // The helicopter looks down over the rooftops: no line test for it, which is
    // exactly why it is the hard part of getting away.
    for (const h of this.policeHelis) {
      if (!h.crashed && Math.hypot(h.x - px, h.z - pz) < HELI_SIGHT_RADIUS) return true;
    }
    return false;
  }

  /** Whether a straight line between two street points is clear of buildings. */
  private hasLineOfSight(ax: number, az: number, bx: number, bz: number) {
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-3) return true;
    // A sample every 4 m is enough for street blocks and cheap enough to run for
    // every officer in range each frame.
    const steps = Math.min(14, Math.max(1, Math.ceil(dist / 4)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.pointInsideBuilding(ax + dx * t, 1.6, az + dz * t)) return false;
    }
    return true;
  }

  private damagePlayer(amt: number) {
    if (this.isWasted || amt <= 0 || this.activeCheats.has('godmode')) return;
    // A film owns the screen, and so does the end of the campaign. Damage that
    // lands on those frames kills him under the credits: the death state
    // survives the film, and the death card is what he gets instead of the city
    // when the ending is dismissed.
    //
    // The guard is the state and nothing else, so it lets go by itself: `film`
    // is cleared by the film's own finished event whether it played through or
    // was skipped, and `campaignEndingActive` is cleared by the card's own
    // dismissal (and by a save load). Nothing has to remember to re-arm it, and
    // there is no window where he stays invulnerable after the ending.
    if (this.film || this.campaignEndingActive) return;
    this.damageFlashTimer = 0.36;
    this.heroCharacter?.setPose('hit');
    this.triggerCameraShake(0.22, 0.18);
    if (this.armor > 0) {
      const absorb = Math.min(this.armor, amt);
      this.armor -= absorb;
      this.health -= amt - absorb;
    } else {
      this.health -= amt;
    }
    if (this.health <= 0) {
      this.health = 0;
      this.deathX = this.getPlayerPosX();
      this.deathZ = this.getPlayerPosZ();
      this.isWasted = true;
      // The death clip clamps on its last frame and holds it under the wasted screen.
      this.heroCharacter?.setPose('death');
      soundEngine.stopEngine();
      soundEngine.setPoliceSiren(false);
      // Dying ends the run, not the mission: the mission ends with it.
      this.clearMissionState();
      this.emitHud();
    }
  }

  private applyCameraShakeOffset() {
    if (this.cameraShakeTimer > 0 && this.cameraShakeAmp > 0) {
      const fade = Math.min(1, this.cameraShakeTimer / 0.25);
      const s = this.cameraShakeAmp * fade;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s * 0.7;
      this.camera.position.z += (Math.random() - 0.5) * s;
    }
  }

  /** Is this point inside a building the camera should not pass through? */
  /** True when a ray hit belongs to the player's own body, not to the city. */
  private isPlayerBody(object: THREE.Object3D): boolean {
    let node: THREE.Object3D | null = object;
    while (node) {
      if (node === this.playerRig.group) return true;
      if (this.heroCharacter && node === this.heroCharacter.root) return true;
      node = node.parent;
    }
    return false;
  }

  private pointInsideBuilding(x: number, y: number, z: number) {
    const list = this.city?.buildings;
    if (!list) return false;
    for (const b of list) {
      if (y > b.h + 0.2) continue;
      if (Math.abs(x - b.x) < b.w / 2 + 0.3 && Math.abs(z - b.z) < b.d / 2 + 0.3) return true;
    }
    return false;
  }

  /**
   * The closest the on-foot camera may sit to the player's head.
   *
   * Below this the frame fills with the player's own body. The trail collision
   * used to allow zero - the camera sat on the head whenever a wall was behind
   * the player - so this is the floor that keeps him able to see, with the
   * sideways slide in `updateCamera` finding a clear spot at this distance.
   */
  private static readonly CAMERA_MIN_TRAIL = 1.9;

  private updateCamera(dt: number) {
    // Read once and clear, so a snap applies to exactly one frame and every
    // branch below honours it.
    const snapCamera = this.cameraSnap;
    this.cameraSnap = false;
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
        } else if (v.kind !== 'tank' && Math.abs(v.speed) > 1.2) {
          this.driveCamRelYaw = THREE.MathUtils.damp(this.driveCamRelYaw, 0, 2.8, dt);
        }
      }

      if (this.driveCamMode === 'hood' && v.kind !== 'tank' && v.kind !== 'heli') {
        const targetFov = 72 + speedRatio * 10;
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
        this.camera.updateProjectionMatrix();

        const hoodDist = v.kind === 'bike' ? 0.25 : 0.65;
        const hoodY = py + (v.kind === 'bike' ? 1.55 : 1.48);
        // The hood camera sits ahead of the car, so nose-to-wall it used to end up
        // inside the wall and see through it. Step back along the car's axis until
        // the point is clear, and if the whole nose is buried, sit over the roof.
        let camOff = hoodDist;
        for (let t = 1; t >= 0; t -= 0.2) {
          const tx = px + Math.sin(v.yaw) * hoodDist * t;
          const tz = pz + Math.cos(v.yaw) * hoodDist * t;
          if (!this.pointInsideBuilding(tx, hoodY, tz)) {
            camOff = hoodDist * t;
            break;
          }
          camOff = 0;
        }
        _vec3A.set(px + Math.sin(v.yaw) * camOff, hoodY, pz + Math.cos(v.yaw) * camOff);
        if (snapCamera) this.camera.position.copy(_vec3A);
        else this.camera.position.lerp(_vec3A, 1 - Math.exp(-22 * dt));

        const lookYaw = v.yaw - this.driveCamRelYaw * 0.45;
        _vec3B.set(
          px + Math.sin(lookYaw) * 24,
          hoodY - Math.sin(this.cameraPitch) * 3.5 + 0.15,
          pz + Math.cos(lookYaw) * 24,
        );
        this.camera.lookAt(_vec3B);
        this.applyCameraShakeOffset();
        return;
      }

      const targetDriveYaw = v.yaw + Math.PI + this.driveCamRelYaw;
      let yawDiff = targetDriveYaw - this.smoothedDriveCamYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.smoothedDriveCamYaw += yawDiff * (1 - Math.exp(-(this.draggingCam ? 18 : 7.5) * dt));

      const isWide = this.driveCamMode === 'wide';
      const targetFov = (v.kind === 'heli' ? 68 : isWide ? 72 : 64) + speedRatio * 10;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();

      const dist =
        v.kind === 'heli'
          ? 13.8 + speedRatio * 2.4
          : v.kind === 'tank'
            ? 11.4 + speedRatio * 1.4
            : (isWide ? 12.6 : 8.9) + speedRatio * 1.8;
      const height = v.kind === 'heli' ? 4.8 : v.kind === 'tank' ? 4.3 : isWide ? 5.1 : 3.45;
      const desiredX = px + Math.sin(this.smoothedDriveCamYaw) * dist;
      const desiredZ = pz + Math.cos(this.smoothedDriveCamYaw) * dist;
      const desiredY = py + height + Math.sin(this.cameraPitch) * 2.3;

      _vec3A.set(desiredX, desiredY, desiredZ);
      if (snapCamera) this.camera.position.copy(_vec3A);
      else this.camera.position.lerp(_vec3A, 1 - Math.exp(-10 * dt));
      const lookPitchOffset =
        v.kind === 'tank' || v.kind === 'heli' ? -Math.sin(this.cameraPitch) * 6.0 : 0;
      _vec3B.set(px, py + (v.kind === 'tank' ? 1.85 : 1.25) + lookPitchOffset, pz);
      this.camera.lookAt(_vec3B);
      this.applyCameraShakeOffset();
      return;
    }

    // On-Foot Camera (Over-the-shoulder ADS aiming + Giant/Mini scaling + Indoor containment!)
    const aiming = this.isAimActive();
    const indoors = Boolean(this.currentInterior);
    const targetFov = aiming ? 46 : indoors ? 56 : 60;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 8, dt);
    this.camera.updateProjectionMatrix();

    const scaleCamMul = indoors ? 1.0 : 0.6 + 0.4 * this.currentPlayerScale;
    // A mission that asked for its own camera gets it, and only while it runs.
    const profile = this.cameraProfile;
    const dist = (profile ? profile.trail : indoors ? (aiming ? 2.4 : 3.1) : aiming ? 3.2 : 5.4) * scaleCamMul;
    const height = (profile ? profile.height : indoors ? 1.85 : aiming ? 1.78 : 2.65) * scaleCamMul;
    const rightX = Math.cos(this.cameraOrbitYaw);
    const rightZ = -Math.sin(this.cameraOrbitYaw);
    const shoulderOffset = (aiming ? 0.62 : 0.22) * scaleCamMul;

    let desiredX = px + Math.sin(this.cameraOrbitYaw) * dist + rightX * shoulderOffset;
    let desiredZ = pz + Math.cos(this.cameraOrbitYaw) * dist + rightZ * shoulderOffset;
    let desiredY = py + height + Math.sin(this.cameraPitch) * (aiming ? 1.3 : 1.8) * scaleCamMul;

    if (this.currentInterior) {
      const b = this.currentInterior.bounds;
      desiredX = THREE.MathUtils.clamp(desiredX, b.minX + 0.55, b.maxX - 0.55);
      desiredZ = THREE.MathUtils.clamp(desiredZ, b.minZ + 0.55, b.maxZ - 0.55);
      // ...and under the room's own ceiling, not the shell's. The hospital
      // hangs a suspended ceiling at 3.05 m inside a 5.6 m shell, so the old
      // 4.05 m limit put the camera above the slab looking at its back.
      const roomCeiling = this.currentInterior.ceilingY ?? 4.6;
      // The clamp rides up with the floor the player is standing on. A room
      // with a mezzanine has two ceilings, and a fixed clamp held the camera
      // under the deck whenever he was on top of it. For every interior whose
      // floor is at ground level this is zero and nothing moves.
      const deckRise = Math.max(0, py - (this.currentInterior.floorY ?? 0) - 0.4);
      desiredY = THREE.MathUtils.clamp(desiredY, 1.3 + deckRise, Math.min(4.05, roomCeiling - 0.45) + deckRise);
    }
    // Camera collision. If a building sits between the player's head and where
    // the camera wants to be, bring the camera in to just short of it, so it
    // never ends up inside a wall or under a floor.
    const headY = py + 1.45;
    const wantX = desiredX;
    const wantY = desiredY;
    const wantZ = desiredZ;
    const setCameraOnTrail = (t: number) => {
      desiredX = px + (wantX - px) * t;
      desiredY = headY + (wantY - headY) * t;
      desiredZ = pz + (wantZ - pz) * t;
    };
    // Sample the trail from the head outwards and stop before the first point
    // that is inside a building. 16 steps, not 10, because a wall is 0.3 m
    // thick and a 10-step sample over 5.4 m steps straight over it.
    let camT = 1;
    // Static geometry has no collider of its own, so the building walk below
    // cannot see an awning, a canopy or a parapet. One ray against the merged
    // static city answers that, and it is held for four frames: a camera cannot
    // cross a canopy in four frames at walking pace, and the cast is not free.
    this.cameraOcclusionTick -= 1;
    if (this.cameraOcclusionTick <= 0) {
      this.cameraOcclusionTick = 4;
      const dx = wantX - px;
      const dy = wantY - headY;
      const dz = wantZ - pz;
      const len = Math.hypot(dx, dy, dz);
      if (len > 0.001) {
        // Both directions, because each one has a blind spot and the canopy at
        // the hospital entrance sat in both.
        //
        // Outward from his head: a surface that the camera's own point is
        // already inside (a sign plane, the face of a slab) is never met by a
        // ray that starts inside it, so a single inward cast reported the whole
        // trail clear and left the camera buried in the canopy with
        // cameraClearFraction at 1.00. His head is in open air, so a ray leaving
        // it meets that near face.
        // Back from where the camera wants to be: a slab drawn to be seen from
        // underneath is front-side only, and a ray coming up at it from below
        // passes straight through. From the camera's side the slab is the first
        // thing it meets.
        //
        // Both skip the player's own body, the one thing that is never an
        // obstacle. The nearer of the two answers wins, measured from his head.
        const inv = 1 / len;
        let clear = len;
        _vec3A.set(wantX, wantY, wantZ);
        _vec3B.set(-dx * inv, -dy * inv, -dz * inv);
        this.cameraRay.set(_vec3A, _vec3B);
        this.cameraRay.far = len;
        for (const hit of this.cameraRay.intersectObjects(this.scene.children, true)) {
          if (this.isPlayerBody(hit.object)) continue;
          clear = Math.min(clear, len - hit.distance);
          break;
        }
        _vec3A.set(px, headY, pz);
        _vec3B.set(dx * inv, dy * inv, dz * inv);
        this.cameraRay.set(_vec3A, _vec3B);
        this.cameraRay.far = len;
        for (const hit of this.cameraRay.intersectObjects(this.scene.children, true)) {
          if (this.isPlayerBody(hit.object)) continue;
          clear = Math.min(clear, hit.distance);
          break;
        }
        this.cameraClearFraction = clear < len ? Math.max(0.1, (clear - 0.35) / len) : 1;
      } else {
        this.cameraClearFraction = 1;
      }
      // What is over his head, if anything: a shopfront canopy, an entrance
      // slab, a bridge. The camera may not sit level with it.
      _vec3A.set(px, headY, pz);
      _vec3B.set(0, 1, 0);
      this.cameraRay.set(_vec3A, _vec3B);
      this.cameraRay.far = 4.2;
      this.cameraCeilingY = 0;
      for (const hit of this.cameraRay.intersectObjects(this.scene.children, true)) {
        if (this.isPlayerBody(hit.object)) continue;
        this.cameraCeilingY = headY + hit.distance;
        break;
      }
    }
    camT = Math.min(camT, this.cameraClearFraction);
    for (let i = 1; i <= 16; i++) {
      const t = i / 16;
      if (
        this.pointInsideBuilding(
          px + (wantX - px) * t,
          headY + (wantY - headY) * t,
          pz + (wantZ - pz) * t,
        )
      ) {
        camT = (i - 1) / 16;
        break;
      }
    }
    // The floor used to be 0.16 and the floored point was never tested, so a
    // player standing against a wall still put the camera inside it: the frame
    // filled with the wall, and then with the roof slab. Walk the trail back
    // until the camera is genuinely clear.
    for (let guard = 0; guard < 16; guard++) {
      setCameraOnTrail(camT);
      if (!this.pointInsideBuilding(desiredX, desiredY, desiredZ)) break;
      camT = Math.max(0, camT - 1 / 16);
    }
    // Where the trail collision wants the camera: the last clear point, or the
    // head itself when even that is inside (a doorway, a stair landing).
    const trailX = wantX - px;
    const trailY = wantY - headY;
    const trailZ = wantZ - pz;
    const trailLen = Math.hypot(trailX, trailY, trailZ);
    const placeOnTrail = (t: number) => {
      desiredX = px + trailX * t;
      desiredY = headY + trailY * t;
      desiredZ = pz + trailZ * t;
    };
    if (camT <= 0) {
      desiredX = px;
      desiredY = headY;
      desiredZ = pz;
    } else {
      placeOnTrail(camT);
    }

    // A player with his back to a wall used to get the trail pulled all the way
    // onto his head - or, when the head itself tested as inside, the camera put
    // there outright - and the frame filled with the inside of his own jacket.
    // That is the one state where he can see nothing at all, and a street lined
    // with buildings produces it constantly.
    //
    // So hold a floor: the camera keeps at least CAMERA_MIN_TRAIL from the head,
    // and pays for it sideways - along the same shoulder axis the shot is offset
    // along - until it finds a spot at that distance that is not inside a
    // building. Only `pointInsideBuilding` is needed for that, so this adds no
    // new geometry query. When both sides are blocked (a corner, a doorway) the
    // pulled-in point above stands exactly as it did before.
    // One test for every place the camera is moved to when the trail is
    // blocked. Buildings answer by their colliders; everything else - the
    // canopy, the entrance, a sign - answers to the same ray the trail uses, and
    // it is cast from his head so a point that is already inside something
    // cannot report itself clear. The camera used to be pushed back out to its
    // minimum distance on the strength of the building test alone, which is how
    // it ended up behind the hospital doors looking at the back of the entrance.
    const spotClear = (x: number, y: number, z: number): boolean => {
      const ex = x - px;
      const ey = y - headY;
      const ez = z - pz;
      const l = Math.hypot(ex, ey, ez);
      if (l < 0.001) return true;
      if (this.pointInsideBuilding(x, y, z)) return false;
      _vec3A.set(px, headY, pz);
      _vec3B.set(ex / l, ey / l, ez / l);
      this.cameraRay.set(_vec3A, _vec3B);
      this.cameraRay.far = Math.max(0.01, l - 0.15);
      for (const hit of this.cameraRay.intersectObjects(this.scene.children, true)) {
        if (this.isPlayerBody(hit.object)) continue;
        return false;
      }
      return true;
    };
    if (trailLen > 0.01) {
      const currentDist = Math.hypot(desiredX - px, desiredY - headY, desiredZ - pz);
      if (currentDist < KtaGameEngine.CAMERA_MIN_TRAIL) {
        const tMin = Math.min(1, KtaGameEngine.CAMERA_MIN_TRAIL / trailLen);
        const baseX = px + trailX * tMin;
        const baseY = headY + trailY * tMin;
        const baseZ = pz + trailZ * tMin;
        if (spotClear(baseX, baseY, baseZ)) {
          desiredX = baseX;
          desiredY = baseY;
          desiredZ = baseZ;
        } else {
          const step = 0.45;
          let slid = false;
          for (const side of [1, -1]) {
            for (let k = 1; k <= 4 && !slid; k++) {
              const off = step * k * side;
              const tx = baseX + rightX * off;
              const tz = baseZ + rightZ * off;
              // Two heights: the camera's own and a shoulder above it, so a low
              // wall does not pass a test the camera itself would fail.
              if (spotClear(tx, baseY, tz) || spotClear(tx, baseY + 0.35, tz)) {
                desiredX = tx;
                desiredY = baseY;
                desiredZ = tz;
                slid = true;
              }
            }
          }
          // Both sides blocked by the same wall. Keeping the pulled-in point
          // there is not good enough: it sits on the player's head and the frame
          // fills with his own jacket, which is the complaint from the other
          // side of the wall. Swing the camera around him instead, at the same
          // minimum distance and height, until it finds open air.
          if (!slid) {
            // A gap too narrow for the camera at head height: a doorway, an alley
            // between two walls. Looking down at him from above the gap is still a
            // readable frame; sitting on his head is not.
            const up = headY + 2.3;
            if (spotClear(px, up, pz)) {
              desiredX = px;
              desiredY = up;
              desiredZ = pz;
              slid = true;
            }
          }
          if (!slid) {
            const r = KtaGameEngine.CAMERA_MIN_TRAIL;
            const ty = headY + (wantY - headY) * tMin;
            for (const angle of [0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4, 3.0, -3.0]) {
              const yaw = this.cameraOrbitYaw + angle;
              const tx = px + Math.sin(yaw) * r;
              const tz = pz + Math.cos(yaw) * r;
              if (spotClear(tx, ty, tz)) {
                desiredX = tx;
                desiredY = ty;
                desiredZ = tz;
                slid = true;
                break;
              }
            }
          }
        }
      }
    }

    // Under a slab, keep the camera a metre below it. Dropping the height is
    // what moves the slab's underside out of the top of the frame; pulling the
    // trail in cannot, because he is standing under it too.
    if (this.cameraCeilingY > 0) {
      desiredY = Math.max(py + 1.05, Math.min(desiredY, this.cameraCeilingY - 1.0));
    }

    _vec3A.set(desiredX, desiredY, desiredZ);
    if (snapCamera) this.camera.position.copy(_vec3A);
    else this.camera.position.lerp(_vec3A, 1 - Math.exp(-(aiming ? 15 : 10) * dt));

    const lookHeight = (aiming ? 1.48 : 1.38) * this.currentPlayerScale;
    // Pitch has to move the look target, not only the camera, or the view stays
    // pinned to the player and the sky is unreachable.
    const pitchLook = -Math.sin(this.cameraPitch) * dist * 0.95;
    _vec3B.set(px + rightX * shoulderOffset, py + lookHeight + pitchLook, pz + rightZ * shoulderOffset);
    this.camera.lookAt(_vec3B);
    this.applyCameraShakeOffset();
  }

  /**
   * What pressing interact would do, in the same order handleInteractKey tries
   * it. This is what the touch button shows; the key and the button run the
   * same method, so they cannot drift apart.
   */
  private currentInteract(
    interiorPrompt: HudSnapshot['interiorPrompt'],
    restaurantPrompt: HudSnapshot['nearbyRestaurantPrompt'],
    missionPrompt: HudSnapshot['availableMissionPrompt'],
  ): HudSnapshot['interact'] {
    if (this.campaignEndingActive) return null;
    if (this.drivenVehicle) return null;
    if (this.liftZone() !== 0) {
      return { kind: 'lift', label: { en: 'Service lift', ar: 'المصعد' } };
    }
    if (this.stealth && this.stealthStage === 'in' && this.mission09FileInReach()) {
      return { kind: 'file', label: { en: 'Take the file', ar: 'خد الملف' } };
    }
    if (interiorPrompt && interiorPrompt.options.length > 0) {
      return { kind: 'shop', label: { en: 'Enter', ar: 'ادخل' } };
    }
    if (restaurantPrompt) {
      return { kind: 'food', label: { en: 'Eat', ar: 'كل' } };
    }
    if (missionPrompt && !this.activeMission) {
      // A ring he has finished offers the replay it actually is. "Start
      // mission" on a finished mission is the game telling him the story is
      // still waiting when it is not.
      if (missionPrompt.isReplay) {
        return { kind: 'replay', label: { en: 'Replay mission', ar: 'أعد المهمة' } };
      }
      return { kind: 'mission', label: { en: 'Start mission', ar: 'ابدأ المهمة' } };
    }
    return null;
  }

  private emitHud() {
    // The world is built in slices now, so a HUD emit can arrive before the
    // city exists. Nothing to show yet; buildWorld emits when it is done.
    if (!this.city) return;
    this.sendMissionOrderToPhone();
    const px = this.getPlayerPosX();
    const pz = this.getPlayerPosZ();

    // A vehicle prompt only makes sense outdoors. Standing in the hospital
    // corridor it used to offer the police car parked out on the street.
    const playerIndoors = this.pointInsideBuilding(px, this.playerY + 1.0, pz);
    let nearbyVehiclePrompt: string | null = null;
    if (!this.drivenVehicle && !playerIndoors && !this.stealth) {
      // Kerbside cars count too. Entering one has worked since they became
      // vehicles, but the prompt only ever looked at the driving list, so the
      // twenty-three parked saloons were enterable and never advertised - the
      // player had to guess, and on a keyboard the guess is a key he was never
      // shown.
      for (const v of [...this.vehicles, ...this.parkedCars]) {
        if (!v.exploded && Math.hypot(v.x - px, v.z - pz) < 4.8) {
          nearbyVehiclePrompt = v.name;
          break;
        }
      }
    }

    // Mission 9 is a stealth attempt: the shop panel and its "enter" prompt
    // have no business covering the middle of the screen while he is sneaking.
    const interiorPrompt = this.stealth ? null : this.getActiveInteriorPrompt();

    let nearbyRestaurantPrompt: HudSnapshot['nearbyRestaurantPrompt'] = null;
    if (!this.drivenVehicle && !interiorPrompt) {
      for (const r of this.city.restaurants) {
        if (Math.hypot(r.x - px, r.z - pz) < 3.4) {
          nearbyRestaurantPrompt = { name: r.name, cost: r.cost, heal: r.heal };
          break;
        }
      }
    }

    this.aimTargetScreen = null;
    if (this.aimTarget) {
      _vec3A.set(this.aimTarget.x, this.aimTarget.y, this.aimTarget.z).project(this.camera);
      if (_vec3A.z < 1) {
        const sx = _vec3A.x * 0.5 + 0.5;
        const sy = 0.5 - _vec3A.y * 0.5;
        if (sx > 0.02 && sx < 0.98 && sy > 0.02 && sy < 0.98) {
          this.aimTargetScreen = { x: sx, y: sy };
        }
      }
    }

    // Where the player's own body sits on screen. A guard standing right in
    // front of him projects onto his head, and the name chip for that guard was
    // drawn there too - a red "شرطي" sitting on Kimo's own head, which reads as
    // a label on the player. The HUD moves the name clear of this box.
    this.playerScreenBox = null;
    if (!this.drivenVehicle) {
      _vec3B.set(px, this.playerY + 1.78, pz).project(this.camera);
      const headX = _vec3B.x * 0.5 + 0.5;
      const headY = 0.5 - _vec3B.y * 0.5;
      _vec3B.set(px, this.playerY + 0.02, pz).project(this.camera);
      const footY = 0.5 - _vec3B.y * 0.5;
      const bodyH = footY - headY;
      if (headY > -0.3 && footY < 1.3 && bodyH > 0.01) {
        const halfW = bodyH * 0.17;
        this.playerScreenBox = { left: headX - halfW, right: headX + halfW, top: headY, bottom: footY };
      }
    }

    // Where the next thing to do is. The mission ring is a flat 2.5 m decal on
    // the road: from the spawn point it sits in the top strip of a phone
    // screen, under the HUD row, and the minimap is 88 px. This is the line
    // that says which way to walk. Bearing is relative to where the camera is
    // looking, so the arrow turns with the view instead of pointing at a
    // compass direction.
    let nextSpot: HudSnapshot['nextSpot'] = null;
    if (!this.activeMission && !this.campaignEndingActive && this.city) {
      // A finished mission keeps its ring so it can be replayed, but it must not
      // own the arrow once there is something new to do. After the café
      // conversation the prelude's ring is still the nearest one, so the arrow
      // pointed at a mission that only answers "already done" and Kareem could
      // not tell where the game wanted him to go. A new mission wins; the
      // finished ring is used only when there is nothing new at all.
      let best: { m: MissionSpot; d: number } | null = null;
      let bestDone: { m: MissionSpot; d: number } | null = null;
      const nextUp = this.nextMissionSpot();
      if (nextUp) {
        best = { m: nextUp.spot, d: nextUp.distance };
      } else {
        for (const m of this.city.missionSpots) {
          if (!missionIsUnlocked(m.id, this.completedMissionIds)) continue;
          const d = Math.hypot(m.x - px, m.z - pz);
          const finished = this.completedMissionIds.includes(m.id);
          const target = finished ? bestDone : best;
          if (!target || d < target.d) {
            if (finished) bestDone = { m, d };
            else best = { m, d };
          }
        }
        best = best ?? bestDone;
      }
      if (best) {
        let bearing = Math.atan2(best.m.x - px, best.m.z - pz) - (this.cameraOrbitYaw + Math.PI);
        while (bearing > Math.PI) bearing -= Math.PI * 2;
        while (bearing < -Math.PI) bearing += Math.PI * 2;
        nextSpot = {
          title: this.language === 'ar' ? best.m.title.ar : best.m.title.en,
          distance: best.d,
          bearing,
          x: best.m.x,
          z: best.m.z,
        };
      }
    }

    let availableMissionPrompt: HudSnapshot['availableMissionPrompt'] = null;
    if (!this.activeMission && !this.campaignEndingActive) {
      // Same rule as the arrow: a mission he has not played wins over one he
      // has. When the only ring in reach is finished, the card says where the
      // next mission is, because standing there reading "already done" is the
      // exact moment he got stuck.
      let fresh: MissionSpot | null = null;
      let finished: MissionSpot | null = null;
      for (const m of this.city.missionSpots) {
        // A locked marker used to advertise "Start mission" and then refuse, or
        // do nothing at all. If it cannot start, it says nothing.
        if (!missionIsUnlocked(m.id, this.completedMissionIds)) continue;
        if (Math.hypot(m.x - px, m.z - pz) >= 5.2) continue;
        if (this.completedMissionIds.includes(m.id)) {
          if (!finished) finished = m;
          continue;
        }
        fresh = m;
        break;
      }
      const spot = fresh ?? finished;
      if (spot) {
        // The story marker used to advertise its own hardcoded copy, so it
        // promised 1,500 for a mission that pays 900 and never changed after
        // a chapter ended. Show what pressing E will actually launch.
        const shown = spot.isStory ? this.storyMissionPrompt() : { title: spot.title, reward: spot.reward };
        let hint: { en: string; ar: string } | undefined;
        if (!fresh) {
          let next: { m: MissionSpot; d: number } | null = null;
          for (const m of this.city.missionSpots) {
            if (!missionIsUnlocked(m.id, this.completedMissionIds)) continue;
            if (this.completedMissionIds.includes(m.id)) continue;
            const d = Math.hypot(m.x - px, m.z - pz);
            if (!next || d < next.d) next = { m, d };
          }
          if (next) {
            const metres = Math.round(next.d);
            hint = {
              en: `Done. Next: ${next.m.title.en}, ${metres} m away`,
              ar: `خلصت دي. الجاية: ${next.m.title.ar} · على بعد ${metres} م`,
            };
          } else if (this.campaignComplete) {
            // The last ring of a finished campaign. There is no next mission,
            // and the card must not read like the start of one.
            hint = {
              en: 'The campaign is complete. This is a replay.',
              ar: 'الحملة خلصت. دي إعادة للمهمة.',
            };
          }
        }
        availableMissionPrompt = {
          title: shown.title,
          reward: shown.reward,
          isStory: spot.isStory,
          isCoop: spot.isCoop,
          // Only a ring he has finished can offer a replay. A new mission is a
          // mission, and calling it one would be a lie in the other direction.
          ...(fresh ? {} : { isReplay: true }),
          ...(hint ? { hint } : {}),
        };
      }
    }

    const blips: MinimapBlip[] = [];
    this.vehicles.forEach((v) => {
      if (v === this.drivenVehicle || v.exploded) return;
      blips.push({
        x: v.x,
        z: v.z,
        type: v.isTank ? 'tank' : v.kind === 'heli' ? 'heli' : v.isPolice && !v.isTraffic ? 'police' : 'vehicle',
      });
    });
    this.peds.forEach((ped) => {
      if (!ped.dead && (ped.isHostile || ped.isPolice)) {
        blips.push({ x: ped.x, z: ped.z, type: ped.isPolice ? 'police' : 'hostile' });
      }
    });
    this.policeHelis.forEach((h) => {
      if (!h.crashed) {
        blips.push({ x: h.x, z: h.z, type: 'heli' });
      }
    });
    if (this.buddyNpc) {
      blips.push({
        x: this.drivenVehicle && this.buddyActive ? px : this.buddyNpc.x,
        z: this.drivenVehicle && this.buddyActive ? pz : this.buddyNpc.z,
        type: 'buddy',
      });
    }
    this.city.interiors.forEach((interior) => {
      blips.push({
        x: interior.doorSpot.x,
        z: interior.doorSpot.z,
        type: interior.isSafehouse
          ? 'house'
          : interior.kind === 'police'
            ? 'policeStation'
            : interior.kind === 'hospital'
              ? 'hospital'
              : 'shop',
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
      // The next one is marked on top of the rest: on a map with every ring on
      // it, the ring the game is asking for is the only one that has to be
      // findable at a glance.
      if (nextSpot) blips.push({ x: nextSpot.x, z: nextSpot.z, type: 'next' });
    } else if (this.missionTargets[this.missionCheckpointsDone]) {
      const t = this.missionTargets[this.missionCheckpointsDone];
      blips.push({ x: t.x, z: t.z, type: 'target' });
    }

    // The card owns the screen: the map behind it has nothing to point at.
    if (this.campaignEndingActive) blips.length = 0;

    const interactNow = this.currentInteract(interiorPrompt, nearbyRestaurantPrompt, availableMissionPrompt);
    if (interactNow) {
      this.lastInteract = interactNow;
      this.interactHoldTimer = 0.8;
    }
    const interact = interactNow ?? (this.interactHoldTimer > 0 ? this.lastInteract : null);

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
      damageFlash: Math.min(1, this.damageFlashTimer / 0.35),
      activeWeapon: this.activeWeapon,
      radioStation: this.radioStation,
      timeOfDay: this.timeOfDay,
      storyChapter: this.storyChapter,
      buddyActive: this.buddyActive,
      completedMissionIds: [...this.completedMissionIds],
      activeMission: this.activeMission ? { ...this.activeMission } : null,
      alarm: this.stealth ? { level: this.stealth.alarm.level, state: this.stealth.alarm.state } : null,
      availableMissionPrompt,
      nextSpot,
      nearbyRestaurantPrompt,
      interact,
      nearbyVehiclePrompt,
      insideBuildingName: this.currentInterior?.name ?? null,
      interiorPrompt,
      aimLocked: Boolean(this.aimTarget),
      aimTargetName: this.aimTarget?.label ?? null,
      aimTargetScreen: this.aimTargetScreen,
      playerScreenBox: this.playerScreenBox,
      isAiming: this.isAimActive(),
      driveCamMode: this.driveCamMode,
      activeCheats: Array.from(this.activeCheats),
      bannerMessage: this.bannerMessage,
      subtitle: this.subtitle,
      playerX: px,
      playerZ: pz,
      playerYaw: this.playerYaw,
      blips,
      buildingsForMap: this.city.buildings,
      isWasted: this.isWasted,
      cinematic: this.film !== null,
      campaignEnding: this.campaignEndingOnCard
        ? {
            missionsDone: campaignMissionsDone(this.completedMissionIds),
            missionsTotal: CAMPAIGN_MISSION_TOTAL,
          }
        : null,
      stats: { ...this.stats },
    });
  }

  public dispose() {
    this.disposed = true;
    this.buildErrorEl?.remove();
    this.buildErrorEl = null;
    // A film that is on screen when the view goes away must not leave the
    // overlay up or a voice playing.
    this.film = null;
    closeCinema();
    this.triggerAutoSave();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    soundEngine.stopEngine();
    soundEngine.setPoliceSiren(false);

    this.postFx?.dispose();
    this.postFx = null;
    this.sky?.dispose();
    this.reflection?.dispose();
    this.reflection = null;

    // Properly dispose pooled geometries, materials, and all textures to prevent memory leaks.
    // Everything below is built by the world build, so a view that goes away
    // before the build finishes has nothing to release. That path never ran
    // before the opening film started building a world at mount: React's dev
    // double-mount disposed a half-built engine, dereferenced the city and the
    // textures, and took the app down with no error boundary above it.
    this.sharedParticleGeo?.dispose();
    this.sharedBulletGeo?.dispose();
    this.sharedRocketGeo?.dispose();
    this.sharedFireballGeo?.dispose();
    this.sharedShockRingGeo?.dispose();
    this.particlePool.forEach((p) => (p.mesh.material as THREE.Material).dispose());
    this.projectilePool.forEach((p) => (p.mesh.material as THREE.Material).dispose());
    this.shockwavePool.forEach((s) => {
      (s.fireball.material as THREE.Material).dispose();
      (s.ring.material as THREE.Material).dispose();
    });
    this.city?.pool.dispose();
    this.textures?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
