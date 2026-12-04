// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { isSetSaved } from '../workout/machine';
import { detailsPrefill, validateSetDetails } from '../workout/setDetails';
import { rawExercises } from '../test-utils/raw-idb';
import {
  assertClosed,
  backLeverPending,
  backLeverReady,
  backLeverResting,
  closeFixtures,
  details,
  rejectsWith,
  repsPendingOn,
  sec,
  setup,
  T,
} from '../test-utils/workout-fixtures';

afterEach(closeFixtures);

describe('isSetSaved', () => {
  it('is true for a Duration or Reps and false for neither', async () => {
    const f = await setup();
    const { setId } = await backLeverResting(f);
    const set = (await f.sets.get(setId))!;
    expect(isSetSaved({ ...set, reps: null, durationSec: 45 })).toBe(true);
    expect(isSetSaved({ ...set, reps: 12, durationSec: null })).toBe(true);
    expect(isSetSaved({ ...set, reps: null, durationSec: null })).toBe(false);
  });
});

describe('opening a time-based block', () => {
  it('takes phase and planned rest from the Exercise', async () => {
    const f = await setup();
    await f.at(T).start();
    const opened = await f.at(sec(10)).openBlock(f.id('Back lever'));
    expect(opened.blocks[0]!.block.phase).toBe('main');
    expect(opened.blocks[0]!.block.plannedRestSec).toBe(120);

    const g = await setup();
    await g.at(T).start();
    const warm = await g.at(sec(10)).openBlock(g.id('RTO hold'));
    expect(warm.blocks[0]!.block.phase).toBe('warm-up');
    expect(warm.blocks[0]!.block.plannedRestSec).toBe(60);
  });
});

describe('a time-based Set', () => {
  it('runs a Lead-in, stops with the measured hold and keeps Duration empty', async () => {
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    const running = await f.at(sec(20)).startSet(blockId);
    const setId = running.blocks[0]!.sets[0]!.id;
    const started = running.blocks[0]!.sets[0]!;
    expect(started.leadInSec).toBe(10);
    expect(started.endOffsetSec).toBe(0);
    expect(running.step).toMatchObject({ kind: 'set-running', leadInEndsAt: sec(30) });

    const stopped = await f.at(sec(75)).doneSet(setId);
    const set = stopped.blocks[0]!.sets[0]!;
    expect(set.endedAt).toBe(sec(75));
    expect(set.timeUnderLoadSec).toBe(45);
    expect(set.reps).toBeNull();
    expect(set.durationSec).toBeNull();
    expect(stopped.step.kind).toBe('reps-pending');
  });

  it('saves the Duration as durationSec and Time under load', async () => {
    const f = await setup();
    const { blockId, setId } = await backLeverPending(f);
    const saved = await f.at(sec(80)).saveSet(setId, details({ reps: null, durationSec: 42 }));
    const set = saved.blocks[0]!.sets[0]!;
    expect(set.durationSec).toBe(42);
    expect(set.timeUnderLoadSec).toBe(42);
    expect(set.reps).toBeNull();
    expect(set.repsLeft).toBeNull();
    expect(set.repsRight).toBeNull();
    expect(set.rir).toBeNull();
    expect(set.extras).toEqual([]);
    expect(saved.step).toEqual({
      kind: 'resting',
      blockId,
      setId,
      endedAt: sec(75),
      plannedRestSec: 120,
    });
  });

  it('edits the Duration without moving the Stop time', async () => {
    const f = await setup();
    const { setId } = await backLeverResting(f);
    const edited = await f.at(sec(90)).editSet(setId, details({ reps: null, durationSec: 50 }));
    const set = edited.blocks[0]!.sets[0]!;
    expect(set.durationSec).toBe(50);
    expect(set.timeUnderLoadSec).toBe(50);
    expect(set.endedAt).toBe(sec(75));
  });

  it.each([
    ['reps', { reps: 10, durationSec: 5 }],
    ['negative Duration', { reps: null, durationSec: -1 }],
    ['Duration above the maximum', { reps: null, durationSec: 3601 }],
    ['fractional Duration', { reps: null, durationSec: 1.5 }],
    ['absent Duration', { reps: null }],
    ['RIR', { reps: null, durationSec: 5, rir: 1 as const }],
    ['Extras', { reps: null, durationSec: 5, extras: [{ kind: 'hold' as const, amount: 5 }] }],
  ])('rejects %s and leaves the Set unchanged', async (_name, over) => {
    const f = await setup();
    const { setId } = await backLeverPending(f);
    const before = await f.sets.get(setId);
    await rejectsWith(f.at(sec(80)).saveSet(setId, details(over)), 'invalid-value');
    expect(await f.sets.get(setId)).toEqual(before);
  });

  it('rejects saveReps on a time-based Set', async () => {
    const f = await setup();
    const { setId } = await backLeverPending(f);
    const before = await f.sets.get(setId);
    await rejectsWith(f.at(sec(80)).saveReps(setId, 10), 'invalid-value');
    expect(await f.sets.get(setId)).toEqual(before);
  });

  it('rejects a Duration on a rep-based Set', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    const before = await f.sets.get(setId);
    await rejectsWith(f.at(sec(55)).saveSet(setId, details({ durationSec: 5 })), 'invalid-value');
    expect(await f.sets.get(setId)).toEqual(before);
  });

  it('validates the Duration extremes and leaves rep-based results without durationSec', async () => {
    const f = await setup();
    const result = validateSetDetails(
      f.exercise('Back lever'),
      details({ reps: null, durationSec: 3600 }),
    );
    expect(result).toMatchObject({ durationSec: 3600, reps: null });
    expect(validateSetDetails(f.exercise('Push-up'), details())).not.toHaveProperty('durationSec');
  });

  it('applies the End offset to the measured hold and the Duration prefill', async () => {
    const f = await setup();
    await rawExercises.put(f.name, { ...f.exercise('Back lever'), endOffsetSec: 2 });
    const { setId } = await backLeverPending(f);
    const active = (await f.store.workouts.current())!;
    const set = active.blocks[0]!.sets[0]!;
    expect(set.endOffsetSec).toBe(2);
    expect(set.timeUnderLoadSec).toBe(43);
    const prefill = detailsPrefill(
      active.blocks[0]!.exercise,
      active.blocks[0]!.sets,
      setId,
      10,
      undefined,
      active.refs,
    );
    expect(prefill.durationSec).toBe(43);
  });

  it('logs one Duration for a unilateral time-based Exercise', async () => {
    const f = await setup();
    await rawExercises.put(f.name, { ...f.exercise('Back lever'), unilateral: true });
    const { setId } = await backLeverPending(f);
    const before = await f.sets.get(setId);
    await rejectsWith(
      f
        .at(sec(80))
        .saveSet(setId, details({ reps: null, repsLeft: 5, repsRight: 6, durationSec: 42 })),
      'invalid-value',
    );
    expect(await f.sets.get(setId)).toEqual(before);
    const saved = await f.at(sec(80)).saveSet(setId, details({ reps: null, durationSec: 42 }));
    const set = saved.blocks[0]!.sets[0]!;
    expect(set.durationSec).toBe(42);
    expect(set.repsLeft).toBeNull();
    expect(set.repsRight).toBeNull();
  });
});

describe('saved time-based Sets in the existing rules', () => {
  it('endBlock keeps the block and sets restEndedAt', async () => {
    const f = await setup();
    const { blockId, setId } = await backLeverResting(f);
    await f.at(sec(100)).endBlock(blockId);
    const block = (await f.blocks.get(blockId))!;
    expect(block.endedAt).toBe(sec(100));
    expect(block.deletedAt).toBeNull();
    expect((await f.sets.get(setId))!.restEndedAt).toBe(sec(100));
  });

  it('finish keeps a saved Set and discards an unsaved Stop', async () => {
    const f = await setup();
    const { workoutId, setId } = await backLeverResting(f);
    await f.at(sec(100)).finish();
    expect((await f.sets.get(setId))!.deletedAt).toBeNull();
    await assertClosed(f.name, workoutId);

    const g = await setup();
    const pending = await backLeverPending(g);
    await g.at(sec(100)).finish();
    expect((await g.sets.get(pending.setId))!.deletedAt).not.toBeNull();
    expect((await g.blocks.get(pending.blockId))!.deletedAt).not.toBeNull();
  });

  it('deleteSet removes one Set and keeps the block with the other', async () => {
    const f = await setup();
    const { blockId, setId } = await backLeverResting(f);
    const running = await f.at(sec(200)).startSet(blockId);
    const set2Id = running.blocks[0]!.sets[1]!.id;
    await f.at(sec(240)).doneSet(set2Id);
    await f.at(sec(245)).saveSet(set2Id, details({ reps: null, durationSec: 20 }));
    await f.at(sec(300)).deleteSet(setId);
    expect((await f.sets.get(setId))!.deletedAt).not.toBeNull();
    expect((await f.sets.get(set2Id))!.deletedAt).toBeNull();
    expect((await f.blocks.get(blockId))!.deletedAt).toBeNull();
  });

  it('lists the Exercise as recent after the Workout is finished', async () => {
    const f = await setup();
    await backLeverResting(f);
    await f.at(sec(100)).finish();
    await f.at(sec(200)).start();
    const recent = await f.store.exercises.recent();
    expect(recent.map((e) => e.name)).toEqual(['Back lever']);
  });

  it('resolves the Reps suggestion for a pending time-based Set', async () => {
    const f = await setup();
    await backLeverPending(f);
    const active = (await f.store.workouts.current())!;
    expect(active.step).toMatchObject({ kind: 'reps-pending', repsSuggestion: 10 });
  });
});
