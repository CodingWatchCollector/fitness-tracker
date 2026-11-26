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

function setDetailParts(set: WorkoutSet): string[] {
  const parts = extraTexts(set.extras);
  if (set.rir !== null) parts.push(strings.details.rir.line[set.rir]);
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
              const parts = setDetailParts(set);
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
