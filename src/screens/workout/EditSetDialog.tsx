import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ActiveBlock, ActiveWorkout, WorkoutSet } from '../../data';
import type { RunResult, useActiveWorkout } from '../../app/useActiveWorkout';
import { strings } from '../../strings';
import { Button } from '../../ui/Button';
import type { SetDetailsInput } from '../../workout/setDetails';
import { SetDetailsForm } from './SetDetailsForm';

type Run = ReturnType<typeof useActiveWorkout>['run'];
type Edit = ReturnType<typeof useActiveWorkout>['edit'];
type View = 'form' | 'confirm';

// The row, the log and this dialog can all be gone once the delete lands, so this waits
// for the deleted row to leave the DOM and then reads the DOM instead of holding references.
async function focusAfterDelete(setId: string): Promise<void> {
  for (let i = 0; i < 100 && document.querySelector(`[data-set-id="${setId}"]`); i++) {
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
  }
  const target =
    document.getElementById('set-log-title') ??
    document.getElementById('step-heading') ??
    document.querySelector<HTMLElement>('input[type="search"]');
  target?.focus();
}

function DialogBody({
  active,
  block,
  set,
  n,
  titleId,
  saving,
  pending,
  onClose,
  onSave,
  onDelete,
}: {
  active: ActiveWorkout;
  block: ActiveBlock;
  set: WorkoutSet;
  n: number;
  titleId: string;
  saving: boolean;
  pending: boolean;
  onClose(): void;
  onSave(details: SetDetailsInput): Promise<RunResult>;
  onDelete(): Promise<RunResult>;
}) {
  const formId = useId();
  const [view, setView] = useState<View>('form');
  const [failed, setFailed] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const previous = useRef<View | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    if (view === 'confirm') keepRef.current?.focus();
    else if (previous.current === null) cancelRef.current?.focus();
    else deleteRef.current?.focus();
    previous.current = view;
  }, [view]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const name = block.exercise.name;
  const alert = failed && <p role="alert">{strings.workout.actionFailed}</p>;

  if (view === 'confirm') {
    return (
      <>
        <h2 id={titleId}>{strings.editSet.confirmTitle(n, name)}</h2>
        {alert}
        <Button
          type="button"
          className="button primary"
          disabled={pending}
          onClick={() => {
            setFailed(false);
            onDelete().then((result) => {
              if (!result.ok) setFailed(true);
            });
          }}
        >
          {strings.editSet.confirm}
        </Button>
        <button
          type="button"
          className="button secondary"
          ref={keepRef}
          onClick={() => {
            setFailed(false);
            setView('form');
          }}
        >
          {strings.editSet.keep}
        </button>
      </>
    );
  }

  return (
    <>
      <h2 id={titleId}>{strings.editSet.title(n, name)}</h2>
      <SetDetailsForm
        mode="edit"
        active={active}
        block={block}
        set={set}
        formId={formId}
        onSave={(details) => {
          setFailed(false);
          onSave(details).then((result) => {
            if (!mounted.current) return;
            if (result.ok) onClose();
            else setFailed(true);
          });
        }}
      />
      {alert}
      <Button type="submit" form={formId} className="button primary" disabled={saving}>
        {strings.editSet.save}
      </Button>
      <button type="button" className="button secondary" ref={cancelRef} onClick={onClose}>
        {strings.editSet.cancel}
      </button>
      <Button
        type="button"
        className="button secondary"
        ref={deleteRef}
        disabled={saving || pending}
        onClick={() => setView('confirm')}
      >
        {strings.editSet.delete}
      </Button>
    </>
  );
}

export function EditSetDialog({
  open,
  onClose,
  active,
  block,
  set,
  n,
  run,
  edit,
  pending,
}: {
  open: boolean;
  onClose(): void;
  active: ActiveWorkout;
  block: ActiveBlock;
  set: WorkoutSet;
  n: number;
  run: Run;
  edit: Edit;
  pending: boolean;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const save = async (details: SetDetailsInput): Promise<RunResult> => {
    setSaving(true);
    try {
      return await edit(`set:${set.id}`, (s) => s.workouts.editSet(set.id, details));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (): Promise<RunResult> => {
    const result = await run((s) => s.workouts.deleteSet(set.id));
    if (result.ok) {
      onClose();
      await focusAfterDelete(set.id);
    }
    return result;
  };

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} className="dialog" onClose={onClose}>
      {open && (
        <DialogBody
          active={active}
          block={block}
          set={set}
          n={n}
          titleId={titleId}
          saving={saving}
          pending={pending}
          onClose={onClose}
          onSave={save}
          onDelete={remove}
        />
      )}
    </dialog>
  );
}
