import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { strings } from '../strings';
import { recordingAlerts } from '../test-utils/fake-ports';
import { countingWorkouts, deferred, renderApp, withWorkouts } from '../test-utils/render-app';
import { settle } from '../test-utils/settle';
import {
  H3,
  baseResting,
  closeFixtures,
  details,
  endedPushUp,
  pistolResting,
  removedRedBandSet,
  repsPendingOn,
  sec,
  secondSet,
  setup,
  tick,
} from '../test-utils/workout-fixtures';

afterEach(closeFixtures);

const E = strings.editSet;
const rowButton = (n: number, exercise = 'Push-up') =>
  screen.getByRole('button', { name: strings.setLog.edit(n, exercise) });
const dialogOf = (n: number, exercise = 'Push-up') =>
  screen.getByRole('dialog', { name: E.title(n, exercise) });
const inDialog = (name: string, n = 1, exercise = 'Push-up') =>
  within(dialogOf(n, exercise)).getByRole('button', { name });
const rir = (value: string) =>
  within(within(screen.getByRole('dialog')).getByRole('group', { name: 'RIR' })).getByRole(
    'button',
    { name: value },
  );
const setsHeading = () => screen.getByRole('heading', { name: strings.setLog.title });

async function openEdit(user: ReturnType<typeof userEvent.setup>, n = 1, exercise = 'Push-up') {
  await user.click(rowButton(n, exercise));
  return dialogOf(n, exercise);
}

describe('edit dialog', () => {
  it('opens on Cancel, prefilled, saves RIR, returns focus and shows the new detail line', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await baseResting(f);
    f.clock.set(sec(70));
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const dialog = await openEdit(user);
    expect(dialog).toHaveAttribute('open');
    expect(inDialog(E.cancel)).toHaveFocus();
    expect(within(dialog).getByRole('status', { name: strings.workout.reps }).textContent).toBe(
      '12',
    );

    await user.click(rir('2'));
    await user.click(inDialog(E.save));
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
    expect(rowButton(1)).toHaveFocus();
    expect(rowButton(1)).toHaveTextContent('RIR 2');
    expect((await f.sets.get(setId))!.rir).toBe(2);

    await openEdit(user);
    expect(rir('2')).toHaveAttribute('aria-pressed', 'true');
  });

  it('closing the dialog writes nothing and returns focus to the row button', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await baseResting(f);
    const before = await f.sets.get(setId);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const dialog = await openEdit(user);
    act(() => {
      (dialog as HTMLDialogElement).close();
    });
    expect(dialog).not.toHaveAttribute('open');
    expect(rowButton(1)).toHaveFocus();
    expect(await f.sets.get(setId)).toEqual(before);
  });

  it('keeps the picker while editing in the picking step', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await endedPushUp(f);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user);
    await user.click(rir('2'));
    await user.click(inDialog(E.save));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(rowButton(1)).toHaveFocus();
    expect((await f.sets.get(setId))!.rir).toBe(2);
    expect(screen.getByRole('searchbox', { name: 'Search exercises' })).toBeInTheDocument();
  });

  it('keeps the running Set timer when an earlier Set is edited', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { blockId } = await baseResting(f);
    await secondSet(f, blockId, 'running');
    f.clock.set(sec(140));
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user);
    await user.click(rir('1'));
    await user.click(inDialog(E.save));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('timer', { name: strings.workout.setTimer })).toBeInTheDocument();
  });

  it('shows a removed Equipment item as deleted and keeps it on save', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId, redId } = await removedRedBandSet(f);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const dialog = await openEdit(user);
    await user.click(within(dialog).getByText(strings.details.load.summary));
    const select = await within(dialog).findByRole('combobox', {
      name: strings.details.load.itemSelect,
    });
    expect(within(select).getByRole('option', { selected: true }).textContent).toBe(
      'Red band (deleted)',
    );
    const summary = dialog.querySelector('summary .summary-value')!;
    expect(summary.textContent).toBe('Red band (deleted) added');

    await user.click(rir('1'));
    await user.click(inDialog(E.save));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await f.sets.get(setId))!.load).toEqual({
      kg: null,
      equipmentItemId: redId,
      direction: 'harder',
    });
  });

  it('marks the stored RIR as the only pressed button', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    await f.at(sec(55)).saveSet(setId, details({ rir: 1 }));
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user);
    for (const value of ['0', '1', '2', '3+']) {
      expect(rir(value)).toHaveAttribute('aria-pressed', value === '1' ? 'true' : 'false');
    }
  });

  it('drops a missing Tag and Equipment item from the form and the saved Set', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await baseResting(f);
    const tag = await f.at(sec(56)).editSet(setId, details({ tagLabels: ['not clean'] }));
    const notCleanId = tag.blocks[0]!.sets[0]!.tagIds[0]!;
    await f.sets.put({
      ...(await f.sets.get(setId))!,
      tagIds: ['missing-tag', notCleanId],
      load: { kg: null, equipmentItemId: 'missing-item', direction: 'harder' },
    });
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const dialog = await openEdit(user);
    await user.click(within(dialog).getByText(strings.details.tags.summary));
    await user.click(within(dialog).getByText(strings.details.load.summary));
    const chips = within(dialog).getAllByRole('button', { name: /^Remove tag / });
    expect(chips.map((c) => c.textContent)).toEqual([strings.details.tags.remove('not clean')]);
    expect(within(dialog).getByRole('radio', { name: strings.details.load.none })).toBeChecked();

    await user.click(rir('2'));
    await user.click(inDialog(E.save));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const raw = (await f.sets.get(setId))!;
    expect(raw.tagIds).toEqual([notCleanId]);
    expect(raw.load).toBeNull();
    expect(raw.rir).toBe(2);
  });

  it('keeps the note out of the row button', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    await f.at(sec(55)).saveSet(setId, details({ rir: 1, note: 'felt strong' }));
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const button = rowButton(1);
    expect(within(button).getByText('Set 1: 10 reps')).toBeInTheDocument();
    expect(within(button).getByText('RIR 1')).toBeInTheDocument();
    const note = screen.getByText('felt strong');
    expect(note.tagName).toBe('P');
    expect(button.closest('li')).toBe(note.closest('li'));
    expect(button.contains(note)).toBe(false);
  });

  it('round-trips every stored detail of a Pistol squat Set untouched', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await repsPendingOn(f, 'Pistol squat');
    await f.at(sec(55)).saveSet(
      setId,
      details({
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
      }),
    );
    const before = (await f.sets.get(setId))!;
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const dialog = await openEdit(user, 1, 'Pistol squat');
    for (const summary of ['Extras', 'Load', 'Tags', 'Note']) {
      await user.click(within(dialog).getByText(summary, { selector: 'summary' }));
    }
    const value = (name: string) => within(dialog).getByRole('status', { name }).textContent;
    expect(value('Left reps')).toBe('5');
    expect(value('Right reps')).toBe('6');
    for (const v of ['0', '1', '2', '3+']) expect(rir(v)).toHaveAttribute('aria-pressed', 'false');
    expect(value('Negatives')).toBe('2');
    expect(value('Hold')).toBe('10');
    expect(within(dialog).getByRole('radio', { name: 'Kilograms' })).toBeChecked();
    expect(within(dialog).getByLabelText('Load (kg)')).toHaveValue(7.5);
    expect(within(dialog).getByRole('radio', { name: 'Easier (assistance)' })).toBeChecked();
    expect(
      within(dialog).getByRole('button', { name: strings.details.tags.remove('not clean') }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: 'Note' })).toHaveValue('left knee');

    await user.click(rir('2'));
    await user.click(inDialog(E.save, 1, 'Pistol squat'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await f.sets.get(setId)).toEqual({
      ...before,
      rir: 2,
      updatedAt: expect.any(Number) as number,
    });
  });

  it('edits a legacy unilateral Set as Left and Right of its Reps', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await pistolResting(f);
    await f.sets.put({ ...(await f.sets.get(setId))!, reps: 8, repsLeft: null, repsRight: null });
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const dialog = await openEdit(user, 1, 'Pistol squat');
    expect(within(dialog).getByRole('status', { name: 'Left reps' }).textContent).toBe('8');
    expect(within(dialog).getByRole('status', { name: 'Right reps' }).textContent).toBe('8');
  });

  it('disables Save and Delete Set while the edit is in flight and takes no shared lock', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await baseResting(f);
    const gate = deferred<void>();
    const store = withWorkouts(f.store, {
      editSet: async (id, input) => {
        await gate.promise;
        return f.store.workouts.editSet(id, input);
      },
    });
    renderApp(store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user);
    await user.click(inDialog(E.save));
    expect(inDialog(E.save)).toHaveAttribute('aria-disabled', 'true');
    expect(inDialog(E.delete)).toHaveAttribute('aria-disabled', 'true');
    for (const name of [
      strings.workout.start,
      strings.workout.endBlock.resting,
      strings.workout.finish,
    ]) {
      expect(screen.getByRole('button', { name })).not.toHaveAttribute('aria-disabled');
    }
    gate.resolve();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('stays open and alerts when the edit rejects', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await baseResting(f);
    const store = withWorkouts(f.store, { editSet: () => Promise.reject(new Error('boom')) });
    renderApp(store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole('button', { name: E.save }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toBe(strings.workout.actionFailed);
    expect(dialog).toHaveAttribute('open');
  });

  it('lets Cancel close during a write and moves no focus when the write lands', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await baseResting(f);
    const gate = deferred<void>();
    const store = withWorkouts(f.store, {
      editSet: async (id, input) => {
        await gate.promise;
        return f.store.workouts.editSet(id, input);
      },
    });
    renderApp(store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const dialog = await openEdit(user);
    await user.click(rir('2'));
    await user.click(inDialog(E.save));
    await user.click(inDialog(E.cancel));
    expect(dialog).not.toHaveAttribute('open');
    expect(rowButton(1)).toHaveFocus();

    gate.resolve();
    await waitFor(async () => expect((await f.sets.get(setId))!.rir).toBe(2));
    await settle();
    expect(rowButton(1)).toHaveFocus();
  });

  it('shows only the screen alert when a write fails after Cancel', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await baseResting(f);
    const gate = deferred<void>();
    const store = withWorkouts(f.store, {
      editSet: async () => {
        await gate.promise;
        throw new Error('boom');
      },
    });
    renderApp(store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user);
    await user.click(rir('2'));
    await user.click(inDialog(E.save));
    await user.click(inDialog(E.cancel));
    gate.resolve();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(strings.workout.actionFailed);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });
});

describe('delete in the edit dialog', () => {
  it('confirms with focus on Keep Set and returns to the form on Keep', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { blockId } = await baseResting(f);
    await secondSet(f, blockId, 'saved');
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user, 2);
    await user.click(inDialog(E.delete, 2));
    const dialog = screen.getByRole('dialog', { name: E.confirmTitle(2, 'Push-up') });
    expect(within(dialog).getByRole('heading').textContent).toBe('Delete Set 2 of Push-up?');
    expect(within(dialog).getByRole('button', { name: E.keep })).toHaveFocus();

    await user.click(within(dialog).getByRole('button', { name: E.keep }));
    expect(inDialog(E.delete, 2)).toHaveFocus();
  });

  it('deletes, reopens the rest as overtime without an alert and focuses the Sets heading', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { blockId } = await baseResting(f);
    await secondSet(f, blockId, 'saved');
    f.clock.set(sec(200));
    const recorder = recordingAlerts();
    renderApp(f.store, f.clock, '/workout', { alerts: recorder.alerts });
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user, 2);
    await user.click(inDialog(E.delete, 2));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: E.confirm }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(setsHeading()).toHaveFocus());
    expect(screen.queryByText('Set 2: 11 reps')).toBeNull();
    expect(screen.getByText('Set 1: 12 reps')).toBeInTheDocument();
    expect(screen.getByText(strings.workout.restPhase.overtime)).toBeInTheDocument();
    expect(screen.getByRole('timer', { name: strings.workout.restTimer }).textContent).toBe(
      strings.workout.overtime(strings.clock(60)),
    );

    await settle();
    await tick(f, sec(201));
    expect(recorder.alertCalls()).toEqual([]);
    expect(document.querySelector('.rest-flash')).toBeNull();
  });

  it('renumbers the remaining Set', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { blockId } = await baseResting(f);
    await secondSet(f, blockId, 'saved');
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user, 1);
    await user.click(inDialog(E.delete));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: E.confirm }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(rowButton(1)).toHaveTextContent('Set 1: 11 reps');
    expect(screen.queryByRole('button', { name: strings.setLog.edit(2, 'Push-up') })).toBeNull();
  });

  it('removes the log and focuses the step heading after the only Set is deleted', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await baseResting(f);
    f.clock.set(sec(70));
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user);
    await user.click(inDialog(E.delete));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: E.confirm }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Sets' })).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Push-up', level: 2 })).toHaveFocus(),
    );
    expect(screen.getByRole('button', { name: strings.workout.start })).toBeInTheDocument();
  });

  it('focuses the exercise search after the only Set of an ended block is deleted', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await endedPushUp(f);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user);
    await user.click(inDialog(E.delete));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: E.confirm }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Sets' })).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole('searchbox', { name: 'Search exercises' })).toHaveFocus(),
    );
  });

  it('disables Delete Set while a step intent is pending and enables it afterwards', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await baseResting(f);
    const gate = deferred<void>();
    const store = withWorkouts(f.store, {
      startSet: async (blockId) => {
        await gate.promise;
        return f.store.workouts.startSet(blockId);
      },
    });
    renderApp(store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await user.click(screen.getByRole('button', { name: strings.workout.start }));
    await openEdit(user);
    expect(inDialog(E.delete)).toHaveAttribute('aria-disabled', 'true');
    expect(inDialog(E.save)).not.toHaveAttribute('aria-disabled');

    gate.resolve();
    await waitFor(() => expect(inDialog(E.delete)).not.toHaveAttribute('aria-disabled'));
  });

  it('closing during a gated delete keeps the row until it lands, then focuses the Sets heading', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { blockId } = await baseResting(f);
    await secondSet(f, blockId, 'saved');
    const gate = deferred<void>();
    const store = withWorkouts(f.store, {
      deleteSet: async (id) => {
        await gate.promise;
        return f.store.workouts.deleteSet(id);
      },
    });
    renderApp(store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const dialog = await openEdit(user, 2);
    await user.click(inDialog(E.delete, 2));
    await user.click(within(dialog).getByRole('button', { name: E.confirm }));
    act(() => {
      (dialog as HTMLDialogElement).close();
    });
    expect(dialog).not.toHaveAttribute('open');
    expect(screen.getByText('Set 2: 11 reps')).toBeInTheDocument();

    gate.resolve();
    await waitFor(() => expect(screen.queryByText('Set 2: 11 reps')).toBeNull());
    await waitFor(() => expect(setsHeading()).toHaveFocus());
  });

  it('disables the confirm button while the delete is in flight', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await baseResting(f);
    const gate = deferred<void>();
    const store = withWorkouts(f.store, {
      deleteSet: async (id) => {
        await gate.promise;
        return f.store.workouts.deleteSet(id);
      },
    });
    renderApp(store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user);
    await user.click(inDialog(E.delete));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: E.confirm }));
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: E.confirm }),
    ).toHaveAttribute('aria-disabled', 'true');
    gate.resolve();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('stays open with an alert and keeps the row when the delete rejects', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await baseResting(f);
    const store = withWorkouts(f.store, { deleteSet: () => Promise.reject(new Error('boom')) });
    renderApp(store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    const dialog = await openEdit(user);
    await user.click(inDialog(E.delete));
    await user.click(within(dialog).getByRole('button', { name: E.confirm }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toBe(strings.workout.actionFailed);
    expect(dialog).toHaveAttribute('open');
    expect(screen.getByText('Set 1: 12 reps')).toBeInTheDocument();
  });
});

describe('auto-close re-read after an edit', () => {
  it('moves the re-read deadline with the edit', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await baseResting(f);
    const counting = countingWorkouts(f.store);
    f.clock.set(sec(55) + 7_200_000);
    renderApp(counting.store, f.clock, '/workout');
    await screen.findByRole('heading', { name: strings.setLog.title });

    await openEdit(user);
    await user.click(rir('1'));
    await user.click(inDialog(E.save));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await settle();
    const before = counting.calls();
    await tick(f, sec(55) + H3);
    expect(counting.calls()).toBe(before);
    expect(screen.getByRole('heading', { name: strings.setLog.title })).toBeInTheDocument();

    await tick(f, sec(55) + 7_200_000 + H3);
    await waitFor(() => expect(counting.calls()).toBe(before + 1));
  });
});
