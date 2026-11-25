import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveWorkout, DataStore } from '../data';
import { useClock } from './clock';
import { useDataStore } from './DataStoreContext';
import type { QueryState } from './useStoreQuery';

export type RunResult = { ok: true } | { ok: false; error: unknown };

type StoreIntent<T> = (store: DataStore) => Promise<T>;
type Patch = (active: ActiveWorkout) => ActiveWorkout;

export function withPlannedRest(
  active: ActiveWorkout,
  blockId: string,
  plannedRestSec: number,
): ActiveWorkout {
  const { step } = active;
  const stepSetId =
    (step.kind === 'reps-pending' || step.kind === 'resting') && step.blockId === blockId
      ? step.setId
      : null;
  return {
    ...active,
    blocks: active.blocks.map((entry) =>
      entry.block.id !== blockId
        ? entry
        : {
            ...entry,
            block: { ...entry.block, plannedRestSec },
            sets: entry.sets.map((set) =>
              set.id === stepSetId ? { ...set, plannedRestSec } : set,
            ),
          },
    ),
    step: stepSetId === null ? step : ({ ...step, plannedRestSec } as typeof step),
  };
}

const TICK_RETRY_AFTER_MS = 5_000;

export function useActiveWorkout() {
  const { store } = useDataStore();
  const clock = useClock();
  const [state, setState] = useState<QueryState<ActiveWorkout | null>>({ kind: 'loading' });
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [overlay, setOverlay] = useState<Record<string, Patch>>({});
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const writes = useRef(0);
  const stepQueued = useRef(false);
  const fieldWrites = useRef(new Map<string, number>());
  const fieldEpoch = useRef(new Map<string, number>());
  const generation = useRef(0);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    generation.current += 1;
    const mine = generation.current;
    store.workouts
      .current()
      .then((value) => {
        if (active && mine === generation.current) setState({ kind: 'ready', value });
      })
      .catch(() => {
        if (active && mine === generation.current) setState({ kind: 'error' });
      });
    return () => {
      active = false;
    };
  }, [store]);

  // A failed re-read keeps the current state: the next trigger tries again.
  const reread = useCallback((): Promise<boolean> => {
    generation.current += 1;
    const mine = generation.current;
    return store.workouts
      .current()
      .then((value) => {
        if (mounted.current && mine === generation.current) setState({ kind: 'ready', value });
        return true;
      })
      .catch(() => false);
  }, [store]);

  const rereadAfterFailure = useCallback(
    async (mine: number) => {
      try {
        const value = await store.workouts.current();
        if (mounted.current && mine === generation.current) setState({ kind: 'ready', value });
      } catch {
        if (mounted.current && mine === generation.current) setState({ kind: 'error' });
      }
    },
    [store],
  );

  const autoCloseAt = state.kind === 'ready' && state.value ? state.value.autoCloseAt : null;

  useEffect(() => {
    if (autoCloseAt === null) return;
    let requested = false;
    let retryAt = autoCloseAt;
    let failedBefore = false;
    return clock.subscribe(() => {
      if (requested || clock.now() < retryAt) return;
      if (document.visibilityState !== 'visible' || writes.current > 0) return;
      requested = true;
      reread().then((ok) => {
        if (ok) return;
        requested = false;
        retryAt = (failedBefore ? clock.now() : autoCloseAt) + TICK_RETRY_AFTER_MS;
        failedBefore = true;
      });
    });
  }, [clock, autoCloseAt, reread]);

  useEffect(() => {
    if (state.kind !== 'ready') return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && writes.current === 0) reread();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [state.kind, reread]);

  const enqueue = useCallback((job: () => Promise<RunResult>): Promise<RunResult> => {
    writes.current += 1;
    const result = chain.current.then(job);
    chain.current = result;
    return result;
  }, []);

  const perform = useCallback(
    async (
      intent: StoreIntent<ActiveWorkout | null>,
      onFailure?: () => void,
    ): Promise<RunResult> => {
      generation.current += 1;
      const mine = generation.current;
      try {
        const value = await intent(store);
        if (mounted.current && mine === generation.current) setState({ kind: 'ready', value });
        if (mounted.current) setFailed(false);
        return { ok: true };
      } catch (error) {
        onFailure?.();
        if (mounted.current) setFailed(true);
        await rereadAfterFailure(mine);
        return { ok: false, error };
      }
    },
    [store, rereadAfterFailure],
  );

  const run = useCallback(
    (intent: StoreIntent<ActiveWorkout | null>): Promise<RunResult> => {
      if (stepQueued.current) return Promise.resolve({ ok: false, error: 'busy' });
      stepQueued.current = true;
      setPending(true);
      return enqueue(async () => {
        try {
          return await perform(intent);
        } finally {
          writes.current -= 1;
          stepQueued.current = false;
          if (mounted.current) setPending(false);
        }
      });
    },
    [enqueue, perform],
  );

  const edit = useCallback(
    (field: string, intent: StoreIntent<ActiveWorkout>, patch?: Patch): Promise<RunResult> => {
      fieldWrites.current.set(field, (fieldWrites.current.get(field) ?? 0) + 1);
      const epoch = fieldEpoch.current.get(field) ?? 0;
      if (patch) setOverlay((prev) => ({ ...prev, [field]: patch }));
      const dropOverlay = () =>
        setOverlay((prev) => {
          if (!(field in prev)) return prev;
          const rest = { ...prev };
          delete rest[field];
          return rest;
        });
      return enqueue(async () => {
        let failedWrite = false;
        try {
          if ((fieldEpoch.current.get(field) ?? 0) !== epoch) {
            return { ok: false, error: 'dropped' };
          }
          return await perform(intent, () => {
            failedWrite = true;
            fieldEpoch.current.set(field, epoch + 1);
            if (mounted.current) dropOverlay();
          });
        } finally {
          writes.current -= 1;
          const left = (fieldWrites.current.get(field) ?? 1) - 1;
          if (left === 0) fieldWrites.current.delete(field);
          else fieldWrites.current.set(field, left);
          if (left === 0 && !failedWrite && mounted.current) dropOverlay();
        }
      });
    },
    [enqueue, perform],
  );

  const merged = useMemo<QueryState<ActiveWorkout | null>>(() => {
    if (state.kind !== 'ready' || state.value === null) return state;
    const value = Object.values(overlay).reduce<ActiveWorkout>(
      (current, patch) => patch(current),
      state.value,
    );
    return { kind: 'ready', value };
  }, [state, overlay]);

  return { state: merged, pending, failed, run, edit };
}
