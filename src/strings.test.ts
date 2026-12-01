// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { strings } from './strings';

describe('strings', () => {
  it('formats clock values', () => {
    const inputs = [0, 5, 59, 60, 754, 3599, 3600, 3723, 36000];
    expect(inputs.map(strings.clock)).toEqual([
      '0:00',
      '0:05',
      '0:59',
      '1:00',
      '12:34',
      '59:59',
      '1:00:00',
      '1:02:03',
      '10:00:00',
    ]);
  });

  it('pluralises Set lines', () => {
    expect(strings.workout.setLine(1, 12)).toBe('Set 1: 12 reps');
    expect(strings.workout.setLine(2, 1)).toBe('Set 2: 1 rep');
    expect(strings.workout.setLine(3, 0)).toBe('Set 3: 0 reps');
  });

  it('keeps one entry per rest phase and end-block context', () => {
    expect(strings.workout.restPhase.countdown).toBe('Rest');
    expect(strings.workout.restPhase.overtime).toBe('Overtime');
    expect(strings.workout.overtime('0:05')).toBe('+0:05');
    expect(strings.workout.endBlock.ready).not.toBe(strings.workout.endBlock.resting);
  });

  it('formats Equipment item text', () => {
    expect(strings.home.equipment).toBe('Equipment items');
    expect(strings.equipment.nominal(15)).toBe('15 kg');
    expect(strings.equipment.nominal(7.5)).toBe('7.5 kg');
    expect(strings.equipment.deleted('Red band')).toBe('Red band (deleted)');
    expect(strings.equipment.edit('Red band')).toBe('Edit Red band');
    expect(strings.equipment.delete('Red band')).toBe('Delete Red band');
    expect(strings.equipment.deleteDialog.title('Red band')).toBe('Delete Red band?');
  });

  it('keeps the Workout Note strings', () => {
    expect(strings.workoutNote).toEqual({
      summary: 'Workout Note',
      label: 'Workout Note',
      save: 'Save note',
      saved: 'Note saved.',
    });
  });

  it('formats Extra amounts per kind', () => {
    const a = strings.details.extras.amount;
    expect(a.negatives(1)).toBe('1 negative');
    expect(a.negatives(2)).toBe('2 negatives');
    expect(a.partials(1)).toBe('1 partial');
    expect(a.partials(2)).toBe('2 partials');
    expect(a['assisted reps'](1)).toBe('1 assisted rep');
    expect(a['assisted reps'](2)).toBe('2 assisted reps');
    expect(a.hold(5)).toBe('5 s hold');
  });

  it('keeps one label per Extra kind', () => {
    const e = strings.details.extras;
    expect(e.summary).toBe('Extras');
    expect(e.kind).toEqual({
      'negatives': 'Negatives',
      'partials': 'Partials',
      'assisted reps': 'Assisted reps',
      'hold': 'Hold',
    });
    expect(e.less).toEqual({
      'negatives': 'Fewer negatives',
      'partials': 'Fewer partials',
      'assisted reps': 'Fewer assisted reps',
      'hold': 'Shorter hold',
    });
    expect(e.more).toEqual({
      'negatives': 'More negatives',
      'partials': 'More partials',
      'assisted reps': 'More assisted reps',
      'hold': 'Longer hold',
    });
  });

  it('keeps one text per RIR value', () => {
    const r = strings.details.rir;
    expect(r.label).toBe('RIR');
    expect([0, 1, 2, 3].map((v) => r.value[v as 0 | 1 | 2 | 3])).toEqual(['0', '1', '2', '3+']);
    expect([0, 1, 2, 3].map((v) => r.line[v as 0 | 1 | 2 | 3])).toEqual([
      'RIR 0',
      'RIR 1',
      'RIR 2',
      'RIR 3+',
    ]);
  });

  it('formats the Set details and Sets log text', () => {
    const d = strings.details;
    expect(strings.workout.setLineSides(1, 5, 6)).toBe('Set 1: 5 left, 6 right');
    expect(strings.setLog.title).toBe('Sets');
    expect(strings.setLog.group('Push-up')).toBe('Push-up Sets');
    expect(d.separator).toBe(' \u00b7 ');
    expect([d.repsLeft, d.repsRight, d.leftLess, d.leftMore, d.rightLess, d.rightMore]).toEqual([
      'Left reps',
      'Right reps',
      'Fewer left reps',
      'More left reps',
      'Fewer right reps',
      'More right reps',
    ]);
    expect(d.note).toBe('Note');
  });

  it('keeps one Load text per direction and per kind of Load', () => {
    const l = strings.details.load;
    expect(l.direction.harder).toBe('Harder (added load)');
    expect(l.direction.easier).toBe('Easier (assistance)');
    expect(l.line.kg.harder(10)).toBe('10 kg added');
    expect(l.line.kg.easier(10)).toBe('10 kg assist');
    expect(l.line.item.harder('Red band')).toBe('Red band added');
    expect(l.line.item.easier('Red band')).toBe('Red band assist');
  });

  it('formats the Tag and unavailable texts', () => {
    expect(strings.details.tags.remove('not clean')).toBe('Remove tag not clean');
    expect(strings.details.unavailable).toBe('Could not load. You can still save the Set.');
  });
});

describe('edit Set strings', () => {
  it('formats the row, title and confirmation texts', () => {
    expect(strings.setLog.edit(2, 'Push-up')).toBe('Edit Set 2 of Push-up');
    expect(strings.editSet.title(2, 'Push-up')).toBe('Set 2 of Push-up');
    expect(strings.editSet.confirmTitle(2, 'Push-up')).toBe('Delete Set 2 of Push-up?');
  });
});
