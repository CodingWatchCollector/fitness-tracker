import { useState } from 'react';
import type { RunResult } from '../../app/useActiveWorkout';
import { WORKOUT_NOTE_MAX } from '../../data';
import { strings } from '../../strings';
import { Button } from '../../ui/Button';

interface Props {
  note: string;
  onSave(text: string): Promise<RunResult>;
}

export function WorkoutNote({ note, onSave }: Props) {
  const [text, setText] = useState(note);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    const result = await onSave(text);
    setSaving(false);
    setSaved(result.ok);
  };

  return (
    <details className="workout-note">
      <summary>{strings.workoutNote.summary}</summary>
      <textarea
        aria-label={strings.workoutNote.label}
        maxLength={WORKOUT_NOTE_MAX}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setSaved(false);
        }}
      />
      <Button
        className="button secondary"
        disabled={saving}
        onClick={() => {
          save();
        }}
      >
        {strings.workoutNote.save}
      </Button>
      <p role="status">{saved ? strings.workoutNote.saved : ''}</p>
    </details>
  );
}
