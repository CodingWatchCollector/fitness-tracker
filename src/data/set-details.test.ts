import { afterEach, describe, expect, it } from 'vitest';
import type { WorkoutSet } from './types';
import type { SetDetailsInput } from '../workout/setDetails';
import {
  T,
  baseResting,
  closeFixtures,
  details,
  pistolResting,
  repsPendingOn,
  rejectsWith,
  sec,
  secondSet,
  setup,
  type Fixture,
} from '../test-utils/workout-fixtures';

afterEach(closeFixtures);

describe('workouts.saveSet bilateral details', () => {
  it('stores Reps, Extras, RIR and a trimmed Note and moves to resting', async () => {
    const f = await setup();
    const { blockId, setId } = await repsPendingOn(f);

    const result = await f.at(sec(55)).saveSet(
      setId,
      details({
        reps: 8,
        extras: [
          { kind: 'hold', amount: 5 },
          { kind: 'negatives', amount: 2 },
        ],
        rir: 1,
        note: ' felt strong ',
      }),
    );

    const raw = await f.sets.get(setId);
    expect(raw).toMatchObject({
      reps: 8,
      repsLeft: null,
      repsRight: null,
      extras: [
        { kind: 'negatives', amount: 2 },
        { kind: 'hold', amount: 5 },
      ],
      rir: 1,
      load: null,
      tagIds: [],
      note: 'felt strong',
      updatedAt: sec(55),
      startedAt: sec(20),
      endedAt: sec(50),
      restEndedAt: null,
    });
    expect(raw!.extras).toEqual([
      { kind: 'negatives', amount: 2 },
      { kind: 'hold', amount: 5 },
    ]);
    expect(result.step).toEqual({
      kind: 'resting',
      blockId,
      setId,
      endedAt: sec(50),
      plannedRestSec: 90,
    });
  });

  it('stores the same Set as saveReps', async () => {
    const viaSet = await setup();
    const a = await repsPendingOn(viaSet);
    await viaSet.at(sec(55)).saveSet(a.setId, details({ reps: 12 }));

    const viaReps = await setup({ name: crypto.randomUUID() });
    const b = await repsPendingOn(viaReps);
    await viaReps.at(sec(55)).saveReps(b.setId, 12);

    const normalized = (s: WorkoutSet) => ({ ...s, id: 'set', blockId: 'block' });
    expect(normalized((await viaSet.sets.get(a.setId))!)).toEqual(
      normalized((await viaReps.sets.get(b.setId))!),
    );
  });

  it('returns Sets written by saveReps unchanged and without a sides suggestion', async () => {
    const f = await setup();
    const { setId } = await baseResting(f);
    const raw = await f.sets.get(setId);

    const active = await f.store.workouts.current();

    expect(active!.blocks[0]!.sets).toEqual([raw]);
    expect('sidesSuggestion' in active!).toBe(false);
  });

  it('has no sides suggestion for a bilateral Exercise in reps-pending', async () => {
    const f = await setup();
    const { blockId } = await baseResting(f);
    await secondSet(f, blockId, 'done');

    const active = await f.store.workouts.current();

    expect(active!.step.kind).toBe('reps-pending');
    expect('sidesSuggestion' in active!).toBe(false);
  });
});

describe('workouts.saveSet unilateral details', () => {
  it('stores left and right Reps with Reps as the lower side', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f, 'Pistol squat');

    const result = await f
      .at(sec(55))
      .saveSet(setId, details({ reps: null, repsLeft: 5, repsRight: 6 }));

    const raw = await f.sets.get(setId);
    expect(raw!.reps).toBe(5);
    expect(raw!.repsLeft).toBe(5);
    expect(raw!.repsRight).toBe(6);
    expect(result.step.kind).toBe('resting');
  });

  const invalid: [string, (setId: string, f: Fixture) => Promise<unknown>][] = [
    [
      'left without right',
      (id, f) => f.at(sec(55)).saveSet(id, details({ reps: null, repsLeft: 5, repsRight: null })),
    ],
    [
      'Reps with sides',
      (id, f) => f.at(sec(55)).saveSet(id, details({ reps: 5, repsLeft: 5, repsRight: 6 })),
    ],
    [
      'a side above the maximum',
      (id, f) => f.at(sec(55)).saveSet(id, details({ reps: null, repsLeft: 1000, repsRight: 5 })),
    ],
    ['saveReps', (id, f) => f.at(sec(55)).saveReps(id, 5)],
  ];
  it.each(invalid)('rejects %s and writes nothing', async (_name, call) => {
    const f = await setup();
    const { setId } = await repsPendingOn(f, 'Pistol squat');
    const before = await f.dumpAll();

    await rejectsWith(call(setId, f) as Promise<unknown>, 'invalid-value');

    expect(await f.dumpAll()).toEqual(before);
  });

  it('rejects sides on a bilateral Exercise', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    const before = await f.dumpAll();

    await rejectsWith(
      f.at(sec(55)).saveSet(setId, details({ reps: 8, repsLeft: 4, repsRight: 4 })),
      'invalid-value',
    );

    expect(await f.dumpAll()).toEqual(before);
  });

  it('suggests the sides of the previous saved Set', async () => {
    const f = await setup();
    const { blockId } = await pistolResting(f);
    await f.at(sec(130)).startSet(blockId);
    const active = await f.store.workouts.current();
    await f.at(sec(160)).doneSet(active!.blocks[0]!.sets[1]!.id);

    const pending = await f.store.workouts.current();

    expect(pending!.step.kind).toBe('reps-pending');
    expect(pending!.sidesSuggestion).toEqual({ left: 5, right: 6 });
  });
});

describe('workouts.saveSet validation and state', () => {
  const bad: [string, SetDetailsInput][] = [
    ['reps -1', details({ reps: -1 })],
    ['reps 1000', details({ reps: 1000 })],
    ['reps 1.5', details({ reps: 1.5 })],
    [
      'a duplicate extra kind',
      details({
        extras: [
          { kind: 'hold', amount: 5 },
          { kind: 'hold', amount: 6 },
        ],
      }),
    ],
    ['kind swings', details({ extras: [{ kind: 'swings' as 'hold', amount: 2 }] })],
    ['negatives 0', details({ extras: [{ kind: 'negatives', amount: 0 }] })],
    ['negatives 51', details({ extras: [{ kind: 'negatives', amount: 51 }] })],
    ['negatives 2.5', details({ extras: [{ kind: 'negatives', amount: 2.5 }] })],
    ['hold 601', details({ extras: [{ kind: 'hold', amount: 601 }] })],
    ['rir 4', details({ rir: 4 as 3 })],
    ['rir -1', details({ rir: -1 as 0 })],
    ['a 501-character note', details({ note: ` ${'x'.repeat(501)} ` })],
    ['a load', details({ load: { kg: 10, equipmentItemId: null, direction: 'harder' } })],
    ['a tag label', details({ tagLabels: ['x'] })],
  ];
  it.each(bad)('rejects %s and writes nothing', async (_name, input) => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    const before = await f.dumpAll();

    await rejectsWith(f.at(sec(55)).saveSet(setId, input), 'invalid-value');

    expect(await f.dumpAll()).toEqual(before);
  });

  const good: [string, SetDetailsInput][] = [
    ['reps 0', details({ reps: 0 })],
    ['reps 999', details({ reps: 999 })],
    ['negatives 50', details({ extras: [{ kind: 'negatives', amount: 50 }] })],
    ['hold 600', details({ extras: [{ kind: 'hold', amount: 600 }] })],
    ['a 500-character note', details({ note: 'x'.repeat(500) })],
  ];
  it.each(good)('accepts %s', async (_name, input) => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);

    const result = await f.at(sec(55)).saveSet(setId, input);

    expect(result.step.kind).toBe('resting');
  });

  it('rejects a Set that is already saved with invalid-transition', async () => {
    const f = await setup();
    const { setId } = await baseResting(f);
    const before = await f.dumpAll();

    await rejectsWith(f.at(sec(60)).saveSet(setId, details()), 'invalid-transition');

    expect(await f.dumpAll()).toEqual(before);
  });

  it('rejects a wrong Set id in reps-pending with invalid-transition', async () => {
    const f = await setup();
    await repsPendingOn(f);
    const before = await f.dumpAll();

    await rejectsWith(f.at(sec(55)).saveSet('nope', details()), 'invalid-transition');

    expect(await f.dumpAll()).toEqual(before);
  });

  it('rejects with no-active-workout before start and after finish', async () => {
    const f = await setup();
    await rejectsWith(f.at(T).saveSet('x', details()), 'no-active-workout');

    const { setId } = await baseResting(f);
    await f.at(sec(60)).finish();
    await rejectsWith(f.at(sec(61)).saveSet(setId, details()), 'no-active-workout');
  });
});
