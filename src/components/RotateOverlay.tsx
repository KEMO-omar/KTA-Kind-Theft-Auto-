import React, { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { Language } from '../types/game';
import { STRINGS } from '../data/i18n';
import { getControlScheme } from '../game/device';

/**
 * The phone layout is built for landscape and nothing else. Held upright, the
 * game shows this instead of a squashed version of the HUD, and it covers the
 * intro screen too so the player is told before they start rather than after.
 * A desktop browser window is whatever shape it is; this never shows there.
 */
export const RotateOverlay: React.FC<{ language: Language }> = ({ language }) => {
  const t = STRINGS[language];
  const [portrait, setPortrait] = useState(
    () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth,
  );

  useEffect(() => {
    const onResize = () => setPortrait(window.innerHeight > window.innerWidth);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  if (getControlScheme() !== 'touch' || !portrait) return null;

  return (
    <div
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-4 bg-neutral-950 px-8 text-center"
    >
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/40 bg-neutral-900">
        <Smartphone className="h-8 w-8 rotate-90 text-amber-400" />
      </div>
      <div className="font-display text-lg font-bold text-white">{t.rotateTitle}</div>
      <div className="max-w-[240px] text-xs leading-relaxed text-neutral-400">{t.rotateSub}</div>
    </div>
  );
};
