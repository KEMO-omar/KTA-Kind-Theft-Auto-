/**
 * Quality tiers + runtime adaptation.
 *
 * The game has to stay smooth on a phone, so every heavy visual feature is
 * gated here. The tier is picked from the device, can be forced with
 * `?quality=low|medium|high`, and then walks down (or back up) on its own when
 * the measured frame rate says the device cannot hold the current settings.
 */

export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityProfile {
  tier: QualityTier;
  /** Internal render resolution multiplier (1 = native pixel ratio). */
  renderScale: number;
  /**
   * Ceiling on the canvas pixel ratio. The renderer used to force 1 on every
   * handheld, which on a 1.5 or 3 DPR phone throws away most of the screen's
   * real pixels and reads as pixelated. The cap is per tier, and the adaptive
   * stepper can drop it back to 1 when the device cannot hold the frame.
   */
  pixelRatioCap: number;
  /** HDR post pipeline: bloom + god rays + color grading + motion blur. */
  postFx: boolean;
  bloom: boolean;
  godRays: boolean;
  grading: boolean;
  motionBlur: boolean;
  /** Mirrored camera render for the sea surface. */
  planarReflection: boolean;
  reflectionScale: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Extra geometry segments on hero models (cars, characters, foliage). */
  highPoly: boolean;
  /** Geometry detail multiplier for procedural models. */
  modelDetail: number;
  decals: boolean;
  instancing: boolean;
  /** Vertex displacement on the sea surface. */
  displacement: boolean;
  normalMaps: boolean;
  /** Additive glow quads on street lamps / neon signs. */
  volumetricLamps: boolean;
  particleScale: number;
  /** Multisample count for the HDR scene target. */
  msaa: number;
  adaptive: boolean;
}

function baseProfile(tier: QualityTier): QualityProfile {
  if (tier === 'high') {
    return {
      tier,
      renderScale: 1,
      pixelRatioCap: 1.5,
      postFx: true,
      bloom: true,
      godRays: true,
      grading: true,
      motionBlur: true,
      planarReflection: true,
      reflectionScale: 0.5,
      shadows: true,
      shadowMapSize: 2048,
      highPoly: true,
      modelDetail: 2,
      decals: true,
      instancing: true,
      displacement: true,
      normalMaps: true,
      volumetricLamps: true,
      particleScale: 1,
      msaa: 4,
      adaptive: true,
    };
  }
  if (tier === 'medium') {
    return {
      tier,
      renderScale: 0.9,
      pixelRatioCap: 1.25,
      postFx: true,
      bloom: true,
      godRays: true,
      grading: true,
      motionBlur: true,
      planarReflection: false,
      reflectionScale: 0.35,
      shadows: true,
      shadowMapSize: 1024,
      highPoly: false,
      modelDetail: 1,
      decals: true,
      instancing: true,
      displacement: true,
      normalMaps: true,
      volumetricLamps: true,
      particleScale: 0.8,
      msaa: 2,
      adaptive: true,
    };
  }
  return {
    tier,
    renderScale: 0.75,
    pixelRatioCap: 1,
    postFx: true,
    bloom: true,
    godRays: false,
    grading: true,
    motionBlur: false,
    planarReflection: false,
    reflectionScale: 0.25,
    shadows: false,
    shadowMapSize: 512,
    highPoly: false,
    modelDetail: 1,
    decals: true,
    instancing: true,
    displacement: false,
    normalMaps: false,
    volumetricLamps: false,
    particleScale: 0.6,
    msaa: 0,
    adaptive: true,
  };
}

function requestedTier(): QualityTier | 'auto' {
  try {
    const param = new URLSearchParams(window.location.search).get('quality');
    if (param === 'low' || param === 'medium' || param === 'high') return param;
    const stored = window.localStorage.getItem('kta-quality');
    if (stored === 'low' || stored === 'medium' || stored === 'high') return stored;
  } catch {
    /* private mode / no window */
  }
  return 'auto';
}

export function detectTier(isSoftwareGl: boolean): QualityTier {
  const forced = requestedTier();
  if (forced !== 'auto') return forced;
  if (isSoftwareGl) return 'low';

  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const cores = nav.hardwareConcurrency || 4;
  // Chrome does not report deviceMemory on Android at all. Reading the missing
  // value as 8 GB promoted every Android device - the tablet included - to the
  // medium tier, which keeps MSAA, god rays, motion blur, displacement, normal
  // maps and volumetric lamps on. A handheld now starts at the cheap tier and
  // earns its way up: AdaptiveQuality measures real frame times and steps up
  // when the device holds them, which is better evidence than a memory hint the
  // platform never sends.
  const memory = nav.deviceMemory;
  const mobile = coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  if (mobile) {
    // Chrome does not report deviceMemory on Android, so the old `?? 8` handed
    // every Android device the medium tier on a guess. The core count is the one
    // capacity signal Chrome reports honestly, so it decides: eight cores or
    // more starts at medium and the governor takes it down if the device cannot
    // hold it, anything less starts where it belongs. Small screens are no
    // longer a special case - a 360x640 phone draws a fraction of a tablet's
    // pixels, so pixels are not what makes it weak.
    return cores >= 8 ? 'medium' : 'low';
  }
  return cores >= 8 && (memory ?? 8) >= 8 ? 'high' : 'medium';
}

/**
 * True on a phone or a tablet.
 *
 * Read from what the device can do, not from its name: a coarse pointer, a
 * real touch screen, and a screen whose short side is a hand's width. A
 * desktop with a touch screen and a large display stays desktop.
 */
export function isHandheldDevice(): boolean {
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const touch = (navigator.maxTouchPoints || 0) > 0;
    const shortSide = Math.min(window.screen?.width ?? 0, window.screen?.height ?? 0);
    return coarse && touch && shortSide > 0 && shortSide <= 900;
  } catch {
    return false;
  }
}

export function createQualityProfile(isSoftwareGl: boolean, handheld = false): QualityProfile {
  const profile = baseProfile(detectTier(isSoftwareGl));
  const forced = requestedTier() !== 'auto';
  // ?shadows=1 keeps shadow maps on even when the GPU looks like software
  // rendering (used for visual checks and for weak-but-capable devices).
  let forceShadows = false;
  try {
    forceShadows = new URLSearchParams(window.location.search).get('shadows') === '1';
  } catch {
    /* no window */
  }
  if (forceShadows) profile.shadows = true;
  // A phone's GPU spends more on one shadow map than on the whole street: the
  // sun's shadow pass re-draws every caster into a 1024 map every frame, and on
  // a handheld that is the first thing to go. ?shadows=1 still forces them on
  // for a visual check.
  if (handheld && !forceShadows) {
    profile.shadows = false;
    profile.shadowMapSize = 512;
  }
  if (isSoftwareGl && !forced) {
    profile.postFx = false;
    profile.planarReflection = false;
    profile.shadows = false;
  }
  if (forceShadows) profile.shadows = true;
  return profile;
}

/**
 * How many times the profile may climb back up. A device that starts on the
 * cheap tier and holds the frame rate earns the next one; the cap stops a
 * device that only just clears the bar from climbing to the top and falling
 * back down forever.
 */
const MAX_UP_STEPS = 4;

/** How many times the profile may step down. */
const MAX_DOWN_STEPS = 5;

/** Average frame rate over one window that means "this device is struggling". */
const DOWN_FPS = 45;

/**
 * Average frame rate that means "this device has room again".
 *
 * It used to be 57, which left a dead band: a device that dropped to 0.9 and
 * then settled at 50 fps could never climb back, so one bad moment early in a
 * session made the whole session soft. 50 against a drop threshold of 45 is a
 * wide enough gap that a 1.5 s window cannot flip on noise, and the cooldown
 * plus the flap lock below bound what the gap does not.
 */
const UP_FPS = 50;

/** How long above UP_FPS before the profile climbs a step. */
const UP_DWELL_MS = 4000;

/** No climb within this long of a drop, so a fresh step is not undone at once. */
const UP_COOLDOWN_MS = 6000;

/** A drop this soon after a climb is a flap, not a real change in load. */
const FLAP_WINDOW_MS = 30000;

/** How long a flapping device is held still before it gets one more attempt. */
const FLAP_LOCK_MS = 60000;

/**
 * The normal resolution floor.
 *
 * A device that is merely slow never renders below this: the ladder spends
 * effects first, and turning post-processing off is what restores sharpness,
 * because with postFx off the scene goes straight to the canvas at 1:1 instead
 * of into a scaled HDR target.
    } else if (p.pixelRatioCap > 1) {
      // Before the post pipeline goes, give up the extra pixels: a slightly
      // softer picture beats no bloom at all, and this is the same lever the
      // renderer uses for clarity.
      p.pixelRatioCap = 1;
 */
const RENDER_FLOOR = 0.85;

/**
 * The emergency floor, for a device that is not slow but dying.
 *
 * Below 20 fps the ladder is out of cheap things to give up, so it takes
 * resolution - the only lever that scales with how far gone the device is.
 */
const EMERGENCY_FPS = 20;
const EMERGENCY_SCALE = 0.7;

/**
 * Watches frame times and steps the profile down (then back up) so the game
 * keeps its frame rate on devices that choke on the heavy passes.
 *
    } else if (p.pixelRatioCap < 1.25) {
      p.pixelRatioCap = 1.25;
 * Before trusting any fps this game ever printed, read this: until December
 * 2026 the engine fed this class a value that could never fall below 20. The
 * frame-rate counter accumulated the physics delta, which is clamped to 50 ms
 * so a stalled tab does not teleport the world, so a device running at 0.9 fps
 * reported 22.98 and this class believed it - the one device that needed the
 * load cut never asked for it. Every judgement of the form "it runs fine, the
 * counter says 23" made on a struggling phone was wrong. The engine now hands
 * this class wall-clock time.
 */
export class AdaptiveQuality {
  public profile: QualityProfile;
  private samples: number[] = [];
  private timer = 0;
  private goodTime = 0;
  private downSteps = 0;
  private upSteps = 0;
  /**
   * Time on this class's own clock, accumulated from the deltas it is handed,
   * not from performance.now(). The window is measured in game time, so the
   * cooldowns have to be too: it also means the ladder can be simulated.
   */
  private elapsedMs = 0;
  private lastDownAt = 0;
  private lastUpAt = 0;
  private flaps = 0;
  private lockedUntil = 0;
  private onChange: (profile: QualityProfile) => void;

  /** True on a phone or tablet, where a mirrored sea pass is never worth it. */
  private handheld: boolean;

  constructor(profile: QualityProfile, onChange: (profile: QualityProfile) => void, handheld = false) {
    this.profile = profile;
    this.onChange = onChange;
    this.handheld = handheld;
  }

  update(dt: number, fps: number) {
    if (!this.profile.adaptive) return;
    this.elapsedMs += dt * 1000;
    this.timer += dt;
    this.samples.push(fps);
    if (this.timer < 1.5) return;

    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    this.samples.length = 0;
    this.timer = 0;

    const now = this.elapsedMs;
    // A flapping device is held still for a minute, then gets one more attempt.
    // A second flap after that is not a transient - it is what the device does -
    // so the profile freezes where it is instead of fighting it all session.
    if (this.lockedUntil && now < this.lockedUntil) return;

    if (avg < DOWN_FPS && this.downSteps < MAX_DOWN_STEPS) {
      this.downSteps++;
      this.goodTime = 0;
      if (this.lastUpAt && now - this.lastUpAt < FLAP_WINDOW_MS) {
        this.flaps++;
        if (this.flaps >= 2) this.lockedUntil = Number.POSITIVE_INFINITY;
        else this.lockedUntil = now + FLAP_LOCK_MS;
        this.flaps = 0;
      }
      this.lastDownAt = now;
      this.stepDown(avg);
    } else if (avg > UP_FPS && this.upSteps < MAX_UP_STEPS && now - this.lastDownAt > UP_COOLDOWN_MS) {
      this.goodTime += 1500;
      if (this.goodTime >= UP_DWELL_MS) {
        this.goodTime = 0;
        this.upSteps++;
        this.lastUpAt = now;
        this.stepUp();
      }
    } else {
      this.goodTime = 0;
    }
  }

  /**
   * Give up the thing nobody notices before the thing everybody notices.
   *
   * Resolution used to be the first thing sacrificed and the last restored, so a
   * phone that was a little short came back looking soft - and stayed soft,
   * because the recovery threshold was out of reach. The order is now effects
   * first, resolution last, and resolution only in an emergency.
   *
   * A step from 0.9 to 0.85 would be 5.6% of the pixels, about 2% of a frame:
   * not worth any softness at all, which is why there is no ordinary
   * resolution step. Turning post-processing off is the step that sharpens,
   * because the scene then goes straight to the canvas at 1:1 instead of into
   * a scaled HDR target.
   */
  private stepDown(avg: number) {
    const p = this.profile;
    if (avg < EMERGENCY_FPS && p.renderScale > EMERGENCY_SCALE) {
      p.renderScale = EMERGENCY_SCALE;
    } else if (p.motionBlur) {
      p.motionBlur = false;
    } else if (p.godRays) {
      p.godRays = false;
    } else if (p.msaa > 0) {
      p.msaa = 0;
    } else if (p.postFx) {
      p.postFx = false;
    } else if (p.planarReflection) {
      p.planarReflection = false;
    }
    this.onChange(p);
  }

  /**
   * The mirror image: resolution comes back first, effects last.
   */
  private stepUp() {
    const p = this.profile;
    if (p.renderScale < RENDER_FLOOR) {
      p.renderScale = RENDER_FLOOR;
    } else if (!p.postFx && p.renderScale >= RENDER_FLOOR) {
      p.postFx = true;
    } else if (p.msaa === 0) {
      p.msaa = 2;
    } else if (!p.godRays) {
      p.godRays = true;
    } else if (!p.motionBlur) {
      p.motionBlur = true;
    } else if (!p.planarReflection && !this.handheld) {
      p.planarReflection = true;
    }
    this.onChange(p);
  }
}
