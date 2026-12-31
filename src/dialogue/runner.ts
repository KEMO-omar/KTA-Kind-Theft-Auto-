/**
 * The dialogue runtime: walks a script, collects the flags the player's choices
 * leave behind, and hands the UI one frame at a time.
 *
 * It knows nothing about the game. It is a plain state machine over a
 * `DialogueScript`, which is why it can be walked in a test without a browser.
 */

import { matches, pickText } from './conditions';
import type { Language } from '../types/game';
import type {
  DialogueChoice,
  DialogueFrame,
  DialogueNode,
  DialogueScript,
  Flags,
  LocalizedText,
  SpeakerId,
} from './types';

export interface DialogueRunnerOptions {
  language?: Language;
  /** Flags the script starts with, on top of the script's own `vars`. */
  flags?: Flags;
  /** What the engine knows: `player` is the character the run started as. */
  context?: Flags;
}

export interface SpokenLine {
  who: SpeakerId;
  text: string;
}

export class DialogueRunner {
  private readonly script: DialogueScript;
  private readonly order: DialogueNode[];
  private readonly indexById = new Map<string, number>();
  private readonly context: Flags;
  private readonly flags: Flags;
  private language: Language;

  private cursor = -1;
  private current: DialogueNode | null = null;
  private finished = false;
  private echoText: LocalizedText | null = null;
  private pendingIndex: number | null = null;
  private readonly spoken: SpokenLine[] = [];
  private readonly picked: string[] = [];

  constructor(script: DialogueScript, options: DialogueRunnerOptions = {}) {
    this.script = script;
    this.order = script.nodes;
    this.language = options.language ?? 'ar';
    this.context = options.context ?? {};
    this.flags = { ...(script.vars ?? {}), ...(options.flags ?? {}) };
    this.order.forEach((node, index) => {
      if (node.id) this.indexById.set(node.id, index);
    });
  }

  /** Begin at the top, skipping anything whose condition is not met yet. */
  start(): this {
    this.enter(0);
    return this;
  }

  setLanguage(language: Language) {
    this.language = language;
  }

  get isFinished(): boolean {
    return this.finished;
  }

  /** The flags the player's choices have set, ready to hand back to the game. */
  get flagsSnapshot(): Flags {
    return { ...this.flags };
  }

  get chosenIds(): string[] {
    return [...this.picked];
  }

  get spokenLines(): SpokenLine[] {
    return [...this.spoken];
  }

  /** Everything the script has collected, context included, for conditions. */
  private readFlags(): Flags {
    return { ...this.context, ...this.flags };
  }

  private indexOf(id: string | undefined): number {
    if (!id) return -1;
    const index = this.indexById.get(id);
    return index === undefined ? -1 : index;
  }

  /** The answers the player can see right now. */
  private visibleChoices(node: DialogueNode | null): DialogueChoice[] {
    if (!node?.choices) return [];
    const flags = this.readFlags();
    return node.choices.filter((choice) => matches(choice.when, flags));
  }

  /**
   * Move to a node, skipping the ones whose conditions fail. A skipped node
   * still honours its own `next`, so a writer can gate a block of lines.
   */
  private enter(startIndex: number) {
    let index = startIndex;
    while (index >= 0 && index < this.order.length) {
      const node = this.order[index];
      if (matches(node.when, this.readFlags())) {
        if (node.set) Object.assign(this.flags, node.set);
        this.cursor = index;
        this.current = node;
        this.echoText = null;
        this.pendingIndex = null;
        this.spoken.push({ who: node.who, text: pickText(node, this.language) });
        return;
      }
      index = node.next ? this.indexOf(node.next) : index + 1;
    }
    this.finish();
  }

  private finish() {
    this.finished = true;
    this.current = null;
    this.echoText = null;
    this.pendingIndex = null;
  }

  private nextIndexFor(node: DialogueNode): number {
    if (node.next) {
      const index = this.indexOf(node.next);
      // A target that does not exist ends the scene instead of looping back on
      // itself. `validate.ts` catches it before it ships.
      return index;
    }
    return this.cursor + 1;
  }

  /** Move on: past the line being read, or into the branch after a choice. */
  advance() {
    if (this.finished) return;
    if (this.echoText) {
      const target = this.pendingIndex;
      this.echoText = null;
      this.pendingIndex = null;
      if (target === null) this.finish();
      else this.enter(target);
      return;
    }
    if (!this.current) {
      this.enter(0);
      return;
    }
    // A line with answers waits for one. Tapping the box is not an answer.
    if (this.visibleChoices(this.current).length > 0) return;
    this.enter(this.nextIndexFor(this.current));
  }

  /** Pick an answer by id. Unknown or hidden ids are ignored. */
  choose(choiceId: string) {
    if (this.finished || !this.current) return;
    const choice = this.visibleChoices(this.current).find((c) => c.id === choiceId);
    if (!choice) return;
    if (choice.set) Object.assign(this.flags, choice.set);
    this.picked.push(`${this.current.id ?? `#${this.cursor}`}:${choice.id}`);
    const target = choice.goTo ? this.indexOf(choice.goTo) : this.cursor + 1;
    if (choice.echo === false) {
      this.enter(target);
      return;
    }
    // The choice text is the player's own line. Read it back, then branch.
    this.echoText = { ar: choice.ar, en: choice.en };
    this.pendingIndex = target;
  }

  /** The player asked to leave the scene: keep what was chosen, stop playing. */
  skip() {
    if (this.finished) return;
    this.finish();
  }

  /** The player character's own line, for a choice read back. */
  private get playerSpeaker(): SpeakerId {
    const who = this.context.player;
    if (who === 'abqarino' || who === 'aseela' || who === 'kimo') return who;
    return 'kimo';
  }

  frame(): DialogueFrame {
    const base = {
      scriptId: this.script.id,
      title: this.script.title,
      place: this.script.place,
      index: Math.max(0, this.cursor),
      total: this.order.length,
    };
    if (this.finished || !this.current) {
      return {
        ...base,
        who: this.playerSpeaker,
        text: '',
        choices: [],
        canAdvance: false,
        echo: false,
        finished: true,
      };
    }
    if (this.echoText) {
      return {
        ...base,
        who: this.playerSpeaker,
        text: pickText(this.echoText, this.language),
        choices: [],
        canAdvance: true,
        echo: true,
        finished: false,
      };
    }
    const choices = this.visibleChoices(this.current);
    return {
      ...base,
      who: this.current.who,
      text: pickText(this.current, this.language),
      via: this.current.via,
      voice: this.current.voice,
      voiceCharacter: this.current.voiceCharacter,
      hold: this.current.hold,
      choices,
      canAdvance: choices.length === 0,
      echo: false,
      finished: false,
    };
  }
}
