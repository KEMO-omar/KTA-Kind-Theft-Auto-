import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Language } from '../types/game';
import { VoicePlayer } from '../game/voices';
import { soundEngine } from '../game/audio';
import {
  closeDialogue,
  currentDialogue,
  markDialogueMounted,
  subscribeDialogue,
  type DialogueRequest,
} from '../dialogue/bridge';
import { readingTime } from '../dialogue/conditions';
import { DialogueRunner } from '../dialogue/runner';
import { scriptById } from '../dialogue/missions';
import { speakerStyle } from '../dialogue/speakers';
import type { DialogueFrame, SpeakerId } from '../dialogue/types';
import {
  deliverLine,
  endScene,
  sceneAuto,
  sceneChoices,
  scenePending,
  setSceneControls,
  startScene,
} from '../phone/messages';

/**
 * The dialogue scene, played on Kimo's phone.
 *
 * The box that used to cover the play area is gone; the script, its runner, its
 * takes and its choices are untouched. Each frame is handed to the phone as a
 * message instead of being drawn, the world still holds still for the scene,
 * and the answers are the replies at the bottom of the thread.
 *
 * This component draws nothing. It is the driver: it owns the runner, the
 * timing and the voice, and it tells the phone what arrived.
 */

interface DialogueOverlayProps {
  language: Language;
}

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
    script ? new DialogueRunner(script, { language, context: request.context }).start() : null,
  );
  const [frame, setFrame] = useState<DialogueFrame | null>(() => runner?.frame() ?? null);
  const [auto, setAuto] = useState(true);
  const playerRef = useRef<VoicePlayer | null>(null);
  const autoRef = useRef(auto);
  const threadRef = useRef<string>('');
  // A line is delivered once, even though React may run this component's
  // effects twice while it is being checked in development.
  const deliveredRef = useRef(new Set<string>());

  autoRef.current = auto;

  const playerSpeaker: SpeakerId = useMemo(() => {
    const who = request.context?.player;
    return who === 'abqarino' || who === 'aseela' || who === 'kimo' ? who : 'kimo';
  }, [request.context?.player]);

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
    if (frame.choices.length > 0) return;
    runner.advance();
    setFrame(runner.frame());
  }, [frame, runner]);

  const choose = useCallback(
    (choiceId: string) => {
      if (!runner) return;
      soundEngine.playAction('door');
      runner.choose(choiceId);
      setFrame(runner.frame());
    },
    [runner],
  );

  const skip = useCallback(() => {
    if (!runner) return;
    runner.skip();
    finish(true);
  }, [finish, runner]);

  // The phone answers with whatever the newest render's closures know.
  const apiRef = useRef({ advance, choose, skip, setAuto });
  apiRef.current = { advance, choose, skip, setAuto };

  // The scene takes over the phone: one thread for this mission's conversation,
  // opened the way a call would open it.
  useEffect(() => {
    if (!script) return;
    threadRef.current = startScene({
      scriptId: script.id,
      missionId: request.missionId,
      title: script.title,
      place: script.place,
      pending: script.nodes.length,
    });
    // The world is paused and waiting to know the scene has somewhere to play.
    markDialogueMounted(request.scriptId);
    setSceneControls({
      next: () => apiRef.current.advance(),
      choose: (choiceId: string) => apiRef.current.choose(choiceId),
      skip: () => apiRef.current.skip(),
      setAuto: (value: boolean) => apiRef.current.setAuto(value),
    });
    return () => {
      setSceneControls(null);
      endScene();
    };
  }, [request.missionId, request.scriptId, script]);

  // A scene with no script must not hold the game hostage.
  useEffect(() => {
    if (!runner) finish(true);
  }, [finish, runner]);

  // Each line becomes a message the moment it comes up, and the thread keeps
  // its count of what is still on its way.
  useEffect(() => {
    if (!frame) return;
    if (frame.finished) {
      finish(false);
      return;
    }
    const key = `${frame.scriptId}:${frame.index}:${frame.echo ? 'echo' : 'line'}`;
    if (!deliveredRef.current.has(key)) {
      deliveredRef.current.add(key);
      deliverLine({
        threadId: threadRef.current,
        who: frame.who,
        text: { ar: frame.text },
        via: frame.via,
        playerSpeaker,
        lineKey: key,
      });
      soundEngine.playAction('message');
    }
    scenePending(Math.max(0, frame.total - frame.index - 1));
    sceneChoices(
      frame.choices.map((choice) => ({ id: choice.id, ar: choice.ar, en: choice.en })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, playerSpeaker]);

  useEffect(() => {
    sceneAuto(auto);
  }, [auto]);

  // A recorded take plays with its line; a text-only line is held for reading.
  useEffect(() => {
    if (!frame || frame.finished) return;
    const player = playerRef.current ?? (playerRef.current = new VoicePlayer());
    player.stop();
    let cancelled = false;
    let timer = 0;
    const speaker = frame.who;
    const start = async () => {
      const hasHold = frame.hold !== undefined && frame.hold > 0;
      let hold = hasHold ? (frame.hold as number) : readingTime(frame.text);
      const takeSet = frame.voiceCharacter ?? speakerStyle(speaker).voice;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame]);

  // Keys: space/enter move on, 1-9 answer, and Escape stays inside the scene so
  // it cannot open the pause menu on top of it. The phone owns the pointer.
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
        apiRef.current.advance();
        return;
      }
      if (/^[1-9]$/.test(event.key) && frame) {
        const choice = frame.choices[Number(event.key) - 1];
        if (choice) {
          event.preventDefault();
          event.stopImmediatePropagation();
          apiRef.current.choose(choice.id);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [frame]);

  return null;
}
