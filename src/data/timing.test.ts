// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { rawExercises } from '../test-utils/raw-idb';
import {
  closeFixtures,
  details,
  pushUpRunning,
  repsPendingOn,
  sec,
  setup,
} from '../test-utils/workout-fixtures';

afterEach(closeFixtures);

describe('Lead-in and Time under load', () => {
  it('copies the Exercise timing onto the started Set', async () => {
    const f = await setup();
    const { blockId, setId, running } = await pushUpRunning(f);
    const set = running.blocks[0]!.sets[0]!;
    expect(set.leadInSec).toBe(3);
    expect(set.endOffsetSec).toBe(0);
    expect(set.timeUnderLoadSec).toBeNull();
    expect(running.step).toEqual({
      kind: 'set-running',
      blockId,
      setId,
      startedAt: sec(20),
      leadInEndsAt: sec(23),
    });
  });

  it('stores Time under load at Done', async () => {
    const f = await setup();
    const { setId } = await pushUpRunning(f);
    const done = await f.at(sec(50)).doneSet(setId);
    const set = done.blocks[0]!.sets[0]!;
    expect(set.endedAt).toBe(sec(50));
    expect(set.timeUnderLoadSec).toBe(27);
  });

  it.each([
    [sec(50), 23],
    [sec(27), 0],
    [sec(21), 0],
  ])('applies Lead-in 5 and end offset 2 for Done at %d', async (doneAt, expected) => {
    const f = await setup();
    const pushUp = f.exercise('Push-up');
    await rawExercises.put(f.name, { ...pushUp, leadInSec: 5, endOffsetSec: 2 });
    const { setId } = await pushUpRunning(f);
    const done = await f.at(doneAt).doneSet(setId);
    const set = done.blocks[0]!.sets[0]!;
    expect(set.leadInSec).toBe(5);
    expect(set.endOffsetSec).toBe(2);
    expect(set.timeUnderLoadSec).toBe(expected);
  });

  it('keeps the copied Lead-in when the Exercise changes after Start', async () => {
    const f = await setup();
    const { setId } = await pushUpRunning(f);
    f.clock.set(sec(25));
    await rawExercises.put(f.name, { ...f.exercise('Push-up'), leadInSec: 8 });
    const done = await f.at(sec(50)).doneSet(setId);
    const set = done.blocks[0]!.sets[0]!;
    expect(set.leadInSec).toBe(3);
    expect(set.timeUnderLoadSec).toBe(27);
  });

  it('keeps Time under load and the durationSec key through save and edit', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    await f.at(sec(55)).saveSet(setId, details({ reps: 12, rir: 1 }));
    await f.at(sec(60)).editSet(setId, details({ reps: 9 }));
    const raw = (await f.sets.get(setId))!;
    expect(raw.timeUnderLoadSec).toBe(27);
    expect('durationSec' in raw).toBe(true);
    expect(raw.durationSec).toBeNull();
  });
});
