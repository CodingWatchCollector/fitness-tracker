import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { strings } from '../strings';
import { recordingAlerts } from '../test-utils/fake-ports';
import { rawExercises } from '../test-utils/raw-idb';
import { renderApp } from '../test-utils/render-app';
import { settle } from '../test-utils/settle';
import { resetVisibility, setVisibility } from '../test-utils/visibility';
import {
  T,
  assertClosed,
  baseResting,
  closeFixtures,
  openStoreOn,
  pendingAfter,
  pushUpRunning,
  secondSet,
  sec,
  setup,
  tick,
} from '../test-utils/workout-fixtures';

const W = strings.workout;
const leadInTimer = () => screen.queryByRole('timer', { name: 'Lead-in' });
const setTimer = () => screen.queryByRole('timer', { name: 'Set in progress' });
const doneButton = () => screen.queryByRole('button', { name: 'Done' });

afterEach(() => {
  closeFixtures();
  resetVisibility();
});

async function renderRunning(at = 20) {
  setVisibility('visible');
  const f = await setup();
  const ids = await pushUpRunning(f);
  f.clock.set(sec(at));
  const rec = recordingAlerts();
  renderApp(f.store, f.clock, '/workout', { alerts: rec.alerts });
  await screen.findByRole('heading', { name: 'Push-up' });
  await settle();
  return { f, rec, ...ids };
}

describe('Lead-in panel', () => {
  it('shows only the countdown at the start of the Set', async () => {
    await renderRunning(20);
    expect(leadInTimer()!.textContent).toBe('0:03');
    expect(setTimer()).toBeNull();
    expect(doneButton()).toBeNull();
    expect(screen.getByRole('heading', { name: 'Push-up' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Set 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finish Workout' })).toBeInTheDocument();
  });

  it('counts down, then runs the Set timer and offers Done', async () => {
    const { f } = await renderRunning(20);
    await tick(f, sec(21));
    expect(leadInTimer()!.textContent).toBe('0:02');
    await tick(f, sec(22) + 500);
    expect(leadInTimer()!.textContent).toBe('0:01');
    await tick(f, sec(23));
    expect(leadInTimer()).toBeNull();
    expect(setTimer()!.textContent).toBe('0:00');
    expect(doneButton()).not.toBeNull();
    await tick(f, sec(68));
    expect(setTimer()!.textContent).toBe('0:45');
  });

  it('does not move focus when the Lead-in ends', async () => {
    const { f } = await renderRunning(20);
    const finish = screen.getByRole('button', { name: 'Finish Workout' });
    finish.focus();
    await tick(f, sec(22) + 500);
    expect(document.activeElement).toBe(finish);
    await tick(f, sec(23));
    expect(document.activeElement).toBe(finish);
  });

  it('shows the running Set at once after a reload past the Lead-in', async () => {
    await renderRunning(80);
    expect(setTimer()!.textContent).toBe('0:57');
    expect(doneButton()).not.toBeNull();
  });

  it('stores Time under load when Done is clicked', async () => {
    const user = userEvent.setup();
    const { f, setId } = await renderRunning(30);
    await tick(f, sec(50));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await screen.findByRole('button', { name: W.save });
    expect((await f.sets.get(setId))!.timeUnderLoadSec).toBe(27);
  });

  it('discards the Set when the Workout is finished during the Lead-in', async () => {
    const user = userEvent.setup();
    const { f, setId, workoutId } = await renderRunning(21);
    await user.click(screen.getByRole('button', { name: W.finish }));
    const dialog = screen.getByRole('dialog', { name: W.finishDialog.title });
    expect(
      within(dialog).getByText('The current Set is not saved and will be discarded.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: W.finishDialog.confirm }));
    await screen.findByRole('link', { name: /.+/ });
    expect((await f.sets.get(setId))!.deletedAt).not.toBeNull();
    await assertClosed(f.name, workoutId);
  });
});

describe('Lead-in alerts', () => {
  async function renderReady(options: { leadInSec?: number } = {}) {
    setVisibility('visible');
    const f = await setup();
    if (options.leadInSec !== undefined) {
      await rawExercises.put(f.name, { ...f.exercise('Push-up'), leadInSec: options.leadInSec });
    }
    await f.at(T).start();
    await f.at(sec(10)).openBlock(f.id('Push-up'));
    const rec = recordingAlerts();
    renderApp(f.store, f.clock, '/workout', { alerts: rec.alerts });
    await screen.findByRole('button', { name: W.start });
    await settle();
    f.clock.set(sec(20));
    return { f, rec };
  }

  async function startSet() {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: W.start }));
    await screen.findByRole('heading', { level: 3, name: 'Set 1' });
    await settle();
  }

  it('beeps 3-2-1 and a long beep at the end of the Lead-in, without a flash', async () => {
    const { f, rec } = await renderReady();
    await startSet();
    for (const at of [20, 21, 22, 23, 24]) await tick(f, sec(at));
    expect(rec.alertCalls()).toEqual(['leadInTick', 'leadInTick', 'leadInTick', 'leadInEnd']);
    expect(document.querySelector('.rest-flash')).toBeNull();
  });

  it('stays silent on a hidden page', async () => {
    const { f, rec } = await renderReady();
    await startSet();
    act(() => setVisibility('hidden'));
    for (const at of [20, 21, 22, 23, 24]) await tick(f, sec(at));
    expect(rec.alertCalls()).toEqual([]);
  });

  it('plays the end beep if the page is visible again within 2 s of it', async () => {
    const { f, rec } = await renderReady();
    await startSet();
    for (const at of [20, 21, 22]) await tick(f, sec(at));
    act(() => setVisibility('hidden'));
    await tick(f, sec(23));
    act(() => setVisibility('visible'));
    await tick(f, sec(25));
    expect(rec.alertCalls()).toEqual(['leadInTick', 'leadInTick', 'leadInTick', 'leadInEnd']);
  });

  it('drops the end beep when the page is visible again later than 2 s', async () => {
    const { f, rec } = await renderReady();
    await startSet();
    for (const at of [20, 21, 22]) await tick(f, sec(at));
    act(() => setVisibility('hidden'));
    await tick(f, sec(23));
    act(() => setVisibility('visible'));
    await tick(f, sec(25) + 1);
    expect(rec.alertCalls()).toEqual(['leadInTick', 'leadInTick', 'leadInTick']);
  });

  it('plays a mark reached 0.5 s before mount and the end beep, not older marks', async () => {
    const { f, rec } = await renderRunning(22);
    await tick(f, sec(22) + 500);
    await tick(f, sec(23));
    expect(rec.alertCalls()).toEqual(['leadInTick', 'leadInEnd']);
  });

  it('plays the end beep once when mounted exactly 2000 ms after it', async () => {
    const { f, rec } = await renderRunning(25);
    await tick(f, sec(25));
    expect(rec.alertCalls()).toEqual(['leadInEnd']);
  });

  it('stays silent when mounted later than 2 s after the end', async () => {
    const { f, rec } = await renderRunning(26);
    await tick(f, sec(26));
    await tick(f, sec(30));
    expect(rec.alertCalls()).toEqual([]);
  });

  it('shows the Set timer and Done at once with a Lead-in of 0, without beeps', async () => {
    const { f, rec } = await renderReady({ leadInSec: 0 });
    await startSet();
    expect(setTimer()!.textContent).toBe('0:00');
    expect(doneButton()).not.toBeNull();
    await tick(f, sec(20));
    await tick(f, sec(21));
    expect(rec.alertCalls()).toEqual([]);
  });

  it('keeps the rest alerts working after the Set', async () => {
    const user = userEvent.setup();
    const { f, rec } = await renderReady();
    await startSet();
    for (const at of [20, 21, 22, 23]) await tick(f, sec(at));
    await tick(f, sec(50));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await user.click(await screen.findByRole('button', { name: W.save }));
    await screen.findByRole('button', { name: W.endBlock.resting });
    await settle();
    await tick(f, sec(130));
    await tick(f, sec(140));
    expect(rec.alertCalls()).toEqual([
      'leadInTick',
      'leadInTick',
      'leadInTick',
      'leadInEnd',
      'restWarning',
      'restEnd',
    ]);
  });
});

describe('Sets log Time under load', () => {
  async function restingAt(at = 60) {
    const f = await setup();
    const base = await baseResting(f);
    f.clock.set(sec(at));
    return { f, base };
  }

  it('shows the stored Time under load in its own span', async () => {
    const { f } = await restingAt();
    renderApp(f.store, f.clock, '/workout');
    const row = await screen.findByRole('button', { name: 'Edit Set 1 of Push-up' });
    await settle();
    const spans = row.querySelectorAll('span');
    expect(spans).toHaveLength(2);
    expect(spans[0]!.textContent).toBe('Set 1: 12 reps');
    expect(spans[1]!.textContent).toBe('27 s under load');
    expect(spans[1]!.className).toBe('set-detail');
    expect(screen.getByText('Set 1: 12 reps')).toBe(spans[0]);
  });

  it('computes it on read for a Set saved before the Lead-in existed, without writing it back', async () => {
    const { f, base } = await restingAt();
    const set = (await f.sets.get(base.setId))!;
    await f.sets.put({ ...set, leadInSec: 0, timeUnderLoadSec: null });
    renderApp(f.store, f.clock, '/workout');
    const row = await screen.findByRole('button', { name: 'Edit Set 1 of Push-up' });
    await settle();
    const detail = row.querySelectorAll('span')[1]!;
    expect(detail.textContent).toBe('30 s under load');
    expect(detail.className).toBe('set-detail');
    expect((await f.sets.get(base.setId))!.timeUnderLoadSec).toBeNull();
  });

  it('shows it on a second Set too', async () => {
    const { f, base } = await restingAt();
    await secondSet(f, base.blockId, 'saved');
    f.clock.set(sec(170));
    renderApp(f.store, f.clock, '/workout');
    const row = await screen.findByRole('button', { name: 'Edit Set 2 of Push-up' });
    expect(row.querySelectorAll('span')[1]!.textContent).toBe('27 s under load');
  });

  it('leaves it out of the row of a time-based Exercise', async () => {
    const { f } = await restingAt();
    await rawExercises.put(f.name, { ...f.exercise('Push-up'), type: 'time' });
    renderApp(f.store, f.clock, '/workout');
    const row = await screen.findByRole('button', { name: 'Edit Set 1 of Push-up' });
    expect(row.textContent).not.toContain('under load');
  });

  it('puts it between the main line and the details', async () => {
    const f = await setup();
    await pendingAfter(f, { rir: 1 });
    f.clock.set(sec(165));
    renderApp(openStoreOn(f.name, f.clock), f.clock, '/workout');
    const row = await screen.findByRole('button', { name: 'Edit Set 1 of Push-up' });
    const spans = [...row.querySelectorAll('span')];
    expect(spans.map((span) => span.textContent)).toEqual([
      'Set 1: 10 reps',
      '27 s under load',
      'RIR 1',
    ]);
    expect(spans[1]!.className).toBe('set-detail');
    expect(spans[2]!.className).toBe('set-detail');
  });
});
