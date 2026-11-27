import { useId, useState } from 'react';
import {
  EXTRA_KINDS,
  RIR_VALUES,
  type ActiveBlock,
  type ActiveWorkout,
  isValidKg,
  labelKey,
  normalizeLabel,
  type EquipmentItem,
  type ExtraKind,
  type LoadDirection,
  type Rir,
  type Tag,
} from '../../data';
import { useDataStore } from '../../app/DataStoreContext';
import { useStoreQuery } from '../../app/useStoreQuery';
import { strings } from '../../strings';
import { Button } from '../../ui/Button';
import { REPS_MAX } from '../../workout/machine';
import {
  EXTRA_COUNT_MAX,
  EXTRA_HOLD_MAX_SEC,
  SET_NOTE_MAX,
  TAGS_PER_SET_MAX,
  TAG_LABEL_MAX,
  detailsPrefill,
  type Extra,
  type SetDetailsInput,
} from '../../workout/setDetails';
import { extraTexts } from './SetLog';
import { Stepper } from './Stepper';

const HOLD_STEP_SEC = 5;

type Amounts = Record<ExtraKind, number>;

const SUGGESTIONS_MAX = 8;

type LoadKind = 'none' | 'kg' | 'item';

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
  const { store } = useDataStore();
  const equipment = useStoreQuery(() => store.equipment.list(), [store]);
  const tagList = useStoreQuery(() => store.tags.list(), [store]);
  const radioName = useId();
  const itemSelectId = useId();
  const tagInputId = useId();
  const [prefill] = useState(() =>
    detailsPrefill(
      block.exercise,
      block.sets,
      setId,
      suggestion,
      active.sidesSuggestion,
      active.refs,
    ),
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
  const [loadKind, setLoadKind] = useState<LoadKind>(
    prefill.load === null ? 'none' : prefill.load.kg !== null ? 'kg' : 'item',
  );
  const initialDirection = prefill.load?.direction ?? block.exercise.defaultLoadDirection;
  const [direction, setDirection] = useState<LoadDirection>(initialDirection);
  const [kgText, setKgText] = useState(prefill.load?.kg == null ? '' : String(prefill.load.kg));
  const [pickedItemId, setPickedItemId] = useState<string | null>(
    prefill.load?.equipmentItemId ?? null,
  );
  const [loadInvalid, setLoadInvalid] = useState(false);
  const [chips, setChips] = useState<string[]>([]);
  const [tagText, setTagText] = useState('');

  const unilateral = block.exercise.unilateral;
  const included = EXTRA_KINDS.filter((kind) => amounts[kind] > 0);
  const extras: Extra[] = included.map((kind) => ({ kind, amount: amounts[kind] }));

  const prefilledItem =
    prefill.load?.equipmentItemId == null
      ? undefined
      : active.refs.equipmentItems[prefill.load.equipmentItemId];
  const itemOptions: EquipmentItem[] = [
    ...(equipment.kind === 'ready' ? equipment.value : []),
    ...(prefilledItem &&
    !(equipment.kind === 'ready' && equipment.value.some((e) => e.id === prefilledItem.id))
      ? [prefilledItem]
      : []),
  ].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  const selectedItem =
    itemOptions.find((e) => e.id === pickedItemId) ??
    (pickedItemId === null ? itemOptions[0] : undefined);
  const kg = Number(kgText);
  const kgValid = isValidKg(kg);

  const chooseLoadKind = (next: LoadKind) => {
    if (next === 'item' && equipment.kind !== 'ready') return;
    if (loadKind === 'none' && next !== 'none') setDirection(initialDirection);
    setLoadKind(next);
  };

  const loadLine =
    loadKind === 'kg' && kgValid
      ? strings.details.load.line.kg[direction](kg)
      : loadKind === 'item' && selectedItem
        ? strings.details.load.line.item[direction](selectedItem.name)
        : null;

  const liveTags: Tag[] = tagList.kind === 'ready' ? tagList.value : [];
  const chipKeys = new Set(chips.map(labelKey));
  const typedKey = labelKey(tagText);
  const matching = liveTags
    .filter((t) => !chipKeys.has(labelKey(t.label)) && labelKey(t.label).includes(typedKey))
    .slice(0, SUGGESTIONS_MAX);
  const chipsFull = chips.length >= TAGS_PER_SET_MAX;

  const addTag = (raw: string) => {
    setTagText('');
    const label = normalizeLabel(raw);
    if (label === '' || chipsFull || chipKeys.has(labelKey(label))) return;
    const known = liveTags.find((t) => labelKey(t.label) === labelKey(label));
    setChips([...chips, known ? known.label : label]);
  };

  const save = () => {
    let load: SetDetailsInput['load'] = null;
    if (loadKind === 'kg') {
      if (!kgValid) {
        setLoadInvalid(true);
        return;
      }
      load = { kg, equipmentItemId: null, direction };
    } else if (loadKind === 'item') {
      if (!selectedItem) {
        setLoadInvalid(true);
        return;
      }
      load = { kg: null, equipmentItemId: selectedItem.id, direction };
    }
    setLoadInvalid(false);
    onSave({
      reps: unilateral ? null : reps,
      repsLeft: unilateral ? left : null,
      repsRight: unilateral ? right : null,
      extras,
      rir,
      load,
      tagLabels: chips,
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
        <summary>
          {strings.details.load.summary}
          {loadLine !== null && <span className="summary-value">{loadLine}</span>}
        </summary>
        <fieldset className="choice-group">
          {(['none', 'kg', 'item'] as const).map((kind) => (
            <label key={kind}>
              <input
                type="radio"
                name={radioName}
                checked={loadKind === kind}
                aria-disabled={kind === 'item' && equipment.kind !== 'ready' ? true : undefined}
                onChange={() => chooseLoadKind(kind)}
              />
              {strings.details.load[kind]}
            </label>
          ))}
        </fieldset>
        {equipment.kind === 'loading' && <p>{strings.status.loading}</p>}
        {equipment.kind === 'error' && <p>{strings.details.unavailable}</p>}
        {loadKind === 'kg' && (
          <label className="field">
            {strings.details.load.kgInput}
            <input
              type="number"
              inputMode="decimal"
              step="0.5"
              value={kgText}
              onChange={(e) => setKgText(e.target.value)}
            />
          </label>
        )}
        {loadKind === 'item' &&
          (itemOptions.length === 0 ? (
            equipment.kind === 'ready' && <p>{strings.details.load.noItems}</p>
          ) : (
            <div className="field">
              <label htmlFor={itemSelectId}>{strings.details.load.itemSelect}</label>
              <select
                id={itemSelectId}
                value={selectedItem?.id ?? ''}
                onChange={(e) => setPickedItemId(e.target.value)}
              >
                {itemOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          ))}
        {loadKind !== 'none' && (
          <fieldset className="choice-group">
            <legend>{strings.details.load.direction.label}</legend>
            {(['harder', 'easier'] as const).map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name={`${radioName}-direction`}
                  checked={direction === value}
                  onChange={() => setDirection(value)}
                />
                {strings.details.load.direction[value]}
              </label>
            ))}
          </fieldset>
        )}
      </details>
      <details className="disclosure">
        <summary>
          {strings.details.tags.summary}
          {chips.length > 0 && (
            <span className="summary-value">{chips.join(strings.details.separator)}</span>
          )}
        </summary>
        <div className="tag-chips">
          {chips.map((label) => (
            <Button
              key={labelKey(label)}
              type="button"
              className="button secondary tag-chip"
              onClick={() => setChips(chips.filter((c) => c !== label))}
            >
              {strings.details.tags.remove(label)}
            </Button>
          ))}
        </div>
        <div className="tag-entry">
          <label htmlFor={tagInputId}>{strings.details.tags.input}</label>
          <input
            id={tagInputId}
            type="text"
            maxLength={TAG_LABEL_MAX}
            value={tagText}
            onChange={(e) => setTagText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              addTag(tagText);
            }}
          />
          <Button
            type="button"
            className="button secondary"
            disabled={chipsFull}
            onClick={() => addTag(tagText)}
          >
            {strings.details.tags.add}
          </Button>
        </div>
        {tagList.kind === 'loading' && <p>{strings.status.loading}</p>}
        {tagList.kind === 'error' && <p>{strings.details.unavailable}</p>}
        <ul aria-label={strings.details.tags.suggestions} className="tag-suggestions">
          {matching.map((tag) => (
            <li key={tag.id}>
              <Button
                type="button"
                className="button secondary"
                disabled={chipsFull}
                onClick={() => addTag(tag.label)}
              >
                {tag.label}
              </Button>
            </li>
          ))}
        </ul>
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
      {loadInvalid && <p role="alert">{strings.details.load.invalid}</p>}
      <Button type="button" className="button primary" disabled={busy} onClick={save}>
        {strings.workout.save}
      </Button>
    </div>
  );
}
