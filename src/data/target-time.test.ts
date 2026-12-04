// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { AUTO_CLOSE_AFTER_MS } from '../workout/machine';
import {
  backLeverReady,
  backLeverResting,
  backLeverTargetRunning,
  closeFixtures,
  details,
  pushUpRunning,
  rejectsWith,
  sec,
  setup,
  stripTargetTime,
  T,
} from '../test-utils/workout-fixtures';

afterEach(closeFixtures);

describe('opening a block', () => {
  it('starts a time-based block with no Target and a rep-based block with null', async () => {
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    expect((await f.blocks.get(blockId))!.targetTimeSec).toBe(0);

    const g = await setup();
    const { blockId: pushUpBlock } = await pushUpRunning(g);
    expect((await g.blocks.get(pushUpBlock))!.targetTimeSec).toBeNull();
  });

  it('prefills the Target of the first saved Set of the last Workout', async () => {
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    await f.at(sec(15)).setTargetTime(blockId, 30);
    const one = await f.at(sec(20)).startSet(blockId);
    const setOne = one.blocks[0]!.sets[0]!.id;
    await f.at(sec(60)).doneSet(setOne);
    await f.at(sec(65)).saveSet(setOne, details({ reps: null, durationSec: 30 }));
    await f.at(sec(70)).setTargetTime(blockId, 50);
    const two = await f.at(sec(80)).startSet(blockId);
    const setTwo = two.blocks[0]!.sets[1]!.id;
    await f.at(sec(130)).doneSet(setTwo);
    await f.at(sec(135)).saveSet(setTwo, details({ reps: null, durationSec: 50 }));
    await f.at(sec(140)).finish();

    await f.at(sec(1000)).start();
    const next = await f.at(sec(1010)).openBlock(f.id('Back lever'));
    expect(next.blocks[0]!.block.targetTimeSec).toBe(30);
  });

  it('prefills 0 when the first saved Set had no Target', async () => {
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    const one = await f.at(sec(20)).startSet(blockId);
    const setOne = one.blocks[0]!.sets[0]!.id;
    await f.at(sec(60)).doneSet(setOne);
    await f.at(sec(65)).saveSet(setOne, details({ reps: null, durationSec: 30 }));
    await f.at(sec(140)).finish();

    await f.at(sec(1000)).start();
    const next = await f.at(sec(1010)).openBlock(f.id('Back lever'));
    expect(next.blocks[0]!.block.targetTimeSec).toBe(0);
  });
});

describe('setTargetTime', () => {
  it('stores the Target on the block in ready and copies it at Start', async () => {
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    const after = await f.at(sec(15)).setTargetTime(blockId, 30);
    expect(after.blocks[0]!.block.targetTimeSec).toBe(30);
    const stored = (await f.blocks.get(blockId))!;
    expect(stored.targetTimeSec).toBe(30);
    expect(stored.updatedAt).toBe(sec(15));

    const running = await f.at(sec(20)).startSet(blockId);
    expect(running.blocks[0]!.sets[0]!.targetTimeSec).toBe(30);
  });

  it('stores null on the Set when the block is left at 0', async () => {
    const f = await setup();
    const { setId } = await backLeverTargetRunning(f, 0);
    expect((await f.sets.get(setId))!.targetTimeSec).toBeNull();
  });

  it('changes the Target in resting for the next Set only', async () => {
    const f = await setup();
    const { blockId, setId } = await backLeverResting(f);
    const after = await f.at(sec(90)).setTargetTime(blockId, 40);
    expect(after.blocks[0]!.block.targetTimeSec).toBe(40);
    expect((await f.blocks.get(blockId))!.targetTimeSec).toBe(40);
    expect((await f.sets.get(setId))!.targetTimeSec).toBeNull();

    const running = await f.at(sec(200)).startSet(blockId);
    expect(running.blocks[0]!.sets[1]!.targetTimeSec).toBe(40);
  });

  it('moves the auto-close time like every block write', async () => {
    const f = await setup();
    const { blockId } = await backLeverResting(f);
    const after = await f.at(sec(90)).setTargetTime(blockId, 40);
    expect(after.autoCloseAt).toBe(sec(90) + AUTO_CLOSE_AFTER_MS);
  });

  it('rejects values outside 0..600 and non-integers before anything else', async () => {
    const f = await setup();
    const { blockId } = await backLeverTargetRunning(f);
    await rejectsWith(f.at(sec(25)).setTargetTime(blockId, 601), 'invalid-value');
    await rejectsWith(f.at(sec(25)).setTargetTime(blockId, -5), 'invalid-value');
    await rejectsWith(f.at(sec(25)).setTargetTime(blockId, 2.5), 'invalid-value');
  });

  it('rejects a rep-based block with invalid-value', async () => {
    const f = await setup();
    await f.at(T).start();
    const opened = await f.at(sec(10)).openBlock(f.id('Push-up'));
    await rejectsWith(f.at(sec(15)).setTargetTime(opened.blocks[0]!.block.id, 30), 'invalid-value');
  });

  it('rejects with invalid-transition while running or awaiting Reps', async () => {
    const f = await setup();
    const { blockId, setId } = await backLeverTargetRunning(f);
    await rejectsWith(f.at(sec(25)).setTargetTime(blockId, 30), 'invalid-transition');
    await f.at(sec(75)).doneSet(setId);
    await rejectsWith(f.at(sec(76)).setTargetTime(blockId, 30), 'invalid-transition');

    const g = await setup();
    const push = await pushUpRunning(g);
    await rejectsWith(g.at(sec(25)).setTargetTime(push.blockId, 30), 'invalid-transition');
  });

  it('rejects an unknown id and an ended block with invalid-transition', async () => {
    const f = await setup();
    const { blockId } = await backLeverResting(f);
    await rejectsWith(f.at(sec(90)).setTargetTime('missing', 30), 'invalid-transition');
    await f.at(sec(95)).endBlock(blockId);
    await rejectsWith(f.at(sec(96)).setTargetTime(blockId, 30), 'invalid-transition');
  });
});

describe('legacy blocks without targetTimeSec', () => {
  it('read as 0 and accept a new Target', async () => {
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    await stripTargetTime(f, blockId);
    expect((await f.at(sec(12)).current())!.blocks[0]!.block.targetTimeSec).toBe(0);
    const after = await f.at(sec(15)).setTargetTime(blockId, 5);
    expect(after.blocks[0]!.block.targetTimeSec).toBe(5);
  });

  it('start a Set with a null Target', async () => {
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    await stripTargetTime(f, blockId);
    const running = await f.at(sec(20)).startSet(blockId);
    expect(running.blocks[0]!.sets[0]!.targetTimeSec).toBeNull();
  });
});
