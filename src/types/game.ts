import type { PhoneSnapshot } from '../phone/messages';

export type Language = 'ar' | 'en';

export type TimeOfDay = 'sunset' | 'day' | 'night';

export type VehicleKind =
  | 'sports'
  | 'muscle'
  | 'police'
  | 'taxi'
  | 'suv'
  | 'bike'
  | 'tank'
  | 'heli'
  | 'hatch'
  | 'pickup'
  | 'minibus'
  | 'tuktuk'
  | 'sedan';

export type WeaponId = 'melee' | 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'rpg';

export type RadioStationId = 'off' | 'cairo' | 'synthwave' | 'funk';

export type CharacterId =
  | 'kimo'
  | 'aseela'
  | 'abqarino'
  | 'tarek'
  | 'tamer'
  | 'refai'
  | 'mostashar'
  | 'selim'
  | 'bilal';

export interface CharacterProfile {
  id: CharacterId;
  /** Offered as a starting lead. Others stay in the world but are not pickable. */
  selectable?: boolean;
  name: { en: string; ar: string };
  title: { en: string; ar: string };
  bio: { en: string; ar: string };
  perk: { en: string; ar: string };
  /** The face, for the small circles (phone threads). Square crop of the card art. */
  portraitUrl?: string;
  /** The full card art for the character pick stage. Falls back to portraitUrl. */
  cardUrl?: string;
  accentHex: string;
  outfitColors: {
    jacket: number;
    shirt: number;
    pants: number;
    skin: number;
    hair: number;
    sunglasses: boolean;
  };
  stats: {
    speedMultiplier: number;
    handlingMultiplier: number;
    maxHealth: number;
    cashBonus: number;
    damageMultiplier?: number;
  };
  displayStats: {
    speed: number;
    style: number;
    toughness: number;
  };
}

export interface MissionInfo {
  id: string;
  title: { en: string; ar: string };
  objective: { en: string; ar: string };
  progress: number;
  total: number;
  /**
   * What the counter at the top of the screen calls the thing it counts:
   * «ملف» for the one file mission 9 wants, «العصابة» for a crew to take down.
   *
   * The objective is a sentence and a sentence does not fit over the play area;
   * this is the two words of it that do. Absent means the mission counts
   * something with no name worth printing, and the counter shows the numbers
   * alone rather than inventing a word for them.
   */
  counterLabel?: { en: string; ar: string };
  timeLeft: number;
  rewardCash: number;
  isStory?: boolean;
  isCoop?: boolean;
}

export type DriveCameraMode = 'chase' | 'wide' | 'hood';

export interface ShopOption {
  id: string;
  label: { en: string; ar: string };
  cost: number;
  effectLabel: { en: string; ar: string };
}

export interface InteriorInteractPrompt {
  shopId: string;
  shopName: { en: string; ar: string };
  roleTitle: { en: string; ar: string };
  isSafehouse?: boolean;
  options: ShopOption[];
}

export interface MinimapBlip {
  x: number;
  z: number;
  type:
    | 'vehicle'
    | 'police'
    | 'tank'
    | 'mission'
    | 'pickup'
    | 'target'
    | 'hostile'
    | 'story'
    | 'food'
    | 'buddy'
    | 'coop'
    | 'house'
    | 'shop'
    | 'policeStation'
    | 'hospital'
    | 'heli'
    /**
     * The mission the game wants him to do next, while nothing is running.
     *
     * Its own type, not just another mission dot: on a map with a dozen rings
     * on it, the one the game is asking for has to be the one he can find
     * without reading every label.
     */
    | 'next';
}

export interface DialogueSubtitle {
  speaker: string;
  text: string;
  color: string;
}

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  armor: number;
  cash: number;
  respect: number;
  level: number;
  wantedStars: number;
  inVehicle: boolean;
  vehicleName: string;
  vehicleKind: VehicleKind | null;
  vehicleSpeedKmh: number;
  vehicleHp: number;
  activeWeapon: WeaponId;
  radioStation: RadioStationId;
  timeOfDay: TimeOfDay;
  storyChapter: number;
  buddyActive: boolean;
  completedMissionIds: string[];
  activeMission: MissionInfo | null;
  /**
   * The alarm, while a stealth mission is running: how far it has counted and
   * whether it has started ringing. Null when no mission is watching.
   */
  alarm: { level: number; state: 'calm' | 'counting' | 'ringing' } | null;
  availableMissionPrompt: {
    title: { en: string; ar: string };
    reward: number;
    isStory?: boolean;
    isCoop?: boolean;
    /**
     * A ring he has already finished. The card says so and offers a replay
     * instead of pretending the mission is still waiting to be started: a
     * "Start mission" on the last ring of the campaign is the game telling him
     * the story is not over when it is.
     */
    isReplay?: boolean;
    /**
     * A second line for the card when the ring in reach is one he has already
     * played: where the next unplayed mission is. Absent when the mission the
     * card offers is a new one, and absent when there is no next one at all.
     */
    hint?: { en: string; ar: string };
  } | null;
  nearbyRestaurantPrompt: { name: { en: string; ar: string }; cost: number; heal: number } | null;
  /**
   * What the interact key would do right now, for the touch control. Null when
   * there is nothing to interact with, so the button never sits there doing
   * nothing. Held for a moment after the target goes, so it does not flicker
   * as the player walks past a door.
   */
  interact: { kind: 'lift' | 'shop' | 'food' | 'mission' | 'replay' | 'file'; label: { en: string; ar: string } } | null;
  nearbyVehiclePrompt: string | null;
  insideBuildingName: { en: string; ar: string } | null;
  interiorPrompt: InteriorInteractPrompt | null;
  aimLocked: boolean;
  /**
   * The nearest mission the player can start, while nothing is running. The
   * ring on the road is invisible from the spawn point - a 2.5 m decal at 17 m
   * lands in the top strip of a phone screen - so the HUD says where it is.
   */
  nextSpot: { title: string; distance: number; bearing: number; x: number; z: number } | null;
  aimTargetName: string | null;
  aimTargetScreen: { x: number; y: number } | null;
  /**
   * Where the player's own body is on screen, in 0..1 units. A guard standing
   * right in front of him projects onto his head, and a name chip drawn there
   * reads as a label on the player instead of on the guard.
   */
  playerScreenBox: { left: number; right: number; top: number; bottom: number } | null;
  isAiming: boolean;
  driveCamMode: DriveCameraMode;
  damageFlash: number;
  activeCheats: string[];
  bannerMessage: { text: string; tone: 'gold' | 'info' | 'alert' | 'success' } | null;
  subtitle: DialogueSubtitle | null;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  blips: MinimapBlip[];
  buildingsForMap: Array<{ x: number; z: number; w: number; d: number; isHouse?: boolean }>;
  isWasted: boolean;
  /** True while a mission film is on screen: the game HUD steps out of it. */
  cinematic: boolean;
  /**
   * The end of the campaign, while its card is on screen. Null the rest of the
   * time. The card is the only thing the player can act on while it is up.
   */
  campaignEnding: { missionsDone: number; missionsTotal: number } | null;
  stats: {
    missionsDone: number;
    carsDriven: number;
    takedowns: number;
    stuntsLanded: number;
  };
}

export interface SavedGameState {
  version: number;
  characterId: CharacterId;
  cash: number;
  respect: number;
  level: number;
  health: number;
  armor: number;
  activeWeapon: WeaponId;
  radioStation: RadioStationId;
  timeOfDay: TimeOfDay;
  storyChapter: number;
  completedMissionIds: string[];
  playerX: number;
  playerZ: number;
  stats: HudSnapshot['stats'];
  /** Cheat toggles that were on when the game was saved, restored on load. */
  activeCheats?: string[];
  /** The mission that was running at save time, so a reload does not lose it. */
  activeMissionId?: string | null;
  /** How far through that mission the player was, so a reload does not reset it. */
  activeMissionProgress?: number;
  /** Seconds left on the mission clock at save time. */
  activeMissionTimeLeft?: number;
  /** Checkpoints already reached, which is what the progress counts. */
  activeMissionCheckpointsDone?: number;
  /** The phone: its threads and the messages in them, so a reload keeps them. */
  phone?: PhoneSnapshot;
  /**
   * The campaign is finished: all twelve missions are done.
   *
   * Absent on a save written before the end existed. The loader works it out
   * from `completedMissionIds` in that case, so a player who finished the story
   * on an older build still gets the ending once.
   */
  campaignComplete?: boolean;
  /**
   * The end card has been shown - played through, or dismissed - and must never
   * repeat. Written when it ends, not when it starts: a game closed in the
   * middle of the ending shows it again, which is the point.
   */
  campaignEndingShown?: boolean;
  savedAt: number;
}
