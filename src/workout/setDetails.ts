import { isValidKg, labelKey, normalizeLabel } from '../data/equipment';
import type { Exercise, LoadDirection, Rir, WorkoutSet } from '../data/types';
import { EXTRA_KINDS, LOAD_DIRECTIONS, RIR_VALUES } from '../data/types';
import type { ActiveWorkout } from '../data/workouts';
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
  durationSec?: number | null;
}

export type NormalizedDetails = {
  reps: number | null;
  repsLeft: number | null;
  repsRight: number | null;
  extras: Extra[];
  rir: Rir | null;
  load: WorkoutSet['load'];
  labels: string[];
  note: string;
  durationSec?: number;
};

export const DURATION_MAX_SEC = 3600;
export const EXTRA_COUNT_MAX = 50;
export const EXTRA_HOLD_MAX_SEC = 600;
export const SET_NOTE_MAX = 500;
export const TAG_LABEL_MAX = 40;
export const TAGS_PER_SET_MAX = 10;

const isCount = (n: number | null): n is number =>
  n !== null && Number.isInteger(n) && n >= 0 && n <= REPS_MAX;

function extraMax(kind: Extra['kind']): number {
  return kind === 'hold' ? EXTRA_HOLD_MAX_SEC : EXTRA_COUNT_MAX;
}

function normalizeLoad(load: SetDetailsInput['load']): WorkoutSet['load'] | 'invalid-value' {
  if (load === null) return null;
  if (!LOAD_DIRECTIONS.includes(load.direction)) return 'invalid-value';
  const { kg, equipmentItemId, direction } = load;
  if (kg !== null && equipmentItemId === null && isValidKg(kg)) {
    return { kg, equipmentItemId: null, direction };
  }
  if (kg === null && typeof equipmentItemId === 'string' && equipmentItemId !== '') {
    return { kg: null, equipmentItemId, direction };
  }
  return 'invalid-value';
}

function normalizeTags(tagLabels: string[]): string[] | 'invalid-value' {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const raw of tagLabels) {
    const label = normalizeLabel(raw);
    if (label === '' || label.length > TAG_LABEL_MAX) return 'invalid-value';
    const key = labelKey(label);
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(label);
  }
  return labels.length > TAGS_PER_SET_MAX ? 'invalid-value' : labels;
}

export function validateSetDetails(
  exercise: Exercise,
  input: SetDetailsInput,
): NormalizedDetails | 'invalid-value' {
  const timeBased = exercise.type === 'time';
  let reps: number | null = null;
  let durationSec: number | undefined;
  if (timeBased) {
    const d = input.durationSec ?? null;
    if (input.reps !== null || input.repsLeft !== null || input.repsRight !== null) {
      return 'invalid-value';
    }
    if (d === null || !Number.isInteger(d) || d < 0 || d > DURATION_MAX_SEC) {
      return 'invalid-value';
    }
    if (input.rir !== null || input.extras.length > 0) return 'invalid-value';
    durationSec = d;
  } else if (input.durationSec != null) {
    return 'invalid-value';
  } else if (exercise.unilateral) {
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

  const load = normalizeLoad(input.load);
  if (load === 'invalid-value') return 'invalid-value';

  const labels = normalizeTags(input.tagLabels);
  if (labels === 'invalid-value') return 'invalid-value';

  const normalized: NormalizedDetails = {
    reps,
    repsLeft: exercise.unilateral && !timeBased ? input.repsLeft : null,
    repsRight: exercise.unilateral && !timeBased ? input.repsRight : null,
    extras,
    rir: input.rir,
    load,
    labels,
    note,
  };
  if (durationSec !== undefined) normalized.durationSec = durationSec;
  return normalized;
}

function sidesOf(set: WorkoutSet, fallback: number): { left: number; right: number } {
  if (set.repsLeft !== null && set.repsRight !== null) {
    return { left: set.repsLeft, right: set.repsRight };
  }
  return { left: set.reps ?? fallback, right: set.reps ?? fallback };
}

function previousSaved(blockSets: WorkoutSet[], setId: string): WorkoutSet | undefined {
  const live = blockSets.filter(isLive).sort(byOrder);
  const index = live.findIndex((s) => s.id === setId);
  return (index < 0 ? live : live.slice(0, index)).filter(isSetSaved).at(-1);
}

export function pickSidesSuggestion(
  blockSets: WorkoutSet[],
  setId: string,
  lastWorkoutFirstSet: WorkoutSet | undefined,
  repsSuggestion: number,
): { left: number; right: number } {
  const previous = previousSaved(blockSets, setId);
  const source = previous ?? lastWorkoutFirstSet;
  return source ? sidesOf(source, repsSuggestion) : { left: repsSuggestion, right: repsSuggestion };
}

function prefillLoad(
  load: WorkoutSet['load'],
  refs?: ActiveWorkout['refs'],
): SetDetailsInput['load'] {
  if (!load) return null;
  if (load.kg !== null) return { kg: load.kg, equipmentItemId: null, direction: load.direction };
  const item =
    load.equipmentItemId === null ? undefined : refs?.equipmentItems[load.equipmentItemId];
  if (!item || item.deletedAt !== null) return null;
  return { kg: null, equipmentItemId: item.id, direction: load.direction };
}

export function detailsPrefill(
  exercise: Exercise,
  blockSets: WorkoutSet[],
  setId: string,
  repsSuggestion: number,
  sides: { left: number; right: number } | undefined,
  refs?: ActiveWorkout['refs'],
): SetDetailsInput {
  const unilateral = exercise.unilateral;
  if (exercise.type === 'time') {
    const pending = blockSets.find((s) => s.id === setId);
    return {
      reps: null,
      repsLeft: null,
      repsRight: null,
      durationSec: Math.min(DURATION_MAX_SEC, pending?.timeUnderLoadSec ?? 0),
      extras: [],
      rir: null,
      load: prefillLoad(previousSaved(blockSets, setId)?.load ?? null, refs),
      tagLabels: [],
      note: '',
    };
  }
  return {
    reps: unilateral ? null : repsSuggestion,
    repsLeft: unilateral ? (sides?.left ?? repsSuggestion) : null,
    repsRight: unilateral ? (sides?.right ?? repsSuggestion) : null,
    extras: [],
    rir: null,
    load: prefillLoad(previousSaved(blockSets, setId)?.load ?? null, refs),
    tagLabels: [],
    note: '',
  };
}
