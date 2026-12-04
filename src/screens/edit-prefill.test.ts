import { describe, expect, it } from 'vitest';
import {
  backLeverResting,
  baseResting,
  details,
  pistolResting,
  sec,
  setup,
} from '../test-utils/workout-fixtures';
import { editPrefill } from './workout/SetDetailsForm';

describe('editPrefill', () => {
  it('returns the stored Pistol squat Set as details', async () => {
    const f = await setup();
    const { setId } = await pistolResting(f);
    const stored = details({
      reps: null,
      repsLeft: 5,
      repsRight: 6,
      extras: [
        { kind: 'negatives', amount: 2 },
        { kind: 'hold', amount: 10 },
      ],
      load: { kg: 7.5, equipmentItemId: null, direction: 'easier' },
      tagLabels: ['not clean'],
      note: 'left knee',
      rir: 2,
    });
    const active = await f.at(sec(60)).editSet(setId, stored);
    const { exercise, sets } = active.blocks[0]!;
    expect(editPrefill(sets[0]!, exercise, active.refs)).toEqual(stored);
  });

  it('drops a missing Tag and a missing Equipment item but keeps the rest', async () => {
    const f = await setup();
    const { setId } = await baseResting(f);
    const notClean = await f.at(sec(56)).editSet(setId, details({ tagLabels: ['not clean'] }));
    const tagId = notClean.blocks[0]!.sets[0]!.tagIds[0]!;
    await f.sets.put({
      ...(await f.sets.get(setId))!,
      tagIds: ['missing-tag', tagId],
      load: { kg: null, equipmentItemId: 'missing-item', direction: 'harder' },
      rir: 1,
    });
    const active = (await f.store.workouts.current())!;
    const { exercise, sets } = active.blocks[0]!;
    expect(editPrefill(sets[0]!, exercise, active.refs)).toEqual(
      details({ tagLabels: ['not clean'], load: null, rir: 1 }),
    );
  });

  it('edits a legacy unilateral Set without sides as Left and Right of its Reps', async () => {
    const f = await setup();
    const { setId } = await pistolResting(f);
    await f.sets.put({
      ...(await f.sets.get(setId))!,
      reps: 8,
      repsLeft: null,
      repsRight: null,
    });
    const active = (await f.store.workouts.current())!;
    const { exercise, sets } = active.blocks[0]!;
    expect(editPrefill(sets[0]!, exercise, active.refs)).toEqual(
      details({ reps: null, repsLeft: 8, repsRight: 8 }),
    );
  });

  it('returns the Duration of a time-based Set and no reps, RIR or Extras', async () => {
    const f = await setup();
    await backLeverResting(f);
    const active = (await f.store.workouts.current())!;
    const { exercise, sets } = active.blocks[0]!;
    const prefill = editPrefill(sets[0]!, exercise, active.refs);
    expect(prefill).toEqual(details({ reps: null, durationSec: 45 }));
  });

  it('adds no durationSec key for a rep-based Set', async () => {
    const f = await setup();
    await baseResting(f);
    const active = (await f.store.workouts.current())!;
    const { exercise, sets } = active.blocks[0]!;
    expect(editPrefill(sets[0]!, exercise, active.refs)).not.toHaveProperty('durationSec');
  });
});
