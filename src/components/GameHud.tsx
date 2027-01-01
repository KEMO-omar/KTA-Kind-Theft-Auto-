import React, { useEffect, useState, useSyncExternalStore } from 'react';
import {
  Camera,
  Car,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  Flame,
  Gamepad2,
  Heart,
  Home,
  Menu,
  Moon,
  Radio,
  Shield,
  ShoppingBag,
  Smartphone,
  Star,
  Sun,
  Sunset,
  Swords,
  Users,
  Utensils,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CharacterProfile, HudSnapshot, Language, WeaponId } from '../types/game';
import { STRINGS } from '../data/i18n';
import { MinimapCanvas } from './MinimapCanvas';
import { TouchControls } from './TouchControls';
import { PhoneButton } from './GamePhone';
import { phoneState, subscribePhone } from '../phone/messages';
import { soundEngine } from '../game/audio';
import { detectControlScheme, setControlScheme } from '../game/device';

interface GameHudProps {
  hud: HudSnapshot;
  character: CharacterProfile;
  language: Language;
  onPause: () => void;
  onOpenCheats: () => void;
  onCycleWeapon: (dir: 1 | -1) => void;
  onCycleRadio: () => void;
  onCycleTime: () => void;
  onToggleBuddy: () => void;
  onCycleDriveCam: () => void;
  onToggleAim: () => void;
  onExecuteShopOption: (shopId: string, optionId: string) => void;
  onRespawn: () => void;
  onToggleVehicle: () => void;
  onStartMission: () => void;
  onBuyFood: () => void;
  onTouchMove: (x: number, y: number, boost: boolean) => void;
  onTouchFire: (firing: boolean) => void;
  onTouchJumpOrDrift: (active: boolean) => void;
  onInteract: () => void;
}

const WEAPON_ICONS: Record<WeaponId, React.ComponentType<{ className?: string }>> = {
  melee: Swords,
  pistol: Crosshair,
  smg: Zap,
  shotgun: Flame,
  rifle: Crosshair,
  rpg: Flame,
};

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  character,
  language,
  onPause,
  onOpenCheats,
  onCycleWeapon,
  onCycleRadio,
  onCycleTime,
  onToggleBuddy,
  onCycleDriveCam,
  onToggleAim,
  onExecuteShopOption,
  onRespawn,
  onToggleVehicle,
  onStartMission,
  onBuyFood,
  onTouchMove,
  onTouchFire,
  onTouchJumpOrDrift,
  onInteract,
}) => {
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [showTouch, setShowTouch] = useState(() => detectControlScheme() === 'touch');
  const [showExtras, setShowExtras] = useState(false);

  // The phone panel owns the right thumb while it is open, so the action pad
  // fades out under it instead of sitting behind the panel.
  const phoneOpen = useSyncExternalStore(
    subscribePhone,
    () => phoneState().open,
    () => false,
  );

  // The two control sets are separate on purpose: whatever the HUD shows here
  // is also what the engine's own hints say, so a hint and the control it
  // points at can never disagree.
  useEffect(() => {
    setControlScheme(showTouch ? 'touch' : 'desktop');
  }, [showTouch]);

  // Landscape phones come in two heights that matter here: 390 and 360.
  const [shortScreen, setShortScreen] = useState(() => (typeof window !== 'undefined' ? window.innerHeight < 380 : false));
  useEffect(() => {
    const onResize = () => setShortScreen(window.innerHeight < 380);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const t = STRINGS[language];
  const isRtl = language === 'ar';

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const TimeIcon = hud.timeOfDay === 'day' ? Sun : hud.timeOfDay === 'night' ? Moon : Sunset;
  const ActiveWeaponIcon = WEAPON_ICONS[hud.activeWeapon];

  // The name of the aimed-at thing goes under the reticle. When the target is
  // standing right in front of the player, the reticle itself lands on the
  // player's own body, and the name was drawn there too - a red "شرطي" on
  // Kimo's head, which reads as his name. If the name would land on him, it
  // goes above his head instead, where the target's own head is.
  const aimScreenX = hud.aimTargetScreen?.x ?? 0.5;
  const aimScreenY = hud.aimTargetScreen?.y ?? 0.5;
  // Where a target's name may be printed.
  //
  // The screen is not all free space: the top row of pills, the phone pill at
  // the bottom and the two thumb zones belong to the controls. A name printed
  // over any of them is worse than no name - it cannot be read and it hides a
  // button - so the chip lives in a band between them, is clamped inside that
  // band, and is dropped entirely when the marker it belongs to is itself in a
  // control zone.
  const CHIP_TOP = 0.17;
  const CHIP_BOTTOM = 0.80;
  const inHudZone = (x: number, y: number) =>
    y < 0.15 || y > 0.82 || (x > 0.72 && y > 0.52) || (x < 0.28 && y > 0.52);

  const aimChip = (() => {
    if (!hud.aimTargetName) return null;
    if (inHudZone(aimScreenX, aimScreenY)) return null;
    const box = hud.playerScreenBox;
    const chipHalfW = 0.07;
    // Over the player's own head: above it, where nothing else is.
    if (
      box !== null &&
      aimScreenX + chipHalfW > box.left &&
      aimScreenX - chipHalfW < box.right &&
      aimScreenY + 0.012 + 0.05 > box.top &&
      aimScreenY + 0.012 < box.bottom
    ) {
      const y = Math.min(CHIP_BOTTOM, Math.max(CHIP_TOP, box.top - 0.012));
      return { x: Math.min(0.92, Math.max(0.08, aimScreenX)), y, above: true };
    }
    // Otherwise under the reticle, clamped so the chip never leaves the band.
    const y = Math.min(CHIP_BOTTOM, Math.max(CHIP_TOP, aimScreenY + 0.012));
    return { x: Math.min(0.92, Math.max(0.08, aimScreenX)), y, above: false };
  })();

  // A film owns the screen, and so does the end of the campaign: no health bar,
  // no stick, no mission prompt competing with either.
  if (hud.cinematic || hud.campaignEnding) return null;


  // The weapon switcher, in one place so the phone and the computer cannot drift
  // apart. `compact` is the phone version: no full weapon name, no aim or enter
  // buttons (those live in the touch controls), just the two directions and the
  // short name, sized to sit in the top row with the menu.
  const weaponSwitcher = (compact: boolean) => (
    <div
      className={
        compact
          ? 'flex items-center gap-0.5 p-0.5 rounded-lg bg-neutral-950/80 border border-white/10'
          : 'flex items-center gap-1 p-1 rounded-xl bg-neutral-950/92 border border-white/15 shadow-lg [@media(orientation:portrait)]:mb-[190px]'
      }
    >
      <button
        type="button"
        onClick={() => onCycleWeapon(-1)}
        className={`${compact ? 'p-1' : 'p-1.5 sm:p-2'} rounded-lg text-neutral-300 hover:bg-neutral-800 active:bg-amber-500 active:text-neutral-950 cursor-pointer`}
        aria-label="Previous weapon"
      >
        {isRtl ? <ChevronRight className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} /> : <ChevronLeft className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />}
      </button>

      <div
        className={
          compact
            ? 'flex items-center gap-1 px-1 text-[11px] font-bold text-amber-400 justify-center whitespace-nowrap'
            : 'flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-amber-400 min-w-[78px] sm:min-w-[130px] justify-center'
        }
      >
        <ActiveWeaponIcon className="w-4 h-4 shrink-0" />
        {compact ? (
          <span className="whitespace-nowrap">{t.weaponShort[hud.activeWeapon]}</span>
        ) : (
          <>
            <span className="hidden sm:inline whitespace-nowrap">{t.weaponNames[hud.activeWeapon]}</span>
            <span className="sm:hidden whitespace-nowrap">{t.weaponShort[hud.activeWeapon]}</span>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={() => onCycleWeapon(1)}
        className={`${compact ? 'p-1' : 'p-1.5 sm:p-2'} rounded-lg text-neutral-300 hover:bg-neutral-800 active:bg-amber-500 active:text-neutral-950 cursor-pointer`}
        aria-label="Next weapon"
      >
        {isRtl ? <ChevronLeft className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} /> : <ChevronRight className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />}
      </button>

      {!compact && !hud.inVehicle && (
        <button
          type="button"
          onClick={onToggleAim}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border-s border-white/10 cursor-pointer whitespace-nowrap ${
            hud.isAiming ? 'text-amber-300 bg-neutral-900' : 'text-neutral-200 hover:bg-neutral-800'
          }`}
          title="V / Right-Click"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{t.aimBtn}</span>
        </button>
      )}

      {!compact && (
        <button
          type="button"
          onClick={onToggleVehicle}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-neutral-200 hover:bg-neutral-800 border-s border-white/10 cursor-pointer whitespace-nowrap"
          title="F"
        >
          <Car className="w-3.5 h-3.5 text-amber-400" />
          <span>{hud.inVehicle ? t.exitBtn : t.carBtn}</span>
        </button>
      )}
    </div>
  );

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-5">
      {/* The radar, on the physical left edge in both directions: under the
          stats card, above the movement stick, clear of the right-hand controls
          whether or not the contextual button is showing. */}
      <div className="pointer-events-none absolute left-2.5 z-10" style={{ top: shortScreen ? 147 : 150 }}>
        {/* A 360-tall landscape phone has 67 px between the stats card and the
            stick, so the map drops to 60 there rather than overlapping the
            stick. Small and legible in the corner beats full size in the way. */}
        <MinimapCanvas hud={hud} size={showTouch ? (shortScreen ? 60 : 88) : 132} range={88} />
      </div>

      {/* The objective counter: what this mission wants, and how far along he
          is - «ملف 0/1», «العصابة 1/3» - at the very top of the screen, in the
          middle. His own ask, and the only thing that lives over the play area:
          two words and two numbers, small enough to read at a glance and small
          enough to forget. The mission's orders are on the phone, not here. */}
      {hud.activeMission && !hud.isWasted && (
        <div
          data-objective-counter={hud.activeMission.id}
          className="pointer-events-none absolute left-1/2 top-[max(2px,env(safe-area-inset-top))] z-20 -translate-x-1/2 flex flex-col items-center"
        >
          <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-neutral-950/85 px-2.5 py-[3px] shadow-lg">
            {hud.activeMission.counterLabel && (
              <span className="font-arabic text-[10px] font-bold leading-none text-amber-300">
                {hud.activeMission.counterLabel[language]}
              </span>
            )}
            <span
              data-objective-count={`${hud.activeMission.progress}/${hud.activeMission.total}`}
              dir="ltr"
              className="font-hud text-[12px] font-bold leading-none tabular-nums text-white"
            >
              {hud.activeMission.progress}
              <span className="text-neutral-500">/</span>
              {hud.activeMission.total}
            </span>
          </div>
          {/* A hairline of progress under the numbers: the same reading, seen
              without reading. Two pixels, the width of the pill. */}
          <div className="h-[2px] w-[72px] overflow-hidden rounded-b bg-neutral-900/70">
            <div
              className="h-full bg-amber-400 transition-[width] duration-200"
              style={{
                width: `${
                  hud.activeMission.total > 0
                    ? Math.max(0, Math.min(100, (hud.activeMission.progress / hud.activeMission.total) * 100))
                    : 0
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Where the next mission is, while nothing is running. A finished
          mission used to leave him with nothing to read and nothing to walk to.
          One line, under the counter's place, with the bearing as an arrow: it
          goes away the moment he is at the ring and the card can speak for
          itself. */}
      {!hud.activeMission && !hud.campaignEnding && hud.nextSpot && !hud.availableMissionPrompt && (
        <div
          data-next-mission={hud.nextSpot.title}
          className="pointer-events-none absolute left-1/2 top-[max(4px,env(safe-area-inset-top))] z-20 -translate-x-1/2 flex items-center gap-1.5 rounded-full border border-teal-400/35 bg-neutral-950/85 px-2.5 py-[3px] shadow-lg"
          style={hud.bannerMessage ? { top: 30 } : undefined}
        >
          <span
            className="grid h-3.5 w-3.5 shrink-0 place-items-center"
            style={{ transform: `rotate(${hud.nextSpot.bearing}rad)` }}
            aria-hidden
          >
            <svg width="12" height="12" viewBox="0 0 12 12" className="text-teal-300">
              <path d="M6 1.2 L9.6 10.2 L6 8.1 L2.4 10.2 Z" fill="currentColor" />
            </svg>
          </span>
          <span className="font-arabic text-[10px] font-semibold leading-none text-teal-200">
            {isRtl ? 'الجاية:' : 'Next:'} {hud.nextSpot.title}
          </span>
          <span className="font-hud text-[10px] font-bold leading-none tabular-nums text-white/80">
            {Math.round(hud.nextSpot.distance)} {isRtl ? 'م' : 'm'}
          </span>
        </div>
      )}

      {hud.damageFlash > 0 && (
        <div
          className="pointer-events-none fixed inset-0 z-0"
          style={{
            background: 'radial-gradient(circle, transparent 58%, rgba(220, 38, 38, 0.55) 100%)',
            opacity: Math.min(1, hud.damageFlash),
          }}
        />
      )}
      {/* Top Row: Left Utility + Radar | Right Stats.
          Above the reticle layer on purpose: a target's name chip is drawn at
          the target's own screen position, and a target high on the screen used
          to put it on top of the mission card, where the two ran into each
          other and neither could be read. The card wins, the marker label does
          not draw through it. */}
      <div data-hud-top-row="1" className="relative z-10 flex items-start justify-between gap-2.5">
        <div className="flex flex-col gap-2 pointer-events-none max-w-[62vw] sm:max-w-md">
          {/* Well-spaced Top Utility Controls */}
          {/* One row, two buttons. Everything that used to sit permanently in
              this corner - cheats, radio, time, touch controls, the buddy call,
              the mute toggle - was six chips of furniture on a phone screen,
              most of them used once a session. The menu and mute stay out
              because they are pressed constantly; the rest live behind the
              chevron and are exactly as reachable, one tap deeper. Nothing is
              removed: every one of them is still on screen, still labelled and
              still working. */}
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={onPause}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-neutral-950/80 hover:bg-neutral-900 border border-white/10 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <Menu className="w-4 h-4 text-amber-400" />
              <span>{t.pauseTitle}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowExtras((v) => !v)}
              className={`flex items-center justify-center w-9 h-9 rounded-lg border text-sm font-bold cursor-pointer ${
                showExtras
                  ? 'bg-neutral-800 text-white border-white/25'
                  : 'bg-neutral-950/80 text-neutral-300 border-white/10 hover:bg-neutral-900'
              }`}
              aria-label={showExtras ? 'إخفاء الأدوات' : 'أدوات'}
              aria-expanded={showExtras}
            >
              {showExtras ? '×' : '⋯'}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              className="p-1.5 rounded-lg bg-neutral-950/80 hover:bg-neutral-900 border border-white/10 text-neutral-200 cursor-pointer"
              aria-label={muted ? t.soundOff : t.soundOn}
            >
              {muted ? <VolumeX className="w-4 h-4 text-neutral-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
            </button>
            {/* The phone is a mode toggle, so it lives with the toggles. It
                used to sit at the bottom centre, which is the one strip of
                screen the dialogue needs: a caption flush to the bottom edge
                had to fight it for the space. */}
            <PhoneButton language={language} compact />
            {showTouch && weaponSwitcher(true)}
          </div>
          {showExtras && (
            <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={onOpenCheats}
                className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-neutral-950/85 hover:bg-neutral-900 border border-white/10 text-[11px] font-semibold text-amber-300 cursor-pointer whitespace-nowrap"
              >
                <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                <span>{t.cheatsBtn}</span>
              </button>
              <button
                type="button"
                onClick={onCycleRadio}
                className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-neutral-950/85 hover:bg-neutral-900 border border-white/10 text-[11px] font-medium text-neutral-300 cursor-pointer whitespace-nowrap"
                title="R"
              >
                <Radio className="w-3.5 h-3.5 text-teal-400" />
                <span>{t.radioNames[hud.radioStation]}</span>
              </button>
              <button
                type="button"
                onClick={onCycleTime}
                className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-neutral-950/85 hover:bg-neutral-900 border border-white/10 text-[11px] font-medium text-neutral-300 cursor-pointer whitespace-nowrap"
                title="T"
              >
                <TimeIcon className="w-3.5 h-3.5 text-amber-300" />
                <span>{t.timeNames[hud.timeOfDay]}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowTouch((v) => !v)}
                className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  showTouch
                    ? 'bg-teal-500 text-neutral-950 border-teal-400'
                    : 'bg-neutral-950/85 text-neutral-300 border-white/10 hover:bg-neutral-900'
                }`}
                title={t.touchControls}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>{t.touchControls}</span>
              </button>
              <button
                type="button"
                onClick={onToggleBuddy}
                className={`flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  hud.buddyActive
                    ? 'bg-cyan-500 text-neutral-950 border-cyan-300'
                    : 'bg-neutral-950/85 text-cyan-300 border-white/10 hover:bg-neutral-900'
                }`}
                title="G"
              >
                <Users className="w-3.5 h-3.5" />
                <span>{hud.buddyActive ? t.buddyWithYou : t.buddyCall}</span>
              </button>
            </div>
          )}

          {/* Contextual Action Prompts. The radar used to sit here too, which
              put it in the same corner as the touch controls: on a landscape
              phone the aim and interact buttons landed on top of it. It now
              lives on the physical left edge, under the stats card, where no
              thumb needs to be. */}
          {/* On a touch screen the right edge belongs to the buttons: interact,
              then aim, then the 2x2 grid. The prompt cards keep that much room
              clear so the contextual button never lands on the objective. Only
              from 700px up, though: in portrait there is no width to give away. */}
          <div className={`flex items-start gap-2.5${showTouch ? ' min-[700px]:pr-[184px]' : ''}`}>
            <div className="flex flex-col gap-1.5 min-w-0">
              {/* Nothing sits in the play area while he plays. The mission
                  card that used to live here - title, objective, progress,
                  timer - is what put «خلّص على التلاتة» in front of him in the
                  middle of a fight, and Kareem asked for exactly that to stop:
                  the mission's orders live on the phone now, and the screen he
                  plays on is his. The one thing that stays is the alarm: a
                  stealth mission that is about to ring has to be able to say
                  so, and that is a warning about the world, not a notice about
                  a mission. */}
              {hud.alarm && hud.alarm.state !== 'calm' && (
                <div
                  data-alarm={hud.alarm.state}
                  className="p-2 rounded-lg bg-neutral-950/90 border border-white/15 text-white w-[152px]"
                >
                  <div className="flex items-center justify-between text-[10px] font-hud mb-0.5">
                    <span className={hud.alarm.state === 'ringing' ? 'text-red-400' : 'text-amber-300'}>
                      {hud.alarm.state === 'ringing'
                        ? language === 'ar'
                          ? 'الإنذار رن'
                          : 'Alarm'
                        : language === 'ar'
                          ? 'الإنذار بيعد'
                          : 'Alarm counting'}
                    </span>
                    <span dir="ltr" className="text-neutral-400 tabular-nums">
                      {Math.round(hud.alarm.level * 100)}%
                    </span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-neutral-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${hud.alarm.state === 'ringing' ? 'bg-red-500' : 'bg-amber-400'}`}
                      style={{ width: `${Math.round(hud.alarm.level * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              {!hud.activeMission && hud.availableMissionPrompt && (
                <button
                  type="button"
                  onClick={onStartMission}
                  className={`pointer-events-auto p-2.5 rounded-lg bg-neutral-950/95 hover:bg-neutral-900 border text-white text-start cursor-pointer max-w-[235px] ${
                    hud.availableMissionPrompt.isStory
                      ? 'border-pink-400/70'
                      : hud.availableMissionPrompt.isCoop
                        ? 'border-cyan-400/70'
                        : 'border-teal-400/60'
                  }`}
                >
                  <div
                    className={`text-xs font-bold mb-0.5 ${
                      hud.availableMissionPrompt.isStory
                        ? 'text-pink-300'
                        : hud.availableMissionPrompt.isCoop
                          ? 'text-cyan-300'
                          : 'text-teal-300'
                    }`}
                  >
                    {hud.availableMissionPrompt.isReplay ? `${language === 'ar' ? 'إعادة' : 'Replay'} · ` : ''}
                    {hud.availableMissionPrompt.title[language]}
                    {hud.availableMissionPrompt.reward > 0 && !hud.availableMissionPrompt.isReplay
                      ? ` · +$${hud.availableMissionPrompt.reward}`
                      : ''}
                  </div>
                  <div className="text-[11px] text-neutral-200">
                    {/* A mission that pays puts "· +$900" at the end of the
                        title, which separated the two lines. One that pays
                        nothing left the title running straight into this hint,
                        so the separator is supplied here instead. */}
                    {hud.availableMissionPrompt.reward > 0 && !hud.availableMissionPrompt.isReplay ? null : (
                      <span className="text-neutral-500">· </span>
                    )}
                    {hud.availableMissionPrompt.isReplay
                      ? showTouch
                        ? t.replayMissionHintTouch
                        : t.replayMissionHint
                      : showTouch
                        ? t.startMissionHintTouch
                        : t.startMissionHint}
                  </div>
                  {hud.availableMissionPrompt.hint && (
                    <div className="text-[11px] text-amber-300/90 mt-0.5">
                      {hud.availableMissionPrompt.hint[language]}
                    </div>
                  )}
                </button>
              )}

              {hud.insideBuildingName && !hud.inVehicle && (
                <div className="px-2 py-1 rounded-lg bg-neutral-950/95 border border-teal-400/50 text-[11px] font-bold text-teal-300 flex items-center gap-1.5 max-w-[210px]">
                  <Home className="w-3 h-3 shrink-0" />
                  {/* The name only. With the label in front of it the line ran
                      out of room and cut the building's name in half. */}
                  <span className="truncate">{hud.insideBuildingName[language]}</span>
                </div>
              )}

              {hud.interiorPrompt && (
                <div className="p-2 rounded-lg bg-neutral-950/95 border border-amber-400/60 text-white max-w-[212px] space-y-1 shadow-xl">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                    {hud.interiorPrompt.isSafehouse ? (
                      <Home className="w-3.5 h-3.5 shrink-0 text-teal-400" />
                    ) : (
                      <ShoppingBag className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                    )}
                    <span className="truncate">{hud.interiorPrompt.shopName[language]}</span>
                  </div>
                  <div className="text-[10px] text-neutral-400">{hud.interiorPrompt.roleTitle[language]}</div>
                  <div className="flex flex-col gap-1">
                    {hud.interiorPrompt.options.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onExecuteShopOption(hud.interiorPrompt!.shopId, opt.id)}
                        className="pointer-events-auto w-full px-1.5 py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-white/10 hover:border-amber-400/60 flex items-center justify-between gap-1.5 text-start text-[10px] cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">{opt.label[language]}</div>
                          <div className="text-[10px] text-teal-300">{opt.effectLabel[language]}</div>
                        </div>
                        <span className="font-hud text-[11px] font-bold text-emerald-400 shrink-0 tabular-nums">
                          {opt.cost === 0 ? (language === 'ar' ? 'مجاني' : 'FREE') : `$${opt.cost}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {hud.nearbyRestaurantPrompt && !hud.inVehicle && !hud.interiorPrompt && (
                <button
                  type="button"
                  onClick={onBuyFood}
                  className="pointer-events-auto p-2.5 rounded-lg bg-neutral-950/95 hover:bg-neutral-900 border border-emerald-400/65 text-white text-start cursor-pointer max-w-[230px]"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300 mb-0.5">
                    <Utensils className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{hud.nearbyRestaurantPrompt.name[language]}</span>
                  </div>
                  <div className="text-[11px] text-neutral-200">
                    -${hud.nearbyRestaurantPrompt.cost} (+{hud.nearbyRestaurantPrompt.heal} HP) ·{' '}
                    {showTouch ? t.buyFoodHintTouch : t.buyFoodHint}
                  </div>
                </button>
              )}

              {hud.nearbyVehiclePrompt && !hud.inVehicle && (
                <button
                  type="button"
                  onClick={onToggleVehicle}
                  className="pointer-events-auto px-2.5 py-2 rounded-lg bg-neutral-950/95 hover:bg-neutral-900 border border-white/25 text-[11px] sm:text-xs text-white flex items-center gap-1.5 cursor-pointer max-w-[230px]"
                >
                  <Car className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">
                    {hud.nearbyVehiclePrompt} · {showTouch ? t.enterVehicleHintTouch : t.enterVehicleHint}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Top Right: Wanted, Cash, Health, Armor */}
        <div className="flex flex-col items-end gap-1 bg-neutral-950/92 border border-white/15 rounded-xl px-3 py-2 min-w-[140px] sm:min-w-[185px]">
          <div className="flex items-center justify-between w-full gap-2">
            <div className="flex items-center gap-2 font-hud tabular-nums">
              <span className="text-[10px] text-cyan-300 font-bold">
                {t.levelLabel} {hud.level}
              </span>
            </div>
            <div className="flex items-center gap-0.5" aria-label={t.wanted}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
                    star <= hud.wantedStars ? 'text-amber-400 fill-amber-400' : 'text-neutral-700'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-baseline gap-2 font-hud tabular-nums">
            <span className="text-base sm:text-xl font-bold text-emerald-400">
              ${hud.cash.toLocaleString()}
            </span>
            <span className="text-[10px] sm:text-[11px] font-semibold text-amber-300">
              {t.respect} {hud.respect}
            </span>
          </div>

          <div className="w-full space-y-1">
            {/* Both bars are thinner than they were: he asked for the health
                bar to be smaller, and a health bar that reads at a glance does
                not need to be the widest thing in the corner. */}
            <div className="flex items-center gap-1.5">
              <Heart className="w-2.5 h-2.5 text-rose-400 shrink-0" />
              <div className="flex-1 h-1 bg-neutral-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-150"
                  style={{ width: `${Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100))}%` }}
                />
              </div>
              <span className="font-hud text-[9px] tabular-nums text-neutral-400 w-5 text-end">
                {hud.health}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Shield className="w-2.5 h-2.5 text-sky-400 shrink-0" />
              <div className="flex-1 h-1 bg-neutral-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-sky-500 transition-all duration-150"
                  style={{ width: `${Math.max(0, Math.min(100, hud.armor))}%` }}
                />
              </div>
              <span className="font-hud text-[9px] tabular-nums text-neutral-400 w-5 text-end">
                {hud.armor}
              </span>
            </div>
          </div>

          <div className="text-[10px] sm:text-[11px] text-neutral-400 font-medium truncate max-w-[175px]">
            {character.name[language]} · {hud.inVehicle ? hud.vehicleName : t.onFoot}
          </div>
        </div>
      </div>

      {/* Precision Aiming Crosshair Reticle (On Foot, Tank & Helicopter) */}
      {(!hud.inVehicle || hud.vehicleKind === 'tank' || hud.vehicleKind === 'heli') && !hud.isWasted && (
        <div data-aim-layer="1" className="pointer-events-none fixed inset-0 z-0">
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${Math.min(0.96, Math.max(0.04, hud.aimTargetScreen?.x ?? 0.5)) * 100}%`,
              top: `${Math.min(0.95, Math.max(0.06, hud.aimTargetScreen?.y ?? 0.5)) * 100}%`,
              transition: 'left 70ms linear, top 70ms linear',
            }}
          >
            <div
              className={`flex items-center justify-center ${
                hud.isAiming ? 'scale-90' : 'scale-100'
              }`}
            >
              <svg
                width="34"
                height="34"
                viewBox="0 0 34 34"
                className={hud.aimLocked ? 'text-rose-400' : hud.isAiming ? 'text-amber-300' : 'text-white/75'}
              >
                <circle
                  cx="17"
                  cy="17"
                  r={hud.isAiming ? '7' : '10'}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeDasharray={hud.aimLocked ? 'none' : '4 3'}
                />
                <circle cx="17" cy="17" r="2" fill="currentColor" />
                <line x1="17" y1="2" x2="17" y2="7" stroke="currentColor" strokeWidth="1.5" />
                <line x1="17" y1="27" x2="17" y2="32" stroke="currentColor" strokeWidth="1.5" />
                <line x1="2" y1="17" x2="7" y2="17" stroke="currentColor" strokeWidth="1.5" />
                <line x1="27" y1="17" x2="32" y2="17" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </div>
          </div>
          {/* The name of what is locked, on whichever side of the reticle has
              room. A target near the top of the screen used to have its label
              drawn off the top edge, which read as a label belonging to
              nothing; a target right in front of the player had it drawn on
              the player's own head. */}
          {aimChip && (
            <span
              className="absolute whitespace-nowrap px-1.5 py-0.5 rounded bg-neutral-950/85 text-[10px] font-bold text-rose-300 border border-rose-500/40"
              style={{
                left: `${aimChip.x * 100}%`,
                top: `${aimChip.y * 100}%`,
                transform: `translate(-50%, ${aimChip.above ? '-100%' : '0'})`,
              }}
            >
              {hud.aimTargetName}
            </span>
          )}
        </div>
      )}

      {/* Transient banner: a notice, and never in the middle of the screen.
          It used to sit in the column flow between the top row and the
          controls, which put «الكورنيش الجديد اتفتح» across the middle of the
          road in every frame the verifier shot. It now hangs under the top
          row, centred in the gap between the stats card and the right-hand
          pills: top area, clear of the play area, still the first thing he
          reads when something happens. */}
      {hud.bannerMessage && (
        <div
          data-banner={hud.bannerMessage.tone}
          className="pointer-events-none absolute left-1/2 z-20 w-max max-w-[min(22rem,78vw)] -translate-x-1/2 rounded-lg border border-amber-400/50 bg-neutral-950/95 px-3 py-1 text-center shadow-xl"
          /* The top strip, not the top row: 60 px put it straight through the
             contextual prompt cards that start at 50. It sits in the very top
             band instead, under the objective counter when a mission is
             running, and the "next mission" chip steps down when a banner is
             up so the two never share a line. */
          style={{ top: hud.activeMission && !hud.isWasted ? 28 : 2 }}
        >
          <div
            className={`font-display text-[12px] sm:text-base font-bold leading-tight tracking-wide ${
              hud.bannerMessage.tone === 'success'
                ? 'text-emerald-400'
                : hud.bannerMessage.tone === 'alert'
                  ? 'text-rose-400'
                  : hud.bannerMessage.tone === 'gold'
                    ? 'text-amber-400'
                    : 'text-sky-300'
            }`}
          >
            {hud.bannerMessage.text}
          </div>
        </div>
      )}

      {/* Bottom Center: Subtitles + Speedometer + Compact Weapon & Angle Switcher */}
      <div className="flex flex-col items-center gap-1 pb-1">
        <div className="pointer-events-auto flex flex-col items-center gap-1.5">
          {hud.inVehicle && (
            <div className="px-3.5 py-1.5 rounded-lg bg-neutral-950/92 border border-white/15 flex items-center gap-3">
              <span className="font-hud text-base sm:text-lg font-bold tabular-nums text-amber-400">
                {hud.vehicleSpeedKmh} <span className="text-[11px] text-neutral-400">{t.kmh}</span>
              </span>
              <span
                className={`font-hud text-xs font-semibold tabular-nums ${
                  hud.vehicleHp < 30 ? 'text-rose-400' : hud.vehicleHp < 60 ? 'text-amber-300' : 'text-emerald-400'
                }`}
              >
                HP {hud.vehicleHp}%
              </span>
              <button
                type="button"
                onClick={onCycleDriveCam}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-900 hover:bg-neutral-800 border border-white/15 text-[11px] font-semibold text-amber-300 cursor-pointer whitespace-nowrap"
                title="C"
              >
                <Camera className="w-3 h-3" />
                <span>{t.camModeNames[hud.driveCamMode]}</span>
              </button>
              {!showTouch && (
                <span className="text-[11px] text-neutral-300 hidden md:inline">{t.exitVehicleHint}</span>
              )}
            </div>
          )}

          {!showTouch && weaponSwitcher(false)}
        </div>

      </div>

      {/* The caption, on the bottom edge: full width between the stick and the
          action buttons, flush to the bottom of the screen. At the bottom edge
          it covers the nearest two metres of road, which nobody is looking at,
          instead of the middle of the road, which is where he is looking. */}
      {/* The caption gives way to a shop panel: while the panel is open it
          already says where he is and what he can buy, and the welcome line
          under it was the same sentence twice on one screen. */}
      {hud.subtitle && !phoneOpen && !hud.interiorPrompt && (
        <div
          data-subtitle={hud.subtitle.speaker}
          className="pointer-events-none absolute inset-x-0 bottom-[max(6px,env(safe-area-inset-bottom))] z-20 flex justify-center px-1"
        >
          <div className="max-w-[min(34rem,68vw)] rounded-lg border border-white/15 bg-neutral-950/92 px-2.5 py-1 text-center shadow-lg">
            <span className="whitespace-nowrap text-[11px] font-bold sm:text-[13px]" style={{ color: hud.subtitle.color }}>
              {hud.subtitle.speaker}:{' '}
            </span>
            <span className="text-[11px] font-medium text-white sm:text-[13px]">{hud.subtitle.text}</span>
          </div>
        </div>
      )}

      {/* Virtual Analog Touch Controls for Mobile & Tablet */}
      {showTouch && !hud.isWasted && (
        <TouchControls
          hud={hud}
          language={language}
          padHidden={phoneOpen}
          stickDisabled={phoneOpen}
          onMove={onTouchMove}
          onFire={onTouchFire}
          onJumpOrDrift={onTouchJumpOrDrift}
          onToggleVehicle={onToggleVehicle}
          onToggleAim={onToggleAim}
          onCycleDriveCam={onCycleDriveCam}
          onInteract={onInteract}
        />
      )}

      {/* Wasted Overlay */}
      {hud.isWasted && (
        <div className="pointer-events-auto fixed inset-0 z-30 bg-neutral-950/85 flex flex-col items-center justify-center p-6 text-center">
          <h2 className="font-display text-5xl sm:text-6xl font-bold text-rose-500 tracking-wider mb-3">
            {t.wastedTitle}
          </h2>
          <p className="text-neutral-300 text-sm sm:text-base max-w-md mb-6">{t.wastedSub}</p>
          <button
            type="button"
            onClick={onRespawn}
            className="px-7 py-3 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-display text-lg font-bold rounded-lg cursor-pointer"
          >
            {t.respawnBtn}
          </button>
        </div>
      )}
    </div>
  );
};
