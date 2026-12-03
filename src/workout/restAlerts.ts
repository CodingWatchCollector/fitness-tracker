import type { WorkoutStep } from './machine';

export const REST_WARNING_MS = 10_000;
export const ALERT_LATE_MS = 2_000;
export const FLASH_LATE_MAX_MS = 60_000;
export const FLASH_MS = 1_000;

export type RestStage = 'counting' | 'warning' | 'ended';

export interface RestInput {
  setId: string;
  endedAt: number;
  plannedRestSec: number;
}

export interface RestAlert {
  kind: 'warning' | 'end';
  audible: boolean;
  flash: boolean;
}

const RANK: Record<RestStage, number> = { counting: 0, warning: 1, ended: 2 };

export function restStage(endedAt: number, plannedRestSec: number, now: number): RestStage {
  const remaining = plannedRestSec * 1000 - Math.max(0, now - endedAt);
  if (remaining > REST_WARNING_MS) return 'counting';
  return remaining > 0 ? 'warning' : 'ended';
}

export function restAlertDue(
  previous: RestStage,
  endedAt: number,
  plannedRestSec: number,
  now: number,
): RestAlert | null {
  const stage = restStage(endedAt, plannedRestSec, now);
  if (RANK[stage] <= RANK[previous]) return null;
  const kind = stage === 'ended' ? 'end' : 'warning';
  const endAt = endedAt + plannedRestSec * 1000;
  const lateMs = now - (kind === 'end' ? endAt : endAt - REST_WARNING_MS);
  return {
    kind,
    audible: lateMs <= ALERT_LATE_MS,
    flash: kind === 'end' && lateMs <= FLASH_LATE_MAX_MS,
  };
}

export function restInputOf(step: WorkoutStep): RestInput | null {
  if (step.kind !== 'reps-pending' && step.kind !== 'resting') return null;
  return { setId: step.setId, endedAt: step.endedAt, plannedRestSec: step.plannedRestSec };
}

export type LeadInMark = 'none' | 3 | 2 | 1 | 'end';

export interface LeadInInput {
  setId: string;
  startedAt: number;
  leadInEndsAt: number;
}

const MARK_RANK: Record<LeadInMark, number> = { none: 0, 3: 1, 2: 2, 1: 3, end: 4 };
const TICK_MARKS = [3, 2, 1] as const;

export function leadInMarkAt(startedAt: number, leadInEndsAt: number, now: number): LeadInMark {
  if (leadInEndsAt <= startedAt) return 'none';
  if (now >= leadInEndsAt) return 'end';
  let mark: LeadInMark = 'none';
  for (const n of TICK_MARKS) {
    const at = leadInEndsAt - n * 1000;
    if (at >= startedAt && at <= now) mark = n;
  }
  return mark;
}

export function leadInAlertDue(
  previous: LeadInMark,
  startedAt: number,
  leadInEndsAt: number,
  now: number,
): { kind: 'tick' | 'end'; mark: LeadInMark; audible: boolean } | null {
  const mark = leadInMarkAt(startedAt, leadInEndsAt, now);
  if (MARK_RANK[mark] <= MARK_RANK[previous]) return null;
  const markAt = mark === 'end' ? leadInEndsAt : leadInEndsAt - (mark as number) * 1000;
  return { kind: mark === 'end' ? 'end' : 'tick', mark, audible: now - markAt <= ALERT_LATE_MS };
}

export function leadInInputOf(step: WorkoutStep): LeadInInput | null {
  if (step.kind !== 'set-running') return null;
  return { setId: step.setId, startedAt: step.startedAt, leadInEndsAt: step.leadInEndsAt };
}
