import { describe, expect, it } from 'vitest';
import type { ActiveBlock, ActiveWorkout, Exercise, ExerciseBlock } from '../data';
import { withTargetTime } from './WorkoutScreen';

const meta = { createdAt: 1, updatedAt: 1, deletedAt: null };

function block(id: string, order: number, targetTimeSec: number): ActiveBlock {
  const record: ExerciseBlock = {
    ...meta,
    id,
    workoutId: 'w1',
    exerciseId: `ex-${id}`,
    phase: 'main',
    order,
    followsBlockId: null,
    plannedRestSec: 90,
    targetTimeSec,
    startedAt: 5,
    endedAt: null,
  };
  return { block: record, exercise: { id: `ex-${id}` } as Exercise, sets: [] };
}

describe('withTargetTime', () => {
  it('changes only the named block and leaves the step alone', () => {
    const input: ActiveWorkout = {
      workout: { ...meta, id: 'w1', startedAt: 1, endedAt: null, autoClosed: false, note: '' },
      blocks: [block('A', 0, 0), block('B', 1, 20)],
      step: { kind: 'ready', blockId: 'A' },
      autoCloseAt: 99,
      refs: { tags: {}, equipmentItems: {} },
    };
    const before = structuredClone(input);
    const out = withTargetTime(input, 'A', 35);
    expect(out.blocks[0]!.block.targetTimeSec).toBe(35);
    expect(out.blocks[0]!.sets).toEqual(before.blocks[0]!.sets);
    expect(out.blocks[1]).toEqual(before.blocks[1]);
    expect(out.step).toEqual({ kind: 'ready', blockId: 'A' });
    expect(input).toEqual(before);
  });
});
