import type { Exercise, LoadDirection, Rir, WorkoutSet } from '../data/types';
import { EXTRA_KINDS, RIR_VALUES } from '../data/types';
import { REPS_MAX, byOrder, isLive, isSetSaved } from './machine';

export type Extra = WorkoutSet['extras'][number];

export type LoadInput =
  | { kg: number; equipmentItemId: null; direction: LoadDirection }
  | { kg: null; equipmentItemId: string; direction: LoadDirection };

export interface SetDetailsInput {
  reps: number | null;
  repsLeft: number | null;
  repsRight: number | null;
  extras: Extra[];
  rir: Rir | null;
  load: LoadInput | null;
  tagLabels: string[];
  note: string;
}

export type NormalizedDetails = {
  reps: number;
  repsLeft: number | null;
  repsRight: number | null;
  extras: Extra[];
  rir: Rir | null;
  load: WorkoutSet['load'];
  labels: string[];
  note: string;
};

export const EXTRA_COUNT_MAX = 50;
export const EXTRA_HOLD_MAX_SEC = 600;
export const SET_NOTE_MAX = 500;

const isCount = (n: number | null): n is number =>
  n !== null && Number.isInteger(n) && n >= 0 && n <= REPS_MAX;

function extraMax(kind: Extra['kind']): number {
  return kind === 'hold' ? EXTRA_HOLD_MAX_SEC : EXTRA_COUNT_MAX;
}

export function validateSetDetails(
  exercise: Exercise,
  input: SetDetailsInput,
): NormalizedDetails | 'invalid-value' {
  let reps: number;
  if (exercise.unilateral) {
    if (input.reps !== null) return 'invalid-value';
    if (!isCount(input.repsLeft) || !isCount(input.repsRight)) return 'invalid-value';
    reps = Math.min(input.repsLeft, input.repsRight);
  } else {
    if (!isCount(input.reps)) return 'invalid-value';
    if (input.repsLeft !== null || input.repsRight !== null) return 'invalid-value';
    reps = input.reps;
  }

  const kinds = new Set<string>();
  for (const extra of input.extras) {
    if (!EXTRA_KINDS.includes(extra.kind) || kinds.has(extra.kind)) return 'invalid-value';
    kinds.add(extra.kind);
    if (
      !Number.isInteger(extra.amount) ||
      extra.amount < 1 ||
      extra.amount > extraMax(extra.kind)
    ) {
      return 'invalid-value';
    }
  }
  const extras = [...input.extras]
    .sort((a, b) => EXTRA_KINDS.indexOf(a.kind) - EXTRA_KINDS.indexOf(b.kind))
    .map(({ kind, amount }) => ({ kind, amount }));

  if (input.rir !== null && !RIR_VALUES.includes(input.rir)) return 'invalid-value';

  const note = input.note.trim();
  if (note.length > SET_NOTE_MAX) return 'invalid-value';

  // Load and Tags arrive with c2b; until then any value is rejected rather than dropped.
  if (input.load !== null || input.tagLabels.length > 0) return 'invalid-value';

  return {
    reps,
    repsLeft: exercise.unilateral ? input.repsLeft : null,
    repsRight: exercise.unilateral ? input.repsRight : null,
    extras,
    rir: input.rir,
    load: null,
    labels: [],
    note,
  };
}

function sidesOf(set: WorkoutSet, fallback: number): { left: number; right: number } {
  if (set.repsLeft !== null && set.repsRight !== null) {
    return { left: set.repsLeft, right: set.repsRight };
  }
  return { left: set.reps ?? fallback, right: set.reps ?? fallback };
}

export function pickSidesSuggestion(
  blockSets: WorkoutSet[],
  setId: string,
  lastWorkoutFirstSet: WorkoutSet | undefined,
  repsSuggestion: number,
): { left: number; right: number } {
  const live = blockSets.filter(isLive).sort(byOrder);
  const index = live.findIndex((s) => s.id === setId);
  const previous = (index < 0 ? live : live.slice(0, index)).filter(isSetSaved).at(-1);
  const source = previous ?? lastWorkoutFirstSet;
  return source ? sidesOf(source, repsSuggestion) : { left: repsSuggestion, right: repsSuggestion };
}

export function detailsPrefill(
  exercise: Exercise,
  _blockSets: WorkoutSet[],
  _setId: string,
  repsSuggestion: number,
  sides: { left: number; right: number } | undefined,
): SetDetailsInput {
  const unilateral = exercise.unilateral;
  return {
    reps: unilateral ? null : repsSuggestion,
    repsLeft: unilateral ? (sides?.left ?? repsSuggestion) : null,
    repsRight: unilateral ? (sides?.right ?? repsSuggestion) : null,
    extras: [],
    rir: null,
    load: null,
    tagLabels: [],
    note: '',
  };
}
