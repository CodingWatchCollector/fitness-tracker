import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '../strings';
import { recordingAlerts } from '../test-utils/fake-ports';
import {
  countingWorkouts,
  deferred,
  gatedCalls,
  renderApp,
  withWorkouts,
} from '../test-utils/render-app';
import { settle } from '../test-utils/settle';
import { resetVisibility, setVisibility } from '../test-utils/visibility';
import {
  H3,
  baseResting,
  closeFixtures,
  sec,
  setup,
  tick,
  type Fixture,
} from '../test-utils/workout-fixtures';

afterEach(() => {
  closeFixtures();
  resetVisibility();
});

const W = strings.workout;
const N = strings.workoutNote;
const button = (name: string) => screen.getByRole('button', { name });
const output = () => screen.getByRole('status', { name: W.plannedRest });
const restTimer = () => screen.getByRole('timer', { name: W.restTimer });

async function restingAt(seconds: number) {
  const f = await setup();
  const ids = await baseResting(f);
  f.clock.set(sec(seconds));
  return { f, ...ids };
}

async function storedRest(f: Fixture) {
  return (await f.dump()).blocks[0]!.plannedRestSec;
}

async function untilStored(f: Fixture, value: number) {
  await waitFor(async () => expect(await storedRest(f)).toBe(value));
  await settle();
}

describe('planned rest field edit', () => {
  it('locks no button while the write is held and after it lands', async () => {
    const user = userEvent.setup();
    const { f } = await restingAt(60);
    const g = gatedCalls(f.store.workouts.setPlannedRest);
    renderApp(withWorkouts(f.store, { setPlannedRest: g.fn }), f.clock, '/workout');
    await user.click(await screen.findByText(N.summary));

    await user.click(button(W.restMore));

    const names = [W.start, W.endBlock.resting, W.finish, W.restLess, W.restMore, N.save];
    for (const name of names) expect(button(name)).not.toHaveAttribute('aria-disabled');
    for (const b of screen.getAllByRole('button')) expect(b).not.toHaveAttribute('aria-disabled');

    g.release(0);
    await untilStored(f, 105);
    expect(output()).toHaveTextContent('1:45');
    for (const b of screen.getAllByRole('button')) expect(b).not.toHaveAttribute('aria-disabled');
  });

  it('shows every quick tap at once and saves them in order', async () => {
    const user = userEvent.setup();
    const { f, blockId } = await restingAt(60);
    const g = gatedCalls(f.store.workouts.setPlannedRest);
    renderApp(withWorkouts(f.store, { setPlannedRest: g.fn }), f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Push-up' });

    await user.click(button(W.restMore));
    expect(output()).toHaveTextContent('1:45');
    await user.click(button(W.restMore));
    expect(output()).toHaveTextContent('2:00');
    await user.click(button(W.restMore));
    expect(output()).toHaveTextContent('2:15');
    expect(g.calls.length).toBe(1);

    g.release(0);
    await waitFor(() => expect(g.calls.length).toBe(2));
    expect(output()).toHaveTextContent('2:15');
    g.release(1);
    await waitFor(() => expect(g.calls.length).toBe(3));
    expect(output()).toHaveTextContent('2:15');
    g.release(2);
    await untilStored(f, 135);

    expect(g.calls).toEqual([
      [blockId, 105],
      [blockId, 120],
      [blockId, 135],
    ]);
    expect(output()).toHaveTextContent('2:15');
    const stored = await f.dump();
    expect(stored.blocks[0]!.plannedRestSec).toBe(135);
    expect(stored.sets[0]!.plannedRestSec).toBe(135);
  });

  it('moves the countdown and the rest alerts on the tap', async () => {
    const user = userEvent.setup();
    setVisibility('visible');
    const { f } = await restingAt(60);
    const rec = recordingAlerts();
    const g = gatedCalls(f.store.workouts.setPlannedRest);
    renderApp(withWorkouts(f.store, { setPlannedRest: g.fn }), f.clock, '/workout', {
      alerts: rec.alerts,
    });
    await screen.findByRole('heading', { name: 'Push-up' });
    expect(restTimer()).toHaveTextContent('1:20');

    await user.click(button(W.restMore));
    expect(restTimer()).toHaveTextContent('1:35');

    await settle();
    await tick(f, sec(130));
    expect(rec.alertCalls()).toEqual([]);
    await tick(f, sec(145));
    expect(rec.alertCalls()).toEqual(['restWarning']);
    await tick(f, sec(155));
    expect(rec.alertCalls()).toEqual(['restWarning', 'restEnd']);
    expect(document.querySelector('.rest-flash')).not.toBeNull();
  });

  it('waits behind a held field write for a step intent and saves one Set on a double tap', async () => {
    const user = userEvent.setup();
    const { f, blockId } = await restingAt(60);
    const log: string[] = [];
    const g = gatedCalls(f.store.workouts.setPlannedRest);
    const startSet = vi.fn((id: string) => {
      log.push('startSet');
      return f.store.workouts.startSet(id);
    });
    const store = withWorkouts(f.store, {
      setPlannedRest: (...args) => {
        log.push('setPlannedRest');
        return g.fn(...args);
      },
      startSet,
    });
    renderApp(store, f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Push-up' });

    await user.click(button(W.restMore));
    expect(button(W.start)).not.toHaveAttribute('aria-disabled');
    await user.click(button(W.start));
    expect(button(W.start)).toHaveAttribute('aria-disabled', 'true');
    await user.click(button(W.start));
    expect(startSet).not.toHaveBeenCalled();

    g.release(0);
    expect(await screen.findByRole('timer', { name: W.setTimer })).toBeInTheDocument();
    expect(log).toEqual(['setPlannedRest', 'startSet']);
    expect(startSet).toHaveBeenCalledTimes(1);
    const live = (await f.dump()).sets.filter((s) => s.blockId === blockId && s.deletedAt === null);
    expect(live).toHaveLength(2);
  });

  it('blocks visibility and tick re-reads while a field write is queued', async () => {
    const user = userEvent.setup();
    setVisibility('visible');
    const { f } = await restingAt(60);
    const never = new Promise<never>(() => {});
    const c = countingWorkouts(f.store, undefined, { setPlannedRest: () => never });
    renderApp(c.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Push-up' });
    await settle();

    await user.click(button(W.restMore));
    act(() => setVisibility('hidden'));
    act(() => setVisibility('visible'));
    await settle();
    expect(c.calls()).toBe(1);

    await tick(f, sec(55) + H3);
    await settle();
    expect(c.calls()).toBe(1);
    expect(output()).toHaveTextContent('1:45');
  });
});

describe('failed planned rest write', () => {
  it('reverts to the last saved value, drops the rest of its taps and recovers on the next tap', async () => {
    const user = userEvent.setup();
    const { f } = await restingAt(60);
    const g = gatedCalls(f.store.workouts.setPlannedRest);
    renderApp(withWorkouts(f.store, { setPlannedRest: g.fn }), f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Push-up' });

    await user.click(button(W.restMore));
    await user.click(button(W.restMore));
    await user.click(button(W.restMore));
    expect(output()).toHaveTextContent('2:15');
    g.release(0);
    await waitFor(() => expect(g.calls.length).toBe(2));
    g.fail(1);

    expect((await screen.findByRole('alert')).textContent).toBe(W.actionFailed);
    await waitFor(() => expect(output()).toHaveTextContent('1:45'));
    expect(await storedRest(f)).toBe(105);
    await settle();
    expect(g.calls.length).toBe(2);

    await user.click(button(W.restMore));
    expect(output()).toHaveTextContent('2:00');
    await waitFor(() => expect(g.calls.length).toBe(3));
    g.release(2);
    await untilStored(f, 120);
    expect(output()).toHaveTextContent('2:00');
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
  });

  it('still runs a queued step intent and keeps the alert until the next success', async () => {
    const user = userEvent.setup();
    const { f } = await restingAt(60);
    const g = gatedCalls(f.store.workouts.setPlannedRest);
    const gate = deferred<void>();
    const startSet = vi.fn(async (id: string) => {
      await gate.promise;
      return f.store.workouts.startSet(id);
    });
    renderApp(withWorkouts(f.store, { setPlannedRest: g.fn, startSet }), f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Push-up' });

    await user.click(button(W.restMore));
    await user.click(button(W.restMore));
    await user.click(button(W.restMore));
    await user.click(button(W.start));
    g.release(0);
    await waitFor(() => expect(g.calls.length).toBe(2));
    expect(startSet).not.toHaveBeenCalled();
    g.fail(1);

    expect((await screen.findByRole('alert')).textContent).toBe(W.actionFailed);
    await waitFor(() => expect(startSet).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('alert').textContent).toBe(W.actionFailed);

    await act(async () => gate.resolve());
    expect(await screen.findByRole('timer', { name: W.setTimer })).toBeInTheDocument();
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
  });
});

describe('Workout Note save', () => {
  it('disables only Save note while its own write is in flight', async () => {
    const user = userEvent.setup();
    const { f } = await restingAt(60);
    const gate = deferred<void>();
    const setNote = vi.fn(async (text: string) => {
      await gate.promise;
      return f.store.workouts.setNote(text);
    });
    renderApp(withWorkouts(f.store, { setNote }), f.clock, '/workout');
    await user.click(await screen.findByText(N.summary));
    await user.type(screen.getByRole('textbox', { name: N.label }), 'Low sleep');

    await user.click(button(N.save));

    expect(button(N.save)).toHaveAttribute('aria-disabled', 'true');
    for (const name of [W.start, W.endBlock.resting, W.finish, W.restLess, W.restMore]) {
      expect(button(name)).not.toHaveAttribute('aria-disabled');
    }
    await act(async () => gate.resolve());
    expect(await screen.findByText(N.saved)).toBeInTheDocument();
    expect(button(N.save)).not.toHaveAttribute('aria-disabled');
  });

  it('queues behind a step intent without being locked by it', async () => {
    const user = userEvent.setup();
    const { f, workoutId } = await restingAt(60);
    const log: string[] = [];
    const gate = deferred<void>();
    const setNote = vi.fn((text: string) => {
      log.push('setNote');
      return f.store.workouts.setNote(text);
    });
    const startSet = vi.fn(async (id: string) => {
      log.push('startSet');
      await gate.promise;
      return f.store.workouts.startSet(id);
    });
    renderApp(withWorkouts(f.store, { setNote, startSet }), f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Push-up' });

    await user.click(button(W.start));
    await user.click(screen.getByText(N.summary));
    await user.type(screen.getByRole('textbox', { name: N.label }), 'Gym busy');
    expect(button(N.save)).not.toHaveAttribute('aria-disabled');

    await user.click(button(N.save));
    expect(setNote).not.toHaveBeenCalled();
    expect(button(N.save)).toHaveAttribute('aria-disabled', 'true');

    await act(async () => gate.resolve());
    expect(await screen.findByRole('timer', { name: W.setTimer })).toBeInTheDocument();
    const status = await screen.findByText(N.saved);
    expect(status.tagName).toBe('P');
    expect(status).toHaveAttribute('role', 'status');
    expect(log).toEqual(['startSet', 'setNote']);
    expect((await f.workouts.get(workoutId))!.note).toBe('Gym busy');
    expect(button(N.save)).not.toHaveAttribute('aria-disabled');
  });
});
