/**
 * `npm run dialogue:check` — validates every script and walks each one through
 * the runner, taking the first answer each time, then the last, to prove both
 * ends of every branch reach an ending with the flags intact.
 */

import { DIALOGUE_SCRIPTS, resolveMissionGameplay } from '../missions';
import { DialogueRunner } from '../runner';
import { validateAll } from '../validate';
import { MISSION_10 } from '../../data/mission10TowerKeeper';
import { MISSION_11 } from '../../data/mission11HajSelim';
import { MISSION_12 } from '../../data/mission12SecondPulse';
import { MISSION_07 } from '../../data/mission07BigBilal';
import { MISSION_08 } from '../../data/mission08TheirMoney';

declare const process: { exit(code?: number): never };

const { issues, stats } = validateAll();

console.log('Dialogue scripts');
console.log('---------------');
for (const stat of stats) {
  console.log(
    `${stat.scriptId.padEnd(28)} lines ${String(stat.lines).padStart(3)}  choices ${String(stat.choices).padStart(2)}  longest walk ${String(stat.longestPath).padStart(3)}`,
  );
}

const errors = issues.filter((issue) => issue.level === 'error');
const warnings = issues.filter((issue) => issue.level === 'warning');

if (issues.length > 0) {
  console.log('\nIssues');
  for (const issue of issues) {
    const where = issue.node ? ` [${issue.node}]` : '';
    console.log(`  ${issue.level.toUpperCase()} ${issue.scriptId}${where}: ${issue.message}`);
  }
}

/**
 * Walk a script to its end, answering with `pick(choices)` each time it asks.
 * Fails loudly if the runner ever refuses to move.
 */
function walk(scriptId: string, pick: (count: number) => number, context: Record<string, string> = {}) {
  const script = DIALOGUE_SCRIPTS[scriptId];
  const runner = new DialogueRunner(script, { language: 'ar', context }).start();
  let guard = 0;
  let chosen = 0;
  while (!runner.isFinished) {
    const frame = runner.frame();
    if (frame.choices.length > 0) {
      const index = Math.min(pick(frame.choices.length), frame.choices.length - 1);
      runner.choose(frame.choices[index].id);
      chosen += 1;
      runner.advance();
    } else {
      runner.advance();
    }
    guard += 1;
    if (guard > 4000) throw new Error(`${scriptId} did not finish`);
  }
  return { lines: runner.spokenLines.length, chosen, flags: runner.flagsSnapshot };
}

const walks: Array<[string, string]> = [];
for (const script of Object.values(DIALOGUE_SCRIPTS)) {
  for (const route of ['kimo', 'abqarino']) {
    const first = walk(script.id, () => 0, { player: route });
    const last = walk(script.id, (count) => count - 1, { player: route });
    walks.push([
      `${script.id} (${route})`,
      `first answer → ${first.lines} lines, flags ${JSON.stringify(first.flags)} | last answer → ${last.lines} lines, flags ${JSON.stringify(last.flags)}`,
    ]);
  }
}

console.log('\nWalks');
for (const [name, summary] of walks) console.log(`  ${name}\n    ${summary}`);

/**
 * The stage chain, printed: a mission written as scene, play, scene, play, scene
 * has to hand the player one stage at a time, and the only way to see that from
 * outside the engine is to walk `then` and print what each stage asks for.
 */
console.log('\nStages after the scene');
for (const [name, mission] of [
  ['big-bilal', MISSION_07],
  ['their-money', MISSION_08],
  ['second-pulse', MISSION_12],
] as const) {
  for (const route of ['kimo', 'abqarino']) {
    const raw = typeof mission.gameplay === 'function' ? mission.gameplay({ characterId: route as 'kimo' }) : mission.gameplay;
    const parts: string[] = [];
    let stage = raw;
    let guard = 0;
    while (stage && guard < 6) {
      const bits = [
        stage.hostiles ? `${stage.hostiles.count} hostiles` : '',
        stage.checkpoints?.length ? `${stage.checkpoints.length} checkpoints` : '',
        stage.reach ? 'reach' : '',
        stage.timeLimit ? `clock ${stage.timeLimit}s` : 'no clock',
      ].filter(Boolean);
      parts.push(bits.join(', '));
      stage = stage.then?.play;
      guard += 1;
    }
    const scenes = raw ? (typeof mission.lines === 'function' ? mission.lines({ characterId: route as 'kimo' }).length : 0) : 0;
    console.log(`  ${name} (${route}) → scene ${scenes} lines, then ${parts.join(' → ')}`);
  }
}

console.log('\nFight after the scene');
for (const entry of ['water', 'gate', 'wait']) {
  const fight = resolveMissionGameplay(MISSION_10, { entry });
  console.log(`  tower-keeper entry=${entry} → guards ${fight?.hostiles?.count ?? 0}, clock ${fight?.timeLimit ?? 0}s`);
}
for (const way of ['lift', 'stairs']) {
  const fight = resolveMissionGameplay(MISSION_11, { way });
  console.log(`  haj-selim way=${way} → clock ${fight?.timeLimit ?? 0}s`);
}

if (errors.length > 0) {
  console.error(`\n${errors.length} error(s).`);
  process.exit(1);
}
console.log(`\nOK — ${Object.keys(DIALOGUE_SCRIPTS).length} scripts, 0 errors, ${warnings.length} warning(s).`);
