import { useNow } from '../../app/clock';
import type { ActiveBlock, ActiveWorkout } from '../../data';
import { strings } from '../../strings';
import { Button } from '../../ui/Button';
import { elapsedSec, restView, setTimerView } from '../../workout/machine';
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
}: PanelProps & { onStart(): void; onEndBlock(): void; onPlannedRest(sec: number): void }) {
  return (
    <section>
      <h2 id="step-heading" tabIndex={-1}>
        {block.exercise.name}
      </h2>
      <PlannedRestStepper value={block.block.plannedRestSec} busy={busy} onChange={onPlannedRest} />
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
  onDone,
}: PanelProps & { setNumber: number; leadInEndsAt: number; onDone(): void }) {
  const { phase, seconds } = setTimerView(leadInEndsAt, useNow());
  return (
    <section>
      <h2 id="step-heading" tabIndex={-1}>
        {block.exercise.name}
      </h2>
      <h3>{strings.workout.setHeading(setNumber)}</h3>
      <SetTimer phase={phase} seconds={seconds} />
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
}: PanelProps & {
  endedAt: number;
  onStart(): void;
  onEndBlock(): void;
  onPlannedRest(sec: number): void;
}) {
  return (
    <section>
      <h2 id="step-heading" tabIndex={-1}>
        {block.exercise.name}
      </h2>
      <RestTimer endedAt={endedAt} plannedRestSec={block.block.plannedRestSec} />
      <PlannedRestStepper value={block.block.plannedRestSec} busy={busy} onChange={onPlannedRest} />
      <Button type="button" className="button primary" disabled={busy} onClick={onStart}>
        {strings.workout.start}
      </Button>
      <Button type="button" className="button secondary" disabled={busy} onClick={onEndBlock}>
        {strings.workout.endBlock.resting}
      </Button>
    </section>
  );
}
