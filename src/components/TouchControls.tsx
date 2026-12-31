import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Camera, Car, Crosshair, Disc3, Eye, Flame, Hand, Megaphone } from 'lucide-react';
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
}

/**
 * The on-screen controls.
 *
 * Two clusters, one per thumb. The left thumb owns the stick and the aim
 * toggle above it; the right thumb owns everything it has to reach in a hurry -
 * punch, jump, sprint, and the car - laid out as a column so nothing it needs
 * sits behind anything else. The aim toggle used to sit at the top of the right
 * cluster, which put it exactly where a reach for jump landed; it is on the
 * left now, where the thumb that steers can also choose to aim.
 *
 * The bottom centre is deliberately empty: the in-game phone lives there.
 *
 * Every button is a circle or a pill with the same radius language, a shadow so
 * it sits above the street rather than on it, and a pressed state you can see -
 * a press that only changes colour reads as a dead button on a phone in
 * daylight.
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
}) => {
  const t = STRINGS[language];
  const stickRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [boosting, setBoosting] = useState(false);
  const stickVectorRef = useRef({ x: 0, y: 0 });
  const activePointerId = useRef<number | null>(null);
  // The boost has to survive a render. The sprint button sets it and the stick
  // reports the vector on every move, so a stick event that lands between the
  // press and the re-render used to pass the previous `boosting` and switch the
  // sprint straight back off - a second finger on sprint did nothing at all
  // when it arrived with the thumb already on the stick.
  const boostingRef = useRef(false);

  const maxRadius = 44;

  const pushMove = (x: number, y: number) => onMove(x, y, boostingRef.current);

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

  const setBoost = (next: boolean) => {
    boostingRef.current = next;
    setBoosting(next);
    pushMove(stickVectorRef.current.x, stickVectorRef.current.y);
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
  }, [boosting]);

  // One shape language for every round button: a lit face, a rim, a shadow under
  // it, and a press that both shrinks and brightens.
  const ROUND_SIZE: Record<number, string> = { 64: 'w-16 h-16', 76: 'w-[76px] h-[76px]' };
  const round = (size: number, tone: string, pressed: string) =>
    `pointer-events-auto absolute flex flex-col items-center justify-center rounded-full border font-semibold ${ROUND_SIZE[size] ?? ''} ` +
    `shadow-[0_6px_16px_rgba(0,0,0,0.45)] backdrop-blur-[2px] transition-transform duration-75 ` +
    `active:scale-90 active:brightness-125 ${tone} ${pressed}`;

  // The whole cluster is inset from the glass: a button on the exact corner sits
  // in the OS gesture zone and, on a phone with rounded corners, partly off it.
  const M = 22;
  const S = 64; // the small buttons
  const B = 76; // the primary one
  // The gap between jump and punch is a thumb pad wide on purpose: they are the
  // two a moving thumb reaches for, and at 10 px a reach for jump clipped punch.
  const WIDE = 60;
  const TIGHT = 24;

  return (
    <div dir="ltr" className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Bottom left: the stick. */}
      <div className="pointer-events-auto absolute" data-ui-block style={{ left: M, bottom: M }}>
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
          className="relative w-28 h-28 rounded-full bg-neutral-950/45 border border-white/15 flex items-center justify-center touch-none select-none shadow-[0_6px_16px_rgba(0,0,0,0.35)]"
        >
          <div
            className="w-12 h-12 rounded-full bg-amber-300/85 border border-amber-100/50 shadow-md"
            style={{ transform: `translate3d(${knob.x}px, ${knob.y}px, 0)` }}
          />
        </div>
      </div>

      {/* Left thumb, above the stick: aim. Out of the right cluster so a reach
          for jump never lands on it. */}
      {!hud.inVehicle && (
        <button
          type="button"
          data-ui-block
          aria-label={t.aimBtn}
          onPointerDown={(e) => {
            e.stopPropagation();
            onToggleAim();
          }}
          style={{ left: M + 124, bottom: M + 88 }}
          className={`pointer-events-auto absolute flex items-center gap-1.5 h-9 px-3 rounded-xl border text-[11px] font-bold shadow-[0_4px_12px_rgba(0,0,0,0.4)] transition-transform duration-75 active:scale-95 active:brightness-125 ${
            hud.isAiming
              ? 'bg-amber-400 text-neutral-950 border-amber-200'
              : 'bg-neutral-950/80 text-teal-200 border-white/20'
          }`}
        >
          <Eye className="h-4 w-4" />
          <span>{t.aimBtn}</span>
        </button>
      )}

      {/* Right thumb: its own column. Interact on top, then sprint and the car,
          then jump and the primary action on the bottom row. */}
      {hud.interact && (
        <button
          type="button"
          data-ui-block
          aria-label={hud.interact.label[language]}
          onPointerDown={(e) => {
            e.stopPropagation();
            onInteract();
          }}
          style={{ right: M, bottom: M + B + TIGHT + S + TIGHT }}
          className="pointer-events-auto absolute flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-amber-300/70 bg-amber-500 text-neutral-950 text-[11px] font-bold shadow-[0_4px_12px_rgba(0,0,0,0.4)] transition-transform duration-75 active:scale-95 active:brightness-110"
        >
          <Hand className="h-4 w-4" />
          <span className="font-arabic">{hud.interact.label[language]}</span>
        </button>
      )}

      {hud.inVehicle ? (
        <button
          type="button"
          data-ui-block
          aria-label={t.camBtn}
          onPointerDown={(e) => {
            e.stopPropagation();
            onCycleDriveCam();
          }}
          style={{ right: M + B + WIDE, bottom: M + B + TIGHT }}
          className={round(S, 'bg-neutral-950/80 text-amber-300 border-white/20', 'active:bg-amber-400')}
        >
          <Camera className="w-5 h-5" />
          <span className="text-[10px] leading-tight mt-0.5">{t.camBtn}</span>
        </button>
      ) : (
        <button
          type="button"
          data-ui-block
          aria-label={t.carBtn}
          onPointerDown={(e) => {
            e.stopPropagation();
            onToggleVehicle();
          }}
          style={{ right: M + B + WIDE, bottom: M + B + TIGHT }}
          className={round(S, 'bg-neutral-950/80 text-sky-300 border-white/20', 'active:bg-sky-500')}
        >
          <Car className="w-5 h-5" />
          <span className="text-[10px] leading-tight mt-0.5">{t.carBtn}</span>
        </button>
      )}

      <button
        type="button"
        data-ui-block
        aria-label={hud.inVehicle ? (hud.vehicleKind === 'heli' ? t.descendBtn : t.nitroBtn) : t.runBtn}
        onPointerDown={(e) => {
          e.stopPropagation();
          setBoost(true);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          setBoost(false);
        }}
        onPointerCancel={() => setBoost(false)}
        style={{ right: M, bottom: M + B + TIGHT }}
        className={round(
          S,
          boosting ? 'bg-amber-400 text-neutral-950 border-amber-200' : 'bg-neutral-950/80 text-amber-300 border-white/20',
          'active:bg-amber-400',
        )}
      >
        <Flame className="w-5 h-5" />
        <span className="text-[10px] leading-tight mt-0.5">
          {hud.inVehicle ? (hud.vehicleKind === 'heli' ? t.descendBtn : t.nitroBtn) : t.runBtn}
        </span>
      </button>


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
        style={{ right: M + B + WIDE, bottom: M }}
        className={round(S, 'bg-neutral-950/80 text-teal-200 border-white/20', 'active:bg-teal-400')}
      >
        {hud.vehicleKind === 'heli' ? (
          <ArrowUp className="w-5 h-5" />
        ) : hud.inVehicle ? (
          <Disc3 className="w-5 h-5" />
        ) : (
          <ArrowUp className="w-5 h-5" />
        )}
        <span className="text-[10px] leading-tight mt-0.5">
          {hud.vehicleKind === 'heli' ? t.climbBtn : hud.inVehicle ? t.driftBtn : t.jumpBtn}
        </span>
      </button>

      {!hud.inVehicle || hud.vehicleKind === 'tank' || hud.vehicleKind === 'heli' ? (
        <button
          type="button"
          data-ui-block
          aria-label={hud.inVehicle ? t.cannonBtn : t.fireBtn}
          onPointerDown={(e) => {
            e.stopPropagation();
            onFire(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onFire(false);
          }}
          onPointerCancel={() => onFire(false)}
          style={{ right: M, bottom: M }}
          className={round(
            B,
            hud.inVehicle
              ? 'bg-amber-500/95 text-neutral-950 border-amber-200/50'
              : 'bg-rose-600/95 text-white border-rose-200/40',
            'active:bg-rose-500',
          )}
        >
          <Crosshair className="w-6 h-6" />
          <span className="text-[11px] leading-tight mt-0.5">{hud.inVehicle ? t.cannonBtn : t.fireBtn}</span>
        </button>
      ) : (
        <button
          type="button"
          data-ui-block
          aria-label={t.hornBtn}
          onPointerDown={(e) => {
            e.stopPropagation();
            onFire(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onFire(false);
          }}
          style={{ right: M, bottom: M }}
          className={round(B, 'bg-sky-600/95 text-white border-sky-200/50', 'active:bg-sky-500')}
        >
          <Megaphone className="w-6 h-6" />
          <span className="text-[11px] leading-tight mt-0.5">{t.hornBtn}</span>
        </button>
      )}
    </div>
  );
};
