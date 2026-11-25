import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { strings } from '../strings';
import { deferred, renderApp, withWorkouts } from '../test-utils/render-app';
import {
  baseResting,
  closeFixtures,
  openStoreOn,
  setup,
  T,
  sec,
} from '../test-utils/workout-fixtures';

afterEach(() => {
  cleanup();
  closeFixtures();
});

const N = strings.workoutNote;
const textarea = () => screen.getByRole('textbox', { name: N.label });
const saveButton = () => screen.getByRole('button', { name: N.save });
const disclosure = () => screen.getByText(N.summary).closest('details')!;

describe('Workout Note on the Workout screen', () => {
  it('starts closed, saves the trimmed note, shows the status and clears it on typing', async () => {
    const f = await setup();
    const { workoutId } = await baseResting(f);
    const user = userEvent.setup();
    renderApp(f.store, f.clock, '/workout');

    await screen.findByText(N.summary);
    expect(disclosure()).not.toHaveAttribute('open');
    await user.click(screen.getByText(N.summary));
    expect(disclosure()).toHaveAttribute('open');

    const region = within(disclosure()).getByRole('status');
    expect(region).toHaveTextContent('');

    await user.type(textarea(), 'Low sleep');
    await user.click(saveButton());

    const status = await screen.findByText(N.saved);
    expect(status).toBe(region);
    expect(status.tagName).toBe('P');
    expect(status).toHaveAttribute('role', 'status');
    expect(status.textContent).toBe('Note saved.');
    expect((await f.workouts.get(workoutId))!.note).toBe('Low sleep');

    await user.type(textarea(), '!');
    expect(screen.queryByText(N.saved)).not.toBeInTheDocument();
    expect(within(disclosure()).getByRole('status')).toBe(region);
  });

  it('shows the saved note after the store is reopened', async () => {
    const f = await setup();
    await baseResting(f);
    const user = userEvent.setup();
    const first = renderApp(f.store, f.clock, '/workout');
    await user.click(await screen.findByText(N.summary));
    await user.type(textarea(), 'Low sleep');
    await user.click(saveButton());
    await screen.findByText(N.saved);
    first.unmount();

    renderApp(openStoreOn(f.name, f.clock), f.clock, '/workout');
    await screen.findByText(N.summary);
    expect(textarea()).toHaveValue('Low sleep');
  });

  it('is present and saves in the ready step', async () => {
    const f = await setup();
    const started = await f.at(T).start();
    const opened = await f.at(sec(1)).openBlock(f.id('Push-up'));
    expect(opened.step.kind).toBe('ready');
    const user = userEvent.setup();
    renderApp(f.store, f.clock, '/workout');

    await user.click(await screen.findByText(N.summary));
    await user.type(textarea(), 'Ready note');
    await user.click(saveButton());

    await screen.findByText(N.saved);
    expect((await f.workouts.get(started.workout.id))!.note).toBe('Ready note');
  });

  it('shows the action failure and keeps the text when the save rejects', async () => {
    const f = await setup();
    await baseResting(f);
    const user = userEvent.setup();
    const store = withWorkouts(f.store, { setNote: () => Promise.reject(new Error('boom')) });
    renderApp(store, f.clock, '/workout');

    await user.click(await screen.findByText(N.summary));
    await user.type(textarea(), 'Keep me');
    await user.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(strings.workout.actionFailed);
    expect(textarea()).toHaveValue('Keep me');
    expect(screen.queryByText(N.saved)).not.toBeInTheDocument();
  });

  it('disables Save note while the save is in flight', async () => {
    const f = await setup();
    await baseResting(f);
    const user = userEvent.setup();
    const gate = deferred<void>();
    const store = withWorkouts(f.store, {
      setNote: async (note) => {
        await gate.promise;
        return f.store.workouts.setNote(note);
      },
    });
    renderApp(store, f.clock, '/workout');

    await user.click(await screen.findByText(N.summary));
    await user.type(textarea(), 'Gated');
    await user.click(saveButton());

    await waitFor(() => expect(saveButton()).toHaveAttribute('aria-disabled', 'true'));
    gate.resolve();
    await waitFor(() => expect(saveButton()).not.toHaveAttribute('aria-disabled'));
    expect(await screen.findByText(N.saved)).toBeInTheDocument();
  });
});
