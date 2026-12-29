import React, { useMemo, useState } from 'react';
import { Check, Delete, Search, Smartphone, X, Zap } from 'lucide-react';
import {
  CHEAT_CATEGORY_LABELS,
  CHEAT_CODES,
  CheatCategory,
  CheatDefinition,
  findCheatByInput,
} from '../data/cheats';
import { Language } from '../types/game';
import { STRINGS } from '../data/i18n';

interface CheatModalProps {
  language: Language;
  activeCheats: string[];
  onActivateCheat: (codeOrId: string) => { ok: boolean; toggled?: boolean; label?: string };
  onClose: () => void;
}

const CATEGORIES: Array<'all' | CheatCategory> = ['all', 'superpowers', 'player', 'weapons', 'vehicles', 'world'];

const DIAL_PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLEAR', '0', 'BACK'];

export const CheatModal: React.FC<CheatModalProps> = ({
  language,
  activeCheats,
  onActivateCheat,
  onClose,
}) => {
  const t = STRINGS[language];
  const isRtl = language === 'ar';

  const [category, setCategory] = useState<'all' | CheatCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dialInput, setDialInput] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);

  const previewMatch = useMemo(() => findCheatByInput(dialInput), [dialInput]);

  const filteredCheats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CHEAT_CODES.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (!q) return true;
      return (
        c.title[language].toLowerCase().includes(q) ||
        c.desc[language].toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.dialNumber.includes(q)
      );
    });
  }, [category, searchQuery, language]);

  const triggerCheat = (rawOrId: string, clearDial = false) => {
    const res = onActivateCheat(rawOrId);
    if (!res.ok) {
      setFeedback({ text: t.cheatsNotFound, ok: false });
      return;
    }
    const statusSuffix =
      res.toggled === undefined
        ? ''
        : res.toggled
          ? language === 'ar'
            ? ' — شغالة'
            : ' — ON'
          : language === 'ar'
            ? ' — مقفولة'
            : ' — OFF';
    setFeedback({
      text: `${res.label ?? ''}${statusSuffix}`,
      ok: true,
    });
    if (clearDial) {
      setDialInput('');
    }
  };

  const handleDialSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!dialInput.trim()) return;
    triggerCheat(dialInput, true);
  };

  const handlePadPress = (key: string) => {
    if (key === 'CLEAR') {
      setDialInput('');
      setFeedback(null);
      return;
    }
    if (key === 'BACK') {
      setDialInput((prev) => prev.slice(0, -1));
      return;
    }
    setDialInput((prev) => (prev.length >= 12 ? prev : prev + key));
  };

  const renderCheatRow = (cheat: CheatDefinition) => {
    const isOn = Boolean(cheat.isToggle && activeCheats.includes(cheat.id));
    return (
      <button
        key={cheat.id}
        type="button"
        onClick={() => triggerCheat(cheat.id)}
        className={`w-full min-h-[58px] p-3 rounded-xl border text-start transition-colors flex items-center justify-between gap-3 cursor-pointer ${
          isOn
            ? 'bg-teal-500/15 border-teal-400/60 hover:bg-teal-500/20'
            : 'bg-neutral-950/90 border-white/10 hover:bg-neutral-800/90 hover:border-amber-400/45'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-white truncate">
            <span className="truncate">{cheat.title[language]}</span>
          </div>
          <div className="text-[11px] text-neutral-400 leading-snug mt-0.5 line-clamp-1">
            {cheat.desc[language]}
          </div>
          <div className="flex items-center gap-2 mt-1 text-[11px] font-hud tabular-nums text-amber-400/90">
            <span>#{cheat.dialNumber}</span>
            <span aria-hidden="true">·</span>
            <span>{cheat.code}</span>
          </div>
        </div>

        <div
          className={`shrink-0 min-h-[40px] min-w-[74px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 ${
            isOn
              ? 'bg-teal-500 text-neutral-950'
              : 'bg-amber-500/15 text-amber-300 border border-amber-400/35'
          }`}
        >
          {isOn ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>{t.cheatsActiveOn}</span>
            </>
          ) : (
            <>
              <Zap className="w-3.5 h-3.5" />
              <span>{t.cheatsActivate}</span>
            </>
          )}
        </div>
      </button>
    );
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-40 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] sm:max-h-[88vh] bg-neutral-900 border-t sm:border border-white/15 rounded-t-3xl sm:rounded-2xl text-white flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 bg-neutral-950/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-xl font-bold text-amber-400 truncate">
                {t.cheatsTitle}
              </h2>
              <p className="text-[11px] sm:text-xs text-neutral-400 truncate">{t.cheatsSub}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            aria-label={t.cheatsClose}
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">{t.cheatsClose}</span>
          </button>
        </div>

        {/* Feedback Toast inside Sheet */}
        {feedback && (
          <div
            className={`px-4 sm:px-6 py-2 text-xs sm:text-sm font-semibold border-b shrink-0 ${
              feedback.ok
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Main 2-Zone Body: Mobile Dialer (Left) + 30 Cheats List (Right) */}
        <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Dialer & Text Code Entry Column */}
          <div className="lg:col-span-4 p-4 border-b lg:border-b-0 lg:border-e border-white/10 bg-neutral-950/40 flex flex-col gap-3">
            <div className="text-xs font-semibold text-neutral-300">{t.cheatsDialHint}</div>

            <form onSubmit={handleDialSubmit} className="flex items-stretch gap-2">
              <input
                type="text"
                value={dialInput}
                onChange={(e) => setDialInput(e.target.value)}
                placeholder={t.cheatsInputPlaceholder}
                className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-neutral-950 border border-white/15 focus:border-amber-400 focus:outline-none text-sm font-hud tracking-wider text-white placeholder:text-neutral-500 uppercase"
                dir="ltr"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-neutral-950 font-bold text-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                {t.cheatsActivate}
              </button>
            </form>

            {previewMatch && (
              <button
                type="button"
                onClick={() => triggerCheat(previewMatch.id, true)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-teal-500/15 border border-teal-400/50 text-start text-xs text-teal-200 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="font-semibold truncate">{previewMatch.title[language]}</span>
                <span className="font-hud text-teal-300 shrink-0">#{previewMatch.dialNumber}</span>
              </button>
            )}

            {/* Touch Numeric Keypad */}
            <div dir="ltr" className="grid grid-cols-3 gap-2">
              {DIAL_PAD_KEYS.map((key) => {
                const isClear = key === 'CLEAR';
                const isBack = key === 'BACK';
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handlePadPress(key)}
                    className={`min-h-[46px] rounded-xl font-hud text-sm sm:text-base font-bold border transition-colors active:scale-95 flex items-center justify-center cursor-pointer ${
                      isClear
                        ? 'bg-rose-500/15 border-rose-400/30 text-rose-300 hover:bg-rose-500/25 text-xs'
                        : isBack
                          ? 'bg-neutral-800 border-white/10 text-neutral-200 hover:bg-neutral-700'
                          : 'bg-neutral-900 border-white/10 text-white hover:bg-neutral-800'
                    }`}
                  >
                    {isClear ? t.cheatsClearBtn : isBack ? <Delete className="w-4 h-4" /> : key}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 30 Cheats Interactive Catalog Column */}
          <div className="lg:col-span-8 flex flex-col min-h-0">
            {/* Search & Category Segmented Controls */}
            <div className="p-3 sm:p-4 border-b border-white/10 space-y-2.5 shrink-0 bg-neutral-900">
              <div className="relative">
                <Search className="w-4 h-4 text-neutral-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={language === 'ar' ? 'ابحث في الـ 30 شفرة بالاسم أو الرقم...' : 'Search all 30 cheats by name or #...'}
                  className="w-full min-h-[44px] ps-9 pe-3 py-2 rounded-xl bg-neutral-950 border border-white/15 focus:border-amber-400 focus:outline-none text-xs sm:text-sm text-white placeholder:text-neutral-500"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      category === cat
                        ? 'bg-amber-500 text-neutral-950'
                        : 'bg-neutral-950 text-neutral-300 hover:bg-neutral-800 border border-white/10'
                    }`}
                  >
                    {CHEAT_CATEGORY_LABELS[cat][language]}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Cheats Grid */}
            <div className="flex-1 lg:overflow-y-auto p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start">
              {filteredCheats.map(renderCheatRow)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
