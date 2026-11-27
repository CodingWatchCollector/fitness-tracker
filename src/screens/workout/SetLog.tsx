import { EXTRA_KINDS, isSetSaved, type ActiveWorkout, type WorkoutSet } from '../../data';
import { strings } from '../../strings';

function setMainLine(n: number, set: WorkoutSet): string {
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

export function SetLog({ active }: { active: ActiveWorkout }) {
  const groups = active.blocks
    .map(({ block, exercise, sets }) => ({
      id: block.id,
      name: exercise.name,
      saved: sets.filter(isSetSaved),
    }))
    .filter((g) => g.saved.length > 0);
  if (groups.length === 0) return null;
  return (
    <section aria-labelledby="set-log-title" className="set-log">
      <h2 id="set-log-title" tabIndex={-1}>
        {strings.setLog.title}
      </h2>
      {groups.map((group) => (
        <div key={group.id}>
          <h3>{strings.setLog.group(group.name)}</h3>
          <ul className="set-lines">
            {group.saved.map((set, i) => {
              const parts = setDetailParts(set, active.refs);
              return (
                <li key={set.id}>
                  <span>{setMainLine(i + 1, set)}</span>
                  {parts.length > 0 && (
                    <span className="set-detail">{parts.join(strings.details.separator)}</span>
                  )}
                  {set.note !== '' && <p className="set-note">{set.note}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
