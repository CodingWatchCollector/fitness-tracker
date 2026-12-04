import { useEffect, useRef, useState } from 'react';
import {
  EXTRA_KINDS,
  isSetSaved,
  type ActiveBlock,
  type ActiveWorkout,
  type WorkoutSet,
} from '../../data';
import type { useActiveWorkout } from '../../app/useActiveWorkout';
import { strings } from '../../strings';
import { Button } from '../../ui/Button';
import { loggedTimeUnderLoad } from '../../workout/machine';
import { EditSetDialog } from './EditSetDialog';

function setMainLine(n: number, set: WorkoutSet, timeBased: boolean): string {
  if (timeBased) return strings.workout.setLineDuration(n, set.durationSec ?? 0);
  if (set.repsLeft !== null && set.repsRight !== null) {
    return strings.workout.setLineSides(n, set.repsLeft, set.repsRight);
  }
  return strings.workout.setLine(n, set.reps ?? 0);
}

export function extraTexts(extras: WorkoutSet['extras']): string[] {
  return EXTRA_KINDS.flatMap((kind) => {
    const extra = extras.find((e) => e.kind === kind);
    return extra ? [strings.details.extras.amount[kind](extra.amount)] : [];
  });
}

function loadText(load: NonNullable<WorkoutSet['load']>, refs: ActiveWorkout['refs']) {
  const { kg, equipmentItemId, direction } = load;
  if (kg !== null) return strings.details.load.line.kg[direction](kg);
  const item = equipmentItemId === null ? undefined : refs.equipmentItems[equipmentItemId];
  if (!item) return undefined;
  const name = item.deletedAt === null ? item.name : strings.equipment.deleted(item.name);
  return strings.details.load.line.item[direction](name);
}

function setDetailParts(set: WorkoutSet, refs: ActiveWorkout['refs']): string[] {
  const parts = extraTexts(set.extras);
  if (set.rir !== null) parts.push(strings.details.rir.line[set.rir]);
  const load = set.load ? loadText(set.load, refs) : undefined;
  if (load !== undefined) parts.push(load);
  for (const id of set.tagIds) {
    const tag = refs.tags[id];
    if (tag) parts.push(tag.label);
  }
  return parts;
}

type Run = ReturnType<typeof useActiveWorkout>['run'];
type Edit = ReturnType<typeof useActiveWorkout>['edit'];

function SetRow({
  active,
  block,
  set,
  n,
  run,
  edit,
  pending,
}: {
  active: ActiveWorkout;
  block: ActiveBlock;
  set: WorkoutSet;
  n: number;
  run: Run;
  edit: Edit;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) buttonRef.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const parts = setDetailParts(set, active.refs);
  const underLoad = block.exercise.type === 'rep' ? loggedTimeUnderLoad(set) : null;
  return (
    <li data-set-id={set.id}>
      <Button
        type="button"
        className="set-row"
        ref={buttonRef}
        aria-label={strings.setLog.edit(n, block.exercise.name)}
        onClick={() => setOpen(true)}
      >
        <span>{setMainLine(n, set, block.exercise.type === 'time')}</span>
        {underLoad !== null && (
          <span className="set-detail">{strings.workout.timeUnderLoad(underLoad)}</span>
        )}
        {parts.length > 0 && (
          <span className="set-detail">{parts.join(strings.details.separator)}</span>
        )}
      </Button>
      {set.note !== '' && <p className="set-note">{set.note}</p>}
      <EditSetDialog
        open={open}
        onClose={() => setOpen(false)}
        active={active}
        block={block}
        set={set}
        n={n}
        run={run}
        edit={edit}
        pending={pending}
      />
    </li>
  );
}

export function SetLog({
  active,
  run,
  edit,
  pending,
}: {
  active: ActiveWorkout;
  run: Run;
  edit: Edit;
  pending: boolean;
}) {
  const groups = active.blocks
    .map((block) => ({ block, saved: block.sets.filter(isSetSaved) }))
    .filter((g) => g.saved.length > 0);
  if (groups.length === 0) return null;
  return (
    <section aria-labelledby="set-log-title" className="set-log">
      <h2 id="set-log-title" tabIndex={-1}>
        {strings.setLog.title}
      </h2>
      {groups.map(({ block, saved }) => (
        <div key={block.block.id}>
          <h3>{strings.setLog.group(block.exercise.name)}</h3>
          <ul className="set-lines">
            {saved.map((set, i) => (
              <SetRow
                key={set.id}
                active={active}
                block={block}
                set={set}
                n={i + 1}
                run={run}
                edit={edit}
                pending={pending}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
