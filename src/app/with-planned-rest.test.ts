import { describe, expect, it } from 'vitest';
import type { ActiveBlock, ActiveWorkout, Exercise, ExerciseBlock, WorkoutSet } from '../data';
import { withPlannedRest } from './useActiveWorkout';

const meta = { createdAt: 1, updatedAt: 1, deletedAt: null };

function set(id: string, blockId: string, order: number, plannedRestSec: number): WorkoutSet {
  return {
    ...meta,
    id,
    blockId,
    order,
    startedAt: 10,
    leadInSec: 0,
    endedAt: 20,
    endOffsetSec: 0,
    timeUnderLoadSec: null,
    reps: 8,
    repsLeft: null,
    repsRight: null,
    durationSec: null,
    targetTimeSec: null,
    extras: [],
    rir: null,
    load: null,
    tagIds: [],
    note: '',
    plannedRestSec,
    restEndedAt: null,
  };
}

function block(id: string, order: number, plannedRestSec: number, sets: WorkoutSet[]): ActiveBlock {
  const record: ExerciseBlock = {
    ...meta,
    id,
    workoutId: 'w1',
    exerciseId: `ex-${id}`,
    phase: 'main',
    order,
    followsBlockId: null,
    plannedRestSec,
    targetTimeSec: null,
    startedAt: 5,
    endedAt: null,
  };
  return { block: record, exercise: { id: `ex-${id}` } as Exercise, sets };
}

function active(step: ActiveWorkout['step']): ActiveWorkout {
  return {
    workout: { ...meta, id: 'w1', startedAt: 1, endedAt: null, autoClosed: false, note: '' },
    blocks: [
      block('A', 0, 90, [set('s1', 'A', 0, 90), set('s2', 'A', 1, 90)]),
      block('B', 1, 60, [set('s3', 'B', 0, 60)]),
    ],
    step,
    autoCloseAt: 99,
    refs: { tags: {}, equipmentItems: {} },
  };
}

describe('withPlannedRest', () => {
  it('changes only the block in step ready', () => {
    const input = active({ kind: 'ready', blockId: 'A' });
    const before = structuredClone(input);
    const out = withPlannedRest(input, 'A', 105);
    expect(out.blocks[0]!.block.plannedRestSec).toBe(105);
    expect(out.blocks[0]!.sets).toEqual(before.blocks[0]!.sets);
    expect(out.blocks[1]).toEqual(before.blocks[1]);
    expect(out.step).toEqual({ kind: 'ready', blockId: 'A' });
    expect(input).toEqual(before);
  });

  it.each([
    [
      'resting',
      { kind: 'resting', blockId: 'A', setId: 's1', endedAt: 20, plannedRestSec: 90 } as const,
    ],
    [
      'reps-pending',
      {
        kind: 'reps-pending',
        blockId: 'A',
        setId: 's1',
        endedAt: 20,
        plannedRestSec: 90,
        repsSuggestion: 8,
      } as const,
    ],
  ])('changes block, step and the step Set in step %s', (_name, step) => {
    const input = active(step);
    const before = structuredClone(input);
    const out = withPlannedRest(input, 'A', 105);
    expect(out.blocks[0]!.block.plannedRestSec).toBe(105);
    expect(out.step).toEqual({ ...step, plannedRestSec: 105 });
    expect(out.blocks[0]!.sets[0]!.plannedRestSec).toBe(105);
    expect(out.blocks[0]!.sets[1]).toEqual(before.blocks[0]!.sets[1]);
    expect(out.blocks[1]).toEqual(before.blocks[1]);
    expect(input).toEqual(before);
  });

  it('changes only block A when the step is resting on block B', () => {
    const step = {
      kind: 'resting',
      blockId: 'B',
      setId: 's3',
      endedAt: 20,
      plannedRestSec: 60,
    } as const;
    const input = active(step);
    const before = structuredClone(input);
    const out = withPlannedRest(input, 'A', 105);
    expect(out.blocks[0]!.block.plannedRestSec).toBe(105);
    expect(out.blocks[0]!.sets).toEqual(before.blocks[0]!.sets);
    expect(out.blocks[1]).toEqual(before.blocks[1]);
    expect(out.step).toEqual(step);
    expect(input).toEqual(before);
  });
});
