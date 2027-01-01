import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  BatteryFull,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Phone as PhoneIcon,
  Radio,
  Signal,
  SkipForward,
  Smartphone,
  Target,
  Timer,
  TimerOff,
  Wifi,
  X,
} from 'lucide-react';
import type { Language, MissionInfo } from '../types/game';
import { soundEngine } from '../game/audio';
import {
  closePhone,
  replyIsPending,
  formatClock,
  markThreadRead,
  openPhone,
  openPhoneThread,
  phoneState,
  pick,
  sceneControls,
  showPhoneHome,
  showPhoneList,
  subscribePhone,
  threadMessages,
  threadUnread,
  unreadCount,
  type PhoneMessage,
  type PhoneState,
  type PhoneThread,
} from '../phone/messages';

/**
 * Kimo's phone, the one he carries in the game.
 *
 * It is where the story's lines live now: a mission's conversation, the orders
 * the mission sends, and the answers Kimo gives back. It opens over the game
 * and closes again, and while it is closed the play area has nothing on it but
 * the button and its unread count.
 *
 * The whole panel is one device held in the hand: bezel, status bar, a home
 * screen, a messages app and threads. Sizes are tuned for a landscape phone
 * first (the game is landscape only), and it simply grows on a desktop.
 */

const UI = {
  ar: {
    phone: 'الموبايل',
    replyShort: 'رد',
    messages: 'الرسائل',
    mission: 'المهمة',
    noMessages: 'مفيش رسائل لسه',
    noMessagesHint: 'أول ما حد يكلمك، الرسالة هتنزل هنا.',
    kimoPhone: 'موبايل كيمو',
    back: 'رجوع',
    close: 'إغلاق',
    reply: 'اختار ردك',
    next: 'التالي',
    skip: 'تخطي المشهد',
    autoOn: 'بيمشي لوحده',
    autoOff: 'بيستنى منك',
    waiting: 'مستني ردك',
    left: 'فاضل',
    radio: 'راديو',
    call: 'تليفون',
    newBadge: 'رسائل جديدة',
    order: 'أمر مهمة',
    you: 'أنت',
  },
  en: {
    phone: 'Phone',
    replyShort: 'Reply',
    messages: 'Messages',
    mission: 'Mission',
    noMessages: 'No messages yet',
    noMessagesHint: 'When someone talks to you, it lands here.',
    kimoPhone: "Kimo's phone",
    back: 'Back',
    close: 'Close',
    reply: 'Pick your reply',
    next: 'Next',
    skip: 'Skip scene',
    autoOn: 'Auto',
    autoOff: 'Manual',
    waiting: 'Waiting for you',
    left: 'Left',
    radio: 'Radio',
    call: 'Phone',
    newBadge: 'new',
    order: 'Mission order',
    you: 'You',
  },
} as const;

function usePhone(): PhoneState {
  return useSyncExternalStore(subscribePhone, phoneState, phoneState);
}

/** The small control at the bottom of the screen, where the dialogue box was. */
export function PhoneButton({ language, compact = false }: { language: Language; compact?: boolean }) {
  const state = usePhone();
  const t = UI[language];
  const unread = unreadCount(state);
  const answer = replyIsPending(state);
  const ringing = unread > 0 || answer;
  return (
    <button
      type="button"
      data-phone-button="1"
      onClick={() => {
        soundEngine.playAction('door');
        if (state.open) closePhone();
        else openPhone();
      }}
      className={`pointer-events-auto relative flex items-center border shadow-lg transition-colors cursor-pointer ${
        compact ? 'justify-center gap-1 rounded-lg px-2 py-1.5' : 'gap-1.5 rounded-full px-3 py-1.5'
      } ${
        ringing
          ? 'border-amber-300/80 bg-amber-500 text-neutral-950'
          : 'border-white/20 bg-neutral-950/85 text-neutral-200 hover:bg-neutral-900'
      }`}
      aria-label={t.phone}
    >
      {ringing && <span className="absolute inset-0 animate-ping rounded-full border border-amber-300/50" aria-hidden />}
      <Smartphone className={`h-4 w-4 ${ringing ? 'text-neutral-950' : 'text-amber-400'}`} />
      {!compact && (
        <span className="font-arabic text-[11px] font-bold leading-none">{answer ? t.replyShort : t.phone}</span>
      )}
      {answer ? (
        <span data-phone-answer="1" className="grid h-4 min-w-4 place-items-center rounded-full bg-neutral-950 px-1 font-hud text-[10px] font-bold leading-none text-amber-300">
          !
        </span>
      ) : null}
      {!answer && ringing && (
        <span
          data-phone-unread={unread}
          className="grid h-4 min-w-4 place-items-center rounded-full bg-neutral-950 px-1 font-hud text-[10px] font-bold leading-none text-amber-300 tabular-nums"
        >
          {unread}
        </span>
      )}
    </button>
  );
}

export function GamePhone({
  language,
  mission,
  cinematic,
}: {
  language: Language;
  mission: MissionInfo | null;
  cinematic: boolean;
}) {
  const state = usePhone();
  const t = UI[language];
  const isRtl = language === 'ar';

  useEffect(() => {
    if (cinematic) closePhone();
  }, [cinematic]);

  // The phone belongs to the game: Escape closes it instead of opening the
  // pause menu on top of it.
  useEffect(() => {
    if (!state.open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closePhone();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [state.open]);

  if (!state.open || cinematic) return null;

  const thread = state.threadId ? state.threads.find((item) => item.id === state.threadId) ?? null : null;
  const Back = isRtl ? ChevronRight : ChevronLeft;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      data-game-phone="1"
      className="fixed inset-0 z-40 flex items-center justify-center select-none"
    >
      <div className="absolute inset-0 bg-black/45" onClick={closePhone} aria-hidden data-phone-scrim="1" />
      <div
        className="relative rounded-[2.1rem] border border-white/15 bg-neutral-900 p-[5px] shadow-[0_28px_70px_-18px_rgba(0,0,0,0.95)]"
        style={{ width: 'min(34vw, 322px)', height: 'min(calc(100dvh - 14px), 660px)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[1.75rem] bg-[#07070a]">
          <StatusBar language={language} />
          {/* The screen itself. Every page of the phone is drawn on this, and
              it is opaque: the phone used to let the street through it, so the
              home screen read as a window onto the road rather than as a
              telephone. The notch and the home indicator are the body's, and
              are untouched. */}
          <div data-phone-screen="1" className="relative min-h-0 flex-1 bg-[#07070a]">
            {state.screen === 'home' && (
              <HomeScreen language={language} state={state} mission={mission} />
            )}
            {state.screen === 'list' && <MessageList language={language} state={state} />}
            {state.screen === 'thread' && thread && <ThreadView language={language} state={state} thread={thread} />}
            {state.screen === 'thread' && !thread && <MessageList language={language} state={state} />}
          </div>
          <div className="flex items-center justify-center pb-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => (state.screen === 'home' ? closePhone() : showPhoneHome())}
              className="h-1.5 w-14 rounded-full bg-white/30 hover:bg-white/60"
              aria-label={state.screen === 'home' ? t.close : t.back}
            />
          </div>
        </div>
        {/* The island, so the panel reads as a phone and not as a dialog. */}
        <div className="pointer-events-none absolute left-1/2 top-[10px] h-[9px] w-[52px] -translate-x-1/2 rounded-full bg-black/85" />
      </div>
    </div>
  );
}

function StatusBar({ language }: { language: Language }) {
  const now = new Date();
  const clock = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
  return (
    <div className="flex shrink-0 items-center justify-between px-4 pt-1.5 pb-1 text-white/80" dir="ltr">
      <span className="font-hud text-[9px] font-bold tabular-nums">{clock}</span>
      <span className="flex items-center gap-1">
        <Signal className="h-2.5 w-2.5" />
        <Wifi className="h-2.5 w-2.5" />
        <BatteryFull className="h-3 w-3" />
      </span>
      <span className="sr-only">{language}</span>
    </div>
  );
}

function AppTile({
  icon,
  label,
  badge,
  hint,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  badge?: number;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex flex-col items-center gap-1 cursor-pointer"
    >
      <span className="relative grid h-11 w-11 place-items-center rounded-[0.9rem] border border-white/25 bg-gradient-to-br from-neutral-700/90 to-neutral-900 text-amber-300 shadow-lg">
        {icon}
        {badge ? (
          <span className="absolute -end-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 font-hud text-[9px] font-bold leading-none text-white tabular-nums">
            {badge}
          </span>
        ) : null}
      </span>
      <span className="font-arabic text-[9px] font-semibold text-white/90">{label}</span>
      {hint ? <span className="font-arabic max-w-[64px] truncate text-[8px] text-white/45">{hint}</span> : null}
    </button>
  );
}

function HomeScreen({
  language,
  state,
  mission,
}: {
  language: Language;
  state: PhoneState;
  mission: MissionInfo | null;
}) {
  const t = UI[language];
  const unread = unreadCount(state);
  const now = new Date();
  const clock = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
  const newestThread = state.threads[0];
  return (
    <div className="absolute inset-0">
      {/* A dark screen with a warm glow at the top, and nothing of the world in
          it. The city photograph that was here is the same city he is driving
          through, so a phone showing it read as a transparent phone with the
          street behind it. A wallpaper is a picture of nothing in particular. */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#101728] via-[#0a0e18] to-[#05060a]" />
      <div className="absolute inset-x-0 top-0 h-3/5 bg-[radial-gradient(ellipse_at_top,rgba(251,191,36,0.18),rgba(251,191,36,0)_70%)]" />
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-[radial-gradient(ellipse_at_bottom,rgba(20,184,166,0.14),rgba(20,184,166,0)_70%)]" />
      <div className="relative flex h-full flex-col px-3 pb-2 pt-1">
        <div className="pt-2 text-center">
          <div className="font-hud text-[28px] font-bold leading-none text-white tabular-nums">{clock}</div>
          <div className="font-arabic mt-1 text-[9px] text-white/60">{t.kimoPhone}</div>
        </div>

        <div className="mt-auto flex flex-col items-center gap-3">
          <div className="grid w-full grid-cols-2 justify-items-center gap-1">
            <AppTile
              icon={<MessageSquare className="h-5 w-5" />}
              label={t.messages}
              badge={unread}
              onClick={showPhoneList}
            />
            <AppTile
              icon={<Target className="h-5 w-5" />}
              label={t.mission}
              hint={mission ? pick(mission.title, language) : undefined}
              onClick={() => {
                if (newestThread) openPhoneThread(newestThread.id);
                else showPhoneList();
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function Avatar({ thread, size = 30 }: { thread: PhoneThread; size?: number }) {
  if (thread.portraitUrl) {
    return (
      <img
        src={thread.portraitUrl}
        alt=""
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size, boxShadow: `0 0 0 1.5px ${thread.color}77` }}
      />
    );
  }
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full"
      style={{ width: size, height: size, background: `${thread.color}26`, color: thread.color, boxShadow: `0 0 0 1.5px ${thread.color}55` }}
    >
      <Target className="h-4 w-4" />
    </span>
  );
}

function ScreenHeader({
  title,
  subtitle,
  onBack,
  right,
  isRtl,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  right?: React.ReactNode;
  isRtl: boolean;
}) {
  const Back = isRtl ? ChevronRight : ChevronLeft;
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-neutral-950/80 px-2 py-1.5">
      <button
        type="button"
        onClick={onBack}
        className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 cursor-pointer"
      >
        <Back className="h-3.5 w-3.5" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="font-arabic truncate text-[11px] font-bold text-white">{title}</div>
        {/* The place line: where the scene is happening. It was cut to one
            truncated line, which on a 390-tall phone left «قسم الشرطة · مكتب
            المأمور · بعد نص الـ…» - the one line that says where he is, with
            the answer cut off. Two lines now, and it wraps instead of
            ellipsising. */}
        {subtitle ? (
          <div className="font-arabic line-clamp-2 text-[8px] leading-tight text-neutral-400">{subtitle}</div>
        ) : null}
      </div>
      {right}
    </div>
  );
}

function MessageList({ language, state }: { language: Language; state: PhoneState }) {
  const t = UI[language];
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title={t.messages} onBack={showPhoneHome} isRtl={language === 'ar'} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {state.threads.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-1 px-5 text-center">
            <MessageSquare className="h-6 w-6 text-neutral-600" />
            <div className="font-arabic text-[11px] font-bold text-neutral-300">{t.noMessages}</div>
            <div className="font-arabic text-[9px] leading-relaxed text-neutral-500">{t.noMessagesHint}</div>
          </div>
        )}
        {state.threads.map((thread) => {
          const messages = threadMessages(thread.id);
          const last = messages[messages.length - 1];
          const unread = threadUnread(state, thread.id);
          return (
            <button
              key={thread.id}
              type="button"
              data-thread-row={thread.id}
              onClick={() => openPhoneThread(thread.id)}
              className="flex w-full items-center gap-2 border-b border-white/5 px-2.5 py-2 text-start hover:bg-white/5 cursor-pointer"
            >
              <Avatar thread={thread} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-arabic truncate text-[10.5px] font-bold text-white">
                    {pick(thread.title, language)}
                  </span>
                  <span className="font-hud shrink-0 text-[8px] text-neutral-500 tabular-nums">
                    {last ? formatClock(last.at, language) : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="font-arabic truncate text-[9px] text-neutral-400">
                    {last ? (last.kind === 'system' ? pick(last.text, language) : pick(last.text, language)) : ''}
                  </span>
                  {unread > 0 && (
                    <span className="grid h-3.5 min-w-3.5 shrink-0 place-items-center rounded-full bg-rose-500 px-1 font-hud text-[8px] font-bold leading-none text-white tabular-nums">
                      {unread}
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Bubble({ message, language }: { message: PhoneMessage; language: Language }) {
  const t = UI[language];
  if (message.kind === 'system') {
    return (
      <div className="my-1 flex justify-center px-2">
        <span className="font-arabic rounded-md bg-white/5 px-2 py-1 text-center text-[8.5px] italic leading-snug text-neutral-400">
          {pick(message.text, language)}
        </span>
      </div>
    );
  }
  const outgoing = message.kind === 'out';
  return (
    <div className={`flex w-full ${outgoing ? 'justify-end' : 'justify-start'}`}>
      <div
        data-message-kind={message.kind}
        className={`max-w-[86%] rounded-2xl px-2 py-1.5 shadow-sm ${
          outgoing
            ? 'rounded-se-sm bg-amber-500 text-neutral-950'
            : 'rounded-ss-sm border border-white/10 bg-neutral-800/90 text-white'
        }`}
      >
        {!outgoing && (
          <div className="mb-0.5 flex items-center gap-1">
            <span className="font-arabic text-[8.5px] font-bold" style={{ color: message.color }}>
              {pick(message.name, language)}
            </span>
            {message.via && (
              <span className="flex items-center gap-0.5 rounded bg-white/10 px-1 text-[7px] font-semibold text-neutral-300">
                {message.via === 'radio' ? <Radio className="h-2 w-2" /> : <PhoneIcon className="h-2 w-2" />}
                {message.via === 'radio' ? t.radio : t.call}
              </span>
            )}
          </div>
        )}
        <div className={`font-arabic text-[11px] leading-relaxed ${outgoing ? 'font-semibold' : 'font-medium'}`}>
          {pick(message.text, language)}
        </div>
        <div
          className={`mt-0.5 flex items-center justify-end gap-1 font-hud text-[7.5px] tabular-nums ${
            outgoing ? 'text-neutral-900/60' : 'text-neutral-500'
          }`}
        >
          {outgoing && <span className="font-arabic">{t.you}</span>}
          {formatClock(message.at, language)}
        </div>
      </div>
    </div>
  );
}

function ThreadView({ language, state, thread }: { language: Language; state: PhoneState; thread: PhoneThread }) {
  const t = UI[language];
  const messages = threadMessages(thread.id);
  const scene = state.scene && state.scene.threadId === thread.id ? state.scene : null;
  const controls = sceneControls();
  const scroller = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, scene?.choices.length]);

  useEffect(() => {
    markThreadRead(thread.id);
  }, [thread.id, messages.length]);

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader
        title={pick(thread.title, language)}
        subtitle={thread.subtitle ? pick(thread.subtitle, language) : undefined}
        onBack={showPhoneList}
        isRtl={language === 'ar'}
        right={
          scene ? (
            <button
              type="button"
              onClick={() => {
                controls?.skip();
              }}
              className="flex shrink-0 items-center gap-1 rounded-md border border-white/15 bg-white/5 px-1.5 py-1 text-[8px] font-semibold text-neutral-300 hover:text-white cursor-pointer"
              title={t.skip}
            >
              <SkipForward className="h-2.5 w-2.5" />
              <span className="font-arabic">{t.skip}</span>
            </button>
          ) : null
        }
      />

      <div ref={scroller} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 py-2" data-thread-scroll>
        {messages.length === 0 && (
          <div className="font-arabic pt-6 text-center text-[9px] text-neutral-500">{t.noMessages}</div>
        )}
        {messages.map((message) => (
          <Bubble key={message.id} message={message} language={language} />
        ))}
      </div>

      {scene && (
        <div className="shrink-0 border-t border-white/10 bg-neutral-950/85 px-2 py-1.5" data-scene-footer>
          {scene.choices.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span className="font-arabic text-[8px] font-semibold text-amber-300/90">{t.reply}</span>
              {scene.choices.map((choice, index) => (
                <button
                  key={choice.id}
                  type="button"
                  data-reply-choice={choice.id}
                  onClick={() => {
                    soundEngine.playAction('door');
                    controls?.choose(choice.id);
                  }}
                  className="font-arabic flex w-full items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/10 px-2 py-1.5 text-start text-[10px] font-semibold text-amber-100 hover:bg-amber-500/20 cursor-pointer"
                >
                  <span className="font-hud grid h-4 w-4 shrink-0 place-items-center rounded bg-amber-500/25 text-[8px] font-bold text-amber-200">
                    {index + 1}
                  </span>
                  <span className="leading-snug">{language === 'ar' ? choice.ar : choice.en ?? choice.ar}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => controls?.next()}
                className="font-arabic flex flex-1 items-center justify-center gap-1 rounded-md border border-white/15 bg-white/5 py-1.5 text-[10.5px] font-bold text-neutral-200 hover:bg-white/10 cursor-pointer"
              >
                {t.next}
                {language === 'ar' ? <ChevronLeft className="h-2.5 w-2.5" /> : <ChevronRight className="h-2.5 w-2.5" />}
              </button>
              <button
                type="button"
                onClick={() => controls?.setAuto(!scene.auto)}
                className={`font-arabic flex items-center gap-1 rounded-md border px-2 py-1.5 text-[10px] font-semibold cursor-pointer ${
                  scene.auto
                    ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-white/15 bg-white/5 text-neutral-400'
                }`}
              >
                {scene.auto ? <Timer className="h-2.5 w-2.5" /> : <TimerOff className="h-2.5 w-2.5" />}
                {scene.auto ? t.autoOn : t.autoOff}
              </button>

            </div>
          )}
        </div>
      )}
    </div>
  );
}
