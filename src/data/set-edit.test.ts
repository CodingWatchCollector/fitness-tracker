import { describe, expect, it } from 'vitest';
import {
  assertClosed,
  baseResting,
  details,
  endedPushUp,
  H3,
  rejectsWith,
  removedRedBandSet,
  repsPendingOn,
  sec,
  secondSet,
  setup,
  thirdSet,
} from '../test-utils/workout-fixtures';

const H2 = 7_200_000;

describe('editSet', () => {
  it('replaces the details and nothing else', async () => {
    const f = await setup();
    const { setId } = await baseResting(f);
    const after = await f
      .at(sec(70))
      .editSet(setId, details({ reps: 11, rir: 2, tagLabels: ['not clean'] }));
    const tag = (await f.tagRecords.getAll()).find((t) => t.label === 'not clean')!;
    const raw = (await f.sets.get(setId))!;
    expect(raw).toMatchObject({
      reps: 11,
      rir: 2,
      tagIds: [tag.id],
      updatedAt: sec(70),
      startedAt: sec(20),
      endedAt: sec(50),
      restEndedAt: null,
      order: 1,
      plannedRestSec: 90,
    });
    expect(after.step.kind).toBe('resting');
    expect(after.step).toMatchObject({ endedAt: sec(50) });
    expect(after.autoCloseAt).toBe(sec(70) + H3);
  });

  it('leaves a later block and its running Set untouched', async () => {
    const f = await setup();
    const { blockId, setId } = await baseResting(f);
    await f.at(sec(70)).endBlock(blockId);
    const squat = await f.at(sec(80)).openBlock(f.id('Squat'));
    await f.at(sec(90)).startSet(squat.blocks[1]!.block.id);
    const before = await f.dump();
    const after = await f.at(sec(100)).editSet(setId, details({ reps: 9 }));
    const now = await f.dump();
    expect(now.blocks).toEqual(before.blocks);
    expect(now.sets.filter((s) => s.id !== setId)).toEqual(
      before.sets.filter((s) => s.id !== setId),
    );
    expect(after.step.kind).toBe('set-running');
  });

  it('allows keeping a removed item but rejects choosing it on another Set', async () => {
    const f = await setup();
    const { blockId, setId, redId } = await removedRedBandSet(f);
    const load = { kg: null, equipmentItemId: redId, direction: 'harder' } as const;
    await f.at(sec(70)).editSet(setId, details({ load, rir: 1 }));
    expect((await f.sets.get(setId))!.load).toEqual(load);

    const set2 = await secondSet(f, blockId, 'saved');
    const before = await f.dumpAll();
    await rejectsWith(f.at(sec(170)).editSet(set2, details({ load })), 'equipment-not-found');
    expect(await f.dumpAll()).toEqual(before);
  });

  it('rejects a stored item id without a record, and accepts dropping it', async () => {
    const f = await setup();
    const { setId } = await baseResting(f);
    const load = { kg: null, equipmentItemId: 'missing-item', direction: 'harder' } as const;
    await f.sets.put({ ...(await f.sets.get(setId))!, load });
    const before = await f.dumpAll();
    await rejectsWith(f.at(sec(70)).editSet(setId, details({ load })), 'equipment-not-found');
    expect(await f.dumpAll()).toEqual(before);
    await f.at(sec(70)).editSet(setId, details({ load: null }));
    expect((await f.sets.get(setId))!.load).toBeNull();
  });

  it('rejects unsaved Sets, unknown or deleted Sets, other Workouts and invalid details', async () => {
    const f = await setup();
    const { blockId, setId } = await baseResting(f);
    const set2 = await secondSet(f, blockId, 'running');
    let before = await f.dumpAll();
    await rejectsWith(f.at(sec(140)).editSet(set2, details()), 'invalid-transition');
    await f.at(sec(150)).doneSet(set2);
    before = await f.dumpAll();
    await rejectsWith(f.at(sec(160)).editSet(set2, details()), 'invalid-transition');
    await rejectsWith(f.at(sec(160)).editSet('unknown', details()), 'set-not-found');
    await rejectsWith(f.at(sec(160)).editSet(setId, details({ reps: 0.5 })), 'invalid-value');
    expect(await f.dumpAll()).toEqual(before);

    await f.at(sec(170)).saveReps(set2, 11);
    await f.at(sec(180)).deleteSet(set2);
    before = await f.dumpAll();
    await rejectsWith(f.at(sec(190)).editSet(set2, details()), 'set-not-found');
    expect(await f.dumpAll()).toEqual(before);
  });

  it('rejects a Set of an earlier finished Workout', async () => {
    const f = await setup();
    const { setId } = await baseResting(f);
    await f.at(sec(100)).finish();
    await f.at(sec(200)).start();
    const before = await f.dumpAll();
    await rejectsWith(f.at(sec(210)).editSet(setId, details()), 'set-not-found');
    expect(await f.dumpAll()).toEqual(before);
  });

  it('rejects when no Workout is active', async () => {
    const f = await setup();
    const { setId } = await baseResting(f);
    await f.at(sec(100)).finish();
    const before = await f.dumpAll();
    await rejectsWith(f.at(sec(110)).editSet(setId, details()), 'no-active-workout');
    expect(await f.dumpAll()).toEqual(before);
  });

  it('moves the auto-close deadline with the edit', async () => {
    const f = await setup();
    const { setId } = await baseResting(f);
    await f.at(sec(55) + H2).editSet(setId, details({ rir: 1 }));
    const current = await f.at(sec(55) + H3).current();
    expect(current!.workout.endedAt).toBeNull();
    expect(current!.autoCloseAt).toBe(sec(55) + H2 + H3);
  });
});

describe('deleteSet', () => {
  it('(a) relinks the previous Set to the next Set start', async () => {
    const f = await setup();
    const { workoutId, blockId, setId: set1 } = await baseResting(f);
    const set2 = await secondSet(f, blockId, 'saved');
    const set3 = await thirdSet(f, blockId, 'saved');
    const set3Before = await f.sets.get(set3);
    const after = await f.at(sec(300)).deleteSet(set2);
    expect((await f.sets.get(set2))!.deletedAt).toBe(sec(300));
    expect(await f.sets.get(set1)).toMatchObject({ restEndedAt: sec(250), updatedAt: sec(300) });
    expect(await f.sets.get(set3)).toEqual(set3Before);
    expect(after.step).toMatchObject({ kind: 'resting', setId: set3 });
    expect(after.autoCloseAt).toBe(sec(300) + H3);
    await f.at(sec(310)).finish();
    await assertClosed(f.name, workoutId);
  });

  it('(b) reopens the rest of the previous Set, then Start closes it again', async () => {
    const f = await setup();
    const { workoutId, blockId, setId: set1 } = await baseResting(f);
    const set2 = await secondSet(f, blockId, 'saved');
    const after = await f.at(sec(200)).deleteSet(set2);
    expect(await f.sets.get(set1)).toMatchObject({ restEndedAt: null, updatedAt: sec(200) });
    expect(after.step).toEqual({
      kind: 'resting',
      blockId,
      setId: set1,
      endedAt: sec(50),
      plannedRestSec: 90,
    });
    const running = await f.at(sec(210)).startSet(blockId);
    const newSet = running.blocks[0]!.sets[1]!;
    await f.at(sec(240)).doneSet(newSet.id);
    await f.at(sec(245)).saveReps(newSet.id, 10);
    await f.at(sec(250)).finish();
    expect((await f.sets.get(set1))!.restEndedAt).toBe(sec(210));
    expect((await f.sets.get(newSet.id))!.startedAt).toBe(sec(210));
    await assertClosed(f.name, workoutId);
  });

  it('(b2) End block after the delete ends rest and block together', async () => {
    const f = await setup();
    const { workoutId, blockId, setId: set1 } = await baseResting(f);
    const set2 = await secondSet(f, blockId, 'saved');
    await f.at(sec(200)).deleteSet(set2);
    await f.at(sec(210)).endBlock(blockId);
    await f.at(sec(220)).finish();
    expect((await f.sets.get(set1))!.restEndedAt).toBe(sec(210));
    expect((await f.blocks.get(blockId))!.endedAt).toBe(sec(210));
    await assertClosed(f.name, workoutId);
  });

  it('(c) deleting an earlier Set leaves the running Set alone', async () => {
    const f = await setup();
    const { workoutId, blockId, setId: set1 } = await baseResting(f);
    const set2 = await secondSet(f, blockId, 'running');
    const set2Before = await f.sets.get(set2);
    const after = await f.at(sec(140)).deleteSet(set1);
    expect(await f.sets.get(set2)).toEqual(set2Before);
    expect(after.step).toMatchObject({ kind: 'set-running', setId: set2 });
    await f.at(sec(150)).doneSet(set2);
    await f.at(sec(155)).saveReps(set2, 11);
    await f.at(sec(160)).finish();
    await assertClosed(f.name, workoutId);
  });

  it('(c2) deleting a middle Set keeps a reps-pending Set pending', async () => {
    const f = await setup();
    const { workoutId, blockId, setId: set1 } = await baseResting(f);
    const set2 = await secondSet(f, blockId, 'saved');
    const set3 = await thirdSet(f, blockId, 'done');
    const after = await f.at(sec(282)).deleteSet(set2);
    expect((await f.sets.get(set1))!.restEndedAt).toBe(sec(250));
    expect(after.step).toMatchObject({ kind: 'reps-pending', setId: set3 });
    await f.at(sec(285)).saveReps(set3, 10);
    await f.at(sec(290)).finish();
    await assertClosed(f.name, workoutId);
  });

  it('(d) soft-deletes an ended block left without Sets', async () => {
    const f = await setup();
    const { workoutId, blockId, setId } = await endedPushUp(f);
    const after = await f.at(sec(80)).deleteSet(setId);
    expect(await f.blocks.get(blockId)).toMatchObject({ deletedAt: sec(80), updatedAt: sec(80) });
    expect(after.blocks).toEqual([]);
    expect(after.step.kind).toBe('picking');
    await f.at(sec(90)).finish();
    await assertClosed(f.name, workoutId);
  });

  it('(e) leaves an open block ready, and it still starts and finishes', async () => {
    const f = await setup();
    const { workoutId, blockId, setId } = await baseResting(f);
    const after = await f.at(sec(70)).deleteSet(setId);
    const block = (await f.blocks.get(blockId))!;
    expect(block.deletedAt).toBeNull();
    expect(block.endedAt).toBeNull();
    expect(after.step).toEqual({ kind: 'ready', blockId });
    const running = await f.at(sec(80)).startSet(blockId);
    const newId = running.blocks[0]!.sets[0]!.id;
    await f.at(sec(110)).doneSet(newId);
    await f.at(sec(115)).saveReps(newId, 10);
    await f.at(sec(120)).finish();
    await assertClosed(f.name, workoutId);
  });

  it('(e2) End block on the emptied open block soft-deletes it', async () => {
    const f = await setup();
    const { workoutId, blockId, setId } = await baseResting(f);
    await f.at(sec(70)).deleteSet(setId);
    await f.at(sec(80)).endBlock(blockId);
    expect((await f.blocks.get(blockId))!.deletedAt).toBe(sec(80));
    await f.at(sec(90)).finish();
    await assertClosed(f.name, workoutId);
  });

  it('(f) deleting the first Set of an ended block touches nothing else', async () => {
    const f = await setup();
    const { workoutId, blockId, setId: set1 } = await baseResting(f);
    const set2 = await secondSet(f, blockId, 'saved');
    await f.at(sec(200)).endBlock(blockId);
    const set2Before = await f.sets.get(set2);
    const blockBefore = await f.blocks.get(blockId);
    const after = await f.at(sec(210)).deleteSet(set1);
    expect((await f.sets.get(set1))!.deletedAt).toBe(sec(210));
    expect(await f.sets.get(set2)).toEqual(set2Before);
    expect((await f.sets.get(set2))!.restEndedAt).toBe(sec(200));
    expect(await f.blocks.get(blockId)).toEqual(blockBefore);
    expect(after.step.kind).toBe('picking');
    await f.at(sec(220)).finish();
    await assertClosed(f.name, workoutId);
  });

  it('(g) deleting the last Set of an ended block gives Set 1 the block end', async () => {
    const f = await setup();
    const { workoutId, blockId, setId: set1 } = await baseResting(f);
    const set2 = await secondSet(f, blockId, 'saved');
    await f.at(sec(200)).endBlock(blockId);
    const after = await f.at(sec(210)).deleteSet(set2);
    expect(await f.sets.get(set1)).toMatchObject({ restEndedAt: sec(200), updatedAt: sec(210) });
    const block = (await f.blocks.get(blockId))!;
    expect(block.deletedAt).toBeNull();
    expect(block.endedAt).toBe(sec(200));
    expect(after.step.kind).toBe('picking');
    await f.at(sec(220)).finish();
    await assertClosed(f.name, workoutId);
  });

  it('(h) rejects running, reps-pending, unknown, deleted, foreign and no-Workout cases', async () => {
    const f = await setup();
    const { blockId, setId } = await baseResting(f);
    const set2 = await secondSet(f, blockId, 'running');
    let before = await f.dumpAll();
    await rejectsWith(f.at(sec(140)).deleteSet(set2), 'invalid-transition');
    await f.at(sec(150)).doneSet(set2);
    before = await f.dumpAll();
    await rejectsWith(f.at(sec(155)).deleteSet(set2), 'invalid-transition');
    await rejectsWith(f.at(sec(155)).deleteSet('unknown'), 'set-not-found');
    expect(await f.dumpAll()).toEqual(before);

    await f.at(sec(160)).saveReps(set2, 11);
    await f.at(sec(170)).deleteSet(set2);
    before = await f.dumpAll();
    await rejectsWith(f.at(sec(180)).deleteSet(set2), 'set-not-found');
    expect(await f.dumpAll()).toEqual(before);

    await f.at(sec(190)).finish();
    before = await f.dumpAll();
    await rejectsWith(f.at(sec(200)).deleteSet(setId), 'no-active-workout');
    expect(await f.dumpAll()).toEqual(before);
    await f.at(sec(300)).start();
    before = await f.dumpAll();
    await rejectsWith(f.at(sec(310)).deleteSet(setId), 'set-not-found');
    expect(await f.dumpAll()).toEqual(before);
  });

  it('a reps-pending Set from repsPendingOn is not deletable', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    await rejectsWith(f.at(sec(60)).deleteSet(setId), 'invalid-transition');
  });
});
