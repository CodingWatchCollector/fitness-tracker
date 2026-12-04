import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '../strings';
import { deferred, renderApp, withWorkouts } from '../test-utils/render-app';
import { settle } from '../test-utils/settle';
import {
  backLeverReady,
  backLeverResting,
  closeFixtures,
  sec,
  setup,
  tick,
} from '../test-utils/workout-fixtures';

afterEach(closeFixtures);

const W = strings.workout;
const D = strings.details;
const button = (name: string) => screen.getByRole('button', { name });
const queryButton = (name: string) => screen.queryByRole('button', { name });
const output = (name: string) => screen.getByRole('status', { name });
const timer = (name: string) => screen.getByRole('timer', { name });

describe('picker', () => {
  it('opens Back lever when its button is clicked', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await f.at(sec(0)).start();
    const openBlock = vi.fn(f.store.workouts.openBlock);
    renderApp(withWorkouts(f.store, { openBlock }), f.clock, '/workout');
    await user.click(await screen.findByRole('button', { name: 'Back lever' }));
    expect(await screen.findByRole('heading', { name: 'Back lever' })).toBeInTheDocument();
    expect(openBlock).toHaveBeenCalledWith(f.id('Back lever'));
  });
});

describe('time-based Set loop', () => {
  it('counts the Lead-in, offers Stop, then saves the Duration', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await backLeverReady(f);
    f.clock.set(sec(20));
    renderApp(f.store, f.clock, '/workout');
    await user.click(await screen.findByRole('button', { name: W.start }));
    await screen.findByRole('timer', { name: 'Lead-in' });
    await settle();
    expect(timer('Lead-in').textContent).toBe('0:10');
    expect(queryButton(W.stop)).toBeNull();
    expect(queryButton(W.done)).toBeNull();

    const finish = button(W.finish);
    await tick(f, sec(29));
    finish.focus();
    await tick(f, sec(30));
    expect(document.activeElement).toBe(finish);
    expect(timer('Set in progress').textContent).toBe('0:00');
    expect(queryButton(W.stop)).not.toBeNull();
    expect(queryButton(W.done)).toBeNull();
    await tick(f, sec(75));
    expect(timer('Set in progress').textContent).toBe('0:45');

    await user.click(button(W.stop));
    const duration = await screen.findByRole('status', { name: D.duration });
    expect(duration.tagName).toBe('OUTPUT');
    expect(duration.textContent).toBe('0:45');
    expect(screen.queryByRole('status', { name: W.reps })).toBeNull();
    expect(screen.queryByRole('group', { name: 'RIR' })).toBeNull();
    expect(screen.queryByText(D.extras.summary, { selector: 'summary' })).toBeNull();
    for (const name of [D.load.summary, D.tags.summary, D.note]) {
      expect(screen.getByText(name, { selector: 'summary' })).toBeInTheDocument();
    }

    await user.click(button(D.durationLess));
    expect(output(D.duration).textContent).toBe('0:44');
    await user.click(button(W.save));
    const row = await screen.findByRole('button', {
      name: strings.setLog.edit(1, 'Back lever'),
    });
    expect(within(row).getByText('Set 1: 44 s').textContent).toBe('Set 1: 44 s');
    expect(row.textContent).not.toContain('under load');
    const stored = (await f.sets.getAll())[0]!;
    expect(stored.durationSec).toBe(44);
    expect(stored.timeUnderLoadSec).toBe(44);
    expect(screen.getByRole('timer', { name: W.restTimer })).toBeInTheDocument();
  });

  it('makes Stop unavailable while doneSet is pending', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { blockId } = await backLeverReady(f);
    await f.at(sec(20)).startSet(blockId);
    f.clock.set(sec(40));
    const gate = deferred<void>();
    const store = withWorkouts(f.store, {
      doneSet: async (id) => {
        await gate.promise;
        return f.store.workouts.doneSet(id);
      },
    });
    renderApp(store, f.clock, '/workout');

    await user.click(await screen.findByRole('button', { name: W.stop }));
    expect(button(W.stop)).toHaveAttribute('aria-disabled', 'true');
    expect(button(W.stop)).not.toHaveAttribute('disabled');
    await act(async () => gate.resolve());
    expect(await screen.findByRole('status', { name: D.duration })).toBeInTheDocument();
  });

  it('stops the Duration at 0 when Stop is the Lead-in end', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await backLeverReady(f);
    f.clock.set(sec(20));
    renderApp(f.store, f.clock, '/workout');
    await user.click(await screen.findByRole('button', { name: W.start }));
    await screen.findByRole('timer', { name: 'Lead-in' });
    await settle();
    await tick(f, sec(30));
    await user.click(button(W.stop));
    await screen.findByRole('status', { name: D.duration });
    expect(output(D.duration).textContent).toBe('0:00');
    expect(button(D.durationLess)).toHaveAttribute('aria-disabled', 'true');
  });

  it('stops the Duration at 1:00:00 for a one-hour hold', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await backLeverReady(f);
    f.clock.set(sec(20));
    renderApp(f.store, f.clock, '/workout');
    await user.click(await screen.findByRole('button', { name: W.start }));
    await screen.findByRole('timer', { name: 'Lead-in' });
    await settle();
    await tick(f, sec(3630));
    await user.click(button(W.stop));
    await screen.findByRole('status', { name: D.duration });
    expect(output(D.duration).textContent).toBe('1:00:00');
    expect(button(D.durationMore)).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('edit dialog', () => {
  it('edits the Duration only', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await backLeverResting(f);
    f.clock.set(sec(90));
    renderApp(f.store, f.clock, '/workout');
    await user.click(
      await screen.findByRole('button', { name: strings.setLog.edit(1, 'Back lever') }),
    );
    const dialog = screen.getByRole('dialog', { name: strings.editSet.title(1, 'Back lever') });
    expect(within(dialog).getByRole('status', { name: D.duration }).textContent).toBe('0:45');
    expect(within(dialog).queryByRole('status', { name: W.reps })).toBeNull();
    expect(within(dialog).queryByRole('group', { name: 'RIR' })).toBeNull();
    expect(within(dialog).queryByText(D.extras.summary, { selector: 'summary' })).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: D.durationMore }));
    await user.click(within(dialog).getByRole('button', { name: D.durationMore }));
    await user.click(within(dialog).getByRole('button', { name: strings.editSet.save }));
    const row = await screen.findByRole('button', {
      name: strings.setLog.edit(1, 'Back lever'),
    });
    await vi.waitFor(() => expect(dialog).not.toHaveAttribute('open'));
    expect(within(row).getByText('Set 1: 47 s').textContent).toBe('Set 1: 47 s');
    const stored = (await f.sets.get(setId))!;
    expect(stored.durationSec).toBe(47);
    expect(stored.timeUnderLoadSec).toBe(47);
    expect(stored.endedAt).toBe(sec(75));
  });
});
