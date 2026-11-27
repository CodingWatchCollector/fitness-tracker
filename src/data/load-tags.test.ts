import { describe, expect, it } from 'vitest';
import {
  addRedBand,
  details,
  pendingAfter,
  rejectsWith,
  repsPendingOn,
  sec,
  setup,
} from '../test-utils/workout-fixtures';

const kg10 = { kg: 10, equipmentItemId: null, direction: 'harder' } as const;

describe('saveSet Load', () => {
  it('stores a kg Load', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    await f.at(sec(55)).saveSet(setId, details({ reps: 8, load: kg10 }));
    expect((await f.sets.get(setId))!.load).toEqual(kg10);
  });

  it('stores an item Load, exposes the item in refs and keeps it after removal', async () => {
    const f = await setup();
    const red = await addRedBand(f);
    const { setId } = await repsPendingOn(f);
    const load = { kg: null, equipmentItemId: red.id, direction: 'easier' } as const;

    const saved = await f.at(sec(55)).saveSet(setId, details({ load }));
    expect((await f.sets.get(setId))!.load).toEqual(load);
    expect(saved.refs.equipmentItems[red.id]!.name).toBe('Red band');

    await f.store.equipment.remove(red.id);
    const after = await f.store.workouts.current();
    expect(after!.refs.equipmentItems[red.id]!.deletedAt).not.toBeNull();
  });

  const bad = [
    ['kg and an item', { kg: 10, equipmentItemId: 'x', direction: 'harder' }],
    ['neither kg nor item', { kg: null, equipmentItemId: null, direction: 'harder' }],
    ['kg 0', { ...kg10, kg: 0 }],
    ['kg 0.3', { ...kg10, kg: 0.3 }],
    ['kg 500.5', { ...kg10, kg: 500.5 }],
    ['kg NaN', { ...kg10, kg: NaN }],
    ['direction up', { ...kg10, direction: 'up' }],
  ] as const;
  it.each(bad)('rejects %s and writes nothing', async (_name, load) => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    const before = await f.dumpAll();
    await rejectsWith(
      f.at(sec(55)).saveSet(setId, details({ load: load as never })),
      'invalid-value',
    );
    expect(await f.dumpAll()).toEqual(before);
  });

  it.each([0.5, 500])('accepts kg %s', async (kg) => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    await f.at(sec(55)).saveSet(setId, details({ load: { ...kg10, kg } }));
    expect((await f.sets.get(setId))!.load!.kg).toBe(kg);
  });

  it('rejects an unknown or soft-deleted item with equipment-not-found', async () => {
    const f = await setup();
    const red = await addRedBand(f);
    await f.store.equipment.remove(red.id);
    const { setId } = await repsPendingOn(f);
    const before = await f.dumpAll();
    for (const id of ['unknown', red.id]) {
      const load = { kg: null, equipmentItemId: id, direction: 'harder' } as const;
      await rejectsWith(f.at(sec(55)).saveSet(setId, details({ load })), 'equipment-not-found');
    }
    expect(await f.dumpAll()).toEqual(before);
  });
});

describe('refs', () => {
  it('is empty for Sets saved by saveReps', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    const saved = await f.at(sec(55)).saveReps(setId, 12);
    expect(saved.refs).toEqual({ tags: {}, equipmentItems: {} });
    expect((await f.store.workouts.current())!.refs).toEqual({ tags: {}, equipmentItems: {} });
  });

  it('leaves out ids that have no record', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    await f.at(sec(55)).saveSet(setId, details());
    await f.sets.put({
      ...(await f.sets.get(setId))!,
      tagIds: ['missing-tag'],
      load: { kg: null, equipmentItemId: 'missing-item', direction: 'harder' },
    });
    const { refs } = (await f.store.workouts.current())!;
    expect(refs.tags).not.toHaveProperty('missing-tag');
    expect(refs.equipmentItems).not.toHaveProperty('missing-item');
  });
});

describe('saveSet Tags', () => {
  it('creates one normalised Tag and lists it in refs', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    const saved = await f.at(sec(55)).saveSet(setId, details({ tagLabels: [' not   clean '] }));
    const tags = await f.tagRecords.getAll();
    expect(tags).toEqual([
      {
        id: expect.any(String) as string,
        label: 'not clean',
        createdAt: sec(55),
        updatedAt: sec(55),
        deletedAt: null,
      },
    ]);
    const tagId = tags[0]!.id;
    expect((await f.sets.get(setId))!.tagIds).toEqual([tagId]);
    expect(saved.refs.tags[tagId]!.label).toBe('not clean');
  });

  it('reuses Tags by case-insensitive label and creates no duplicates', async () => {
    const f = await setup();
    const { set1Id, set2Id } = await pendingAfter(f, { tagLabels: ['not clean'] });
    const [notClean] = await f.tagRecords.getAll();

    await f
      .at(sec(165))
      .saveSet(set2Id, details({ tagLabels: ['Not Clean', 'NOT CLEAN', 'slow  eccentric'] }));

    const tags = await f.tagRecords.getAll();
    expect(tags).toHaveLength(2);
    const slow = tags.find((t) => t.label === 'slow eccentric')!;
    expect(tags.find((t) => t.id === notClean!.id)).toEqual({ ...notClean, updatedAt: sec(55) });
    expect((await f.sets.get(set2Id))!.tagIds).toEqual([notClean!.id, slow.id]);
    expect((await f.sets.get(set1Id))!.tagIds).toEqual([notClean!.id]);
    expect((await f.store.tags.list()).map((t) => t.label)).toEqual([
      'not clean',
      'slow eccentric',
    ]);
  });

  it.each([
    ['a blank label', ['   ']],
    ['a 41-character label', ['x'.repeat(41)]],
    ['11 distinct labels', Array.from({ length: 11 }, (_, i) => `t${i}`)],
  ])('rejects %s and writes nothing', async (_name, tagLabels) => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    const before = await f.dumpAll();
    await rejectsWith(f.at(sec(55)).saveSet(setId, details({ tagLabels })), 'invalid-value');
    expect(await f.dumpAll()).toEqual(before);
  });

  it('accepts 40 characters, 10 labels and 11 labels that collapse to 10', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    await f.at(sec(55)).saveSet(setId, details({ tagLabels: ['x'.repeat(40)] }));
    expect((await f.sets.get(setId))!.tagIds).toHaveLength(1);

    const g = await setup();
    const { setId: gSet } = await repsPendingOn(g);
    await g
      .at(sec(55))
      .saveSet(gSet, details({ tagLabels: Array.from({ length: 10 }, (_, i) => `t${i}`) }));
    expect((await g.sets.get(gSet))!.tagIds).toHaveLength(10);

    const h = await setup();
    const { setId: hSet } = await repsPendingOn(h);
    const labels = ['a', 'A', ...Array.from({ length: 9 }, (_, i) => `t${i}`)];
    await h.at(sec(55)).saveSet(hSet, details({ tagLabels: labels }));
    expect((await h.sets.get(hSet))!.tagIds).toHaveLength(10);
  });

  it('creates no Tag when the equipment check rejects', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    const load = { kg: null, equipmentItemId: 'unknown', direction: 'harder' } as const;
    await rejectsWith(
      f.at(sec(55)).saveSet(setId, details({ tagLabels: ['new tag'], load })),
      'equipment-not-found',
    );
    expect(await f.tagRecords.getAll()).toEqual([]);
  });

  it('creates a new live Tag instead of reusing a soft-deleted one', async () => {
    const f = await setup();
    await f.tagRecords.put({
      id: 'old-id',
      label: 'old',
      createdAt: sec(1),
      updatedAt: sec(1),
      deletedAt: sec(2),
    });
    const { setId } = await repsPendingOn(f);
    await f.at(sec(55)).saveSet(setId, details({ tagLabels: ['OLD'] }));
    const live = (await f.store.tags.list()).map((t) => t.label);
    expect(live).toEqual(['OLD']);
    expect((await f.sets.get(setId))!.tagIds).not.toContain('old-id');
  });
});
