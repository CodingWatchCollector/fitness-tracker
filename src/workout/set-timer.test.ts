// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  leadInEndsAt,
  loggedTimeUnderLoad,
  setTimerView,
  targetView,
  timeUnderLoadSec,
  TARGET_TIME_MAX_SEC,
  TARGET_TIME_STEP_SEC,
  type WorkoutStep,
} from './machine';
import {
  leadInAlertDue,
  leadInInputOf,
  leadInMarkAt,
  targetAlertDue,
  targetInputOf,
} from './restAlerts';
import type { ActiveWorkout } from '../data';

const T = 1_700_000_000_000;
const sec = (n: number) => T + n * 1000;

describe('leadInEndsAt', () => {
  it('adds the Lead-in to the start', () => {
    expect(leadInEndsAt({ startedAt: sec(20), leadInSec: 3 })).toBe(sec(23));
  });
});

describe('setTimerView', () => {
  const end = sec(23);
  it.each([
    [sec(20), { phase: 'lead-in', seconds: 3 }],
    [sec(20) + 1, { phase: 'lead-in', seconds: 3 }],
    [sec(21), { phase: 'lead-in', seconds: 2 }],
    [sec(22) + 999, { phase: 'lead-in', seconds: 1 }],
    [sec(23), { phase: 'running', seconds: 0 }],
    [sec(68), { phase: 'running', seconds: 45 }],
  ])('at %d returns %j', (now, expected) => {
    expect(setTimerView(end, now)).toEqual(expected);
  });
});

describe('timeUnderLoadSec', () => {
  const set = { startedAt: sec(20), leadInSec: 3, endOffsetSec: 0 };
  it('floors the whole seconds after the Lead-in', () => {
    expect(timeUnderLoadSec(set, sec(23) + 3000 + 4999)).toBe(7);
  });
  it('is 0 when Done comes inside the Lead-in', () => {
    expect(timeUnderLoadSec(set, sec(22))).toBe(0);
  });
  it('takes the end offset off', () => {
    expect(timeUnderLoadSec({ ...set, leadInSec: 5, endOffsetSec: 2 }, sec(50))).toBe(23);
  });
});

describe('loggedTimeUnderLoad', () => {
  it.each([
    [{ startedAt: sec(20), endedAt: sec(50), timeUnderLoadSec: 27 }, 27],
    [{ startedAt: sec(20), endedAt: sec(50), timeUnderLoadSec: null }, 30],
    [{ startedAt: sec(20), endedAt: sec(20) + 999, timeUnderLoadSec: null }, 0],
    [{ startedAt: sec(20), endedAt: null, timeUnderLoadSec: null }, null],
    [{ startedAt: null, endedAt: sec(50), timeUnderLoadSec: null }, null],
  ])('%j gives %s', (set, expected) => {
    expect(loggedTimeUnderLoad(set)).toBe(expected);
  });
});

describe('leadInMarkAt', () => {
  it.each([
    [sec(20) - 1, 'none'],
    [sec(20), 3],
    [sec(21), 2],
    [sec(22), 1],
    [sec(23), 'end'],
  ])('with a 3 s Lead-in at %d is %s', (now, expected) => {
    expect(leadInMarkAt(sec(20), sec(23), now)).toBe(expected);
  });

  it('skips the marks before a 2 s Lead-in starts', () => {
    expect(leadInMarkAt(sec(20), sec(22), sec(20))).toBe(2);
    expect(leadInMarkAt(sec(20), sec(22), sec(21))).toBe(1);
    expect(leadInMarkAt(sec(20), sec(22), sec(22))).toBe('end');
  });

  it('never marks a Lead-in of 0', () => {
    expect(leadInMarkAt(sec(20), sec(20), sec(20))).toBe('none');
    expect(leadInMarkAt(sec(20), sec(20), sec(99))).toBe('none');
  });
});

describe('leadInAlertDue', () => {
  it('fires only the latest mark', () => {
    expect(leadInAlertDue('none', sec(20), sec(23), sec(21))).toEqual({
      kind: 'tick',
      mark: 2,
      audible: true,
    });
  });
  it('is audible up to 2000 ms late and silent after', () => {
    expect(leadInAlertDue(1, sec(20), sec(23), sec(25))).toEqual({
      kind: 'end',
      mark: 'end',
      audible: true,
    });
    expect(leadInAlertDue(1, sec(20), sec(23), sec(25) + 1)).toEqual({
      kind: 'end',
      mark: 'end',
      audible: false,
    });
  });
  it('is null once the end mark is done', () => {
    expect(leadInAlertDue('end', sec(20), sec(23), sec(30))).toBeNull();
  });
  it('is null for a Lead-in of 0', () => {
    for (const now of [sec(20), sec(21), sec(99)]) {
      expect(leadInAlertDue('none', sec(20), sec(20), now)).toBeNull();
    }
  });
});

describe('leadInInputOf', () => {
  it('maps the set-running step', () => {
    const step: WorkoutStep = {
      kind: 'set-running',
      blockId: 'b',
      setId: 's',
      startedAt: sec(20),
      leadInEndsAt: sec(23),
    };
    expect(leadInInputOf(step)).toEqual({ setId: 's', startedAt: sec(20), leadInEndsAt: sec(23) });
  });
  it('is null for the other steps', () => {
    const steps: WorkoutStep[] = [
      { kind: 'ready', blockId: 'b' },
      {
        kind: 'reps-pending',
        blockId: 'b',
        setId: 's',
        endedAt: sec(50),
        plannedRestSec: 90,
        repsSuggestion: 10,
      },
      { kind: 'resting', blockId: 'b', setId: 's', endedAt: sec(50), plannedRestSec: 90 },
      { kind: 'picking' },
    ];
    for (const step of steps) expect(leadInInputOf(step)).toBeNull();
  });
});

describe('targetView', () => {
  const end = sec(30);
  it('exposes the stepper limits', () => {
    expect(TARGET_TIME_MAX_SEC).toBe(600);
    expect(TARGET_TIME_STEP_SEC).toBe(5);
  });
  it.each([
    [sec(25), { kind: 'before', targetSec: 40 }],
    [sec(69) + 999, { kind: 'before', targetSec: 40 }],
    [sec(70), { kind: 'over', overSec: 0 }],
    [sec(75), { kind: 'over', overSec: 5 }],
  ])('with a Target of 40 s at %d returns %j', (now, expected) => {
    expect(targetView(end, 40, now)).toEqual(expected);
  });
  it('is none without a Target', () => {
    expect(targetView(end, null, sec(75))).toEqual({ kind: 'none' });
    expect(targetView(end, 0, sec(75))).toEqual({ kind: 'none' });
  });
});

describe('targetAlertDue', () => {
  const input = { setId: 's', leadInEndsAt: sec(30), targetTimeSec: 40 };
  it('is null before the Target', () => {
    expect(targetAlertDue(false, input, sec(69) + 999)).toBeNull();
  });
  it('is audible up to 2000 ms late and silent after', () => {
    expect(targetAlertDue(false, input, sec(70))).toEqual({ audible: true });
    expect(targetAlertDue(false, input, sec(72))).toEqual({ audible: true });
    expect(targetAlertDue(false, input, sec(72) + 1)).toEqual({ audible: false });
  });
  it('is null once fired', () => {
    for (const now of [sec(70), sec(72), sec(99)]) {
      expect(targetAlertDue(true, input, now)).toBeNull();
    }
  });
});

describe('targetInputOf', () => {
  const running: WorkoutStep = {
    kind: 'set-running',
    blockId: 'b',
    setId: 's',
    startedAt: sec(20),
    leadInEndsAt: sec(30),
  };
  const activeWith = (
    step: WorkoutStep,
    type: 'reps' | 'time',
    targetTimeSec: number | null,
  ): ActiveWorkout =>
    ({
      step,
      blocks: [
        {
          block: { id: 'b' },
          exercise: { type },
          sets: [{ id: 's', targetTimeSec }],
        },
      ],
    }) as unknown as ActiveWorkout;

  it('maps a running time-based Set with a Target', () => {
    expect(targetInputOf(activeWith(running, 'time', 40))).toEqual({
      setId: 's',
      leadInEndsAt: sec(30),
      targetTimeSec: 40,
    });
  });
  it('is null for a rep-based Set and for a Set without a Target', () => {
    expect(targetInputOf(activeWith(running, 'reps', null))).toBeNull();
    expect(targetInputOf(activeWith(running, 'time', null))).toBeNull();
  });
  it('is null for the other steps', () => {
    const steps: WorkoutStep[] = [
      { kind: 'ready', blockId: 'b' },
      { kind: 'resting', blockId: 'b', setId: 's', endedAt: sec(50), plannedRestSec: 90 },
      { kind: 'picking' },
    ];
    for (const step of steps) expect(targetInputOf(activeWith(step, 'time', 40))).toBeNull();
  });
});
