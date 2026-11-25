import { afterEach, describe, expect, it } from 'vitest';
import { WORKOUT_NOTE_MAX } from '.';
import {
  H3,
  T,
  baseResting,
  closeFixtures,
  rejectsWith,
  sec,
  setup,
} from '../test-utils/workout-fixtures';

afterEach(closeFixtures);

describe('workouts.setNote', () => {
  it('stores the trimmed note as activity and leaves the step unchanged', async () => {
    const f = await setup();
    const { workoutId } = await baseResting(f);
    const before = await f.store.workouts.current();

    const result = await f.at(sec(70)).setNote('  Felt good, low sleep  ');

    const raw = await f.workouts.get(workoutId);
    expect(raw!.note).toBe('Felt good, low sleep');
    expect(raw!.updatedAt).toBe(sec(70));
    expect(result.step).toEqual(before!.step);
    expect(result.autoCloseAt).toBe(sec(70) + H3);
  });

  it('succeeds in picking, ready, set-running and reps-pending without changing the step', async () => {
    const f = await setup();
    const picking = await f.at(T).start();
    expect((await f.at(sec(1)).setNote('x')).step).toEqual(picking.step);

    const ready = await f.at(sec(2)).openBlock(f.id('Push-up'));
    expect(ready.step.kind).toBe('ready');
    expect((await f.at(sec(3)).setNote('x')).step).toEqual(ready.step);

    const blockId = ready.blocks[0]!.block.id;
    const running = await f.at(sec(4)).startSet(blockId);
    expect(running.step.kind).toBe('set-running');
    expect((await f.at(sec(5)).setNote('x')).step).toEqual(running.step);

    const setId = running.blocks[0]!.sets[0]!.id;
    const pending = await f.at(sec(6)).doneSet(setId);
    expect(pending.step.kind).toBe('reps-pending');
    expect((await f.at(sec(7)).setNote('x')).step).toEqual(pending.step);

    expect((await f.workouts.getAll())[0]!.note).toBe('x');
  });

  it('stores 2000 characters after trim and rejects 2001 without writing', async () => {
    const f = await setup();
    await baseResting(f);
    const max = 'a'.repeat(WORKOUT_NOTE_MAX);

    await f.at(sec(70)).setNote(`  ${max}  `);
    expect((await f.workouts.getAll())[0]!.note).toBe(max);

    const before = await f.dumpAll();
    await rejectsWith(f.at(sec(80)).setNote('a'.repeat(WORKOUT_NOTE_MAX + 1)), 'invalid-value');
    expect(await f.dumpAll()).toEqual(before);
  });

  it('rejects with no-active-workout before start and after finish', async () => {
    const f = await setup();
    await rejectsWith(f.at(T).setNote('x'), 'no-active-workout');

    await baseResting(f);
    await f.at(sec(60)).finish();
    const before = await f.dumpAll();
    await rejectsWith(f.at(sec(70)).setNote('x'), 'no-active-workout');
    expect(await f.dumpAll()).toEqual(before);
  });
});
