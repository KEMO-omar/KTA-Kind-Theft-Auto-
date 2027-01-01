/**
 * Kimo's phone: the messages that arrive in it, and which screen it is on.
 *
 * The phone is where a line is shown now. The dialogue layer still walks its
 * script with the same runner and the same takes; it hands each line here
 * instead of drawing a box over the play area. The engine hands the mission's
 * own orders here too.
 *
 * Nothing in this file knows about three.js or React. The overlay writes, the
 * phone reads, and both go through the same tiny store so the badge, the list
 * and the open thread can never disagree about what has arrived.
 */

import type { Language } from '../types/game';
import type { LocalizedText, SpeakerId } from '../dialogue/types';
import { speakerStyle } from '../dialogue/speakers';

export type PhoneScreen = 'home' | 'list' | 'thread';

/** Who a line came from: a speaker in the cast, or the mission itself. */
export type PhoneSenderId = SpeakerId | 'mission' | 'unknown';

export interface PhoneMessage {
  id: string;
  threadId: string;
  /** `in` from someone else, `out` from Kimo, `system` for narration. */
  kind: 'in' | 'out' | 'system';
  senderId: PhoneSenderId;
  name: LocalizedText;
  color: string;
  portraitUrl?: string;
  text: LocalizedText;
  at: number;
  via?: 'phone' | 'radio';
  read: boolean;
  /**
   * The script line this message is, `scriptId:index`. A mission that restarts
   * after a reload plays its opening scene again, and the thread is the record
   * of the conversation, not a second copy of it.
   */
  lineKey?: string;
}

export interface PhoneThread {
  id: string;
  title: LocalizedText;
  subtitle?: LocalizedText;
  color: string;
  portraitUrl?: string;
  missionId?: string;
  scriptId?: string;
  updatedAt: number;
}

export interface PhoneChoice {
  id: string;
  ar: string;
  en?: string;
}

export interface PhoneScene {
  threadId: string;
  scriptId: string;
  missionId?: string;
  title: LocalizedText;
  place?: LocalizedText;
  /** Lines still to arrive, for the thread's own progress line. */
  pending: number;
  /** Answers on offer right now; the scene waits until one is picked. */
  choices: PhoneChoice[];
  /** The scene moves on by itself. */
  auto: boolean;
}

export interface PhoneState {
  threads: PhoneThread[];
  messages: PhoneMessage[];
  scene: PhoneScene | null;
  open: boolean;
  screen: PhoneScreen;
  threadId: string | null;
  /**
   * The phone came up on its own because a scene started. When the scene ends
   * it goes away again: a phone left standing over the play area after the
   * conversation is over is the clutter Kareem asked to stop, and closing it by
   * hand every mission is not his job.
   */
  openedForScene: boolean;
  /** Bumped on every change so React can tell one snapshot from the next. */
  rev: number;
}

/** What the open thread can ask the scene to do. Set by the dialogue driver. */
export interface SceneControls {
  next: () => void;
  choose: (choiceId: string) => void;
  skip: () => void;
  setAuto: (auto: boolean) => void;
}

const UNKNOWN: LocalizedText = { ar: 'رقم غير معروف', en: 'Unknown number' };
const MISSION: LocalizedText = { ar: 'المهمة', en: 'The mission' };
// A scene's own lines are description, not an order from the mission system,
// and they used to arrive under the same «المهمة» name - the one word Kareem
// asked not to see in front of him while he plays.
const SCENE: LocalizedText = { ar: 'المشهد', en: 'Scene' };

let state: PhoneState = {
  threads: [],
  messages: [],
  scene: null,
  open: false,
  screen: 'home',
  threadId: null,
  openedForScene: false,
  rev: 0,
};

const listeners = new Set<() => void>();
let controls: SceneControls | null = null;
let counter = 0;

function commit(next: Partial<PhoneState>) {
  state = { ...state, ...next, rev: state.rev + 1 };
  listeners.forEach((listener) => listener());
}

export function subscribePhone(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function phoneState(): PhoneState {
  return state;
}

/** Kept outside the snapshot: functions do not belong in render state. */
export function setSceneControls(next: SceneControls | null): void {
  controls = next;
}

export function sceneControls(): SceneControls | null {
  return controls;
}

export function messageId(): string {
  counter += 1;
  return `msg-${Date.now().toString(36)}-${counter}`;
}

/** The thread a mission's scene and its orders share. */
export function missionThreadId(missionId: string): string {
  return `mission:${missionId}`;
}

/** The thread a mission's orders go to, kept apart from its conversation. */
export function ordersThreadId(missionId: string): string {
  return `orders:${missionId}`;
}

/**
 * The thread the game's own "go here next" notes land in.
 *
 * One thread for the whole run, not one per mission: the note is a direction,
 * and the last direction is the one that matters. It is unread when it arrives,
 * so the phone's badge is what says there is something to read, and nothing
 * about it is ever drawn over the play area.
 */
export function planThreadId(): string {
  return 'plan';
}

const PLAN: LocalizedText = { ar: 'الخطة', en: 'The plan' };

/** Where to go next, on the phone, after a mission ends. */
export function deliverPlanNote(input: { text: LocalizedText; where?: { x: number; z: number } }): void {
  const threadId = planThreadId();
  ensureThread({
    id: threadId,
    title: PLAN,
    subtitle: { ar: 'آخر مهمة خلصتها واللي بعدها', en: 'The last mission and the next one' },
    color: '#22d3ee',
  });
  // The same note twice is one note: a reload that replays a completion must
  // not fill the thread with copies of the same sentence.
  const already = state.messages.some((m) => m.threadId === threadId && m.text.ar === input.text.ar);
  if (already) return;
  pushMessage({
    id: messageId(),
    threadId,
    kind: 'in',
    senderId: 'mission',
    name: PLAN,
    color: '#22d3ee',
    text: input.text,
    at: Date.now(),
    read: false,
  });
}

export function sceneThreadId(scriptId: string, missionId?: string): string {
  return missionId ? missionThreadId(missionId) : `scene:${scriptId}`;
}

function ensureThread(thread: Omit<PhoneThread, 'updatedAt'>): PhoneThread {
  const found = state.threads.find((t) => t.id === thread.id);
  if (found) return found;
  const created: PhoneThread = { ...thread, updatedAt: Date.now() };
  commit({ threads: [created, ...state.threads] });
  return created;
}

function pushMessage(message: PhoneMessage) {
  const thread = state.threads.find((t) => t.id === message.threadId);
  const threads = thread
    ? [{ ...thread, updatedAt: message.at }, ...state.threads.filter((t) => t.id !== thread.id)]
    : state.threads;
  // A thread on screen is read as it arrives; anything else waits for the badge.
  const seen = state.open && state.screen === 'thread' && state.threadId === message.threadId;
  commit({
    messages: [...state.messages, seen ? { ...message, read: true } : message],
    threads,
  });
  if (seen) markThreadRead(message.threadId);
}

/** Style for a speaker id, with a home for anyone who is not in the cast. */
function senderStyle(senderId: PhoneSenderId): { name: LocalizedText; color: string; portraitUrl?: string } {
  if (senderId === 'mission') return { name: MISSION, color: '#f59e0b' };
  if (senderId === 'unknown') return { name: UNKNOWN, color: '#a3a3a3' };
  const style = speakerStyle(senderId);
  if (!style || style.id === 'scene') return { name: UNKNOWN, color: '#a3a3a3' };
  return { name: style.name, color: style.color, portraitUrl: style.portraitUrl };
}

/** A line of a scene, arriving on the phone. */
export function deliverLine(input: {
  threadId: string;
  who: SpeakerId;
  text: LocalizedText;
  via?: 'phone' | 'radio';
  playerSpeaker: SpeakerId;
  lineKey?: string;
}): void {
  if (input.lineKey && state.messages.some((m) => m.threadId === input.threadId && m.lineKey === input.lineKey)) {
    return;
  }
  const narration = input.who === 'scene';
  const outgoing = input.who === input.playerSpeaker;
  const senderId: PhoneSenderId = narration ? 'mission' : input.who;
  const style = narration ? { name: SCENE, color: '#a3a3a3' } : senderStyle(senderId);
  pushMessage({
    id: messageId(),
    threadId: input.threadId,
    kind: narration ? 'system' : outgoing ? 'out' : 'in',
    senderId,
    name: style.name,
    color: style.color,
    portraitUrl: style.portraitUrl,
    text: input.text,
    at: Date.now(),
    via: narration ? undefined : input.via,
    read: false,
    lineKey: input.lineKey,
  });
}

/**
 * A mission's order, from the mission itself.
 *
 * It does NOT go into the mission's conversation thread. That thread is the
 * scene the phone opens on its own, so an order landing in it read as a message
 * arriving in the middle of a conversation - the «مهمة» message telling him to
 * kill three, which Kareem asked not to see in front of him while he plays. The
 * orders keep their own thread instead: it never opens itself and it never
 * counts as unread, so nothing in the play area asks for attention, and the
 * order is still there for him to read when he wants it.
 */
export function deliverMissionOrder(input: {
  missionId: string;
  title: LocalizedText;
  text: LocalizedText;
  subtitle?: LocalizedText;
}): void {
  const threadId = ordersThreadId(input.missionId);
  ensureThread({
    id: threadId,
    title: { ar: 'أوامر المهمة', en: 'Mission orders' },
    subtitle: input.subtitle ?? input.title,
    color: '#f59e0b',
    missionId: input.missionId,
  });
  pushMessage({
    id: messageId(),
    threadId,
    kind: 'in',
    senderId: 'mission',
    name: MISSION,
    color: '#f59e0b',
    text: input.text,
    at: Date.now(),
    // Unread on arrival, so the phone's badge tells him an order came in. It
    // never opens the phone and it never draws anything on the play screen:
    // the badge is the whole notification.
    read: false,
    // The same order for the same mission is one message, even when the
    // mission is replayed after a reload.
    lineKey: `order:${input.missionId}:${input.text.ar}`,
  });
}

/** Open a thread for a scene that is starting, and make it the live one. */
export function startScene(input: {
  scriptId: string;
  missionId?: string;
  title: LocalizedText;
  place?: LocalizedText;
  pending: number;
}): string {
  const threadId = sceneThreadId(input.scriptId, input.missionId);
  ensureThread({
    id: threadId,
    title: input.title,
    subtitle: input.place,
    color: '#f59e0b',
    missionId: input.missionId,
    scriptId: input.scriptId,
  });
  commit({
    scene: {
      threadId,
      scriptId: input.scriptId,
      missionId: input.missionId,
      title: input.title,
      place: input.place,
      pending: input.pending,
      choices: [],
      auto: true,
    },
  });
  // A scene plays over a paused world: the phone is the only thing to look at,
  // so it comes up on its own the way a call would - and goes away again when
  // the scene does.
  openPhoneThread(threadId, true);
  return threadId;
}

export function scenePending(pending: number): void {
  if (!state.scene) return;
  commit({ scene: { ...state.scene, pending: Math.max(0, pending) } });
}

export function sceneChoices(choices: PhoneChoice[]): void {
  if (!state.scene) return;
  commit({ scene: { ...state.scene, choices } });
  if (choices.length > 0) openPhoneThread(state.scene.threadId);
}

export function sceneAuto(auto: boolean): void {
  if (!state.scene) return;
  commit({ scene: { ...state.scene, auto } });
}

export function endScene(): void {
  if (!state.scene) return;
  // The scene is over: the phone it brought up leaves with it, unless he is
  // reading something in it that he opened himself.
  if (state.openedForScene) {
    commit({ scene: null, open: false, openedForScene: false });
    return;
  }
  commit({ scene: null });
}

/**
 * Open the phone, by hand, from the pill.
 *
 * It always opens: a tap is never swallowed because there happens to be
 * nothing new. Where it opens is the one useful thing on it - the story if one
 * is running (a scene that is waiting for an answer especially), otherwise the
 * conversation the newest unread message came from, otherwise the home screen.
 */
export function openPhone(): void {
  if (state.open) return;
  if (state.scene) {
    openPhoneThread(state.scene.threadId);
    return;
  }
  const waiting = [...state.messages].reverse().find((message) => !message.read && message.kind !== 'out');
  if (waiting) {
    openPhoneThread(waiting.threadId);
    return;
  }
  commit({ open: true, screen: 'home', threadId: null, openedForScene: false });
}

/** `byScene` marks the phone as the scene's, so it closes when the scene does. */
export function openPhoneThread(threadId: string, byScene = false): void {
  commit({ open: true, screen: 'thread', threadId, openedForScene: byScene });
  markThreadRead(threadId);
}

export function showPhoneHome(): void {
  commit({ screen: 'home', threadId: null, openedForScene: false });
}

export function showPhoneList(): void {
  commit({ screen: 'list', threadId: null, openedForScene: false });
}

export function closePhone(): void {
  if (!state.open) return;
  // A scene waiting for an answer is the one thing the phone cannot be shut
  // on: the world is held still behind it, and the answers are on this screen.
  if (state.scene && state.scene.choices.length > 0) return;
  commit({ open: false, openedForScene: false });
}

/** True while the running scene is waiting for Kimo to pick an answer. */
export function replyIsPending(current: PhoneState): boolean {
  return Boolean(current.scene && current.scene.choices.length > 0);
}

export function markThreadRead(threadId: string): void {
  let changed = false;
  const messages = state.messages.map((message) => {
    if (message.threadId !== threadId || message.read) return message;
    changed = true;
    return { ...message, read: true };
  });
  if (changed) commit({ messages });
}

export function threadMessages(threadId: string): PhoneMessage[] {
  return state.messages.filter((message) => message.threadId === threadId);
}

export function threadUnread(current: PhoneState, threadId: string): number {
  return current.messages.filter((m) => m.threadId === threadId && !m.read && m.kind !== 'out').length;
}

export function unreadCount(current: PhoneState): number {
  return current.messages.filter((m) => !m.read && m.kind !== 'out').length;
}

export function lastMessage(threadId: string): PhoneMessage | undefined {
  const list = threadMessages(threadId);
  return list[list.length - 1];
}

export function formatClock(at: number, language: Language): string {
  const date = new Date(at);
  const hours = date.getHours().toString().padStart(2, '0');
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return language === 'ar' ? `${hours}:${minutes}` : `${hours}:${minutes}`;
}

export function pick(text: LocalizedText, language: Language): string {
  return language === 'en' && text.en ? text.en : text.ar;
}

/** What the save carries: the threads and the messages in them. */
export interface PhoneSnapshot {
  threads: PhoneThread[];
  messages: PhoneMessage[];
  /** How many messages are kept when the phone is written to a save. */
  kept?: number;
}

/** The phone as it stands, ready to be stored next to the mission state. */
export function phoneSnapshot(limit = 240): PhoneSnapshot {
  // A long run can pile up a lot of lines; the newest ones are the ones a
  // player comes back for. The thread list is small and stays whole.
  const messages = state.messages.length > limit ? state.messages.slice(-limit) : state.messages;
  return {
    threads: state.threads.map((thread) => ({ ...thread })),
    messages: messages.map((message) => ({ ...message })),
    kept: limit,
  };
}

/** Put a saved phone back, with nothing open and no scene running. */
export function restorePhone(snapshot?: PhoneSnapshot | null): void {
  const threads = Array.isArray(snapshot?.threads) ? snapshot!.threads : [];
  const messages = Array.isArray(snapshot?.messages) ? snapshot!.messages : [];
  controls = null;
  state = {
    threads: threads.map((thread) => ({ ...thread })),
    messages: messages.map((message) => ({ ...message })),
    scene: null,
    open: false,
    screen: 'home',
    threadId: null,
    openedForScene: false,
    rev: state.rev + 1,
  };
  listeners.forEach((listener) => listener());
}

/** The phone a run starts with: nothing has arrived yet. */
export function resetPhone(): void {
  controls = null;
  state = {
    threads: [],
    messages: [],
    scene: null,
    open: false,
    screen: 'home',
    threadId: null,
    openedForScene: false,
    rev: state.rev + 1,
  };
  listeners.forEach((listener) => listener());
}
