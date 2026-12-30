import React from 'react';
import type { BuildProgress } from '../game/engine';
import type { Language } from '../types/game';

/**
 * The screen between pressing play and the first playable frame.
 *
 * It is on screen before the engine does any work, and the bar it draws is the
 * engine's own count of finished build steps, not a timer: a slow phone shows a
 * slow bar. A phase with no countable steps shows the bar held and a pulse, so
 * nothing ever looks stuck at a number that is not moving.
 */

const TEXT = {
  ar: {
    title: 'كِند ثيفت أوتو',
    subtitle: 'مغامرات كيمو وأصيلة وعبقرينو',
    hint: 'بنجهّز القاهرة… استنى ثانية وهتلاقي نفسك في الشارع',
    ready: 'يلا بينا',
    failed: 'حصلت مشكلة والمدينة مبنتتش',
    phases: {
      fetch: 'بنحمّل الشخصيات',
      textures: 'بنحضّر الخشب والحجر والرمل',
      city: 'بنبني الشوارع والعمارات',
      pools: 'بنجهّز المؤثرات',
      player: 'بنحمّل كيمو',
      shaders: 'بنظبط الجرافيكس',
    },
  },
  en: {
    title: 'Kind Theft Auto',
    subtitle: 'Kimo, Aseela and Abqarino',
    hint: 'Getting Cairo ready… one second and you are on the street',
    ready: 'Ready',
    failed: 'The city did not finish building',
    phases: {
      fetch: 'Fetching the cast',
      textures: 'Mixing the wood, stone and sand',
      city: 'Building the streets and the blocks',
      pools: 'Warming up the effects',
      player: 'Loading the hero',
      shaders: 'Compiling the graphics',
    },
  },
} as const;

interface LoadingScreenProps {
  progress: BuildProgress | null;
  language: Language;
}

export function LoadingScreen({ progress, language }: LoadingScreenProps) {
  const t = TEXT[language];
  const isRtl = language === 'ar';
  const phase = progress?.phase ?? 'fetch';
  const overall = Math.max(0, Math.min(1, progress?.overall ?? 0));
  const percent = Math.round(overall * 100);
  const failed = phase === 'failed';
  const label =
    phase === 'ready'
      ? t.ready
      : failed
        ? t.failed
        : t.phases[phase as keyof typeof t.phases] ?? t.phases.textures;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-neutral-950"
      data-kta-loading
    >
      {/* The game's own palette: warm lamp light off a dark street. */}
      <div className="pointer-events-none absolute inset-0 opacity-70 [background:radial-gradient(circle_at_50%_35%,rgba(245,158,11,0.16),transparent_60%),radial-gradient(circle_at_20%_85%,rgba(20,184,166,0.12),transparent_55%)]" />

      <div className="relative flex w-full max-w-[420px] flex-col items-center px-6">
        <img
          src={`${import.meta.env.BASE_URL}logo.png`}
          alt=""
          className="mb-5 h-20 w-20 rounded-2xl border border-amber-400/30 object-cover shadow-[0_0_40px_rgba(245,158,11,0.25)]"
          draggable={false}
        />

        <h1 className="font-display text-center text-2xl font-bold tracking-wide text-amber-300 sm:text-3xl">
          {t.title}
        </h1>
        <p className="font-arabic mt-1 text-center text-[13px] text-neutral-400">{t.subtitle}</p>

        <div className="mt-8 w-full">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <span className="font-arabic text-[13px] font-bold text-neutral-100">{label}</span>
            <span dir="ltr" className="font-hud text-[12px] tabular-nums text-amber-300">
              {percent}%
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-800/90 ring-1 ring-inset ring-white/10">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ease-out ${
                failed ? 'bg-red-500' : 'bg-gradient-to-r from-amber-500 via-amber-400 to-teal-300'
              }`}
              style={{ width: `${failed ? 100 : Math.max(4, percent)}%` }}
            />
          </div>

          <p className="font-arabic mt-4 text-center text-[12px] leading-relaxed text-neutral-500">
            {failed ? '' : t.hint}
          </p>
        </div>
      </div>
    </div>
  );
}
