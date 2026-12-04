import { act } from '@testing-library/react';
import { expect } from 'vitest';
import {
  openDataStore,
  type DataStore,
  type EquipmentItem,
  type Exercise,
  type ExerciseBlock,
  type Tag,
  type Workout,
  type WorkoutSet,
  type WorkoutStateErrorCode,
  WorkoutStateError,
} from '../data';
import { isSetSaved } from '../workout/machine';
import type { SetDetailsInput } from '../workout/setDetails';
import { rawStore } from './raw-idb';
import { settle } from './settle';
import { testClock, type TestClock } from './test-clock';

export const T = 1_700_000_000_000;
export const sec = (n: number) => T + n * 1000;
export const H3 = 10_800_000;
export const DAY = 86_400_000;

export interface Fixture {
  name: string;
  clock: TestClock;
  store: DataStore;
  id(exerciseName: string): string;
  exercise(exerciseName: string): Exercise;
  workouts: ReturnType<typeof rawStore<Workout>>;
  blocks: ReturnType<typeof rawStore<ExerciseBlock>>;
  sets: ReturnType<typeof rawStore<WorkoutSet>>;
  equipmentItems: ReturnType<typeof rawStore<EquipmentItem>>;
  tagRecords: ReturnType<typeof rawStore<Tag>>;
  dump(): Promise<{ workouts: Workout[]; blocks: ExerciseBlock[]; sets: WorkoutSet[] }>;
  dumpAll(): Promise<{
    workouts: Workout[];
    blocks: ExerciseBlock[];
    sets: WorkoutSet[];
    equipmentItems: EquipmentItem[];
    tags: Tag[];
  }>;
  at(ms: number): DataStore['workouts'];
}

const open: DataStore[] = [];

export function closeFixtures() {
  for (const store of open.splice(0)) store.close();
}

export function openStoreOn(name: string, clock: TestClock): DataStore {
  const store = openDataStore({ name, now: clock.now });
  open.push(store);
  return store;
}

export async function setup(options: { name?: string; start?: number } = {}): Promise<Fixture> {
  const name = options.name ?? crypto.randomUUID();
  const clock = testClock(options.start ?? T);
  const store = openDataStore({ name, now: clock.now });
  open.push(store);
  await store.ensureSeeded();
  const byName = new Map((await store.exercises.list()).map((e) => [e.name, e]));
  const workouts = rawStore<Workout>(name, 'workouts');
  const blocks = rawStore<ExerciseBlock>(name, 'exerciseBlocks');
  const sets = rawStore<WorkoutSet>(name, 'sets');
  const equipmentItems = rawStore<EquipmentItem>(name, 'equipmentItems');
  const tagRecords = rawStore<Tag>(name, 'tags');
  const byId = <R extends { id: string }>(list: R[]) =>
    [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
  const dump = async () => ({
    workouts: byId(await workouts.getAll()),
    blocks: byId(await blocks.getAll()),
    sets: byId(await sets.getAll()),
  });
  return {
    name,
    clock,
    store,
    id: (n) => byName.get(n)!.id,
    exercise: (n) => byName.get(n)!,
    workouts,
    blocks,
    sets,
    equipmentItems,
    tagRecords,
    dump,
    async dumpAll() {
      return {
        ...(await dump()),
        equipmentItems: byId(await equipmentItems.getAll()),
        tags: byId(await tagRecords.getAll()),
      };
    },
    at(ms) {
      clock.set(ms);
      return store.workouts;
    },
  };
}

/** Push-up block opened T+10s, Set 1 started T+20s, Done T+50s, Reps 12 saved T+55s: step resting. */
export async function baseResting(f: Fixture) {
  const start = await f.at(T).start();
  const pushUp = f.id('Push-up');
  const opened = await f.at(sec(10)).openBlock(pushUp);
  const blockId = opened.blocks[0]!.block.id;
  const running = await f.at(sec(20)).startSet(blockId);
  const setId = running.blocks[0]!.sets[0]!.id;
  await f.at(sec(50)).doneSet(setId);
  await f.at(sec(55)).saveReps(setId, 12);
  return { workoutId: start.workout.id, blockId, setId };
}

/** Push-up block opened T+10s, Set 1 started T+20s: step set-running. `running` is the startSet result. */
export async function pushUpRunning(f: Fixture) {
  const start = await f.at(T).start();
  const opened = await f.at(sec(10)).openBlock(f.id('Push-up'));
  const blockId = opened.blocks[0]!.block.id;
  const running = await f.at(sec(20)).startSet(blockId);
  const setId = running.blocks[0]!.sets[0]!.id;
  return { workoutId: start.workout.id, blockId, setId, running };
}

export function details(overrides: Partial<SetDetailsInput> = {}): SetDetailsInput {
  return {
    reps: 10,
    repsLeft: null,
    repsRight: null,
    extras: [],
    rir: null,
    load: null,
    tagLabels: [],
    note: '',
    ...overrides,
  };
}

/** Exercise block opened T+10s, Set 1 started T+20s, Done T+50s: step reps-pending. */
export async function repsPendingOn(f: Fixture, exercise = 'Push-up') {
  const start = await f.at(T).start();
  const opened = await f.at(sec(10)).openBlock(f.id(exercise));
  const blockId = opened.blocks[0]!.block.id;
  const running = await f.at(sec(20)).startSet(blockId);
  const setId = running.blocks[0]!.sets[0]!.id;
  await f.at(sec(50)).doneSet(setId);
  return { workoutId: start.workout.id, blockId, setId };
}

/** Back lever block opened T+10s: step ready. */
export async function backLeverReady(f: Fixture) {
  const start = await f.at(T).start();
  const opened = await f.at(sec(10)).openBlock(f.id('Back lever'));
  return { workoutId: start.workout.id, blockId: opened.blocks[0]!.block.id };
}

/** backLeverReady, Target time set T+15s (skipped when 0), Set 1 started T+20s: step set-running. */
export async function backLeverTargetRunning(f: Fixture, target = 40) {
  const { workoutId, blockId } = await backLeverReady(f);
  if (target > 0) await f.at(sec(15)).setTargetTime(blockId, target);
  const running = await f.at(sec(20)).startSet(blockId);
  return { workoutId, blockId, setId: running.blocks[0]!.sets[0]!.id };
}

/** Rewrites the block as a pre-d2b record: no `targetTimeSec` key at all. */
export async function stripTargetTime(f: Fixture, blockId: string) {
  const copy = { ...(await f.blocks.get(blockId))! } as Partial<ExerciseBlock>;
  delete copy.targetTimeSec;
  await f.blocks.put(copy as Omit<ExerciseBlock, 'targetTimeSec'> as ExerciseBlock);
}

/** Writes `targetTimeSec` straight into the block record, bypassing the API. */
export async function putRawTargetTime(f: Fixture, blockId: string, targetTimeSec: number) {
  await f.blocks.put({ ...(await f.blocks.get(blockId))!, targetTimeSec });
}

/** backLeverReady, Set 1 started T+20s, Stop T+75s: step reps-pending. */
export async function backLeverPending(f: Fixture) {
  const { workoutId, blockId } = await backLeverReady(f);
  const running = await f.at(sec(20)).startSet(blockId);
  const setId = running.blocks[0]!.sets[0]!.id;
  await f.at(sec(75)).doneSet(setId);
  return { workoutId, blockId, setId };
}

/** backLeverPending, Duration 45 s saved T+80s: step resting. */
export async function backLeverResting(f: Fixture) {
  const { workoutId, blockId, setId } = await backLeverPending(f);
  await f.at(sec(80)).saveSet(setId, details({ reps: null, durationSec: 45 }));
  return { workoutId, blockId, setId };
}

export function addRedBand(f: Fixture): Promise<EquipmentItem> {
  return f.store.equipment.add({ name: 'Red band', nominalKg: 15 });
}

/** Push-up Set 1 saved with `first` at T+55s, Set 2 started T+130s and Done T+160s: step reps-pending on Set 2. */
export async function pendingAfter(f: Fixture, first: Partial<SetDetailsInput>) {
  const { workoutId, blockId, setId: set1Id } = await repsPendingOn(f);
  await f.at(sec(55)).saveSet(set1Id, details(first));
  const running = await f.at(sec(130)).startSet(blockId);
  const set2Id = running.blocks[0]!.sets[1]!.id;
  await f.at(sec(160)).doneSet(set2Id);
  return { workoutId, blockId, set1Id, set2Id };
}

/** Pistol squat block opened T+10s, Set 1 started T+20s, Done T+50s, left 5 / right 6 saved T+55s: step resting. */
export async function pistolResting(f: Fixture) {
  const { workoutId, blockId, setId } = await repsPendingOn(f, 'Pistol squat');
  await f.at(sec(55)).saveSet(setId, details({ reps: null, repsLeft: 5, repsRight: 6 }));
  return { workoutId, blockId, setId };
}

/** Run one more Set on the base block: Set 2 started T+130s, Done T+160s, saved T+165s. */
export async function secondSet(f: Fixture, blockId: string, stop: 'running' | 'done' | 'saved') {
  const running = await f.at(sec(130)).startSet(blockId);
  const setId = running.blocks[0]!.sets[1]!.id;
  if (stop === 'running') return setId;
  await f.at(sec(160)).doneSet(setId);
  if (stop === 'done') return setId;
  await f.at(sec(165)).saveReps(setId, 11);
  return setId;
}

/** Set 3 started T+250s, Done T+280s, saved T+285s with Reps 10. */
export async function thirdSet(f: Fixture, blockId: string, stop: 'running' | 'done' | 'saved') {
  const running = await f.at(sec(250)).startSet(blockId);
  const setId = running.blocks[0]!.sets[2]!.id;
  if (stop === 'running') return setId;
  await f.at(sec(280)).doneSet(setId);
  if (stop === 'done') return setId;
  await f.at(sec(285)).saveReps(setId, 10);
  return setId;
}

/** baseResting, then the block ended at T+70s: step picking. */
export async function endedPushUp(f: Fixture) {
  const base = await baseResting(f);
  await f.at(sec(70)).endBlock(base.blockId);
  return base;
}

/** Push-up Set 1 saved with a Red band Load at T+55s, the item removed at T+60s: step resting. */
export async function removedRedBandSet(f: Fixture) {
  const red = await addRedBand(f);
  const { workoutId, blockId, setId } = await repsPendingOn(f);
  await f
    .at(sec(55))
    .saveSet(setId, details({ load: { kg: null, equipmentItemId: red.id, direction: 'harder' } }));
  f.clock.set(sec(60));
  await f.store.equipment.remove(red.id);
  return { workoutId, blockId, setId, redId: red.id };
}

export async function assertClosed(name: string, workoutId: string) {
  const workout = (await rawStore<Workout>(name, 'workouts').get(workoutId))!;
  const blocks = (await rawStore<ExerciseBlock>(name, 'exerciseBlocks').getAll()).filter(
    (b) => b.workoutId === workoutId && b.deletedAt === null,
  );
  const allSets = await rawStore<WorkoutSet>(name, 'sets').getAll();
  expect(workout.endedAt).not.toBeNull();
  for (const block of blocks) {
    expect(block.endedAt).not.toBeNull();
    expect(block.endedAt!).toBeLessThanOrEqual(workout.endedAt!);
    const sets = allSets
      .filter((s) => s.blockId === block.id && s.deletedAt === null)
      .sort((a, b) => a.order - b.order);
    sets.forEach((s, i) => {
      expect(isSetSaved(s)).toBe(true);
      expect(s.endedAt).not.toBeNull();
      expect(s.restEndedAt).not.toBeNull();
      expect(s.endedAt!).toBeLessThanOrEqual(s.restEndedAt!);
      expect(s.restEndedAt!).toBeLessThanOrEqual(block.endedAt!);
      const next = sets[i + 1];
      if (next) expect(s.restEndedAt).toBe(next.startedAt);
    });
  }
}

export async function tick(f: Fixture, ms: number): Promise<void> {
  await settle();
  await act(() => {
    f.clock.set(ms);
    f.clock.tick();
  });
}

export async function rejectsWith(promise: Promise<unknown>, code: WorkoutStateErrorCode) {
  const error: unknown = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(WorkoutStateError);
  expect((error as WorkoutStateError).code).toBe(code);
}
