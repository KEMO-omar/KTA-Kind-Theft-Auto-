import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Camera, Car, Crosshair, Eye, Flame, Hand } from 'lucide-react';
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

  const maxRadius = 44;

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
    onMove(nx, ny, boosting);
  };

  const resetStick = () => {
    activePointerId.current = null;
    setKnob({ x: 0, y: 0 });
    stickVectorRef.current = { x: 0, y: 0 };
    onMove(0, 0, boosting);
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

  return (
    <div
      dir="ltr"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pl-5 sm:pr-6 sm:pb-5"
    >
      {/* Bottom-Left Virtual Analog Joystick */}
      <div className="pointer-events-auto flex flex-col items-center" data-ui-block>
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
          className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-neutral-950/45 border border-white/15 flex items-center justify-center touch-none select-none"
        >
          <div
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-amber-300/85 border border-amber-100/50 shadow-md"
            style={{
              transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
            }}
          />
        </div>
      </div>

      {/* Bottom-Right Action Pad */}
      <div className="pointer-events-auto flex flex-col items-end gap-2.5 touch-none select-none" data-ui-block>
        {hud.interact && (
          <button
            type="button"
            onClick={onInteract}
            className="flex items-center gap-1.5 rounded-full border border-amber-300/70 bg-amber-500 px-3.5 py-2 text-neutral-950 shadow-lg active:bg-amber-400"
            aria-label={hud.interact.label[language]}
          >
            <Hand className="h-4 w-4" />
            <span className="font-arabic text-[11px] font-bold">{hud.interact.label[language]}</span>
          </button>
        )}
        {hud.inVehicle ? (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onCycleDriveCam();
            }}
            className="px-3 py-1.5 rounded-lg bg-neutral-950/90 active:bg-amber-500 active:text-neutral-950 border border-white/20 text-amber-300 text-[11px] font-bold flex items-center gap-1.5"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{t.camBtn}</span>
          </button>
        ) : (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleAim();
            }}
            className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 ${
              hud.isAiming
                ? 'bg-amber-500 text-neutral-950 border-white'
                : 'bg-neutral-950/90 text-teal-300 border-white/20'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{t.aimBtn}</span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              setBoosting(true);
              onMove(stickVectorRef.current.x, stickVectorRef.current.y, true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setBoosting(false);
              onMove(stickVectorRef.current.x, stickVectorRef.current.y, false);
            }}
            onPointerCancel={() => {
              setBoosting(false);
              onMove(stickVectorRef.current.x, stickVectorRef.current.y, false);
            }}
            className={`w-[68px] h-[68px] sm:w-20 sm:h-20 rounded-full border text-[11px] sm:text-xs font-semibold flex flex-col items-center justify-center transition-colors ${
              boosting
                ? 'bg-amber-400 text-neutral-950 border-amber-200'
                : 'bg-neutral-950/60 text-amber-300 border-white/15 active:bg-neutral-800/70'
            }`}
          >
            <Flame className="w-4 h-4" />
            <span>{hud.vehicleKind === 'heli' ? t.descendBtn : t.nitroBtn}</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleVehicle();
            }}
            className="w-[68px] h-[68px] sm:w-20 sm:h-20 rounded-full bg-neutral-950/60 active:bg-sky-500 active:text-neutral-950 border border-white/15 text-sky-300 text-[10px] sm:text-[11px] font-semibold flex flex-col items-center justify-center transition-colors"
          >
            <Car className="w-4 h-4" />
            <span>{hud.inVehicle ? t.exitBtn : t.carBtn}</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onJumpOrDrift(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onJumpOrDrift(false);
            }}
            onPointerCancel={() => onJumpOrDrift(false)}
            className="w-[68px] h-[68px] sm:w-20 sm:h-20 rounded-full bg-neutral-950/60 active:bg-teal-400 active:text-neutral-950 border border-white/15 text-teal-300 text-[10px] sm:text-[11px] font-semibold flex flex-col items-center justify-center transition-colors"
          >
            <ArrowUp className="w-4 h-4" />
            <span>
              {hud.vehicleKind === 'heli' ? t.climbBtn : hud.inVehicle ? t.driftBtn : t.jumpBtn}
            </span>
          </button>

          {!hud.inVehicle || hud.vehicleKind === 'tank' || hud.vehicleKind === 'heli' ? (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onFire(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onFire(false);
              }}
              onPointerCancel={() => onFire(false)}
              className="w-[76px] h-[76px] sm:w-[84px] sm:h-[84px] rounded-full bg-rose-600/90 active:bg-rose-500 border border-rose-200/40 text-white text-xs font-semibold flex flex-col items-center justify-center shadow-md transition-colors"
            >
              <Crosshair className="w-4 h-4 sm:w-5 sm:h-5" />
              <span>{hud.inVehicle ? t.cannonBtn : t.fireBtn}</span>
            </button>
          ) : (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onFire(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onFire(false);
              }}
              className="w-[76px] h-[76px] sm:w-[84px] sm:h-[84px] rounded-full bg-amber-500/90 active:bg-amber-400 border border-amber-200/40 text-neutral-950 text-xs font-semibold flex flex-col items-center justify-center shadow-md transition-colors"
            >
              <span>{t.hornBtn}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
