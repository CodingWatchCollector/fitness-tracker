import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { strings } from '../strings';
import { deferred, renderApp, withWorkouts } from '../test-utils/render-app';
import { settle } from '../test-utils/settle';
import {
  T,
  closeFixtures,
  details,
  openStoreOn,
  pistolResting,
  repsPendingOn,
  sec,
  secondSet,
  setup,
  tick,
  type Fixture,
} from '../test-utils/workout-fixtures';

afterEach(closeFixtures);

const W = strings.workout;
const D = strings.details;
const dot = D.separator;
const button = (name: string) => screen.getByRole('button', { name });
const output = (name: string) => screen.getByRole('status', { name });
const summary = (name: string) => screen.getByText(name, { selector: 'summary' });
const summaryValue = (name: string) => summary(name).querySelector('.summary-value');

describe('Set details form', () => {
  it('shows the timer before Reps, the RIR row and closed disclosures including Load and Tags', async () => {
    const f = await setup();
    await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');

    const reps = await screen.findByRole('status', { name: W.reps });
    const timer = screen.getByRole('timer', { name: W.restTimer });

    expect(timer.compareDocumentPosition(reps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(reps).toHaveTextContent('10');
    const rir = screen.getByRole('group', { name: D.rir.label });
    const buttons = within(rir).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['0', '1', '2', '3+']);
    for (const b of buttons) expect(b).toHaveAttribute('aria-pressed', 'false');
    expect(summary(D.extras.summary).closest('details')).not.toHaveAttribute('open');
    expect(summary(D.note).closest('details')).not.toHaveAttribute('open');
    expect(summary(D.load.summary).closest('details')).not.toHaveAttribute('open');
    expect(summary(D.tags.summary).closest('details')).not.toHaveAttribute('open');
  });

  it('toggles RIR buttons so that one is pressed at most', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('status', { name: W.reps });
    const rir = screen.getByRole('group', { name: D.rir.label });
    const pressed = () =>
      within(rir)
        .getAllByRole('button')
        .filter((b) => b.getAttribute('aria-pressed') === 'true')
        .map((b) => b.textContent);

    await user.click(within(rir).getByRole('button', { name: '3+' }));
    expect(pressed()).toEqual(['3+']);
    await user.click(within(rir).getByRole('button', { name: '3+' }));
    expect(pressed()).toEqual([]);
    await user.click(within(rir).getByRole('button', { name: '1' }));
    expect(pressed()).toEqual(['1']);
  });

  it('saves Extras, RIR and a Note with the Reps in one Save', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('status', { name: W.reps });

    await user.click(
      within(screen.getByRole('group', { name: D.rir.label })).getByRole('button', { name: '1' }),
    );
    await user.click(summary(D.extras.summary));
    await user.click(button(D.extras.more.negatives));
    await user.click(button(D.extras.more.negatives));
    await user.click(button(D.extras.more.hold));
    expect(output(D.extras.kind.negatives)).toHaveTextContent('2');
    expect(output(D.extras.kind.hold)).toHaveTextContent('5');
    expect(summaryValue(D.extras.summary)).toHaveTextContent(`2 negatives${dot}5 s hold`);
    await user.click(summary(D.note));
    await user.type(screen.getByRole('textbox', { name: D.note }), 'felt strong');
    await user.click(button(W.save));

    expect(await screen.findByRole('button', { name: W.endBlock.resting })).toBeInTheDocument();
    const raw = await f.sets.get(setId);
    expect(raw).toMatchObject({
      reps: 10,
      rir: 1,
      load: null,
      tagIds: [],
      note: 'felt strong',
    });
    expect(raw!.extras).toEqual([
      { kind: 'negatives', amount: 2 },
      { kind: 'hold', amount: 5 },
    ]);
  });

  it('gives the step heading an id and tabindex on the Reps and Rest panels', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');

    const reps = await screen.findByRole('heading', { level: 2, name: 'Push-up' });
    expect(reps).toHaveAttribute('id', 'step-heading');
    expect(reps).toHaveAttribute('tabindex', '-1');

    await user.click(button(W.save));
    await screen.findByRole('button', { name: W.endBlock.resting });
    const rest = screen.getByRole('heading', { level: 2, name: 'Push-up' });
    expect(rest).toHaveAttribute('id', 'step-heading');
    expect(rest).toHaveAttribute('tabindex', '-1');
  });

  it('keeps entered values across a rest tick', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await repsPendingOn(f);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('status', { name: W.reps });
    await user.click(button(W.repsMore));
    await user.click(summary(D.extras.summary));
    await user.click(button(D.extras.more.partials));

    await settle();
    await tick(f, sec(80));

    expect(screen.getByRole('timer', { name: W.restTimer })).toHaveTextContent(strings.clock(60));
    expect(output(W.reps)).toHaveTextContent('11');
    expect(output(D.extras.kind.partials)).toHaveTextContent('1');
  });

  it('shows Left and Right reps for a unilateral Exercise and saves both sides', async () => {
    const user = userEvent.setup();
    const f = await setup();
    const { setId } = await repsPendingOn(f, 'Pistol squat');
    renderApp(f.store, f.clock, '/workout');

    expect(await screen.findByRole('status', { name: D.repsLeft })).toHaveTextContent('10');
    expect(output(D.repsRight)).toHaveTextContent('10');
    expect(screen.queryByRole('status', { name: W.reps })).toBeNull();

    for (let i = 0; i < 5; i++) await user.click(button(D.leftLess));
    for (let i = 0; i < 4; i++) await user.click(button(D.rightLess));
    await user.click(button(W.save));

    const log = await screen.findByRole('region', { name: strings.setLog.title });
    expect(within(log).getByText('Set 1: 5 left, 6 right')).toBeInTheDocument();
    const raw = await f.sets.get(setId);
    expect(raw).toMatchObject({ repsLeft: 5, repsRight: 6, reps: 5 });
  });

  it('steps each side of a unilateral Exercise independently', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await repsPendingOn(f, 'Pistol squat');
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('status', { name: D.repsLeft });

    await user.click(button(D.leftMore));
    await user.click(button(D.rightMore));
    await user.click(button(D.rightMore));

    expect(output(D.repsLeft)).toHaveTextContent('11');
    expect(output(D.repsRight)).toHaveTextContent('12');
  });

  it('makes Save unavailable while saveSet is pending', async () => {
    const user = userEvent.setup();
    const f = await setup();
    await repsPendingOn(f);
    const gate = deferred<void>();
    const store = withWorkouts(f.store, {
      saveSet: async (id, d) => {
        await gate.promise;
        return f.store.workouts.saveSet(id, d);
      },
    });
    renderApp(store, f.clock, '/workout');

    await user.click(await screen.findByRole('button', { name: W.save }));
    expect(button(W.save)).toHaveAttribute('aria-disabled', 'true');
    await act(async () => gate.resolve());
    expect(await screen.findByRole('button', { name: W.endBlock.resting })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: W.save })).toBeNull();
  });
});

describe('Set details prefill', () => {
  it('prefills only the Reps from the previous Set', async () => {
    const f = await setup();
    const { blockId, setId } = await repsPendingOn(f);
    await f
      .at(sec(55))
      .saveSet(
        setId,
        details({ reps: 8, rir: 1, extras: [{ kind: 'negatives', amount: 2 }], note: 'x' }),
      );
    const second = await secondSet(f, blockId, 'done');
    expect(second).toBeDefined();
    renderApp(f.store, f.clock, '/workout');

    expect(await screen.findByRole('status', { name: W.reps })).toHaveTextContent('8');
    const rir = screen.getByRole('group', { name: D.rir.label });
    for (const b of within(rir).getAllByRole('button')) {
      expect(b).toHaveAttribute('aria-pressed', 'false');
    }
    for (const kind of ['negatives', 'partials', 'assisted reps', 'hold'] as const) {
      expect(output(D.extras.kind[kind])).toHaveTextContent('0');
    }
    expect(screen.getByRole('textbox', { name: D.note })).toHaveValue('');
  });

  it('prefills both sides from the previous Pistol squat Set', async () => {
    const f = await setup();
    const { blockId } = await pistolResting(f);
    await secondSet(f, blockId, 'done');
    renderApp(f.store, f.clock, '/workout');

    expect(await screen.findByRole('status', { name: D.repsLeft })).toHaveTextContent('5');
    expect(output(D.repsRight)).toHaveTextContent('6');
  });

  it('prefills both sides from the first Pistol squat Set of the last Workout', async () => {
    const f = await setup();
    await f.at(T).start();
    const opened = await f.at(sec(1)).openBlock(f.id('Pistol squat'));
    const earlier = opened.blocks[0]!.block.id;
    const running = await f.at(sec(2)).startSet(earlier);
    const earlierSet = running.blocks[0]!.sets[0]!.id;
    await f.at(sec(3)).doneSet(earlierSet);
    await f.at(sec(4)).saveSet(earlierSet, details({ reps: null, repsLeft: 7, repsRight: 8 }));
    await f.at(sec(5)).finish();
    await f.at(sec(100)).start();
    const next = await f.at(sec(101)).openBlock(f.id('Pistol squat'));
    const blockId = next.blocks[0]!.block.id;
    const set = (await f.at(sec(102)).startSet(blockId)).blocks[0]!.sets[0]!.id;
    await f.at(sec(103)).doneSet(set);
    renderApp(f.store, f.clock, '/workout');

    expect(await screen.findByRole('status', { name: D.repsLeft })).toHaveTextContent('7');
    expect(output(D.repsRight)).toHaveTextContent('8');
  });
});

describe('Sets log', () => {
  async function loggedWorkout(f: Fixture) {
    await f.at(T).start();
    const squat = await f.at(sec(1)).openBlock(f.id('Squat'));
    const squatBlock = squat.blocks[0]!.block.id;
    const squatSet = (await f.at(sec(2)).startSet(squatBlock)).blocks[0]!.sets[0]!.id;
    await f.at(sec(3)).doneSet(squatSet);
    await f.at(sec(4)).saveReps(squatSet, 12);
    await f.at(sec(5)).endBlock(squatBlock);

    const pushUp = await f.at(sec(10)).openBlock(f.id('Push-up'));
    const blockId = pushUp.blocks[1]!.block.id;
    const first = (await f.at(sec(20)).startSet(blockId)).blocks[1]!.sets[0]!.id;
    await f.at(sec(50)).doneSet(first);
    await f.at(sec(55)).saveSet(
      first,
      details({
        reps: 8,
        extras: [
          { kind: 'hold', amount: 5 },
          { kind: 'negatives', amount: 2 },
        ],
        rir: 1,
        note: ' felt strong ',
      }),
    );
    const second = (await f.at(sec(130)).startSet(blockId)).blocks[1]!.sets[1]!.id;
    await f.at(sec(160)).doneSet(second);
    await f.at(sec(165)).saveSet(second, details({ reps: 1 }));
  }

  function expectLog() {
    const log = screen.getByRole('region', { name: strings.setLog.title });
    expect(within(log).getByRole('heading', { name: 'Squat Sets' })).toBeInTheDocument();
    expect(within(log).getByRole('heading', { name: 'Push-up Sets' })).toBeInTheDocument();
    expect(within(log).getAllByText('Set 1: 12 reps')).toHaveLength(1);
    expect(within(log).getAllByText('Set 1: 8 reps')).toHaveLength(1);
    expect(within(log).getByText(`2 negatives${dot}5 s hold${dot}RIR 1`)).toBeInTheDocument();
    expect(within(log).getByText('felt strong')).toBeInTheDocument();
    expect(within(log).getAllByText('Set 2: 1 rep')).toHaveLength(1);
    expect(screen.getAllByText(/^Set \d+: /)).toHaveLength(3);
    expect(within(log).getAllByRole('listitem')).toHaveLength(3);
    const second = within(log).getByText('Set 2: 1 rep').closest('li')!;
    const spans = second.querySelectorAll('span');
    expect(spans).toHaveLength(2);
    expect(spans[1]!.textContent).toBe('27 s under load');
  }

  it('lists every saved Set with its details and shows the lines once', async () => {
    const f = await setup();
    await loggedWorkout(f);
    renderApp(f.store, f.clock, '/workout');
    await screen.findByRole('button', { name: W.endBlock.resting });

    expectLog();
  });

  it('shows a legacy unilateral Set without sides as reps only', async () => {
    const f = await setup();
    const { setId } = await pistolResting(f);
    const raw = (await f.sets.get(setId))!;
    await f.sets.put({ ...raw, reps: 8, repsLeft: null, repsRight: null });
    renderApp(f.store, f.clock, '/workout');

    const log = await screen.findByRole('region', { name: strings.setLog.title });
    expect(within(log).getByText('Set 1: 8 reps')).toBeInTheDocument();
    expect(within(log).queryByText(/left/)).toBeNull();
  });

  it('shows the same log after the store is reopened', async () => {
    const f = await setup();
    await loggedWorkout(f);
    cleanup();
    f.store.close();
    const reopened = openStoreOn(f.name, f.clock);
    renderApp(reopened, f.clock, '/workout');
    await screen.findByRole('button', { name: W.endBlock.resting });

    expectLog();
  });
});
