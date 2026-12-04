// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildSeedExercises } from '../data/seed';
import type { Exercise, WorkoutSet } from '../data/types';
import { details } from '../test-utils/workout-fixtures';
import {
  DURATION_MAX_SEC,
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
const backLever = named('Back lever');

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

const kgLoad = (kg: number, direction: 'harder' | 'easier' = 'harder') => ({
  kg,
  equipmentItemId: null,
  direction,
});
const itemLoad = (id: string, direction: 'harder' | 'easier' = 'harder') => ({
  kg: null,
  equipmentItemId: id,
  direction,
});

describe('validateSetDetails Load', () => {
  it('normalises a kg Load and an item Load to the three keys', () => {
    expect(validateSetDetails(pushUp, details({ load: kgLoad(10) }))).toMatchObject({
      load: { kg: 10, equipmentItemId: null, direction: 'harder' },
    });
    expect(validateSetDetails(pushUp, details({ load: itemLoad('i1', 'easier') }))).toMatchObject({
      load: { kg: null, equipmentItemId: 'i1', direction: 'easier' },
    });
  });

  const bad: [string, SetDetailsInput['load']][] = [
    ['kg and an item', { kg: 10, equipmentItemId: 'i1', direction: 'harder' } as never],
    ['neither kg nor item', { kg: null, equipmentItemId: null, direction: 'harder' } as never],
    ['an empty item id', itemLoad('')],
    ['kg 0', kgLoad(0)],
    ['kg 0.3', kgLoad(0.3)],
    ['kg 500.5', kgLoad(500.5)],
    ['kg NaN', kgLoad(NaN)],
    ['direction up', { kg: 10, equipmentItemId: null, direction: 'up' } as never],
  ];
  it.each(bad)('rejects %s', (_name, load) => {
    expect(validateSetDetails(pushUp, details({ load }))).toBe('invalid-value');
  });

  it('accepts kg 0.5 and 500', () => {
    expect(validateSetDetails(pushUp, details({ load: kgLoad(0.5) }))).not.toBe('invalid-value');
    expect(validateSetDetails(pushUp, details({ load: kgLoad(500) }))).not.toBe('invalid-value');
  });
});

describe('validateSetDetails Tags', () => {
  const labels = (tagLabels: string[]) => validateSetDetails(pushUp, details({ tagLabels }));

  it('normalises labels and collapses duplicates by case, keeping the first', () => {
    expect(labels([' not   clean ', 'NOT clean', 'Slow  eccentric'])).toMatchObject({
      labels: ['not clean', 'Slow eccentric'],
    });
  });

  it.each([
    ['a blank label', ['   ']],
    ['a 41-character label', ['x'.repeat(41)]],
    ['11 distinct labels', Array.from({ length: 11 }, (_, i) => `t${i}`)],
  ])('rejects %s', (_name, input) => {
    expect(labels(input)).toBe('invalid-value');
  });

  it('accepts a 40-character label, 10 labels, and 11 labels collapsing to 10', () => {
    expect(labels(['x'.repeat(40)])).not.toBe('invalid-value');
    expect(labels(Array.from({ length: 10 }, (_, i) => `t${i}`))).not.toBe('invalid-value');
    const collapsing = ['a', 'A', ...Array.from({ length: 9 }, (_, i) => `t${i}`)];
    expect(labels(collapsing)).toMatchObject({ labels: expect.arrayContaining(['a']) as string[] });
    expect((labels(collapsing) as { labels: string[] }).labels).toHaveLength(10);
  });
});

describe('detailsPrefill Load', () => {
  const refs = (items: Record<string, { name: string; deletedAt: number | null }>) => ({
    tags: {},
    equipmentItems: Object.fromEntries(
      Object.entries(items).map(([id, v]) => [
        id,
        { id, createdAt: T, updatedAt: T, nominalKg: 15, ...v },
      ]),
    ),
  });

  it('copies a kg Load from the previous saved Set', () => {
    const s1 = savedSet('s1', 1, { load: kgLoad(10) });
    const s2 = savedSet('s2', 2, { reps: null });
    expect(detailsPrefill(pushUp, [s1, s2], 's2', 10, undefined, refs({})).load).toEqual({
      kg: 10,
      equipmentItemId: null,
      direction: 'harder',
    });
  });

  it('copies an item Load while the item is live and drops it once soft-deleted', () => {
    const s1 = savedSet('s1', 1, { load: itemLoad('red', 'easier') });
    const s2 = savedSet('s2', 2, { reps: null });
    expect(
      detailsPrefill(
        pushUp,
        [s1, s2],
        's2',
        10,
        undefined,
        refs({ red: { name: 'Red band', deletedAt: null } }),
      ).load,
    ).toEqual({ kg: null, equipmentItemId: 'red', direction: 'easier' });
    expect(
      detailsPrefill(
        pushUp,
        [s1, s2],
        's2',
        10,
        undefined,
        refs({ red: { name: 'Red band', deletedAt: T } }),
      ).load,
    ).toBeNull();
    expect(detailsPrefill(pushUp, [s1, s2], 's2', 10, undefined, refs({})).load).toBeNull();
    expect(detailsPrefill(pushUp, [s1, s2], 's2', 10, undefined).load).toBeNull();
  });

  it('is null without a previous Set or Load', () => {
    const s1 = savedSet('s1', 1);
    const s2 = savedSet('s2', 2, { reps: null });
    expect(detailsPrefill(pushUp, [s2], 's2', 10, undefined, refs({})).load).toBeNull();
    expect(detailsPrefill(pushUp, [s1, s2], 's2', 10, undefined, refs({})).load).toBeNull();
  });
});

describe('time-based details', () => {
  it('accepts a Duration from 0 to DURATION_MAX_SEC and returns it without reps', () => {
    expect(DURATION_MAX_SEC).toBe(3600);
    const result = validateSetDetails(backLever, details({ reps: null, durationSec: 3600 }));
    expect(result).toMatchObject({
      durationSec: 3600,
      reps: null,
      repsLeft: null,
      repsRight: null,
    });
    expect(validateSetDetails(backLever, details({ reps: null, durationSec: 0 }))).not.toBe(
      'invalid-value',
    );
  });

  it.each([
    ['reps', { reps: 10, durationSec: 5 }],
    ['negative Duration', { reps: null, durationSec: -1 }],
    ['Duration above the maximum', { reps: null, durationSec: 3601 }],
    ['fractional Duration', { reps: null, durationSec: 1.5 }],
    ['absent Duration', { reps: null }],
    ['null Duration', { reps: null, durationSec: null }],
    ['RIR', { reps: null, durationSec: 5, rir: 1 as const }],
    ['Extras', { reps: null, durationSec: 5, extras: [{ kind: 'hold' as const, amount: 5 }] }],
    ['sides', { reps: null, repsLeft: 5, repsRight: 6, durationSec: 5 }],
  ])('rejects %s', (_name, over) => {
    expect(validateSetDetails(backLever, details(over))).toBe('invalid-value');
  });

  it('ignores unilateral for a time-based Exercise', () => {
    const unilateral = { ...backLever, unilateral: true };
    const ok = validateSetDetails(unilateral, details({ reps: null, durationSec: 42 }));
    expect(ok).toMatchObject({ durationSec: 42, repsLeft: null, repsRight: null });
    expect(
      validateSetDetails(
        unilateral,
        details({ reps: null, repsLeft: 5, repsRight: 6, durationSec: 42 }),
      ),
    ).toBe('invalid-value');
  });

  it('rejects a Duration on a rep-based Exercise and leaves no durationSec key', () => {
    expect(validateSetDetails(pushUp, details({ durationSec: 5 }))).toBe('invalid-value');
    expect(validateSetDetails(pushUp, details({ durationSec: null }))).not.toBe('invalid-value');
    expect(validateSetDetails(pushUp, details())).not.toHaveProperty('durationSec');
  });

  it('prefills the Duration from Time under load, clamped to the maximum', () => {
    const pending = (timeUnderLoadSec: number | null) =>
      savedSet('s1', 1, { reps: null, timeUnderLoadSec });
    expect(detailsPrefill(backLever, [pending(45)], 's1', 10, undefined)).toMatchObject({
      reps: null,
      repsLeft: null,
      repsRight: null,
      durationSec: 45,
    });
    expect(detailsPrefill(backLever, [pending(4000)], 's1', 10, undefined).durationSec).toBe(3600);
    expect(detailsPrefill(backLever, [pending(null)], 's1', 10, undefined).durationSec).toBe(0);
  });

  it('prefills the Load of the previous saved time-based Set', () => {
    const load = { kg: 5, equipmentItemId: null, direction: 'harder' as const };
    const s1 = savedSet('s1', 1, { reps: null, durationSec: 30, load });
    const s2 = savedSet('s2', 2, { reps: null, timeUnderLoadSec: 20 });
    expect(detailsPrefill(backLever, [s1, s2], 's2', 10, undefined).load).toEqual(load);
  });
});
