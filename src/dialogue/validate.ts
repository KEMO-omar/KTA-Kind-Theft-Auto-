/**
 * Static checks for a script: broken jumps, unreachable lines, duplicate ids,
 * lines with no text, and branches that never end.
 *
 * Run it with `npm run dialogue:check`, or from a test. A script that fails
 * here is not shipped: `dev/check.ts` exits non-zero.
 */

import { DIALOGUE_SCRIPTS } from './missions';
import { VOICE_CHARACTER_BY_SPEAKER, VOICE_TAKE_COUNTS } from './voiceCast';
import type { DialogueNode, DialogueScript } from './types';

export interface ScriptIssue {
  level: 'error' | 'warning';
  scriptId: string;
  node?: string;
  message: string;
}

export interface ScriptStats {
  scriptId: string;
  lines: number;
  choices: number;
  nodesWithId: number;
  endings: number;
  longestPath: number;
}

function successors(node: DialogueNode, index: number, count: number, indexById: Map<string, number>): number[] {
  const out: number[] = [];
  if (node.choices && node.choices.length > 0) {
    for (const choice of node.choices) {
      if (choice.goTo) {
        const target = indexById.get(choice.goTo);
        if (target !== undefined) out.push(target);
      } else if (index + 1 < count) {
        out.push(index + 1);
      } else {
        out.push(-1);
      }
    }
    return out;
  }
  if (node.next) {
    const target = indexById.get(node.next);
    if (target !== undefined) out.push(target);
    return out;
  }
  out.push(index + 1 < count ? index + 1 : -1);
  return out;
}

export function validateScript(script: DialogueScript): ScriptIssue[] {
  const issues: ScriptIssue[] = [];
  const nodes = script.nodes;
  const indexById = new Map<string, number>();
  const error = (message: string, node?: string) =>
    issues.push({ level: 'error', scriptId: script.id, node, message });

  if (nodes.length === 0) error('the script has no lines');

  nodes.forEach((node, index) => {
    if (node.id) {
      if (indexById.has(node.id)) error(`duplicate node id "${node.id}"`, node.id);
      indexById.set(node.id, index);
    }
    if (!node.ar || node.ar.trim().length === 0) error(`line ${index + 1} has no Arabic text`, node.id);
    if (node.voice !== undefined) {
      if (!VOICE_CHARACTER_BY_SPEAKER[node.who]) {
        error(`line ${index + 1} carries take ${node.voice} but ${node.who} has no recorded voice`, node.id);
      } else if (node.voice < 1 || node.voice > (VOICE_TAKE_COUNTS[node.who] ?? 0)) {
        error(`line ${index + 1} asks for take ${node.voice}, which ${node.who} never recorded`, node.id);
      }
    }
    if (node.choices) {
      const seen = new Set<string>();
      if (node.choices.length === 0) error(`line ${index + 1} has an empty choice list`, node.id);
      for (const choice of node.choices) {
        if (seen.has(choice.id)) error(`duplicate choice id "${choice.id}"`, node.id);
        seen.add(choice.id);
        if (!choice.ar || choice.ar.trim().length === 0) error(`choice "${choice.id}" has no Arabic text`, node.id);
      }
    }
  });

  // Jumps that point nowhere.
  nodes.forEach((node) => {
    if (node.next && !indexById.has(node.next)) error(`"next" points at unknown node "${node.next}"`, node.id);
    node.choices?.forEach((choice) => {
      if (choice.goTo && !indexById.has(choice.goTo)) {
        error(`choice "${choice.id}" jumps to unknown node "${choice.goTo}"`, node.id);
      }
    });
  });

  // Unreachable lines and branches that never end.
  const reachable = new Set<number>();
  const stack = [0];
  while (stack.length > 0) {
    const index = stack.pop() as number;
    if (index < 0 || index >= nodes.length || reachable.has(index)) continue;
    reachable.add(index);
    successors(nodes[index], index, nodes.length, indexById).forEach((next) => stack.push(next));
  }
  nodes.forEach((node, index) => {
    if (!reachable.has(index)) error(`line ${index + 1} can never be reached`, node.id);
  });

  const state = new Map<number, 0 | 1 | 2>();
  const visit = (index: number): void => {
    if (index < 0 || index >= nodes.length) return;
    const seen = state.get(index) ?? 0;
    if (seen === 1) {
      error(`a branch loops back to line ${index + 1}`, nodes[index].id);
      return;
    }
    if (seen === 2) return;
    state.set(index, 1);
    successors(nodes[index], index, nodes.length, indexById).forEach(visit);
    state.set(index, 2);
  };
  visit(0);

  return issues;
}

/** Longest walk through the script, so a writer can see how long a scene runs. */
function longestPath(script: DialogueScript): number {
  const indexById = new Map<string, number>();
  script.nodes.forEach((node, index) => {
    if (node.id) indexById.set(node.id, index);
  });
  const memo = new Map<number, number>();
  const walk = (index: number): number => {
    if (index < 0 || index >= script.nodes.length) return 0;
    const cached = memo.get(index);
    if (cached !== undefined) return cached;
    memo.set(index, 1);
    const next = successors(script.nodes[index], index, script.nodes.length, indexById);
    const best = next.reduce((max, target) => Math.max(max, walk(target)), 0);
    const total = 1 + best;
    memo.set(index, total);
    return total;
  };
  return walk(0);
}

export function validateAll(): { issues: ScriptIssue[]; stats: ScriptStats[] } {
  const issues: ScriptIssue[] = [];
  const stats: ScriptStats[] = [];
  for (const script of Object.values(DIALOGUE_SCRIPTS)) {
    issues.push(...validateScript(script));
    const choices = script.nodes.reduce((sum, node) => sum + (node.choices?.length ?? 0), 0);
    const endings = script.nodes.reduce((sum, node, index) => {
      const hasNext = Boolean(node.next) || Boolean(node.choices?.length);
      return sum + (hasNext || index < script.nodes.length - 1 ? 0 : 1);
    }, 0);
    stats.push({
      scriptId: script.id,
      lines: script.nodes.length,
      choices,
      nodesWithId: script.nodes.filter((node) => node.id).length,
      endings,
      longestPath: longestPath(script),
    });
  }
  return { issues, stats };
}
