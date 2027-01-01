import React, { useEffect, useState } from 'react';
import { FolderOpen, Globe, LogOut, Moon, Play, RotateCcw, Save, Smartphone, Sun, Sunset, Trash2, Users } from 'lucide-react';
import { HudSnapshot, Language, TimeOfDay } from '../types/game';
import { STRINGS } from '../data/i18n';
import { getLevelRankTitle } from '../game/saveSystem';
import { getControlScheme } from '../game/device';
import { MinimapCanvas } from './MinimapCanvas';
import { CAMPAIGN_MISSION_TOTAL, campaignMissionsDone } from '../data/campaign';

/**
 * What the map's marks mean, in the same colours the canvas draws them.
 *
 * The map had no key at all: a dozen coloured dots and no way to know that the
 * pink one is the story and the gold ring is where the game wants him next.
 * A legend is the cheapest part of a map and the part that was missing.
 */
const MAP_LEGEND: Array<{ swatch: string; ring?: boolean; label: { ar: string; en: string } }> = [
  { swatch: '#fbbf24', ring: true, label: { ar: 'الجاية', en: 'Next' } },
  { swatch: '#ec4899', label: { ar: 'مهمة القصة', en: 'Story' } },
  { swatch: '#f59e0b', label: { ar: 'مهمة', en: 'Mission' } },
  { swatch: '#14b8a6', label: { ar: 'مشتركة', en: 'Co-op' } },
  { swatch: '#14b8a6', label: { ar: 'بيت', en: 'Safehouse' } },
  { swatch: '#a855f7', label: { ar: 'محل', en: 'Shop' } },
  { swatch: '#1d4ed8', label: { ar: 'قسم شرطة', en: 'Police' } },
  { swatch: '#dc2626', label: { ar: 'مستشفى', en: 'Hospital' } },
  { swatch: '#22c55e', label: { ar: 'أكل', en: 'Food' } },
  { swatch: '#facc15', label: { ar: 'انت', en: 'You' } },
];

interface PauseMenuProps {
  hud: HudSnapshot;
  language: Language;
  hasSave: boolean;
  onLanguageChange: (lang: Language) => void;
  onResume: () => void;
  onOpenCheats: () => void;
  onChangeCharacter: () => void;
  onRestart: () => void;
  onSetTimeOfDay: (mode: TimeOfDay) => void;
  onSaveNow: () => boolean;
  onLoadSave: () => boolean;
  onClearSave: () => void;
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  hud,
  language,
  hasSave,
  onLanguageChange,
  onResume,
  onOpenCheats,
  onChangeCharacter,
  onRestart,
  onSetTimeOfDay,
  onSaveNow,
  onLoadSave,
  onClearSave,
}) => {
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const t = STRINGS[language];
  const isRtl = language === 'ar';
  // The phone gets its own control set described in its own words: a list of
  // keys with the keys taken out is worse than no list at all.
  const controls = getControlScheme() === 'touch' ? t.controlsListTouch : t.controlsList;

  /**
   * The app's exit bridge, if this page is running inside the Android shell.
   *
   * The shell injects `window.KTA.exit()`, which flushes the save, waits up to
   * half a second and closes the app properly instead of backgrounding it. In a
   * plain browser there is no bridge, and an exit button that does nothing is
   * worse than no button, so it is not drawn at all.
   */
  const hasExitBridge = typeof window !== 'undefined' && Boolean((window as unknown as { KTA?: { exit?: () => void } }).KTA?.exit);
  const handleExit = () => {
    (window as unknown as { KTA?: { exit?: () => void } }).KTA?.exit?.();
  };

  const handleSave = () => {
    const ok = onSaveNow();
    if (ok) setSaveNotice(t.savedToast);
  };

  const handleLoad = () => {
    const ok = onLoadSave();
    if (ok) setSaveNotice(t.loadedToast);
  };

  const [confirmClear, setConfirmClear] = useState(false);

  // The map takes the height the menu has, not a fixed 224: on a 390-tall
  // landscape phone a 224 px square plus a legend and the save row does not
  // fit, and a map that is cut off is the same as no map.
  // Which map he is looking at. The whole world fits a square the size of a
  // thumbnail, and a dozen rings in one district merge into one orange smear;
  // the close view is the one that answers "where do I go", so it is what the
  // menu opens on.
  const [mapMode, setMapMode] = useState<'local' | 'world'>('local');
  const [mapSize, setMapSize] = useState(() =>
    typeof window === 'undefined' ? 224 : window.innerHeight < 380 ? 148 : window.innerHeight < 430 ? 176 : 248,
  );
  useEffect(() => {
    const onResize = () =>
      setMapSize(window.innerHeight < 380 ? 148 : window.innerHeight < 430 ? 176 : 248);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleClear = () => {
    // Deleting the save cannot be undone, so it takes a second, deliberate tap.
    if (!confirmClear) {
      setConfirmClear(true);
      setSaveNotice('');
      return;
    }
    setConfirmClear(false);
    onClearSave();
    setSaveNotice(t.clearedToast);
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-40 flex items-center justify-center bg-neutral-950/95 p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-white"
    >
      {/* The panel is the viewport: a landscape phone gives it 390 px of height,
          and a layout that wants 440 does not get it - the last row ends up
          sliced by the screen edge, where a tap lands on nothing. So the grid
          is exactly as tall as the screen, each column owns its own scrolling,
          and no row is ever drawn outside it. */}
      <div className="grid h-full max-h-[calc(100dvh-0.5rem)] w-full max-w-5xl grid-cols-2 gap-2 overflow-hidden rounded-xl border border-white/15 bg-neutral-900 p-2">
        {/* Left Column: Full City Map & Session Stats */}
        <div className="flex min-h-0 flex-col items-center gap-1.5 overflow-y-auto overscroll-contain pe-0.5">
          <div className="w-full flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-amber-400">{t.cityMap}</h2>
              <div className="text-xs text-cyan-300 font-semibold font-hud tabular-nums">
                {t.levelLabel} {hud.level} · {getLevelRankTitle(hud.level, language)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onLanguageChange(language === 'en' ? 'ar' : 'en')}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-amber-400" />
              <span>{language === 'en' ? 'عربي' : 'English'}</span>
            </button>
          </div>

          {/* Where the game wants him next, on the map's own card: the map
              answers "where", this line answers "which one". */}
          <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-teal-400/30 bg-neutral-950 px-2 py-1">
            <span className="truncate text-[11px] font-semibold text-teal-200">
              {hud.activeMission
                ? language === 'ar'
                  ? `شغال على: ${hud.activeMission.title.ar}`
                  : `On: ${hud.activeMission.title.en}`
                : hud.nextSpot
                  ? `${language === 'ar' ? 'الجاية' : 'Next'}: ${hud.nextSpot.title} · ${Math.round(hud.nextSpot.distance)} ${language === 'ar' ? 'م' : 'm'}`
                  : language === 'ar'
                    ? 'مفيش مهمة جاية'
                    : 'Nothing next'}
            </span>
            <span className="shrink-0 font-hud text-[10px] tabular-nums text-neutral-400">
              {campaignMissionsDone(hud.completedMissionIds)}/{CAMPAIGN_MISSION_TOTAL}
            </span>
            <div data-map-mode={mapMode} className="flex shrink-0 items-center gap-1">
              {[
                { id: 'local' as const, label: { ar: 'قريب', en: 'Near' } },
                { id: 'world' as const, label: { ar: 'الكل', en: 'All' } },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMapMode(opt.id)}
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                    mapMode === opt.id
                      ? 'border-amber-400 bg-amber-500 text-neutral-950'
                      : 'border-white/15 bg-neutral-900 text-neutral-300 hover:bg-neutral-800'
                  }`}
                >
                  {opt.label[language]}
                </button>
              ))}
            </div>
          </div>

          {mapMode === 'local' ? (
            <MinimapCanvas hud={hud} size={mapSize} range={175} declutter />
          ) : (
            <MinimapCanvas hud={hud} size={mapSize} fullMap declutter />
          )}

          {/* The key to the marks above. */}
          <div className="flex w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-lg border border-white/10 bg-neutral-950 px-1.5 py-1">
            {MAP_LEGEND.map((item) => (
              <span key={item.label.ar} className="flex items-center gap-1">
                <span
                  className={`inline-block shrink-0 ${item.ring ? 'rounded-full border-2' : 'rounded-sm'}`}
                  style={
                    item.ring
                      ? { width: 9, height: 9, borderColor: item.swatch }
                      : { width: 7, height: 7, background: item.swatch }
                  }
                />
                <span className="text-[9px] leading-none text-neutral-300">{item.label[language]}</span>
              </span>
            ))}
          </div>

          <div className="grid w-full grid-cols-4 gap-1.5 text-center">
            {[
              { label: t.missionsCompleted, val: hud.stats.missionsDone },
              { label: t.carsDriven, val: hud.stats.carsDriven },
              { label: t.takedowns, val: hud.stats.takedowns },
              { label: t.stuntsLanded, val: hud.stats.stuntsLanded },
            ].map((s) => (
              <div key={s.label} className="rounded-md border border-white/10 bg-neutral-950 px-1 py-0.5">
                <div className="font-hud text-[12px] font-bold tabular-nums text-white">{s.val}</div>
                <div className="text-[9px] text-neutral-400">{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Controls, Save/Load, Atmosphere & Actions */}
        <div className="flex min-h-0 flex-col gap-2 overflow-hidden">
          {/* The key list is the one thing here that can give up height: the
              buttons under it are what a player opens the menu for, and they
              were being pushed off the bottom of a landscape phone. */}
          <div className="flex min-h-0 flex-1 flex-col">
            <h3 className="mb-1 shrink-0 font-display text-sm font-bold text-white">{t.controlsGuide}</h3>
            <div className="mb-1 grid min-h-0 flex-1 grid-cols-1 gap-y-0 overflow-y-auto overscroll-contain pr-1">
              {controls.map((c) => (
                <div
                  key={c.key}
                  className="flex items-center justify-between gap-2 border-b border-white/10 py-0.5 text-[10px]"
                >
                  <span className="font-hud font-bold text-amber-400 whitespace-nowrap">{c.key}</span>
                  <span className="text-neutral-300 text-end">{c.desc}</span>
                </div>
              ))}
            </div>

          </div>

          <div className="flex shrink-0 flex-col gap-1.5">
            <button
              type="button"
              onClick={onResume}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-2 py-2.5 font-display text-sm font-bold text-neutral-950 shadow-[0_2px_0_rgba(0,0,0,0.35)] transition-colors hover:bg-amber-400 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span className="truncate">{t.resume}</span>
            </button>
              {/* Save / Load Progress Controls */}
              <div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={handleSave}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-600/20 px-2 py-1.5 text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-600/35 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.saveNow}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLoad}
                    disabled={!hasSave}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-600/20 px-2 py-1.5 text-[11px] font-semibold text-sky-300 transition-colors hover:bg-sky-600/35 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.loadSave}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    disabled={!hasSave}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                      confirmClear
                        ? 'bg-rose-600 text-white border-rose-400'
                        : 'bg-rose-600/15 hover:bg-rose-600/30 border-rose-400/35 text-rose-300'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{confirmClear ? t.confirmDelete : t.clearSave}</span>
                  </button>
                </div>
                {confirmClear && (
                  <div className="mt-2 rounded-lg border border-rose-400/40 bg-rose-950/40 px-3 py-2">
                    <div className="text-xs text-rose-200 font-semibold mb-2">{t.clearSaveConfirm}</div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleClear}
                        className="flex-1 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                      >
                        {t.confirmDelete}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="flex-1 py-1.5 rounded-md bg-neutral-800 hover:bg-neutral-700 border border-white/15 text-neutral-200 text-xs font-bold cursor-pointer"
                      >
                        {t.confirmCancel}
                      </button>
                    </div>
                  </div>
                )}
                {saveNotice && (
                  <div className="mt-2 text-xs text-emerald-400 font-medium text-center">{saveNotice}</div>
                )}
              </div>

              <div className="mb-2">
                <div className="sr-only">{t.timeOfDayLabel}</div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'sunset' as TimeOfDay, icon: Sunset },
                    { id: 'day' as TimeOfDay, icon: Sun },
                    { id: 'night' as TimeOfDay, icon: Moon },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSetTimeOfDay(opt.id)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                        hud.timeOfDay === opt.id
                          ? 'bg-amber-500 text-neutral-950 border-amber-400'
                          : 'bg-neutral-950 text-neutral-300 border-white/10 hover:bg-neutral-800'
                      }`}
                    >
                      <opt.icon className="w-3.5 h-3.5" />
                      <span>{t.timeNames[opt.id]}</span>
                    </button>
                  ))}
                </div>
              </div>

            <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={onOpenCheats}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2 py-2 text-[11px] font-semibold text-amber-300 transition-colors hover:bg-amber-500/30 cursor-pointer"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span className="truncate">{t.cheatsBtn}</span>
            </button>
            <button
              type="button"
              onClick={onChangeCharacter}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-neutral-800 px-2 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-neutral-700 cursor-pointer"
            >
              <Users className="w-4 h-4 text-teal-400 shrink-0" />
              <span className="truncate">{t.changeCharacter}</span>
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-neutral-800 px-2 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-neutral-700 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="truncate">{t.restartCity}</span>
            </button>
            {hasExitBridge && (
              <button
                type="button"
                onClick={handleExit}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2 py-2 text-[11px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/25 cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span className="truncate">{language === 'ar' ? 'خروج' : 'Exit'}</span>
              </button>
            )}
          </div>
          </div>
        </div>
      </div>
    </div>
  );
};
