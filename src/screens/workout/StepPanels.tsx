import { useNow } from '../../app/clock';
import type { ActiveBlock, ActiveWorkout } from '../../data';
import { strings } from '../../strings';
import { Button } from '../../ui/Button';
import {
  TARGET_TIME_MAX_SEC,
  TARGET_TIME_STEP_SEC,
  elapsedSec,
  restView,
  setTimerView,
  targetView,
} from '../../workout/machine';
import type { SetDetailsInput } from '../../workout/setDetails';
import { SetDetailsForm } from './SetDetailsForm';
import { Stepper } from './Stepper';

const REST_MAX_UI_SEC = 600;
const REST_STEP_SEC = 15;

export function OverallTimer({ startedAt }: { startedAt: number }) {
  const now = useNow();
  return (
    <span role="timer" className="timer" aria-label={strings.workout.overallTimer}>
      {strings.clock(elapsedSec(startedAt, now))}
    </span>
  );
}

function SetTimer({ phase, seconds }: { phase: 'lead-in' | 'running'; seconds: number }) {
  const label = phase === 'lead-in' ? strings.workout.leadIn : strings.workout.setTimer;
  return (
    <span role="timer" className="timer timer-large" aria-label={label}>
      {strings.clock(seconds)}
    </span>
  );
}

function RestTimer({ endedAt, plannedRestSec }: { endedAt: number; plannedRestSec: number }) {
  const now = useNow();
  const { phase, seconds } = restView(endedAt, plannedRestSec, now);
  const text = strings.clock(seconds);
  return (
    <div className={`rest-timer rest-${phase}`}>
      <span className="rest-label">{strings.workout.restPhase[phase]}</span>
      <span role="timer" className="timer timer-large" aria-label={strings.workout.restTimer}>
        {phase === 'overtime' ? strings.workout.overtime(text) : text}
      </span>
    </div>
  );
}

function PlannedRestStepper({
  value,
  busy,
  onChange,
}: {
  value: number;
  busy: boolean;
  onChange(sec: number): void;
}) {
  return (
    <Stepper
      outputLabel={strings.workout.plannedRest}
      display={strings.clock(value)}
      lessLabel={strings.workout.restLess}
      moreLabel={strings.workout.restMore}
      lessDisabled={busy || value <= 0}
      moreDisabled={busy || value >= REST_MAX_UI_SEC}
      onLess={() => onChange(Math.max(0, value - REST_STEP_SEC))}
      onMore={() => onChange(Math.min(REST_MAX_UI_SEC, value + REST_STEP_SEC))}
    />
  );
}

function TargetTimeStepper({
  value,
  busy,
  onChange,
}: {
  value: number;
  busy: boolean;
  onChange(sec: number): void;
}) {
  return (
    <Stepper
      outputLabel={strings.workout.targetTime}
      display={value > 0 ? strings.clock(value) : strings.none}
      lessLabel={strings.workout.targetLess}
      moreLabel={strings.workout.targetMore}
      lessDisabled={busy || value <= 0}
      moreDisabled={busy || value >= TARGET_TIME_MAX_SEC}
      onLess={() => onChange(Math.max(0, value - TARGET_TIME_STEP_SEC))}
      onMore={() => onChange(Math.min(TARGET_TIME_MAX_SEC, value + TARGET_TIME_STEP_SEC))}
    />
  );
}

function BlockTargetStepper({
  block,
  busy,
  onChange,
}: PanelProps & { onChange(sec: number): void }) {
  if (block.exercise.type !== 'time') return null;
  return (
    <TargetTimeStepper value={block.block.targetTimeSec ?? 0} busy={busy} onChange={onChange} />
  );
}

function TargetLine({
  leadInEndsAt,
  targetTimeSec,
  now,
}: {
  leadInEndsAt: number;
  targetTimeSec: number | null;
  now: number;
}) {
  const view = targetView(leadInEndsAt, targetTimeSec, now);
  if (view.kind === 'none') return null;
  if (view.kind === 'before') {
    return (
      <p className="rest-label">{strings.workout.targetLine(strings.clock(view.targetSec))}</p>
    );
  }
  return (
    <p className="rest-label">
      {strings.workout.targetOver}{' '}
      <span role="timer" aria-label={strings.workout.overTargetTimer}>
        {strings.workout.overtime(strings.clock(view.overSec))}
      </span>
    </p>
  );
}

interface PanelProps {
  block: ActiveBlock;
  busy: boolean;
}

export function ReadyPanel({
  block,
  busy,
  onStart,
  onEndBlock,
  onPlannedRest,
  onTargetTime,
}: PanelProps & {
  onStart(): void;
  onEndBlock(): void;
  onPlannedRest(sec: number): void;
  onTargetTime(sec: number): void;
}) {
  return (
    <section>
      <h2 id="step-heading" tabIndex={-1}>
        {block.exercise.name}
      </h2>
      <PlannedRestStepper value={block.block.plannedRestSec} busy={busy} onChange={onPlannedRest} />
      <BlockTargetStepper block={block} busy={busy} onChange={onTargetTime} />
      <Button type="button" className="button primary" disabled={busy} onClick={onStart}>
        {strings.workout.start}
      </Button>
      <Button type="button" className="button secondary" disabled={busy} onClick={onEndBlock}>
        {strings.workout.endBlock.ready}
      </Button>
    </section>
  );
}

export function SetRunningPanel({
  block,
  busy,
  setNumber,
  leadInEndsAt,
  targetTimeSec,
  onDone,
}: PanelProps & {
  setNumber: number;
  leadInEndsAt: number;
  targetTimeSec: number | null;
  onDone(): void;
}) {
  const now = useNow();
  const { phase, seconds } = setTimerView(leadInEndsAt, now);
  return (
    <section>
      <h2 id="step-heading" tabIndex={-1}>
        {block.exercise.name}
      </h2>
      <h3>{strings.workout.setHeading(setNumber)}</h3>
      <SetTimer phase={phase} seconds={seconds} />
      {phase === 'running' && (
        <TargetLine leadInEndsAt={leadInEndsAt} targetTimeSec={targetTimeSec} now={now} />
      )}
      {phase === 'running' && (
        <Button type="button" className="button primary" disabled={busy} onClick={onDone}>
          {block.exercise.type === 'time' ? strings.workout.stop : strings.workout.done}
        </Button>
      )}
    </section>
  );
}

export function RepsPanel({
  active,
  block,
  busy,
  setId,
  setNumber,
  suggestion,
  endedAt,
  onSave,
  onPlannedRest,
}: PanelProps & {
  active: ActiveWorkout;
  setId: string;
  setNumber: number;
  suggestion: number;
  endedAt: number;
  onSave(details: SetDetailsInput): void;
  onPlannedRest(sec: number): void;
}) {
  return (
    <section>
      <h2 id="step-heading" tabIndex={-1}>
        {block.exercise.name}
      </h2>
      <h3>{strings.workout.setHeading(setNumber)}</h3>
      <RestTimer endedAt={endedAt} plannedRestSec={block.block.plannedRestSec} />
      <SetDetailsForm
        key={setId}
        active={active}
        block={block}
        setId={setId}
        busy={busy}
        suggestion={suggestion}
        onSave={onSave}
      />
      <PlannedRestStepper value={block.block.plannedRestSec} busy={busy} onChange={onPlannedRest} />
    </section>
  );
}

export function RestPanel({
  block,
  busy,
  endedAt,
  onStart,
  onEndBlock,
  onPlannedRest,
  onTargetTime,
}: PanelProps & {
  endedAt: number;
  onStart(): void;
  onEndBlock(): void;
  onPlannedRest(sec: number): void;
  onTargetTime(sec: number): void;
}) {
  return (
    <section>
      <h2 id="step-heading" tabIndex={-1}>
        {block.exercise.name}
      </h2>
      <RestTimer endedAt={endedAt} plannedRestSec={block.block.plannedRestSec} />
      <PlannedRestStepper value={block.block.plannedRestSec} busy={busy} onChange={onPlannedRest} />
      <BlockTargetStepper block={block} busy={busy} onChange={onTargetTime} />
      <Button type="button" className="button primary" disabled={busy} onClick={onStart}>
        {strings.workout.start}
      </Button>
      <Button type="button" className="button secondary" disabled={busy} onClick={onEndBlock}>
        {strings.workout.endBlock.resting}
      </Button>
    </section>
  );
}
