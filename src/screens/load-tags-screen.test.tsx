import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '../strings';
import {
  deferred,
  renderApp,
  withEquipment,
  withTags,
  withWorkouts,
} from '../test-utils/render-app';
import {
  addRedBand,
  closeFixtures,
  details,
  pendingAfter,
  repsPendingOn,
  sec,
  setup,
} from '../test-utils/workout-fixtures';

afterEach(closeFixtures);

const W = strings.workout;
const D = strings.details;
const L = D.load;
const kgHarder = { kg: 10, equipmentItemId: null, direction: 'harder' } as const;

const button = (name: string) => screen.getByRole('button', { name });
const summary = (name: string) => screen.getByText(name, { selector: 'summary' });
const sectionOf = (name: string) => summary(name).closest('details')!;
const summaryValue = (name: string) => summary(name).querySelector('.summary-value');
const radio = (name: string) => screen.getByRole('radio', { name });
const itemRadio = () => radio(L.item);

async function openLoad(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('group', { name: D.rir.label });
  await user.click(summary(L.summary));
}

async function openTags(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('group', { name: D.rir.label });
  await user.click(summary(D.tags.summary));
}

async function pickItem(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => expect(itemRadio()).not.toHaveAttribute('aria-disabled'));
  await user.click(itemRadio());
}

describe('Load entry', () => {
  it('shows closed Load and Tags disclosures, direction defaults and the kg summary', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('status', { name: W.reps });
    for (const name of [D.extras.summary, L.summary, D.tags.summary, D.note]) {
      expect(sectionOf(name)).not.toHaveAttribute('open');
    }

    await user.click(summary(L.summary));
    await user.click(radio(L.kg));
    const group = screen.getByRole('group', { name: L.direction.label });
    expect(within(group).getByRole('radio', { name: L.direction.harder })).toBeChecked();
    expect(within(group).getByRole('radio', { name: L.direction.easier })).not.toBeChecked();

    await user.type(screen.getByLabelText(L.kgInput), '12.5');
    expect(summaryValue(L.summary)).toHaveTextContent(/^12\.5 kg added$/);
    await user.click(button(W.save));

    await waitFor(async () => expect((await f.sets.get(setId))!.load).not.toBeNull());
    expect((await f.sets.get(setId))!.load).toEqual({
      kg: 12.5,
      equipmentItemId: null,
      direction: 'harder',
    });
  });

  it('blocks Save on an invalid kg Load and calls no store method', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await repsPendingOn(f);
    const saveSet = vi.fn(f.store.workouts.saveSet);
    renderApp(withWorkouts(f.store, { saveSet }), f.clock, '/workout');
    await openLoad(user);
    await user.click(radio(L.kg));
    await user.type(screen.getByLabelText(L.kgInput), '12.3');
    expect(summary(L.summary).textContent).toBe(L.summary);

    await user.click(button(W.save));

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(L.invalid);
    expect(alert.tagName).toBe('P');
    expect(saveSet).not.toHaveBeenCalled();
  });

  it('shows no summary value for an empty kg field', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');
    await openLoad(user);
    await user.click(radio(L.kg));
    expect(summary(L.summary).textContent).toBe(L.summary);
  });

  it('picks an Equipment item with the exercise default direction and stores it', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const red = await addRedBand(f);
    const { setId } = await repsPendingOn(f, 'Pistol squat');
    renderApp(f.store, f.clock, '/workout');
    await openLoad(user);
    await pickItem(user);

    expect(await screen.findByRole('option', { name: 'Red band' })).toBeInTheDocument();
    expect(radio(L.direction.easier)).toBeChecked();
    await user.click(button(W.save));

    await waitFor(async () => expect((await f.sets.get(setId))!.load).not.toBeNull());
    expect((await f.sets.get(setId))!.load).toEqual({
      kg: null,
      equipmentItemId: red.id,
      direction: 'easier',
    });
  });

  it('says there are no Equipment items yet', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');
    await openLoad(user);
    await pickItem(user);
    expect(screen.getByText(L.noItems)).toBeInTheDocument();
  });

  it('offers live Equipment items only', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const red = await addRedBand(f);
    await f.store.equipment.add({ name: 'Blue band', nominalKg: 10 });
    await f.store.equipment.remove(red.id);
    await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');
    await openLoad(user);
    await pickItem(user);
    const select = await screen.findByRole('combobox', { name: L.itemSelect });
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Blue band']);
  });

  it('blocks Save when no Equipment item is selectable', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await repsPendingOn(f);
    const saveSet = vi.fn(f.store.workouts.saveSet);
    renderApp(withWorkouts(f.store, { saveSet }), f.clock, '/workout');
    await openLoad(user);
    await pickItem(user);
    await user.click(button(W.save));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(L.invalid);
    expect(alert.tagName).toBe('P');
    expect(saveSet).not.toHaveBeenCalled();
  });

  it('prefills a kg Load from the previous Set', async () => {
    const f = await setup();
    await pendingAfter(f, { load: kgHarder });
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('status', { name: W.reps });
    await userEvent.setup().click(summary(L.summary));
    expect(radio(L.kg)).toBeChecked();
    expect(screen.getByLabelText(L.kgInput)).toHaveValue(10);
    expect(radio(L.direction.harder)).toBeChecked();
  });

  it('prefills None when the previous Set used an Equipment item that was removed', async () => {
    const f = await setup();
    const red = await addRedBand(f);
    await pendingAfter(f, {
      load: { kg: null, equipmentItemId: red.id, direction: 'easier' },
    });
    await f.store.equipment.remove(red.id);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('status', { name: W.reps });
    await userEvent.setup().click(summary(L.summary));
    expect(radio(L.none)).toBeChecked();
  });

  it('shows Load parts in the log and marks a removed item as deleted after a re-render', async () => {
    const f = await setup();
    const red = await addRedBand(f);
    const { set2Id } = await pendingAfter(f, { load: kgHarder });
    await f
      .at(sec(165))
      .saveSet(
        set2Id,
        details({ load: { kg: null, equipmentItemId: red.id, direction: 'easier' } }),
      );
    const first = renderApp(f.store, f.clock, '/workout');
    expect(await screen.findByText('10 kg added')).toBeInTheDocument();
    expect(screen.getByText('Red band assist')).toBeInTheDocument();

    await f.store.equipment.remove(red.id);
    first.unmount();
    renderApp(f.store, f.clock, '/workout');
    expect(await screen.findByText('Red band (deleted) assist')).toBeInTheDocument();
  });

  it('keeps the direction when switching between Kilograms and Equipment item', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await addRedBand(f);
    await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');
    await openLoad(user);
    expect(screen.queryByRole('group', { name: L.direction.label })).toBeNull();

    await user.click(radio(L.kg));
    await user.click(radio(L.direction.easier));
    await pickItem(user);
    expect(radio(L.direction.easier)).toBeChecked();
  });

  it('leaves out a Load and a Tag whose records are missing from the log', async () => {
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    await f.at(sec(55)).saveSet(setId, details({ rir: 1 }));
    await f.sets.put({
      ...(await f.sets.get(setId))!,
      tagIds: ['missing-tag'],
      load: { kg: null, equipmentItemId: 'missing-item', direction: 'harder' },
    });
    renderApp(f.store, f.clock, '/workout');
    expect(await screen.findByText('RIR 1', { exact: true })).toBeInTheDocument();
    expect(screen.getByText('RIR 1').className).toBe('set-detail');
  });
});

describe('Tags entry', () => {
  it('adds a suggestion as a chip, then handles Enter, duplicates and removal', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { set2Id } = await pendingAfter(f, { tagLabels: ['not clean'] });
    renderApp(f.store, f.clock, '/workout');
    await openTags(user);
    const input = screen.getByLabelText(D.tags.input);
    expect(input).toHaveAttribute('maxlength', '40');
    const matching = () => screen.getByRole('list', { name: D.tags.suggestions });

    await user.type(input, 'NOT');
    const suggestion = await within(matching()).findByRole('button', { name: 'not clean' });
    expect(within(matching()).getAllByRole('button')).toHaveLength(1);
    await user.click(suggestion);
    expect(button('Remove tag not clean')).toBeInTheDocument();
    expect(within(matching()).queryByRole('button', { name: 'not clean' })).toBeNull();
    expect(summaryValue(D.tags.summary)).toHaveTextContent(/^not clean$/);
    expect(input).toHaveValue('');

    await user.type(input, 'Slow  eccentric{Enter}');
    expect(button('Remove tag Slow eccentric')).toBeInTheDocument();
    expect(input).toHaveValue('');

    await user.type(input, 'NOT CLEAN');
    await user.click(button(D.tags.add));
    expect(screen.getAllByRole('button', { name: /^Remove tag/ })).toHaveLength(2);
    expect(input).toHaveValue('');

    await user.click(button('Remove tag Slow eccentric'));
    expect(screen.queryByRole('button', { name: 'Remove tag Slow eccentric' })).toBeNull();

    await user.click(button(W.save));
    await waitFor(async () => expect((await f.sets.get(set2Id))!.tagIds).toHaveLength(1));
    const tags = await f.tagRecords.getAll();
    expect(tags).toHaveLength(1);
    expect((await f.sets.get(set2Id))!.tagIds).toEqual([tags[0]!.id]);
    expect(await screen.findAllByText('not clean', { exact: true })).toHaveLength(2);
  });

  it('reuses the stored label for a typed Tag that matches case-insensitively', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { set2Id } = await pendingAfter(f, { tagLabels: ['not clean'] });
    renderApp(f.store, f.clock, '/workout');
    await openTags(user);
    await within(screen.getByRole('list', { name: D.tags.suggestions })).findByRole('button', {
      name: 'not clean',
    });
    await user.type(screen.getByLabelText(D.tags.input), 'Not Clean');
    await user.click(button(D.tags.add));
    expect(button('Remove tag not clean')).toBeInTheDocument();
    await user.click(button(W.save));
    await waitFor(async () => expect((await f.sets.get(set2Id))!.tagIds).toHaveLength(1));
    const tags = await f.tagRecords.getAll();
    expect(tags).toHaveLength(1);
    expect((await f.sets.get(set2Id))!.tagIds).toEqual([tags[0]!.id]);
  });

  it('lists the first eight Tags for empty input and filters while typing', async () => {
    const user = userEvent.setup();
    const f = await setup();
    for (let i = 1; i <= 10; i += 1) {
      const label = `t${String(i).padStart(2, '0')}`;
      await f.tagRecords.put({
        id: label,
        label,
        createdAt: sec(1),
        updatedAt: sec(1),
        deletedAt: null,
      });
    }
    await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');
    await openTags(user);
    const matching = () => screen.getByRole('list', { name: D.tags.suggestions });
    await waitFor(() => expect(within(matching()).getAllByRole('button')).toHaveLength(8));
    expect(
      within(matching())
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['t01', 't02', 't03', 't04', 't05', 't06', 't07', 't08']);

    await user.type(screen.getByLabelText(D.tags.input), 't1');
    expect(
      within(matching())
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['t10']);
  });

  it('stops at ten chips and disables Add tag and the suggestions', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await f.tagRecords.put({
      id: 't01',
      label: 't01',
      createdAt: sec(1),
      updatedAt: sec(1),
      deletedAt: null,
    });
    await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');
    await openTags(user);
    const input = screen.getByLabelText(D.tags.input);
    await within(screen.getByRole('list', { name: D.tags.suggestions })).findByRole('button', {
      name: 't01',
    });
    for (let i = 1; i <= 10; i += 1) await user.type(input, `x${i}{Enter}`);

    expect(screen.getAllByRole('button', { name: /^Remove tag/ })).toHaveLength(10);
    expect(button(D.tags.add)).toHaveAttribute('aria-disabled', 'true');
    expect(button('t01')).toHaveAttribute('aria-disabled', 'true');
    await user.type(input, 'x11{Enter}');
    expect(screen.getAllByRole('button', { name: /^Remove tag/ })).toHaveLength(10);
  });
});

describe('Load and Tags loading and error states', () => {
  const setupSecondSet = async () => {
    const f = await setup();
    const red = await addRedBand(f);
    const { set2Id } = await pendingAfter(f, {
      load: { kg: null, equipmentItemId: red.id, direction: 'harder' },
    });
    return { f, red, set2Id };
  };

  it('keeps a prefilled item while the Equipment list is loading', async () => {
    const user = userEvent.setup();
    const { f, red, set2Id } = await setupSecondSet();
    const gate = deferred<never[]>();
    renderApp(withEquipment(f.store, { list: () => gate.promise }), f.clock, '/workout');
    await openLoad(user);

    expect(itemRadio()).toBeChecked();
    expect(itemRadio()).toHaveAttribute('aria-disabled', 'true');
    expect(within(sectionOf(L.summary)).getByText(strings.status.loading)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Red band' })).toBeInTheDocument();
    await user.click(button(W.save));
    await waitFor(async () => expect((await f.sets.get(set2Id))!.load).not.toBeNull());
    expect((await f.sets.get(set2Id))!.load!.equipmentItemId).toBe(red.id);
  });

  it('keeps a prefilled item when the Equipment list fails', async () => {
    const user = userEvent.setup();
    const { f, red, set2Id } = await setupSecondSet();
    renderApp(
      withEquipment(f.store, { list: () => Promise.reject(new Error('boom')) }),
      f.clock,
      '/workout',
    );
    await openLoad(user);

    expect(await within(sectionOf(L.summary)).findByText(D.unavailable)).toBeInTheDocument();
    expect(itemRadio()).toBeChecked();
    expect(screen.getByRole('option', { name: 'Red band' })).toBeInTheDocument();
    await user.click(button(W.save));
    await waitFor(async () => expect((await f.sets.get(set2Id))!.load).not.toBeNull());
    expect((await f.sets.get(set2Id))!.load!.equipmentItemId).toBe(red.id);
  });

  it('disables the item radio on a failed list and still saves a kg Load', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    renderApp(
      withEquipment(f.store, { list: () => Promise.reject(new Error('boom')) }),
      f.clock,
      '/workout',
    );
    await openLoad(user);

    expect(await within(sectionOf(L.summary)).findByText(D.unavailable)).toBeInTheDocument();
    expect(itemRadio()).toHaveAttribute('aria-disabled', 'true');
    await user.click(radio(L.kg));
    await user.type(screen.getByLabelText(L.kgInput), '10');
    await user.click(button(W.save));
    await waitFor(async () => expect((await f.sets.get(setId))!.load).not.toBeNull());
    expect((await f.sets.get(setId))!.load).toEqual(kgHarder);
  });

  it('still adds and saves a Tag when the Tag list fails', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    renderApp(
      withTags(f.store, { list: () => Promise.reject(new Error('boom')) }),
      f.clock,
      '/workout',
    );
    await openTags(user);

    const message = await within(sectionOf(D.tags.summary)).findByText(D.unavailable);
    expect(message.tagName).toBe('P');
    expect(screen.getByRole('list', { name: D.tags.suggestions })).not.toContainElement(message);
    await user.type(screen.getByLabelText(D.tags.input), 'slow');
    await user.click(button(D.tags.add));
    await user.click(button(W.save));
    await waitFor(async () => expect((await f.sets.get(setId))!.tagIds).toHaveLength(1));
    expect((await f.tagRecords.getAll()).map((t) => t.label)).toEqual(['slow']);
  });

  it('shows loading beside the list while Tags load and still adds a chip', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await repsPendingOn(f);
    const gate = deferred<never[]>();
    renderApp(withTags(f.store, { list: () => gate.promise }), f.clock, '/workout');
    await openTags(user);

    const section = sectionOf(D.tags.summary);
    const list = screen.getByRole('list', { name: D.tags.suggestions });
    const message = within(section).getByText(strings.status.loading);
    expect(message.tagName).toBe('P');
    expect(list).not.toContainElement(message);
    expect(within(list).queryAllByRole('listitem')).toHaveLength(0);
    await user.type(screen.getByLabelText(D.tags.input), 'slow');
    await user.click(button(D.tags.add));
    expect(button('Remove tag slow')).toBeInTheDocument();
  });
});
