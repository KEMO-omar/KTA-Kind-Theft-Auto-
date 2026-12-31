import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, Phone, Radio, SkipForward, Timer, TimerOff } from 'lucide-react';
import type { Language } from '../types/game';
import { VoicePlayer } from '../game/voices';
import { soundEngine } from '../game/audio';
import {
  closeDialogue,
  currentDialogue,
  discardDialogue,
  markDialogueMounted,
  subscribeDialogue,
  type DialogueRequest,
} from '../dialogue/bridge';
import { readingTime } from '../dialogue/conditions';
import { DialogueRunner } from '../dialogue/runner';
import { scriptById } from '../dialogue/missions';
import { speakerStyle } from '../dialogue/speakers';
import type { DialogueFrame } from '../dialogue/types';

/**
 * The dialogue box.
 *
 * It sits over the paused game, reads one frame at a time out of the runner, and
 * hands the flags back when the scene ends. Style follows the HUD: near-black
 * panels, a thin speaker-coloured rule, amber for anything the player can press.
 */

interface DialogueOverlayProps {
  language: Language;
}

const UI_TEXT = {
  ar: {
    continue: 'دوس تكمل',
    pick: 'اختار — أو دوس الرقم',
    skip: 'تخطي المشهد',
    autoOn: 'بيمشي لوحده',
    autoOff: 'بيستنى منك',
    radio: 'راديو',
    phone: 'تليفون',
  },
  en: {
    continue: 'Tap to continue',
    pick: 'Choose — or press a number',
    skip: 'Skip scene',
    autoOn: 'Auto',
    autoOff: 'Manual',
    radio: 'Radio',
    phone: 'Phone',
  },
} as const;

export function DialogueOverlay({ language }: DialogueOverlayProps) {
  const request = useSyncExternalStore(subscribeDialogue, currentDialogue, currentDialogue);
  if (!request) return null;
  return (
    <DialogueScene
      key={`${request.scriptId}:${request.missionId ?? ''}`}
      request={request}
      language={language}
    />
  );
}

function DialogueScene({ request, language }: { request: DialogueRequest; language: Language }) {
  const script = useMemo(() => scriptById(request.scriptId), [request.scriptId]);
  const [runner] = useState(() =>
    script
      ? new DialogueRunner(script, { language, context: request.context }).start()
      : null,
  );
  const [frame, setFrame] = useState<DialogueFrame | null>(() => runner?.frame() ?? null);
  const [revealed, setRevealed] = useState(0);
  const [auto, setAuto] = useState(true);
  const playerRef = useRef<VoicePlayer | null>(null);
  const autoRef = useRef(auto);
  const text = UI_TEXT[language];
  const isRtl = language === 'ar';

  autoRef.current = auto;

  const finish = useCallback(
    (skipped: boolean) => {
      if (!runner) return;
      closeDialogue({
        scriptId: request.scriptId,
        missionId: request.missionId,
        flags: runner.flagsSnapshot,
        finished: !skipped,
        skipped,
      });
    },
    [request.missionId, request.scriptId, runner],
  );

  const advance = useCallback(() => {
    if (!runner || !frame || frame.finished) return;
    // First tap finishes the line being typed, the second moves on.
    if (revealed < frame.text.length) {
      setRevealed(frame.text.length);
      return;
    }
    if (frame.choices.length > 0) return;
    runner.advance();
    setFrame(runner.frame());
  }, [frame, revealed, runner]);

  const choose = useCallback(
    (choiceId: string) => {
      if (!runner) return;
      soundEngine.playAction('door');
      runner.choose(choiceId);
      setFrame(runner.frame());
    },
    [runner],
  );

  // The scene is on screen: tell the engine, which is holding the world paused
  // and waiting to know whether it has something to show.
  useEffect(() => {
    markDialogueMounted(request.scriptId);
  }, [request.scriptId]);

  // If the game view is torn down under the scene (restart, character change),
  // drop it instead of leaving a stale scene for the next session to open.
  useEffect(() => () => discardDialogue(), []);

  // A scene with no script must not hold the game hostage.
  useEffect(() => {
    if (!runner) finish(true);
  }, [finish, runner]);

  // Typewriter.
  useEffect(() => {
    if (!frame || frame.finished) return;
    const total = frame.text.length;
    setRevealed(0);
    if (total === 0) return;
    const step = Math.max(1, Math.round(total / 34));
    const id = window.setInterval(() => {
      setRevealed((current) => {
        const next = current + step;
        if (next >= total) {
          window.clearInterval(id);
          return total;
        }
        return next;
      });
    }, 20);
    return () => window.clearInterval(id);
  }, [frame]);

  // A recorded take plays with its line; a text-only line is held for reading.
  useEffect(() => {
    if (!frame || frame.finished) return;
    const player = playerRef.current ?? (playerRef.current = new VoicePlayer());
    player.stop();
    let cancelled = false;
    let timer = 0;
    const speaker = speakerStyle(frame.who);
    const start = async () => {
      // A script that sets `hold` on the line owns the timing; otherwise the
      // line is held long enough to read, or as long as its take runs.
      const hasHold = frame.hold !== undefined && frame.hold > 0;
      let hold = hasHold ? (frame.hold as number) : readingTime(frame.text);
      // The line may name its own take set. Aseela's current script was
      // recorded as asila_###, and the speaker's own set is an older recording
      // that says different words.
      const takeSet = frame.voiceCharacter ?? speaker.voice;
      if (frame.voice !== undefined && takeSet) {
        const seconds = await player.play(takeSet, frame.voice, 0.9);
        if (cancelled) return;
        if (!hasHold && seconds > 0.2) hold = Math.max(hold, seconds + 0.6);
      }
      if (cancelled || !autoRef.current || frame.choices.length > 0 || !frame.canAdvance) return;
      timer = window.setTimeout(() => {
        if (cancelled) return;
        runner?.advance();
        setFrame(runner?.frame() ?? null);
      }, hold * 1000);
    };
    void start();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      player.stop();
    };
    // The scene re-plans when the line changes; `auto` is read through the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame]);

  // Keys: space/enter/right to move on, 1-9 to answer, and Escape stays inside
  // the scene so it cannot open the pause menu on top of it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.code === 'KeyP') {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (event.key === ' ' || event.key === 'Enter' || event.key === 'ArrowLeft') {
        event.preventDefault();
        event.stopImmediatePropagation();
        advance();
        return;
      }
      if (/^[1-9]$/.test(event.key) && frame) {
        const choice = frame.choices[Number(event.key) - 1];
        if (choice) {
          event.preventDefault();
          event.stopImmediatePropagation();
          choose(choice.id);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [advance, choose, frame]);

  // The last line ends the scene.
  useEffect(() => {
    if (frame?.finished) finish(false);
  }, [finish, frame?.finished]);

  if (!frame || frame.finished) return null;

  const speaker = speakerStyle(frame.who);
  const showName = !speaker.narration;
  const shown = frame.text.slice(0, revealed);
  const typing = revealed < frame.text.length;
  const Forward = isRtl ? ChevronLeft : ChevronRight;
  const progress = frame.total > 0 ? Math.min(1, (frame.index + 1) / frame.total) : 0;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-30 flex flex-col justify-end select-none"
      onClick={advance}
      role="dialog"
      data-dialogue={frame.scriptId}
      aria-label={frame.title.ar}
    >
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/20" />

      {/*
        A phone held upright is a supported way to play, so the box has to get
        out of the way of the touch controls rather than sit on top of them: the
        fire and jump buttons live in the bottom band of the screen, and this
        layer is above them, so in portrait the box used to cover them and take
        their taps. In portrait it now sits above that band and stops at 45vh, so
        the scene and the controls are both reachable. Landscape is unchanged.
      */}
      <div className="relative mx-auto w-full max-w-3xl px-2.5 pb-2.5 sm:px-5 sm:pb-5 [@media(max-height:520px)]:px-1.5 [@media(max-height:520px)]:pb-1.5 [@media(orientation:portrait)]:pb-[24vh]">
        <div className="max-h-[86vh] overflow-y-auto rounded-xl border border-white/12 bg-neutral-950/94 shadow-2xl backdrop-blur [@media(orientation:portrait)]:max-h-[45vh]">
          <div
            className="h-[3px] w-full"
            style={{ background: `linear-gradient(90deg, ${speaker.color}, transparent 85%)` }}
          />
          <div className="p-3 sm:p-4 [@media(max-height:520px)]:p-2">
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-2 [@media(max-height:520px)]:mb-1 [@media(max-height:520px)]:pb-1">
              <div className="flex min-w-0 flex-col">
                <span className="font-arabic truncate text-[11px] font-bold text-amber-300/90">
                  {language === 'ar' ? frame.title.ar : frame.title.en ?? frame.title.ar}
                </span>
                {frame.place && (
                  <span className="font-arabic truncate text-[10px] text-neutral-500 [@media(max-height:520px)]:hidden">
                    {language === 'ar' ? frame.place.ar : frame.place.en ?? frame.place.ar}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    setAuto((value) => !value);
                  }}
                  className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold ${
                    auto
                      ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
                      : 'border-white/15 bg-white/5 text-neutral-400'
                  }`}
                  title={auto ? text.autoOn : text.autoOff}
                >
                  {auto ? <Timer className="h-3 w-3" /> : <TimerOff className="h-3 w-3" />}
                  <span>{auto ? text.autoOn : text.autoOff}</span>
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    runner?.skip();
                    finish(true);
                  }}
                  className="flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-semibold text-neutral-300 hover:border-white/30 hover:text-white"
                  title={text.skip}
                >
                  <SkipForward className="h-3 w-3" />
                  <span>{text.skip}</span>
                </button>
              </div>
            </div>

            {showName && (
              <div className="mb-2 flex items-center gap-2.5 [@media(max-height:520px)]:mb-1">
                {speaker.portraitUrl ? (
                  <img
                    src={speaker.portraitUrl}
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-md object-cover [@media(max-height:520px)]:h-7 [@media(max-height:520px)]:w-7"
                    style={{ boxShadow: `0 0 0 1.5px ${speaker.color}88` }}
                  />
                ) : (
                  <div
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-sm font-bold [@media(max-height:520px)]:h-7 [@media(max-height:520px)]:w-7 [@media(max-height:520px)]:text-xs"
                    style={{ background: `${speaker.color}26`, color: speaker.color }}
                  >
                    {(isRtl ? speaker.name.ar : speaker.name.en ?? speaker.name.ar).slice(0, 1)}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-arabic text-sm font-bold sm:text-base" style={{ color: speaker.color }}>
                    {isRtl ? speaker.name.ar : speaker.name.en ?? speaker.name.ar}
                  </span>
                  {frame.via && (
                    <span className="flex items-center gap-1 rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-300">
                      {frame.via === 'radio' ? <Radio className="h-2.5 w-2.5" /> : <Phone className="h-2.5 w-2.5" />}
                      {frame.via === 'radio' ? text.radio : text.phone}
                    </span>
                  )}
                  {frame.echo && (
                    <span className="rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                      {isRtl ? 'كلامك' : 'You'}
                    </span>
                  )}
                </div>
              </div>
            )}

            <p
              className={`font-arabic text-[15px] leading-relaxed sm:text-lg [@media(max-height:520px)]:text-[13px] [@media(max-height:520px)]:leading-snug ${
                speaker.narration ? 'italic text-neutral-300' : 'font-medium text-white'
              }`}
            >
              {shown}
              {typing && <span className="ms-0.5 inline-block h-4 w-[2px] animate-pulse bg-white/70 align-middle" />}
            </p>

            {frame.choices.length > 0 && (
              <div className="mt-3 flex flex-col gap-1.5 [@media(max-height:520px)]:mt-1.5 [@media(max-height:520px)]:gap-1">
                {frame.choices.map((choice, index) => (
                  <button
                    key={choice.id}
                    type="button"
                    data-dialogue-choice={choice.id}
                    onClick={(event) => {
                      event.stopPropagation();
                      choose(choice.id);
                    }}
                    className="group flex w-full items-center gap-2.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-2 text-start transition-colors hover:border-amber-400/60 hover:bg-amber-500/15 [@media(max-height:520px)]:gap-1.5 [@media(max-height:520px)]:px-2 [@media(max-height:520px)]:py-1"
                  >
                    <span className="font-hud grid h-6 w-6 shrink-0 place-items-center rounded border border-amber-400/30 bg-amber-500/15 text-[11px] font-bold text-amber-300 [@media(max-height:520px)]:h-5 [@media(max-height:520px)]:w-5">
                      {index + 1}
                    </span>
                    <span className="font-arabic text-sm font-semibold leading-snug text-neutral-100 sm:text-[15px] [@media(max-height:520px)]:text-[12px]">
                      {language === 'ar' ? choice.ar : choice.en ?? choice.ar}
                    </span>
                    <Forward className="ms-auto h-4 w-4 shrink-0 text-neutral-500 group-hover:text-amber-300" />
                  </button>
                ))}
              </div>
            )}

            <div className="mt-2 flex items-center justify-between gap-2 [@media(max-height:520px)]:mt-1">
              <span className="font-arabic text-[11px] text-neutral-500">
                {frame.choices.length > 0 ? text.pick : text.continue}
              </span>
              <span className="font-hud text-[10px] tabular-nums text-neutral-600">
                {frame.index + 1}/{frame.total}
              </span>
            </div>
          </div>
          <div className="h-[2px] w-full bg-white/5">
            <div
              className="h-full transition-[width] duration-300"
              style={{ width: `${progress * 100}%`, background: speaker.color }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
