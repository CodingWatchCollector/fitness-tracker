// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  leadInEndsAt,
  loggedTimeUnderLoad,
  setTimerView,
  timeUnderLoadSec,
  type WorkoutStep,
} from './machine';
import { leadInAlertDue, leadInInputOf, leadInMarkAt } from './restAlerts';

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
