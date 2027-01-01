import React, { useEffect, useRef, useState } from 'react';
import { CHARACTERS, SELECTABLE_CHARACTERS } from './data/characters';
import { CharacterProfile, HudSnapshot, Language, SavedGameState, TimeOfDay } from './types/game';
import { IntroScreen } from './components/IntroScreen';
import { GameHud } from './components/GameHud';
import { PauseMenu } from './components/PauseMenu';
import { CheatModal } from './components/CheatModal';
import { DialogueOverlay } from './components/DialogueOverlay';
import { GamePhone } from './components/GamePhone';
import { CinematicOverlay } from './components/CinematicOverlay';
import { CampaignEndCard } from './components/CampaignEndCard';
import { LoadingScreen } from './components/LoadingScreen';
import { RotateOverlay } from './components/RotateOverlay';
import { KtaGameEngine, type BuildProgress } from './game/engine';
import { discardDialogue } from './dialogue/bridge';
import { phoneSnapshot, phoneState, resetPhone, restorePhone } from './phone/messages';
import { clearGameSave, loadGameSave, openingFilmSeen, writeGameSave } from './game/saveSystem';
import { OPENING_FILM_SEEN_KEY, openingFilmFor } from './data/films/opening';
import { captureRequested, installAudioCapture, type AudioCapture } from './cinema/captureAudio';

/**
 * Capture mode, installed at module load.
 *
 * A film is recorded from this game, and its sound has to come off the same
 * clock as its picture. Installed here, before React mounts and before the
 * voice player has made a single element, so every take in the session is
 * capturable. Nothing happens without `?capture` in the URL: the flag is the
 * whole of the switch, and the normal path is untouched.
 */
if (captureRequested()) {
  const capture = installAudioCapture();
  if (capture) {
    (window as unknown as { __ktaCapture: AudioCapture }).__ktaCapture = capture;
  }
}

/**
 * Who the world is built with before anyone has been picked.
 *
 * The opening film needs a world and a player rig, and it now plays before the
 * start screen, so it is built with the default lead. Kimo is the only
 * selectable lead today; if a second one is ever added, picking him keeps this
 * engine and picking anyone else builds another, which is the same teardown the
 * game already does when the character changes.
 */
const BOOT_CHARACTER: CharacterProfile = SELECTABLE_CHARACTERS[0] ?? CHARACTERS[0];

/**
 * `?hud=0` hides the HUD, the dialogue and the film bars.
 *
 * A dev switch and nothing else: no button, no menu entry, off unless the URL
 * asks for it. It exists so a screenshot can show what the game looks like
 * rather than what the interface looks like - judging a room's lighting through
 * a stats card, a mission banner and a subtitle box is guesswork.
 */
const HUD_HIDDEN = (() => {
  try {
    return new URLSearchParams(window.location.search).get('hud') === '0';
  } catch {
    return false;
  }
})();

export function App() {
  const [language, setLanguage] = useState<Language>('ar');
  const [savedGame, setSavedGame] = useState<SavedGameState | null>(() => loadGameSave());
  // The opening film comes before the start screen, so on a run that has one
  // still to show, the world is built straight away with the default lead and
  // the pick happens afterwards. With no film to show this is exactly what it
  // was: nothing is built until a character is chosen.
  const [opensWithFilm] = useState(
    () => Boolean(openingFilmFor(BOOT_CHARACTER.id)) && !openingFilmSeen(OPENING_FILM_SEEN_KEY),
  );
  const [phase, setPhase] = useState<'film' | 'start' | 'play'>(opensWithFilm ? 'film' : 'start');
  const [activeCharacter, setActiveCharacter] = useState<CharacterProfile | null>(
    opensWithFilm ? BOOT_CHARACTER : null,
  );
  const [sessionSeed, setSessionSeed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cheatsOpen, setCheatsOpen] = useState(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  // The world build, as the engine measures it, until the first playable frame.
  const [building, setBuilding] = useState(false);
  const [build, setBuild] = useState<BuildProgress | null>(null);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<KtaGameEngine | null>(null);
  const pendingInitialSaveRef = useRef<SavedGameState | null>(null);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  }, [language]);

  useEffect(() => {
    if (!activeCharacter || !canvasMountRef.current) return;

    const initialSave = pendingInitialSaveRef.current;
    pendingInitialSaveRef.current = null;

    // The loading screen goes up with the engine, before it has built anything.
    setBuild(null);
    setBuilding(true);

    const engine = new KtaGameEngine({
      container: canvasMountRef.current,
      character: activeCharacter,
      language,
      initialSave,
      onHudUpdate: (snapshot) => setHud(snapshot),
      onPauseRequest: () => {
        setPaused((prev) => {
          const next = !prev;
          engine.setPaused(next);
          return next;
        });
      },
      onOpeningFilmEnd: () => {
        // The film is over: hold the world where it stands and put the start
        // screen up. Control is only given back when a character is chosen.
        engine.setPaused(true);
        setPhase('start');
      },
      onAutoSave: (state) => {
        // The phone is part of the save, written from wherever it stands now.
        const withPhone = { ...state, phone: phoneSnapshot() };
        if (writeGameSave(withPhone)) {
          setSavedGame(withPhone);
        }
      },
    });
    engineRef.current = engine;
    // A save carries the phone with it: continuing or loading puts the threads
    // back exactly as they were read. A new run starts with an empty one.
    restorePhone(initialSave?.phone ?? null);
    if (new URLSearchParams(location.search).has('debug')) {
      (window as unknown as { __kta: KtaGameEngine }).__kta = engine;
      // A dev build also gets a teleport, so a route can be walked from a
      // machine with no controller. `import.meta.env.DEV` is a literal false in
      // a production build, so this branch and the method behind it are gone
      // from the shipped bundle.
      if (import.meta.env.DEV) {
        (window as unknown as { __ktaTeleport: (x: number, z: number, y?: number) => unknown }).__ktaTeleport =
          (x, z, y) => engine.debugTeleport(x, z, y);
        (window as unknown as { __ktaVehicleAnim: () => unknown }).__ktaVehicleAnim = () => engine.debugVehicleAnimation();
        // A still frame of an exact second of a running film: the renderer here
        // is slow enough that the film runs on behind a screenshot.
        (window as unknown as { __ktaFilmSeek: (t: number) => unknown }).__ktaFilmSeek = (t) => engine.debugFilmSeek(t);
        (window as unknown as { __ktaFilmRelease: () => unknown }).__ktaFilmRelease = () => engine.debugFilmRelease();
        // A mission by id, and the phone's own state, so a headless run can
        // check what arrived instead of trusting a screenshot.
        (window as unknown as { __ktaStartMission: (id: string) => unknown }).__ktaStartMission = (id) =>
          engine.debugStartMission(id);
        (window as unknown as { __ktaPhone: () => unknown }).__ktaPhone = () => phoneState();
      }
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
      setBuilding(false);
      // The view is going away (restart, character change): a scene left open
      // would be waiting for a mission that no longer exists, and the phone's
      // threads belong to the run that just ended.
      discardDialogue();
      resetPhone();
    };
    // Intentionally keyed only on character/sessionSeed so language toggles do not tear down WebGL
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCharacter, sessionSeed]);

  useEffect(() => {
    engineRef.current?.setLanguage(language);
  }, [language]);

  // The bar reads the engine's own count of finished build steps. Polling is
  // cheap and keeps the engine free of React callbacks; 120 ms is enough for a
  // bar that also animates its width.
  useEffect(() => {
    if (!building) return;
    const tick = () => {
      const next = engineRef.current?.buildProgress();
      if (!next) return;
      setBuild(next);
      if (next.phase === 'ready' || next.phase === 'failed') {
        setBuilding(false);
        // [cinema] The cover comes down and the opening film starts in the same
        // commit, so the first thing the player sees is the film's first frame.
        // It is a no-op when there is no film for this run, or when it has
        // already been seen: the game then opens exactly as it did before.
        if (next.phase === 'ready') engineRef.current?.playOpeningFilm();
      }
    };
    tick();
    const id = window.setInterval(tick, 120);
    return () => window.clearInterval(id);
  }, [building]);

  const handleResume = () => {
    setPaused(false);
    setCheatsOpen(false);
    engineRef.current?.setPaused(false);
  };

  const handleOpenPause = () => {
    setCheatsOpen(false);
    setPaused(true);
    engineRef.current?.setPaused(true);
  };

  const handleOpenCheats = () => {
    setPaused(false);
    setCheatsOpen(true);
    engineRef.current?.setPaused(true);
  };

  const handleCloseCheats = () => {
    setCheatsOpen(false);
    engineRef.current?.setPaused(false);
  };

  const handleRestart = () => {
    pendingInitialSaveRef.current = null;
    setPaused(false);
    setSessionSeed((s) => s + 1);
  };

  const handleChangeCharacter = () => {
    if (engineRef.current) {
      const state = { ...engineRef.current.exportSaveState(), phone: phoneSnapshot() };
      if (writeGameSave(state)) {
        setSavedGame(state);
      }
    }
    setPaused(false);
    setHud(null);
    setActiveCharacter(null);
    setPhase('start');
  };

  /**
   * A character has been chosen on the start screen.
   *
   * When the world already exists and it is his, there is nothing to rebuild:
   * the film played in that world, and pressing start simply gives control back.
   * Anyone else is a different world, and that is the existing teardown.
   */
  const handleStartGame = (char: CharacterProfile) => {
    if (engineRef.current && activeCharacter && char.id === activeCharacter.id) {
      setPaused(false);
      engineRef.current.setPaused(false);
      setPhase('play');
      return;
    }
    pendingInitialSaveRef.current = null;
    setPaused(false);
    setPhase('play');
    setActiveCharacter(char);
  };

  const handleContinueSaved = () => {
    const latest = loadGameSave();
    if (!latest) return;
    const hero = CHARACTERS.find((c) => c.id === latest.characterId) ?? CHARACTERS[0];
    pendingInitialSaveRef.current = latest;
    setSavedGame(latest);
    setPaused(false);
    setPhase('play');
    setActiveCharacter(hero);
    // A save is restored into a world built with it, so the engine is rebuilt
    // even when it is already standing for the same character.
    setSessionSeed((s) => s + 1);
  };

  /**
   * `window.KTA_SAVE` is the synchronous flush the Android shell calls before
   * it closes the app. The game already writes on change, so this is belt and
   * braces: it returns whether the write happened, and the shell waits for it.
   */
  useEffect(() => {
    const w = window as unknown as { KTA_SAVE?: () => boolean };
    w.KTA_SAVE = () => {
      if (!engineRef.current) return false;
      return writeGameSave(engineRef.current.exportSaveState());
    };
    return () => {
      delete w.KTA_SAVE;
    };
  }, []);

  const handleSaveNow = (): boolean => {
    if (!engineRef.current) return false;
    const state = { ...engineRef.current.exportSaveState(), phone: phoneSnapshot() };
    const ok = writeGameSave(state);
    if (ok) setSavedGame(state);
    return ok;
  };

  const handleLoadSave = (): boolean => {
    const latest = loadGameSave();
    if (!latest || !engineRef.current) return false;
    setSavedGame(latest);
    engineRef.current.applySaveState(latest, true);
    restorePhone(latest.phone ?? null);
    return true;
  };

  const handleClearSave = () => {
    clearGameSave();
    setSavedGame(null);
    resetPhone();
  };

  if (!activeCharacter) {
    return (
      <>
        <RotateOverlay language={language} />
        <IntroScreen
        language={language}
        savedGame={savedGame}
        onLanguageChange={setLanguage}
        onStartGame={(char) => {
          pendingInitialSaveRef.current = null;
          setPaused(false);
          resetPhone();
          setActiveCharacter(char ?? CHARACTERS[0]);
        }}
        onContinueSave={handleContinueSaved}
        />
      </>
    );
  }

  return (
    <div className="relative w-full h-full bg-neutral-950 overflow-hidden">
      <RotateOverlay language={language} />
      {/* Isolated WebGL mount container */}
      <div ref={canvasMountRef} className="w-full h-full touch-none select-none" />

      {phase === 'play' && hud && !HUD_HIDDEN && (
        <GameHud
          hud={hud}
          character={activeCharacter}
          language={language}
          onPause={handleOpenPause}
          onOpenCheats={handleOpenCheats}
          onCycleWeapon={(dir: 1 | -1) => engineRef.current?.cycleWeapon(dir)}
          onCycleRadio={() => engineRef.current?.cycleRadio()}
          onCycleTime={() => engineRef.current?.cycleTimeOfDay()}
          onToggleBuddy={() => engineRef.current?.toggleBuddyFollow()}
          onCycleDriveCam={() => engineRef.current?.cycleDriveCameraMode()}
          onToggleAim={() => engineRef.current?.toggleAimMode()}
          onExecuteShopOption={(shopId, optionId) => engineRef.current?.executeShopOption(shopId, optionId)}
          onRespawn={() => engineRef.current?.respawnPlayer()}
          onToggleVehicle={() => engineRef.current?.toggleVehicleEntry()}
          onStartMission={() => engineRef.current?.tryStartNearbyMission()}
          onBuyFood={() => engineRef.current?.tryBuyFood()}
          onTouchMove={(x, y, boost) => engineRef.current?.setTouchInput(x, y, boost)}
          onTouchFire={(firing) => engineRef.current?.setTouchFire(firing)}
          onTouchJumpOrDrift={(active) => engineRef.current?.setTouchJumpOrDrift(active)}
          onInteract={() => engineRef.current?.handleInteractKey()}
        />
      )}

      {/* Mission dialogue: plays over the paused game, owns its own input. */}
      {/* The build's own screen: over everything, until the first playable frame. */}
      {building && <LoadingScreen progress={build} language={language} />}

      {!HUD_HIDDEN && <DialogueOverlay language={language} />}

      {/* The start screen, after the film and before play. It sits over the
          world the film played in, which is held still underneath, and it opens
          on the pick when the film has just played: the slideshow it would
          otherwise start on is the intro the film has already been. */}
      {phase === 'start' && (
        <div className="absolute inset-0 z-30">
          <IntroScreen
            language={language}
            savedGame={savedGame}
            onLanguageChange={setLanguage}
            onStartGame={handleStartGame}
            onContinueSave={handleContinueSaved}
            {...(opensWithFilm
              ? ({ initialStage: 'select' } as unknown as Partial<React.ComponentProps<typeof IntroScreen>>)
              : {})}
          />
        </div>
      )}

      {/* Kimo's phone: the messages, and the threads they land in. */}
      <GamePhone
        language={language}
        mission={hud?.activeMission ?? null}
        cinematic={Boolean(hud?.cinematic)}
      />

      {/* The film in front of a mission: bars, the line, and the control lock. */}
      <CinematicOverlay language={language} />

      {phase === 'play' && paused && hud && (
        <PauseMenu
          hud={hud}
          language={language}
          hasSave={Boolean(savedGame)}
          onLanguageChange={setLanguage}
          onResume={handleResume}
          onOpenCheats={handleOpenCheats}
          onChangeCharacter={handleChangeCharacter}
          onRestart={handleRestart}
          onSetTimeOfDay={(mode: TimeOfDay) => {
            engineRef.current?.setTimeOfDay(mode);
          }}
          onSaveNow={handleSaveNow}
          onLoadSave={handleLoadSave}
          onClearSave={handleClearSave}
        />
      )}

      {/* The end of the campaign. It sits above everything else - the world is
          held still under it, and the one thing on it is the way back. */}
      {phase === 'play' && hud && hud.campaignEnding && (
        <CampaignEndCard hud={hud} language={language} onFinish={() => engineRef.current?.finishCampaignEnding()} />
      )}

      {phase === 'play' && cheatsOpen && hud && (
        <CheatModal
          language={language}
          activeCheats={hud.activeCheats}
          onActivateCheat={(codeOrId) => engineRef.current?.activateCheat(codeOrId) ?? { ok: false }}
          onClose={handleCloseCheats}
        />
      )}
    </div>
  );
}

export default App;

