import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { strings } from '../strings';
import { recordingAlerts } from '../test-utils/fake-ports';
import { gatedCalls, renderApp, withWorkouts } from '../test-utils/render-app';
import { settle } from '../test-utils/settle';
import { resetVisibility, setVisibility } from '../test-utils/visibility';
import {
  backLeverPending,
  baseResting,
  backLeverReady,
  backLeverResting,
  backLeverTargetRunning,
  closeFixtures,
  putRawTargetTime,
  sec,
  setup,
  stripTargetTime,
  T,
  tick,
} from '../test-utils/workout-fixtures';

afterEach(() => {
  closeFixtures();
  resetVisibility();
});

const W = strings.workout;
const button = (name: string) => screen.getByRole('button', { name });
const targetOutput = () => screen.getByRole('status', { name: W.targetTime });
const queryTarget = () => screen.queryByRole('status', { name: W.targetTime });

describe('Target time stepper', () => {
  it('shows None with Less disabled and More at once', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Back lever' });
    await settle();
    expect(targetOutput().tagName).toBe('OUTPUT');
    expect(targetOutput().textContent).toBe('None');
    expect(button(W.targetLess)).toHaveAttribute('aria-disabled', 'true');

    await user.click(button(W.targetMore));
    expect(targetOutput().textContent).toBe('0:05');
    await waitFor(async () => expect((await f.blocks.get(blockId))!.targetTimeSec).toBe(5));
  });

  it('shows 10:00 with More disabled at the limit', async () => {
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    await putRawTargetTime(f, blockId, 600);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Back lever' });
    await settle();
    expect(targetOutput().textContent).toBe('10:00');
    expect(button(W.targetMore)).toHaveAttribute('aria-disabled', 'true');
  });

  it('treats a legacy block without a Target as None', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    await stripTargetTime(f, blockId);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Back lever' });
    await settle();
    expect(targetOutput().textContent).toBe('None');
    await user.click(button(W.targetMore));
    expect(targetOutput().textContent).toBe('0:05');
  });

  it('shows in the Rest panel but not in the Reps step', async () => {
    const f = await setup();
    await backLeverResting(f);
    f.clock.set(sec(90));
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('timer', { name: W.restTimer });
    expect(targetOutput().textContent).toBe('None');
  });

  it('is absent in the Reps step of a time-based block', async () => {
    const f = await setup();
    await backLeverPending(f);
    f.clock.set(sec(76));
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('timer', { name: W.restTimer });
    expect(queryTarget()).toBeNull();
  });

  it('is absent in the Ready panel of a rep-based block', async () => {
    const f = await setup();
    await f.at(T).start();
    await f.at(sec(10)).openBlock(f.id('Push-up'));
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Push-up' });
    expect(screen.getByRole('status', { name: W.plannedRest })).toBeInTheDocument();
    expect(queryTarget()).toBeNull();
  });

  it('is absent in the Rest panel of a rep-based block', async () => {
    const f = await setup();
    await baseResting(f);
    f.clock.set(sec(60));
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('timer', { name: W.restTimer });
    expect(screen.getByRole('status', { name: W.plannedRest })).toBeInTheDocument();
    expect(queryTarget()).toBeNull();
  });

  it('saves quick taps in order and starts the Set with the last one', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    f.clock.set(sec(20));
    const g = gatedCalls(f.store.workouts.setTargetTime);
    renderApp(withWorkouts(f.store, { setTargetTime: g.fn }), f.clock, '/workout');
    await screen.findByRole('heading', { name: 'Back lever' });
    await settle();

    await user.click(button(W.targetMore));
    expect(targetOutput().textContent).toBe('0:05');
    await user.click(button(W.targetMore));
    expect(targetOutput().textContent).toBe('0:10');
    await user.click(button(W.targetMore));
    expect(targetOutput().textContent).toBe('0:15');
    for (const b of screen.getAllByRole('button')) expect(b).not.toHaveAttribute('aria-disabled');
    expect(g.calls.length).toBe(1);

    await user.click(button(W.start));
    g.release(0);
    await waitFor(() => expect(g.calls.length).toBe(2));
    g.release(1);
    await waitFor(() => expect(g.calls.length).toBe(3));
    g.release(2);
    await waitFor(async () => expect((await f.sets.getAll())[0]?.targetTimeSec).toBe(15));
    await settle();

    expect(g.calls).toEqual([
      [blockId, 5],
      [blockId, 10],
      [blockId, 15],
    ]);
    expect((await f.blocks.get(blockId))!.targetTimeSec).toBe(15);
  });
});

describe('running Set with a Target', () => {
  const alertCalls = (rec: ReturnType<typeof recordingAlerts>) => rec.alertCalls();
  const targetCalls = (rec: ReturnType<typeof recordingAlerts>) =>
    rec.alertCalls().filter((call) => call === 'targetReached');

  async function renderRunning(target: number, at: number) {
    setVisibility('visible');
    const f = await setup();
    await backLeverTargetRunning(f, target);
    const rec = recordingAlerts();
    f.clock.set(sec(at));
    renderApp(f.store, f.clock, '/workout', { alerts: rec.alerts });
    await screen.findByRole('heading', { name: 'Back lever' });
    await settle();
    return { f, rec };
  }

  const line = () => document.querySelector('p.rest-label');

  it('shows the Target line, beeps once at the Target and counts the overtime until Stop', async () => {
    const user = userEvent.setup();
    const { f, rec } = await renderRunning(40, 20);

    await tick(f, sec(25));
    expect(screen.queryByText(/Target/)).toBeNull();
    for (const at of [27, 28, 29, 30]) await tick(f, sec(at));
    await tick(f, sec(50));
    expect(line()!.textContent).toBe('Target 0:40');

    await tick(f, sec(70));
    expect(alertCalls(rec)).toEqual([
      'leadInTick',
      'leadInTick',
      'leadInTick',
      'leadInEnd',
      'targetReached',
    ]);
    expect(line()!.textContent).toBe('Over target +0:00');
    expect(screen.getByRole('timer', { name: W.overTargetTimer }).textContent).toBe('+0:00');

    await tick(f, sec(75));
    expect(line()!.textContent).toBe('Over target +0:05');
    expect(screen.getByRole('timer', { name: W.setTimer }).textContent).toBe('0:45');

    await tick(f, sec(80));
    await tick(f, sec(90));
    expect(targetCalls(rec)).toEqual(['targetReached']);
    expect(document.querySelector('.rest-flash')).toBeNull();

    await user.click(screen.getByRole('button', { name: W.stop }));
    const duration = await screen.findByRole('status', { name: strings.details.duration });
    expect(duration.textContent).toBe('1:00');
  });

  it('shows no line and no beep without a Target', async () => {
    const { f, rec } = await renderRunning(0, 20);
    for (const at of [30, 50, 75]) await tick(f, sec(at));
    expect(line()).toBeNull();
    expect(targetCalls(rec)).toEqual([]);
  });

  it('stays silent when the screen mounts long after the Target', async () => {
    const { f, rec } = await renderRunning(40, 80);
    await tick(f, sec(80));
    await tick(f, sec(85));
    expect(alertCalls(rec)).toEqual([]);
  });

  it('plays when the page turns visible within 2 s of the Target', async () => {
    const { f, rec } = await renderRunning(40, 20);
    act(() => setVisibility('hidden'));
    await tick(f, sec(70));
    expect(targetCalls(rec)).toEqual([]);
    act(() => setVisibility('visible'));
    await tick(f, sec(72));
    expect(targetCalls(rec)).toEqual(['targetReached']);
  });

  it('stays silent when the page turns visible later than 2 s after the Target', async () => {
    const { f, rec } = await renderRunning(40, 20);
    act(() => setVisibility('hidden'));
    await tick(f, sec(70));
    act(() => setVisibility('visible'));
    await tick(f, sec(72) + 1);
    expect(targetCalls(rec)).toEqual([]);
  });
});
