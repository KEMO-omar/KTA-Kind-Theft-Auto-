import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Camera, Car, Crosshair, Disc3, Eye, Hand, Megaphone } from 'lucide-react';
import { HudSnapshot, Language } from '../types/game';
import { STRINGS } from '../data/i18n';

interface TouchControlsProps {
  hud: HudSnapshot;
  language: Language;
  onMove: (x: number, y: number, boost: boolean) => void;
  onFire: (firing: boolean) => void;
  onJumpOrDrift: (active: boolean) => void;
  onToggleVehicle: () => void;
  onToggleAim: () => void;
  onCycleDriveCam: () => void;
  /** The same thing the E key does: lift, shop, food, mission. */
  onInteract: () => void;
  /** The phone is open: the right thumb is busy, so the action pad steps aside. */
  padHidden?: boolean;
  /**
   * The phone is open, which pauses the world: the stick cannot move him while
   * it is up. A live-looking control that does nothing is indistinguishable from
   * a frozen game - that is exactly what the player reported as "it hangs" - so
   * the stick goes dim and untouchable, and says why.
   */
  stickDisabled?: boolean;
}

/**
 * Landscape controls. Kareem picked this shape himself - it is "Direction A",
 * the style he approved on 30 December - so it is built as drawn rather than
 * improved on.
 *
 * Left thumb: the stick, with eight direction ticks, an arrow that points where
 * you push, and a run arc that fills at the edge of travel. The arc is the run
 * indicator: pushing the stick to its rim is running, so there is no separate
 * sprint button taking up room on the glass.
 *
 * Right thumb: one control, not four buttons that happen to sit together. Fire
 * is the only primary - biggest, filled, the only one with a bright ring - and
 * the three secondary actions share one size, one border and one weight, so the
 * player reads "fire, and three other things" rather than four equals. The
 * secondaries carry no captions for the same reason: the icons are the labels
 * and the pad stays quiet.
 *
 * Everything is placed against the safe-area insets rather than laid out in a
 * row, because on a phone in landscape the OS gesture zone and the rounded
 * corners own the bottom strip and the right edge.
 */
export const TouchControls: React.FC<TouchControlsProps> = ({
  hud,
  language,
  onMove,
  onFire,
  onJumpOrDrift,
  onToggleVehicle,
  onToggleAim,
  onCycleDriveCam,
  onInteract,
  padHidden = false,
  stickDisabled = false,
}) => {
  const t = STRINGS[language];
  const stickRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const stickVectorRef = useRef({ x: 0, y: 0 });
  const activePointerId = useRef<number | null>(null);

  const maxRadius = 42;
  /** Past this much travel the stick is running, and the arc turns green. */
  const RUN_EDGE = 0.82;

  // The boost rides on the stick now. It is read off the vector the stick
  // reports, so a second finger can never be needed to run and the value the
  // engine sees always matches where the thumb actually is.
  const pushMove = (x: number, y: number) => onMove(x, y, Math.hypot(x, y) > RUN_EDGE);

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnob({ x: dx, y: dy });
    const nx = dx / maxRadius;
    const ny = dy / maxRadius;
    stickVectorRef.current = { x: nx, y: ny };
    pushMove(nx, ny);
  };

  const resetStick = () => {
    activePointerId.current = null;
    setKnob({ x: 0, y: 0 });
    stickVectorRef.current = { x: 0, y: 0 };
    pushMove(0, 0);
  };

  // A finger that lifts outside the stick (or a cancelled touch, or the app losing
  // focus) must never leave the character running on its own.
  useEffect(() => {
    const end = (e: PointerEvent) => {
      if (activePointerId.current !== null && e.pointerId === activePointerId.current) resetStick();
    };
    const blind = () => resetStick();
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', blind);
    return () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', blind);
    };
  }, []);

  const push = Math.min(1, Math.hypot(knob.x, knob.y) / maxRadius);
  const running = push > RUN_EDGE;
  // A car has nothing to shoot, so the primary action becomes the horn there.
  const isHorn = hud.inVehicle && hud.vehicleKind !== 'tank' && hud.vehicleKind !== 'heli';
  const heading = (Math.atan2(knob.x, -knob.y) * 180) / Math.PI;

  // One border, one weight, one size for the three secondary actions: they are
  // alternatives to each other, not rivals to fire.
  const secondary =
    'pointer-events-auto absolute flex h-[54px] w-[54px] items-center justify-center rounded-full border-[3px] border-neutral-950/90 bg-neutral-900/85 text-neutral-200 shadow-[0_3px_0_rgba(0,0,0,0.5)] active:bg-neutral-800';

  return (
    <div dir="ltr" className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Bottom left: the stick, with its ticks, its arrow and its run arc. */}
      <div
        className={`absolute ${stickDisabled ? 'pointer-events-none opacity-35' : 'pointer-events-auto'}`}
        data-ui-block
        style={{
          left: 'max(1rem, calc(env(safe-area-inset-left) + 0.75rem))',
          bottom: 'max(0.75rem, calc(env(safe-area-inset-bottom) + 0.5rem))',
          width: 116,
          height: 116,
        }}
      >
        <div
          ref={stickRef}
          onPointerDown={(e) => {
            e.stopPropagation();
            activePointerId.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateStick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (activePointerId.current !== e.pointerId) return;
            e.stopPropagation();
            updateStick(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (activePointerId.current !== e.pointerId) return;
            e.stopPropagation();
            resetStick();
          }}
          onPointerCancel={resetStick}
          className="relative h-[116px] w-[116px] touch-none select-none rounded-full border-[3px] border-neutral-950/90 bg-neutral-900/55 shadow-[0_3px_0_rgba(0,0,0,0.5)]"
        >
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <span
              key={a}
              className="pointer-events-none absolute left-1/2 top-1/2 h-2 w-[2px] rounded bg-amber-100/45"
              style={{ transform: `translate(-50%,-50%) rotate(${a}deg) translateY(-49px)` }}
            />
          ))}
          {/* The run arc: it fills as the stick reaches the edge, so the run has
              a readout instead of a button. */}
          <span
            className="pointer-events-none absolute inset-0 rounded-full border-[3px] border-transparent"
            style={{
              borderTopColor: running ? '#22c55e' : 'rgba(34,197,94,0.35)',
              borderRightColor: running ? '#22c55e' : 'transparent',
              transform: `rotate(${heading - 40}deg)`,
              transition: 'transform 60ms linear',
            }}
          />
          <div
            className="pointer-events-none absolute left-1/2 top-1/2 flex h-[54px] w-[54px] items-center justify-center rounded-full border-[3px] border-neutral-950/90 bg-amber-500 shadow-[0_4px_0_rgba(0,0,0,0.5)]"
            style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
          >
            <ArrowUp
              className="h-4 w-4 text-neutral-950"
              style={{ transform: `rotate(${heading}deg)`, opacity: push > 0.08 ? 1 : 0.45 }}
            />
          </div>
        </div>
        {stickDisabled && (
          <div className="pointer-events-none absolute -top-6 left-0 w-[150px] rounded-md bg-neutral-950/85 px-2 py-1 text-center text-[10px] font-hud text-amber-200">
            {language === 'ar' ? 'اقفل التليفون عشان تمشي' : 'Close the phone to move'}
          </div>
        )}
      </div>

      {/* Right thumb: one primary, three secondaries. It steps aside when the
          phone is open, because the right thumb is busy with the panel. */}
      <div className={`absolute inset-0 transition-opacity duration-150 ${padHidden ? 'pointer-events-none opacity-0' : ''}`}>
        {/* Primary: fire on foot, the cannon in a tank or helicopter, and the
            horn in a car - one control that changes what it does, the way the
            old pad's bottom-right button did. */}
        <button
          type="button"
          data-ui-block
          aria-label={isHorn ? t.hornBtn : hud.inVehicle ? t.cannonBtn : t.fireBtn}
          onPointerDown={(e) => {
            e.stopPropagation();
            onFire(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onFire(false);
          }}
          onPointerCancel={() => onFire(false)}
          className="pointer-events-auto absolute flex h-[76px] w-[76px] flex-col items-center justify-center gap-0.5 rounded-full border-[3px] border-neutral-950/90 bg-neutral-900 text-white shadow-[0_4px_0_rgba(0,0,0,0.55),inset_0_0_0_3px_rgba(225,29,72,0.55)] active:bg-neutral-800"
          style={{
            right: 'max(1rem, calc(env(safe-area-inset-right) + 0.75rem))',
            bottom: 'max(0.75rem, calc(env(safe-area-inset-bottom) + 0.5rem))',
          }}
        >
          {isHorn ? <Megaphone className="h-6 w-6" /> : <Crosshair className="h-6 w-6" />}
          <span className="text-[9px] font-bold tracking-wide">
            {isHorn ? t.hornBtn : hud.inVehicle ? t.cannonBtn : t.fireBtn}
          </span>
        </button>

        {/* Contextual interact: only when the world is offering one. */}
        {hud.interact && (
          <button
            type="button"
            data-ui-block
            aria-label={hud.interact.label[language]}
            onPointerDown={(e) => {
              e.stopPropagation();
              onInteract();
            }}
            className="pointer-events-auto absolute flex h-[44px] items-center gap-1.5 rounded-full border-[3px] border-neutral-950/90 bg-amber-500 px-3 text-neutral-950 shadow-[0_3px_0_rgba(0,0,0,0.5)] active:bg-amber-400"
            style={{
              right: 'max(1rem, calc(env(safe-area-inset-right) + 0.75rem))',
              bottom: 'max(10.4rem, calc(env(safe-area-inset-bottom) + 10rem))',
            }}
          >
            <Hand className="h-4 w-4" />
            <span className="max-w-[120px] truncate text-[9px] font-bold">{hud.interact.label[language]}</span>
          </button>
        )}

        {/* Secondary: jump on foot, drift in a car, climb in a helicopter. */}
        <button
          type="button"
          data-ui-block
          aria-label={hud.vehicleKind === 'heli' ? t.climbBtn : hud.inVehicle ? t.driftBtn : t.jumpBtn}
          onPointerDown={(e) => {
            e.stopPropagation();
            onJumpOrDrift(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onJumpOrDrift(false);
          }}
          onPointerCancel={() => onJumpOrDrift(false)}
          className={secondary}
          style={{
            right: 'max(6.4rem, calc(env(safe-area-inset-right) + 6rem))',
            bottom: 'max(0.6rem, calc(env(safe-area-inset-bottom) + 0.35rem))',
          }}
        >
          {hud.vehicleKind === 'heli' ? (
            <ArrowUp className="h-5 w-5" />
          ) : hud.inVehicle ? (
            <Disc3 className="h-5 w-5" />
          ) : (
            <ArrowUp className="h-5 w-5" />
          )}
        </button>

        {/* Secondary: get in, get out. */}
        <button
          type="button"
          data-ui-block
          aria-label={hud.inVehicle ? t.exitBtn : t.carBtn}
          onPointerDown={(e) => {
            e.stopPropagation();
            onToggleVehicle();
          }}
          className={secondary}
          style={{
            right: 'max(1.1rem, calc(env(safe-area-inset-right) + 0.85rem))',
            bottom: 'max(6.6rem, calc(env(safe-area-inset-bottom) + 6.3rem))',
          }}
        >
          <Car className="h-5 w-5" />
        </button>

        {/* Secondary: aim on foot, camera in a vehicle. */}
        {hud.inVehicle ? (
          <button
            type="button"
            data-ui-block
            aria-label={t.camBtn}
            onPointerDown={(e) => {
              e.stopPropagation();
              onCycleDriveCam();
            }}
            className={secondary}
            style={{
              right: 'max(6.4rem, calc(env(safe-area-inset-right) + 6rem))',
              bottom: 'max(6.6rem, calc(env(safe-area-inset-bottom) + 6.3rem))',
            }}
          >
            <Camera className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            data-ui-block
            aria-label={t.aimBtn}
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleAim();
            }}
            className={`${secondary} ${hud.isAiming ? '!bg-amber-500 !text-neutral-950' : ''}`}
            style={{
              right: 'max(6.4rem, calc(env(safe-area-inset-right) + 6rem))',
              bottom: 'max(6.6rem, calc(env(safe-area-inset-bottom) + 6.3rem))',
            }}
          >
            <Eye className="h-5 w-5" />
          </button>
        )}
      </div>
    </div>
  );
};
