// The encounter engine. One generic machine runs every encounter from data:
// option -> outcome -> guards -> world reaction -> guards -> end-of-round -> next node.
import { createRng, type Rng } from '../../core/rng.js';
import type { Content, GameState, StepResult } from '../../state/types.js';
import { ageCharacter } from '../character/character.js';
import { returnToStart } from '../world/world.js';
import { allHold, probability } from './conditions.js';
import { applyEffects, checkReveals, evalCtx, type Work } from './effects.js';
import type { EncounterDef, EncounterState, Option, Outcome, Reaction } from './types.js';
import { clone } from '../../core/clone.js';

export class SceneError extends Error {}

function def(content: Content, enc: EncounterState): EncounterDef {
  const d = content.encounters[enc.defId];
  if (!d) throw new SceneError(`Unknown encounter "${enc.defId}"`);
  return d;
}

function enterNode(w: Work, nodeId: string): void {
  const enc = w.enc!;
  const node = def(w.content, enc).nodes[nodeId];
  if (!node) throw new SceneError(`Unknown node "${nodeId}"`);
  enc.nodeId = nodeId;
  enc.log.push({ kind: 'scene', text: node.intro });
}

export function createEncounter(state: GameState, defId: string, content: Content): GameState {
  const d = content.encounters[defId];
  if (!d) throw new SceneError(`Unknown encounter "${defId}"`);
  const next = clone(state);
  const enc: EncounterState = {
    defId,
    nodeId: '',
    vars: { ...(d.startVars ?? {}) },
    used: [],
    log: [],
    report: { codex: [], items: [], traits: [], conditions: [] },
    ended: null,
  };
  next.encounter = enc;
  const w: Work = { state: next, content, enc };
  next.flags[`visits_${defId}`] = (next.flags[`visits_${defId}`] ?? 0) + 1;
  const faded = ageCharacter(next.character, content);
  for (const id of faded.traits) enc.log.push({ kind: 'scene', text: `Something old in you has quietened: ${content.traits[id]?.name.toLowerCase() ?? id}.` });
  for (const id of faded.conditions) enc.log.push({ kind: 'scene', text: `The ache has gone: ${content.conditions[id]?.name.toLowerCase() ?? id}.` });
  const start = d.starts.find((s) => allHold(s.when, evalCtx(w)));
  if (!start) throw new SceneError(`Encounter "${defId}" has no valid start`);
  applyEffects(w, start.fx);
  if (start.text) enc.log.push({ kind: 'scene', text: start.text });
  enterNode(w, start.node);
  checkReveals(w);
  return next;
}

export function availableOptions(state: GameState, content: Content): Option[] {
  const enc = state.encounter;
  if (!enc || enc.ended) return [];
  const node = def(content, enc).nodes[enc.nodeId];
  if (!node) return [];
  const w: Work = { state, content, enc };
  return node.options.filter((o) => !(o.once && enc.used.includes(o.id)) && allHold(o.when, evalCtx(w)));
}

/** Lines describing how things stand right now. */
export function situation(state: GameState, content: Content): string[] {
  const enc = state.encounter;
  if (!enc || enc.ended) return [];
  const node = def(content, enc).nodes[enc.nodeId];
  const w: Work = { state, content, enc };
  return (node?.state ?? []).filter((v) => allHold(v.when, evalCtx(w))).map((v) => v.text);
}

function pick(outcomes: Outcome[], w: Work, rng: Rng): Outcome {
  for (const o of outcomes) {
    if (!allHold(o.when, evalCtx(w))) continue;
    if (o.chance && !(rng.next() < probability(o.chance, evalCtx(w)))) continue;
    return o;
  }
  throw new SceneError('No outcome applied; content must end each list with an unconditional outcome.');
}

interface Step {
  goto?: string;
}

function run(w: Work, o: Outcome, step: Step): void {
  const enc = w.enc!;
  if (o.text) enc.log.push({ kind: 'result', text: o.text });
  applyEffects(w, o.fx);
  if (o.goto) step.goto = o.goto;
  if (o.end) {
    enc.ended = o.end;
    if (o.toCamp) returnToStart(w.state.world, w.content.world);
  }
}

function firstReaction(list: Reaction[] | undefined, w: Work): Reaction | undefined {
  return (list ?? []).find((r) => allHold(r.when, evalCtx(w)));
}

function resolve(list: Reaction[] | undefined, w: Work, rng: Rng, step: Step): void {
  const r = firstReaction(list, w);
  if (r) run(w, pick(r.outcomes, w, rng), step);
}

export function choose(state: GameState, optionId: string, content: Content, rngOverride?: Rng): StepResult {
  const option = availableOptions(state, content).find((o) => o.id === optionId);
  if (!state.encounter || !option) return { ok: false, state, error: 'That is not something you can try right now.' };

  const next = clone(state);
  const enc = next.encounter!;
  const d = def(content, enc);
  const rng = rngOverride ?? createRng(next.rngState);
  const w: Work = { state: next, content, enc };
  const step: Step = {};

  enc.log.push({ kind: 'you', text: option.label });
  run(w, pick(option.outcomes, w, rng), step);
  if (option.once) enc.used.push(option.id);

  if (!enc.ended) resolve(d.guards, w, rng, step);
  if (!enc.ended && !step.goto) {
    resolve(d.reactions, w, rng, step);
    if (!enc.ended) resolve(d.guards, w, rng, step);
  }
  if (!enc.ended && !step.goto) applyEffects(w, d.endOfRound);
  if (!enc.ended && step.goto) enterNode(w, step.goto);

  checkReveals(w);
  if (enc.ended === 'success') next.flags[`done_${enc.defId}`] = 1;
  next.rngState = rng.getState();
  return { ok: true, state: next };
}

/** Close a finished encounter and return to exploration. */
export function leaveEncounter(state: GameState): GameState {
  if (!state.encounter?.ended) return state;
  return { ...clone(state), encounter: null };
}

