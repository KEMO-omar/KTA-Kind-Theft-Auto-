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
  const smallScreen = Math.min(window.screen.width, window.screen.height) <= 500;
  const mobile = coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  if (mobile) {
    if (smallScreen || cores < 8) return 'low';
    return memory !== undefined && memory >= 6 ? 'medium' : 'low';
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

/**
 * Watches frame times and steps the profile down (then back up) so the game
 * keeps its frame rate on devices that choke on the heavy passes.
 *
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
    this.timer += dt;
    this.samples.push(fps);
    if (this.timer < 1.5) return;

    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    this.samples.length = 0;
    this.timer = 0;

    if (avg < 42 && this.downSteps < 4) {
      this.downSteps++;
      this.goodTime = 0;
      this.stepDown();
    } else if (avg > 57 && this.upSteps < MAX_UP_STEPS) {
      this.goodTime += 1.5;
      if (this.goodTime > 8) {
        this.goodTime = 0;
        this.upSteps++;
        this.stepUp();
      }
    } else {
      this.goodTime = 0;
    }
  }

  private stepDown() {
    const p = this.profile;
    if (p.renderScale > 0.8) {
      p.renderScale = Math.max(0.7, p.renderScale - 0.15);
    } else if (p.planarReflection) {
      p.planarReflection = false;
    } else if (p.motionBlur) {
      p.motionBlur = false;
    } else if (p.godRays) {
      p.godRays = false;
    } else if (p.msaa > 0) {
      p.msaa = 0;
    } else {
      p.postFx = false;
    }
    this.onChange(p);
  }

  private stepUp() {
    const p = this.profile;
    if (!p.postFx) {
      p.postFx = true;
    } else if (p.msaa === 0) {
      p.msaa = 2;
    } else if (!p.godRays) {
      p.godRays = true;
    } else if (!p.motionBlur) {
      p.motionBlur = true;
    } else if (p.renderScale < 1) {
      p.renderScale = Math.min(1, p.renderScale + 0.15);
    } else if (!p.planarReflection && !this.handheld) {
      p.planarReflection = true;
    }
    this.onChange(p);
  }
}
