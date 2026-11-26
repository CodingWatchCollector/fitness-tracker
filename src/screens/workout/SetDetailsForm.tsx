import { useState } from 'react';
import {
  EXTRA_KINDS,
  RIR_VALUES,
  type ActiveBlock,
  type ActiveWorkout,
  type ExtraKind,
  type Rir,
} from '../../data';
import { strings } from '../../strings';
import { Button } from '../../ui/Button';
import { REPS_MAX } from '../../workout/machine';
import {
  EXTRA_COUNT_MAX,
  EXTRA_HOLD_MAX_SEC,
  SET_NOTE_MAX,
  detailsPrefill,
  type Extra,
  type SetDetailsInput,
} from '../../workout/setDetails';
import { extraTexts } from './SetLog';
import { Stepper } from './Stepper';

const HOLD_STEP_SEC = 5;

type Amounts = Record<ExtraKind, number>;

const stepOf = (kind: ExtraKind) => (kind === 'hold' ? HOLD_STEP_SEC : 1);
const maxOf = (kind: ExtraKind) => (kind === 'hold' ? EXTRA_HOLD_MAX_SEC : EXTRA_COUNT_MAX);

function RepsStepper({
  label,
  less,
  more,
  value,
  onChange,
}: {
  label: string;
  less: string;
  more: string;
  value: number;
  onChange(value: number): void;
}) {
  return (
    <Stepper
      outputLabel={label}
      display={String(value)}
      lessLabel={less}
      moreLabel={more}
      lessDisabled={value <= 0}
      moreDisabled={value >= REPS_MAX}
      onLess={() => onChange(Math.max(0, value - 1))}
      onMore={() => onChange(Math.min(REPS_MAX, value + 1))}
    />
  );
}

export function SetDetailsForm({
  active,
  block,
  setId,
  busy,
  suggestion,
  onSave,
}: {
  active: ActiveWorkout;
  block: ActiveBlock;
  setId: string;
  busy: boolean;
  suggestion: number;
  onSave(details: SetDetailsInput): void;
}) {
  const [prefill] = useState(() =>
    detailsPrefill(block.exercise, block.sets, setId, suggestion, active.sidesSuggestion),
  );
  const [reps, setReps] = useState(prefill.reps ?? 0);
  const [left, setLeft] = useState(prefill.repsLeft ?? 0);
  const [right, setRight] = useState(prefill.repsRight ?? 0);
  const [rir, setRir] = useState<Rir | null>(prefill.rir);
  const [amounts, setAmounts] = useState<Amounts>({
    'negatives': 0,
    'partials': 0,
    'assisted reps': 0,
    'hold': 0,
  });
  const [note, setNote] = useState(prefill.note);

  const unilateral = block.exercise.unilateral;
  const included = EXTRA_KINDS.filter((kind) => amounts[kind] > 0);
  const extras: Extra[] = included.map((kind) => ({ kind, amount: amounts[kind] }));

  const save = () => {
    onSave({
      reps: unilateral ? null : reps,
      repsLeft: unilateral ? left : null,
      repsRight: unilateral ? right : null,
      extras,
      rir,
      load: null,
      tagLabels: [],
      note,
    });
  };

  return (
    <div className="set-details">
      {unilateral ? (
        <>
          <RepsStepper
            label={strings.details.repsLeft}
            less={strings.details.leftLess}
            more={strings.details.leftMore}
            value={left}
            onChange={setLeft}
          />
          <RepsStepper
            label={strings.details.repsRight}
            less={strings.details.rightLess}
            more={strings.details.rightMore}
            value={right}
            onChange={setRight}
          />
        </>
      ) : (
        <RepsStepper
          label={strings.workout.reps}
          less={strings.workout.repsLess}
          more={strings.workout.repsMore}
          value={reps}
          onChange={setReps}
        />
      )}
      <div role="group" aria-label={strings.details.rir.label} className="rir-row">
        {RIR_VALUES.map((value) => (
          <Button
            key={value}
            type="button"
            className="button secondary"
            aria-pressed={rir === value}
            onClick={() => setRir(rir === value ? null : value)}
          >
            {strings.details.rir.value[value]}
          </Button>
        ))}
      </div>
      <details className="disclosure">
        <summary>
          {strings.details.extras.summary}
          {extras.length > 0 && (
            <span className="summary-value">
              {extraTexts(extras).join(strings.details.separator)}
            </span>
          )}
        </summary>
        {EXTRA_KINDS.map((kind) => (
          <Stepper
            key={kind}
            outputLabel={strings.details.extras.kind[kind]}
            display={String(amounts[kind])}
            lessLabel={strings.details.extras.less[kind]}
            moreLabel={strings.details.extras.more[kind]}
            lessDisabled={amounts[kind] <= 0}
            moreDisabled={amounts[kind] >= maxOf(kind)}
            onLess={() =>
              setAmounts({ ...amounts, [kind]: Math.max(0, amounts[kind] - stepOf(kind)) })
            }
            onMore={() =>
              setAmounts({
                ...amounts,
                [kind]: Math.min(maxOf(kind), amounts[kind] + stepOf(kind)),
              })
            }
          />
        ))}
      </details>
      <details className="disclosure">
        <summary>{strings.details.note}</summary>
        <textarea
          aria-label={strings.details.note}
          maxLength={SET_NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </details>
      <Button type="button" className="button primary" disabled={busy} onClick={save}>
        {strings.workout.save}
      </Button>
    </div>
  );
}
