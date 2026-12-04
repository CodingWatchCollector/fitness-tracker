import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { devices, expect, test, type Page } from '@playwright/test';
import { preview, type PreviewServer } from 'vite';
import { strings } from '../src/strings';

test.use({ ...devices['Pixel 7'] });

let server: PreviewServer;
let baseURL: string;

test.beforeAll(async () => {
  if (!existsSync(join(process.cwd(), 'dist', 'index.html'))) {
    throw new Error('dist/ is missing: run "pnpm build" before "pnpm test:e2e"');
  }
  server = await preview({ preview: { port: 0 } });
  baseURL = server.resolvedUrls!.local[0]!;
});

test.afterAll(async () => {
  await server.close();
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function startWorkoutWithPushUp(page: Page) {
  await page.goto(baseURL);
  await button(page, strings.home.startWorkout).click();
  await page.getByRole('searchbox', { name: strings.picker.search }).fill('push');
  await button(page, 'Push-up').click();
  await expect(page.getByRole('heading', { name: 'Push-up', exact: true })).toBeVisible();
}

async function logSet(page: Page) {
  await button(page, strings.workout.start).click();
  await button(page, strings.workout.done).click();
  await button(page, strings.workout.save).click();
}

async function readStore(page: Page, store: string): Promise<unknown[]> {
  return page.evaluate(
    (name) =>
      new Promise<unknown[]>((resolve, reject) => {
        const open = indexedDB.open('fitness-tracker');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction(name, 'readonly').objectStore(name).getAll();
          req.onerror = () => {
            db.close();
            reject(req.error);
          };
          req.onsuccess = () => {
            db.close();
            resolve(req.result);
          };
        };
      }),
    store,
  );
}

test('AC-12 runs two Sets, resumes after a reload, ends the block and finishes', async ({
  page,
}) => {
  await startWorkoutWithPushUp(page);

  await logSet(page);
  const restTimer = page.getByRole('timer', { name: strings.workout.restTimer });
  await expect(restTimer).toBeVisible();
  await expect(page.getByText(strings.workout.restPhase.countdown, { exact: true })).toBeVisible();

  await logSet(page);
  await expect(page.getByText(/^Set 1: \d+ reps?$/)).toBeVisible();
  await expect(page.getByText(/^Set 2: \d+ reps?$/)).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Push-up', exact: true })).toBeVisible();
  await expect(page.getByText(/^Set \d+: \d+ reps?$/)).toHaveCount(2);
  await expect(page.getByRole('timer', { name: strings.workout.restTimer })).toBeVisible();

  await button(page, strings.workout.endBlock.resting).click();
  await expect(page.getByRole('list', { name: strings.picker.all })).toBeVisible();

  await button(page, strings.workout.finish).click();
  await button(page, strings.workout.finishDialog.confirm).click();
  await expect(button(page, strings.home.startWorkout)).toBeVisible();
});

test('AC-12 offers Resume Workout on Home after a reload mid-Workout', async ({ page }) => {
  await startWorkoutWithPushUp(page);

  await page.goto(baseURL);
  const resume = page.getByRole('link', { name: strings.home.resumeWorkout, exact: true });
  await expect(resume).toBeVisible();
  await resume.click();
  await expect(page.getByRole('heading', { name: 'Push-up', exact: true })).toBeVisible();
});

test('the Finish dialog is modal: the page behind it is blocked and Escape closes it', async ({
  page,
}) => {
  await startWorkoutWithPushUp(page);

  await button(page, strings.workout.finish).click();
  const dialog = page.getByRole('dialog', { name: strings.workout.finishDialog.title });
  await expect(dialog).toBeVisible();
  await expect(button(page, strings.workout.finishDialog.cancel)).toBeFocused();
  expect(await dialog.evaluate((el) => el.matches(':modal'))).toBe(true);
  await page.getByRole('link', { name: strings.appName }).click({ force: true });
  await button(page, strings.workout.start).click({ force: true });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/workout$/);
  await expect(page.getByRole('timer', { name: strings.workout.leadIn })).toHaveCount(0);
  await expect(page.getByRole('timer', { name: strings.workout.setTimer })).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(button(page, strings.workout.finish)).toBeFocused();
  await expect(page.getByRole('link', { name: strings.appName })).toBeVisible();
});

test('AC-6 keeps focus on the planned-rest more button across Enter presses', async ({ page }) => {
  await startWorkoutWithPushUp(page);

  const more = button(page, strings.workout.restMore);
  const output = page.getByLabel(strings.workout.plannedRest);
  await expect(output).toHaveText(/\d+:\d{2}/);
  const before = parseClock((await output.textContent()) ?? '');

  await more.focus();
  await expect(more).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(output).toHaveText(strings.clock(before + 15));
  await expect(more).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(output).toHaveText(strings.clock(before + 30));
  await expect(more).toBeFocused();
});

function parseClock(text: string): number {
  const [minutes, seconds] = text.trim().split(':').map(Number);
  return minutes! * 60 + seconds!;
}

type AlertLogEntry = {
  type: 'resume' | 'tone' | 'vibrate';
  hz?: number;
  ms?: number;
  pattern?: number[];
};

declare global {
  interface Window {
    __restAlertLog: AlertLogEntry[];
  }
}

function installAlertRecorders() {
  const log: AlertLogEntry[] = [];
  window.__restAlertLog = log;

  function createOscillator() {
    const self = {
      type: 'sine',
      hz: 0,
      startWhen: 0,
      frequency: {
        set value(v: number) {
          self.hz = v;
        },
        get value() {
          return self.hz;
        },
        setValueAtTime(v: number) {
          self.hz = v;
        },
      },
      connect() {},
      start(when = 0) {
        self.startWhen = when;
      },
      stop(when = 0) {
        log.push({ type: 'tone', hz: self.hz, ms: Math.round((when - self.startWhen) * 1000) });
      },
    };
    return self;
  }

  const param = () => ({
    value: 1,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });

  class FakeAudioContext {
    state = 'suspended';
    currentTime = 0;
    destination = {};
    resume() {
      this.state = 'running';
      log.push({ type: 'resume' });
      return Promise.resolve();
    }
    createOscillator() {
      return createOscillator();
    }
    createGain() {
      return { gain: param(), connect() {} };
    }
  }

  (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
  Navigator.prototype.vibrate = (pattern: Iterable<number> | number) => {
    log.push({ type: 'vibrate', pattern: [...(pattern as Iterable<number>)] });
    return true;
  };
}

const readAlertLog = (page: Page) => page.evaluate(() => window.__restAlertLog);

async function expectMinHeight(locator: ReturnType<Page['locator']>, min: number, width = 0) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(min);
  expect(box!.width).toBeGreaterThanOrEqual(width);
}

test('AC-8 beeps at 10 s before rest end, then long beep, vibration and flash at the end, once after a reload', async ({
  page,
}) => {
  test.setTimeout(75_000);
  await page.addInitScript(installAlertRecorders);
  await startWorkoutWithPushUp(page);

  const more = button(page, strings.workout.restMore);
  const less = button(page, strings.workout.restLess);
  const start = button(page, strings.workout.start);
  for (let i = 0; i < 4; i++) await less.click();
  await expect(page.getByLabel(strings.workout.plannedRest)).toHaveText('0:30');
  await expectMinHeight(start, 64);
  await expectMinHeight(less, 64, 64);
  await expectMinHeight(more, 64, 64);

  await start.click();
  await expect(page.getByRole('timer', { name: strings.workout.leadIn })).toBeVisible();
  const setTimer = page.getByRole('timer', { name: strings.workout.setTimer });
  await expect(setTimer).toBeVisible({ timeout: 10_000 });
  await expect(setTimer).toHaveCSS('font-size', '56px');
  await expectMinHeight(button(page, strings.workout.done), 64);

  await button(page, strings.workout.done).click();
  await expectMinHeight(button(page, strings.workout.save), 64);
  await button(page, strings.workout.save).click();
  await expect(button(page, strings.workout.endBlock.resting)).toBeVisible();
  const loggedBeforeSave = (await readAlertLog(page)).length;
  const alertLogAfterSave = async () => (await readAlertLog(page)).slice(loggedBeforeSave);

  const restTimer = page.getByRole('timer', { name: strings.workout.restTimer });
  await expect(restTimer).toBeVisible();
  await expect(page.getByText(strings.workout.restPhase.countdown, { exact: true })).toBeVisible();
  await expect(restTimer).toHaveCSS('font-size', '96px');

  const first = parseClock((await restTimer.textContent()) ?? '');
  await expect
    .poll(async () => parseClock((await restTimer.textContent()) ?? ''), { timeout: 5_000 })
    .toBeLessThan(first);

  await expect
    .poll(
      async () =>
        (await alertLogAfterSave()).filter((e) => e.type === 'tone' && e.ms === 200).length,
      {
        timeout: 25_000,
      },
    )
    .toBeGreaterThan(0);
  const beforeReload = await alertLogAfterSave();
  expect(beforeReload.filter((e) => e.type === 'tone' && e.ms === 200)).toEqual([
    { type: 'tone', hz: 880, ms: 200 },
  ]);
  expect(beforeReload.filter((e) => e.type === 'tone' && e.ms === 800)).toEqual([]);
  expect(beforeReload.filter((e) => e.type === 'vibrate')).toEqual([]);

  await page.reload();
  const heading = page.getByRole('heading', { name: 'Push-up', exact: true });
  await expect(heading).toBeVisible();
  await expect(page.getByRole('timer', { name: strings.workout.restTimer })).toBeVisible();
  await expect(page.getByText(strings.workout.restPhase.countdown, { exact: true })).toBeVisible();

  await heading.click();
  expect((await readAlertLog(page)).filter((e) => e.type === 'resume').length).toBeGreaterThan(0);

  await start.scrollIntoViewIfNeeded();
  const box = (await start.boundingBox())!;
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const probe = await page.waitForFunction(
    ({ x, y }) => {
      const flash = document.querySelector('.rest-flash');
      if (!flash) return null;
      return {
        pointerEvents: getComputedStyle(flash).pointerEvents,
        hit: document.elementFromPoint(x, y)?.closest('button')?.textContent,
        activeIsFlash: document.activeElement === flash,
      };
    },
    centre,
    { polling: 'raf', timeout: 25_000 },
  );
  expect(await probe.jsonValue()).toEqual({
    pointerEvents: 'none',
    hit: strings.workout.start,
    activeIsFlash: false,
  });

  const afterReload = await readAlertLog(page);
  expect(afterReload.filter((e) => e.type === 'tone' && e.ms === 800)).toEqual([
    { type: 'tone', hz: 880, ms: 800 },
  ]);
  expect(afterReload.filter((e) => e.type === 'vibrate')).toEqual([
    { type: 'vibrate', pattern: [400, 100, 400] },
  ]);
  expect(afterReload.filter((e) => e.type === 'tone' && e.ms === 200)).toEqual([]);

  await expect(page.getByText(strings.workout.restPhase.overtime, { exact: true })).toBeVisible({
    timeout: 25_000,
  });
  const overtime = page.getByRole('timer', { name: strings.workout.restTimer });
  await expect(overtime).toHaveText(/^\+\d+:\d{2}$/);
  await expect(overtime).toHaveCSS('font-size', '64px');
  const ob = (await overtime.boundingBox())!;
  expect(ob.x).toBeGreaterThanOrEqual(0);
  expect(ob.x + ob.width).toBeLessThanOrEqual(412);

  await expectMinHeight(button(page, strings.workout.endBlock.resting), 64);
  await expectMinHeight(start, 64);
});

test('AC-9 header shows a Workout in progress link on Exercise screens that returns to the Workout', async ({
  page,
}) => {
  await startWorkoutWithPushUp(page);
  await page.goto(new URL('/exercises', baseURL).href);
  await expect(page.getByRole('list', { name: strings.exerciseList.title })).toBeVisible();

  const link = page
    .getByRole('banner')
    .getByRole('link', { name: strings.header.workoutInProgress, exact: true });
  await expect(link).toBeVisible();
  await expectMinHeight(link, 64);

  await link.click();
  await expect(page.getByRole('heading', { name: 'Push-up', exact: true })).toBeVisible();
});

test('AC-3 the Equipment add and delete dialogs are modal: the page behind is blocked, Escape closes them and focus returns', async ({
  page,
}) => {
  await page.goto(baseURL);
  await page.getByRole('link', { name: 'Equipment items', exact: true }).click();
  await expect(page).toHaveURL(/\/equipment$/);
  await expect(page.getByRole('heading', { name: 'Equipment items', exact: true })).toBeVisible();

  const add = button(page, 'Add Equipment item');
  await add.click();
  const addDialog = page.getByRole('dialog', { name: 'New Equipment item', exact: true });
  await expect(addDialog).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused();
  expect(await addDialog.evaluate((el) => el.matches(':modal'))).toBe(true);
  await page.getByRole('link', { name: strings.appName }).click({ force: true });
  await expect(addDialog).toBeVisible();
  await expect(page).toHaveURL(/\/equipment$/);

  await page.keyboard.press('Escape');
  await expect(addDialog).toBeHidden();
  await expect(add).toBeFocused();

  await add.click();
  await expect(addDialog).toBeVisible();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Red band');
  await page.getByRole('spinbutton', { name: 'Nominal weight (kg)', exact: true }).fill('15');
  await button(page, 'Save').click();
  await expect(addDialog).toBeHidden();
  const list = page.getByRole('list', { name: 'Equipment items', exact: true });
  await expect(list.getByText('Red band', { exact: true })).toBeVisible();
  await expect(list.getByText('15 kg', { exact: true })).toBeVisible();

  const remove = button(page, 'Delete Red band');
  await remove.click();
  const deleteDialog = page.getByRole('dialog', { name: 'Delete Red band?', exact: true });
  await expect(deleteDialog).toBeVisible();
  await expect(deleteDialog.getByText('Sets that used it keep it.', { exact: true })).toBeVisible();
  await expect(button(page, 'Keep')).toBeFocused();
  expect(await deleteDialog.evaluate((el) => el.matches(':modal'))).toBe(true);
  await page.getByRole('link', { name: strings.appName }).click({ force: true });
  await button(page, 'Add Equipment item').click({ force: true });
  await expect(deleteDialog).toBeVisible();
  await expect(addDialog).toBeHidden();
  await expect(page).toHaveURL(/\/equipment$/);

  await page.keyboard.press('Escape');
  await expect(deleteDialog).toBeHidden();
  await expect(remove).toBeFocused();
  await expect(list.getByText('Red band', { exact: true })).toBeVisible();
});

test('AC-1 keeps Start and Finish enabled during quick planned-rest taps and saves both', async ({
  page,
}) => {
  await startWorkoutWithPushUp(page);

  const more = button(page, strings.workout.restMore);
  const output = page.getByLabel(strings.workout.plannedRest);
  await expect(output).toHaveText(/\d+:\d{2}/);
  const before = parseClock((await output.textContent()) ?? '');

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });

  await more.click();
  await more.click();

  for (const name of [
    strings.workout.start,
    strings.workout.endBlock.ready,
    strings.workout.finish,
  ]) {
    expect(await button(page, name).getAttribute('aria-disabled')).toBeNull();
  }
  await expect(output).toHaveText(strings.clock(before + 30));

  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await expect
    .poll(() =>
      page.evaluate(
        (sec) =>
          new Promise<boolean>((resolve, reject) => {
            const open = indexedDB.open('fitness-tracker');
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const req = db
                .transaction('exerciseBlocks', 'readonly')
                .objectStore('exerciseBlocks')
                .getAll();
              req.onerror = () => reject(req.error);
              req.onsuccess = () => {
                db.close();
                resolve(
                  (req.result as { plannedRestSec: number }[]).some(
                    (b) => b.plannedRestSec === sec,
                  ),
                );
              };
            };
          }),
        before + 30,
      ),
    )
    .toBe(true);
  await page.reload();
  await expect(output).toHaveText(strings.clock(before + 30));
});

test('AC-13 logs left and right Reps, RIR and a Note for a Pistol squat Set and keeps them after a reload', async ({
  page,
}) => {
  await page.goto(baseURL);
  await button(page, strings.home.startWorkout).click();
  await page.getByRole('searchbox', { name: strings.picker.search }).fill('pistol');
  await button(page, 'Pistol squat').click();
  await expect(page.getByRole('heading', { name: 'Pistol squat', exact: true })).toBeVisible();

  await button(page, strings.workout.start).click();
  await button(page, strings.workout.done).click();

  const fewerLeft = button(page, 'Fewer left reps');
  await expect(fewerLeft).toBeVisible();
  const leftOut = page.getByRole('status', { name: 'Left reps', exact: true });
  const rightOut = page.getByRole('status', { name: 'Right reps', exact: true });
  await expect(leftOut).toBeVisible();
  await expect(rightOut).toBeVisible();
  for (let i = 0; i < 4; i++) await fewerLeft.click();
  for (let i = 0; i < 5; i++) await button(page, 'Fewer right reps').click();
  await expect(leftOut).toHaveText('6');
  await expect(rightOut).toHaveText('5');

  await page
    .getByRole('group', { name: 'RIR' })
    .getByRole('button', { name: '3+', exact: true })
    .click();
  await page.locator('summary', { hasText: /^Note$/ }).click();
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill('wobbly');
  await button(page, strings.workout.save).click();

  await expect(button(page, strings.workout.endBlock.resting)).toBeVisible();
  const log = () => page.getByRole('region', { name: 'Sets', exact: true });
  const expectLog = async () => {
    await expect(log().getByText('Set 1: 6 left, 5 right', { exact: true })).toBeVisible();
    await expect(log().getByText('RIR 3+', { exact: true })).toBeVisible();
    await expect(log().getByText('wobbly', { exact: true })).toBeVisible();
  };
  await expectLog();

  await page.reload();
  await expectLog();
  await expect(page.getByRole('timer', { name: strings.workout.restTimer })).toBeVisible();
});

test('AC-19 logs an Equipment item Load and a Tag for a Pistol squat Set and keeps them after a reload', async ({
  page,
}) => {
  await page.goto(baseURL);
  await page.getByRole('link', { name: 'Equipment items', exact: true }).click();
  await expect(page).toHaveURL(/\/equipment$/);
  await button(page, 'Add Equipment item').click();
  const addDialog = page.getByRole('dialog', { name: 'New Equipment item', exact: true });
  await expect(addDialog).toBeVisible();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Red band');
  await page.getByRole('spinbutton', { name: 'Nominal weight (kg)', exact: true }).fill('15');
  await addDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(addDialog).toBeHidden();
  const list = page.getByRole('list', { name: 'Equipment items', exact: true });
  await expect(list.getByText('Red band', { exact: true })).toBeVisible();
  await expect(list.getByText('15 kg', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: strings.appName }).click();
  await button(page, strings.home.startWorkout).click();
  await page.getByRole('searchbox', { name: strings.picker.search }).fill('pistol');
  await button(page, 'Pistol squat').click();
  await expect(page.getByRole('heading', { name: 'Pistol squat', exact: true })).toBeVisible();

  await button(page, strings.workout.start).click();
  await button(page, strings.workout.done).click();

  const fewerLeft = button(page, 'Fewer left reps');
  await expect(fewerLeft).toBeVisible();
  const leftOut = page.getByRole('status', { name: 'Left reps', exact: true });
  const rightOut = page.getByRole('status', { name: 'Right reps', exact: true });
  await expect(leftOut).toBeVisible();
  await expect(rightOut).toBeVisible();
  for (let i = 0; i < 4; i++) await fewerLeft.click();
  for (let i = 0; i < 5; i++) await button(page, 'Fewer right reps').click();
  await expect(leftOut).toHaveText('6');
  await expect(rightOut).toHaveText('5');

  await page
    .getByRole('group', { name: 'RIR' })
    .getByRole('button', { name: '3+', exact: true })
    .click();

  const loadSummary = page.locator('summary', { hasText: /^Load$/ });
  await expect(loadSummary).toBeVisible();
  await loadSummary.click();
  await page.getByRole('radio', { name: 'Equipment item', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Equipment item', exact: true })
    .selectOption({ label: 'Red band' });

  const tagsSummary = page.locator('summary', { hasText: /^Tags$/ });
  await expect(tagsSummary).toBeVisible();
  await tagsSummary.click();
  const tagBox = page.getByRole('textbox', { name: 'Tag', exact: true });
  await tagBox.fill('not clean');
  await tagBox.press('Enter');
  await expect(button(page, 'Remove tag not clean')).toBeVisible();

  await page.locator('summary', { hasText: /^Note$/ }).click();
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill('wobbly');
  await button(page, strings.workout.save).click();

  await expect(button(page, strings.workout.endBlock.resting)).toBeVisible();
  const log = () => page.getByRole('region', { name: 'Sets', exact: true });
  const detail = ['RIR 3+', 'Red band assist', 'not clean'].join(strings.details.separator);
  const expectLog = async () => {
    await expect(log().getByText('Set 1: 6 left, 5 right', { exact: true })).toBeVisible();
    await expect(log().getByText(detail, { exact: true })).toBeVisible();
    await expect(log().getByText('wobbly', { exact: true })).toBeVisible();
  };
  await expectLog();

  await page.reload();
  await expectLog();
  await expect(page.getByRole('timer', { name: strings.workout.restTimer })).toBeVisible();
});

async function logTwoPushUpSets(page: Page) {
  await startWorkoutWithPushUp(page);
  await logSet(page);
  await expect(page.getByText('Set 1: 10 reps', { exact: true })).toBeVisible();
  await logSet(page);
  await expect(page.getByText('Set 2: 10 reps', { exact: true })).toBeVisible();
}

test('AC-25 opens the edit dialog as a modal with focus on Cancel and closes it with Escape', async ({
  page,
}) => {
  await logTwoPushUpSets(page);

  const row = button(page, 'Edit Set 1 of Push-up');
  await expect(row).toBeVisible();
  await row.click();

  const dialog = page.getByRole('dialog', { name: 'Set 1 of Push-up', exact: true });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((d) => d.matches(':modal'))).toBe(true);
  await expect(page.locator('dialog:modal')).toHaveCount(1);
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();

  await button(page, strings.workout.start).click({ force: true });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('timer', { name: strings.workout.leadIn })).toHaveCount(0);
  await expect(page.getByRole('timer', { name: strings.workout.setTimer })).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(row).toBeFocused();
});

test('AC-25 closes the delete confirmation with Escape and keeps the Set', async ({ page }) => {
  await logTwoPushUpSets(page);

  const row = button(page, 'Edit Set 2 of Push-up');
  await expect(row).toBeVisible();
  await row.click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Delete Set', exact: true }).click();
  await expect(dialog.getByText('Delete Set 2 of Push-up?', { exact: true })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(row).toBeFocused();
  await expect(page.getByText('Set 2: 10 reps', { exact: true })).toBeVisible();
});

test('AC-25 edits and deletes logged Sets in a modal dialog and keeps the result after a reload', async ({
  page,
}) => {
  await logTwoPushUpSets(page);

  const edit1 = button(page, 'Edit Set 1 of Push-up');
  await expect(edit1).toBeVisible();
  await edit1.click();
  const dialog1 = page.getByRole('dialog', { name: 'Set 1 of Push-up', exact: true });
  await expect(dialog1).toBeVisible();
  await dialog1
    .getByRole('group', { name: 'RIR' })
    .getByRole('button', { name: '0', exact: true })
    .click();
  await dialog1.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(edit1).toBeFocused();

  const edit2 = button(page, 'Edit Set 2 of Push-up');
  await edit2.click();
  const dialog2 = page.locator('dialog[open]');
  await dialog2.getByRole('button', { name: 'Delete Set', exact: true }).click();
  await expect(dialog2.getByText('Delete Set 2 of Push-up?', { exact: true })).toBeVisible();
  await dialog2.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  await expect
    .poll(async () => {
      const sets = (await readStore(page, 'sets')) as {
        deletedAt: number | null;
        rir: number | null;
      }[];
      const live = sets.filter((s) => s.deletedAt === null);
      return live.length === 1 && live[0]!.rir === 0;
    })
    .toBe(true);

  await page.reload();
  const log = page.getByRole('region', { name: 'Sets', exact: true });
  await expect(log.getByText('Set 1: 10 reps', { exact: true })).toBeVisible();
  await expect(log.getByText('RIR 0', { exact: true })).toBeVisible();
  await expect(log.getByText(/^Set \d+: \d+ reps?$/)).toHaveCount(1);
  await expect(log.getByText('Set 2: 10 reps', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('timer', { name: strings.workout.restTimer })).toBeVisible();
});

test('AC-3 Lead-in shows the countdown, then Done, and logs Time under load', async ({ page }) => {
  await startWorkoutWithPushUp(page);
  await button(page, strings.workout.start).click();

  await expect(page.getByRole('timer', { name: 'Lead-in', exact: true })).toBeVisible();
  await expect(button(page, strings.workout.done)).toHaveCount(0);
  await expect(
    page.getByRole('timer', { name: strings.workout.setTimer, exact: true }),
  ).toHaveCount(0);

  await expect(button(page, strings.workout.done)).toBeVisible({ timeout: 6_000 });
  await expect(page.getByRole('timer', { name: 'Lead-in', exact: true })).toHaveCount(0);
  await button(page, strings.workout.done).click();
  await button(page, strings.workout.save).click();

  const region = page.getByRole('region', { name: 'Sets', exact: true });
  await expect(region.getByText('Set 1: 10 reps', { exact: true })).toBeVisible();
  await expect(region.getByText(/^\d+ s under load$/)).toBeVisible();
});

test('AC-11 Back lever runs a time-based Set with Lead-in, Stop and Duration and keeps it after a reload', async ({
  page,
}) => {
  test.setTimeout(60_000);

  await page.goto(baseURL);
  await button(page, strings.home.startWorkout).click();
  await page.getByRole('searchbox', { name: strings.picker.search }).fill('back');
  await expect(button(page, 'Back lever')).toBeEnabled();
  await button(page, 'Back lever').click();
  await expect(
    page.getByRole('heading', { name: 'Back lever', level: 2, exact: true }),
  ).toBeVisible();

  await button(page, strings.workout.start).click();

  const leadIn = page.getByRole('timer', { name: 'Lead-in', exact: true });
  await expect(leadIn).toBeVisible();
  await expect(leadIn).toHaveText(/^0:(10|0\d)$/);
  await expect(button(page, 'Stop')).toHaveCount(0);

  await expect(button(page, 'Stop')).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole('timer', { name: strings.workout.setTimer, exact: true }),
  ).toBeVisible();
  await button(page, 'Stop').click();

  await expect(page.getByRole('status', { name: 'Duration', exact: true })).toBeVisible();
  await button(page, strings.workout.save).click();

  const region = page.getByRole('region', { name: 'Sets', exact: true });
  const line = region.getByText(/^Set 1: \d+ s$/);
  await expect(line).toBeVisible();
  const lineText = await line.innerText();

  await expect
    .poll(async () => {
      const sets = (await readStore(page, 'sets')) as { durationSec: number | null }[];
      return typeof sets[0]?.durationSec;
    })
    .toBe('number');

  await page.reload();
  await expect(region.getByText(/^Set 1: \d+ s$/)).toHaveText(lineText);
});

test('AC-16 Target time beeps and vibrates once at the Target, shows overtime and keeps the Target after a reload', async ({
  page,
}) => {
  test.setTimeout(75_000);
  await page.addInitScript(installAlertRecorders);

  await page.goto(baseURL);
  await button(page, strings.home.startWorkout).click();
  await page.getByRole('searchbox', { name: strings.picker.search }).fill('back');
  await expect(button(page, 'Back lever')).toBeEnabled();
  await button(page, 'Back lever').click();
  await expect(
    page.getByRole('heading', { name: 'Back lever', level: 2, exact: true }),
  ).toBeVisible();

  await expect(button(page, 'More target time')).toBeVisible();
  await button(page, 'More target time').click();
  const targetOutput = page.getByRole('status', { name: 'Target time', exact: true });
  await expect(targetOutput).toHaveText('0:05');

  await button(page, strings.workout.start).click();

  await expect
    .poll(async () => (await readAlertLog(page)).filter((e) => e.type === 'vibrate').length, {
      timeout: 20_000,
    })
    .toBe(1);
  const log = await readAlertLog(page);
  expect(log.filter((e) => e.type === 'vibrate')).toEqual([
    { type: 'vibrate', pattern: [400, 100, 400] },
  ]);
  expect(log.filter((e) => e.type === 'tone' && e.ms === 800)).toHaveLength(2);
  await expect(page.getByRole('timer', { name: 'Over target', exact: true })).toBeVisible();

  await button(page, strings.workout.stop).click();
  await expect(
    page.getByRole('status', { name: strings.details.duration, exact: true }),
  ).toBeVisible();
  await button(page, strings.workout.save).click();

  const region = page.getByRole('region', { name: 'Sets', exact: true });
  await expect(region.getByText(/^Set 1: \d+ s$/)).toBeVisible();

  await expect
    .poll(async () => {
      const blocks = (await readStore(page, 'exerciseBlocks')) as {
        targetTimeSec?: number | null;
      }[];
      return blocks[0]?.targetTimeSec;
    })
    .toBe(5);

  await page.reload();
  await expect(
    page.getByRole('timer', { name: strings.workout.restTimer, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('status', { name: 'Target time', exact: true })).toHaveText('0:05');
});
