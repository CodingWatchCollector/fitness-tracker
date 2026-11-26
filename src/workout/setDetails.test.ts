// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildSeedExercises } from '../data/seed';
import type { Exercise, WorkoutSet } from '../data/types';
import { details } from '../test-utils/workout-fixtures';
import {
  detailsPrefill,
  pickSidesSuggestion,
  validateSetDetails,
  type SetDetailsInput,
} from './setDetails';

const T = 1_700_000_000_000;
const seeded = buildSeedExercises(T);
const named = (name: string): Exercise => seeded.find((e) => e.name === name)!;
const pushUp = named('Push-up');
const pistol = named('Pistol squat');

function savedSet(id: string, order: number, over: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id,
    createdAt: T,
    updatedAt: T,
    deletedAt: null,
    blockId: 'b',
    order,
    startedAt: T,
    leadInSec: 0,
    endedAt: T,
    endOffsetSec: 0,
    timeUnderLoadSec: null,
    reps: 10,
    repsLeft: null,
    repsRight: null,
    durationSec: null,
    targetTimeSec: null,
    extras: [],
    rir: null,
    load: null,
    tagIds: [],
    note: '',
    plannedRestSec: 90,
    restEndedAt: null,
    ...over,
  };
}

describe('validateSetDetails', () => {
  it('accepts a bilateral Set and stores the Note trimmed', () => {
    const result = validateSetDetails(pushUp, details({ reps: 8, note: ' felt strong ' }));
    expect(result).toEqual({
      reps: 8,
      repsLeft: null,
      repsRight: null,
      extras: [],
      rir: null,
      load: null,
      labels: [],
      note: 'felt strong',
    });
  });

  it('sorts Extras by kind order', () => {
    const result = validateSetDetails(
      pushUp,
      details({
        extras: [
          { kind: 'hold', amount: 5 },
          { kind: 'negatives', amount: 2 },
        ],
      }),
    );
    expect(result).toMatchObject({
      extras: [
        { kind: 'negatives', amount: 2 },
        { kind: 'hold', amount: 5 },
      ],
    });
  });

  it('stores the lower side as Reps for a unilateral Exercise', () => {
    const result = validateSetDetails(pistol, details({ reps: null, repsLeft: 5, repsRight: 6 }));
    expect(result).toMatchObject({ reps: 5, repsLeft: 5, repsRight: 6 });
  });

  const rejected: [string, Exercise, SetDetailsInput][] = [
    ['reps -1', pushUp, details({ reps: -1 })],
    ['reps 1000', pushUp, details({ reps: 1000 })],
    ['reps 1.5', pushUp, details({ reps: 1.5 })],
    ['reps null', pushUp, details({ reps: null })],
    [
      'a duplicate extra kind',
      pushUp,
      details({
        extras: [
          { kind: 'negatives', amount: 1 },
          { kind: 'negatives', amount: 2 },
        ],
      }),
    ],
    ['kind swings', pushUp, details({ extras: [{ kind: 'swings' as 'hold', amount: 2 }] })],
    ['negatives 0', pushUp, details({ extras: [{ kind: 'negatives', amount: 0 }] })],
    ['negatives 51', pushUp, details({ extras: [{ kind: 'negatives', amount: 51 }] })],
    ['negatives 2.5', pushUp, details({ extras: [{ kind: 'negatives', amount: 2.5 }] })],
    ['hold 601', pushUp, details({ extras: [{ kind: 'hold', amount: 601 }] })],
    ['rir 4', pushUp, details({ rir: 4 as 3 })],
    ['rir -1', pushUp, details({ rir: -1 as 0 })],
    ['a 501-character note', pushUp, details({ note: 'x'.repeat(501) })],
    ['a 501-character note after trim', pushUp, details({ note: ` ${'x'.repeat(501)} ` })],
    ['a load', pushUp, details({ load: { kg: 10, equipmentItemId: null, direction: 'harder' } })],
    ['a tag label', pushUp, details({ tagLabels: ['x'] })],
    ['sides on a bilateral Exercise', pushUp, details({ reps: 8, repsLeft: 4, repsRight: 4 })],
    ['one missing side', pistol, details({ reps: null, repsLeft: 5, repsRight: null })],
    ['reps on a unilateral Exercise', pistol, details({ reps: 5, repsLeft: 5, repsRight: 6 })],
    ['a side above the maximum', pistol, details({ reps: null, repsLeft: 1000, repsRight: 5 })],
  ];
  it.each(rejected)('rejects %s', (_name, exercise, input) => {
    expect(validateSetDetails(exercise, input)).toBe('invalid-value');
  });

  it('accepts the limits', () => {
    expect(validateSetDetails(pushUp, details({ reps: 0 }))).not.toBe('invalid-value');
    expect(validateSetDetails(pushUp, details({ reps: 999 }))).not.toBe('invalid-value');
    expect(
      validateSetDetails(pushUp, details({ extras: [{ kind: 'negatives', amount: 50 }] })),
    ).not.toBe('invalid-value');
    expect(
      validateSetDetails(pushUp, details({ extras: [{ kind: 'hold', amount: 600 }] })),
    ).not.toBe('invalid-value');
    expect(validateSetDetails(pushUp, details({ note: 'x'.repeat(500) }))).not.toBe(
      'invalid-value',
    );
  });
});

describe('detailsPrefill', () => {
  it('prefills Reps for a bilateral Exercise and leaves everything else empty', () => {
    const s1 = savedSet('s1', 1, {
      reps: 8,
      rir: 1,
      extras: [{ kind: 'negatives', amount: 2 }],
      note: 'x',
    });
    const s2 = savedSet('s2', 2, { reps: null });
    expect(detailsPrefill(pushUp, [s1, s2], 's2', 8, undefined)).toEqual({
      reps: 8,
      repsLeft: null,
      repsRight: null,
      extras: [],
      rir: null,
      load: null,
      tagLabels: [],
      note: '',
    });
  });

  it('prefills both sides for a unilateral Exercise', () => {
    const s1 = savedSet('s1', 1, { reps: 5, repsLeft: 5, repsRight: 6 });
    const s2 = savedSet('s2', 2, { reps: null });
    expect(detailsPrefill(pistol, [s1, s2], 's2', 5, { left: 5, right: 6 })).toEqual({
      reps: null,
      repsLeft: 5,
      repsRight: 6,
      extras: [],
      rir: null,
      load: null,
      tagLabels: [],
      note: '',
    });
  });

  it('falls back to the Reps suggestion on both sides without a sides suggestion', () => {
    expect(detailsPrefill(pistol, [], 's1', 10, undefined)).toMatchObject({
      reps: null,
      repsLeft: 10,
      repsRight: 10,
    });
  });
});

describe('pickSidesSuggestion', () => {
  it('takes the sides of the previous saved Set', () => {
    const s1 = savedSet('s1', 1, { reps: 5, repsLeft: 5, repsRight: 6 });
    const s2 = savedSet('s2', 2, { reps: null });
    expect(pickSidesSuggestion([s1, s2], 's2', undefined, 10)).toEqual({ left: 5, right: 6 });
  });

  it('uses the Reps of a sideless previous Set on both sides', () => {
    const s1 = savedSet('s1', 1, { reps: 5, repsLeft: 5, repsRight: 6 });
    const s2 = savedSet('s2', 2, { reps: 8 });
    const s3 = savedSet('s3', 3, { reps: null });
    expect(pickSidesSuggestion([s1, s2, s3], 's3', undefined, 10)).toEqual({ left: 8, right: 8 });
  });

  it('falls back to the last Workout first Set when no Set is saved before', () => {
    const s1 = savedSet('s1', 1, { reps: null });
    const last = savedSet('l1', 1, { reps: 7, repsLeft: 7, repsRight: 8 });
    expect(pickSidesSuggestion([s1], 's1', last, 10)).toEqual({ left: 7, right: 8 });
  });

  it('uses the Reps of a sideless last Workout first Set on both sides', () => {
    const s1 = savedSet('s1', 1, { reps: null });
    const last = savedSet('l1', 1, { reps: 9 });
    expect(pickSidesSuggestion([s1], 's1', last, 10)).toEqual({ left: 9, right: 9 });
  });

  it('uses the Reps suggestion when there is no earlier Set', () => {
    const s1 = savedSet('s1', 1, { reps: null });
    expect(pickSidesSuggestion([s1], 's1', undefined, 10)).toEqual({ left: 10, right: 10 });
  });
});
