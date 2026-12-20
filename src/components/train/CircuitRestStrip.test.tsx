import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EXERCISES } from '../../data/exercises';
import { CircuitRestStrip } from './CircuitRestStrip';

const bwSquat = EXERCISES.find((e) => e.id === 'bodyweight_squat')!;
const gobletSquat = EXERCISES.find((e) => e.id === 'goblet_squat')!;

describe('CircuitRestStrip', () => {
  it('hides weight steppers for bw_tiered moves and promotes repConfidence to confirmed on tap (Review Focus #4)', () => {
    const onChange = vi.fn();
    render(
      <CircuitRestStrip
        exercise={bwSquat}
        restSecondsLeft={15}
        nextExerciseName="Push-up"
        initialReps={12}
        initialWeightKg={0}
        initialConfidence="unconfirmed"
        onChange={onChange}
        onSkipRest={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Increase weight' })).toBeNull();
    expect(screen.queryByTestId('rest-strip-weight')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Increase reps' }));
    expect(screen.getByTestId('rest-strip-reps').textContent).toBe('13');
    expect(onChange).toHaveBeenCalledWith({
      reps: 13,
      weightKg: 0,
      repConfidence: 'confirmed',
    });
  });

  it('shows weight steppers for external-load moves and increments by weightStepKg', () => {
    const onChange = vi.fn();
    render(
      <CircuitRestStrip
        exercise={gobletSquat}
        restSecondsLeft={18}
        nextExerciseName="Dumbbell RDL"
        initialReps={10}
        initialWeightKg={10}
        initialConfidence="camera_auto"
        weightStepKg={2}
        onChange={onChange}
        onSkipRest={vi.fn()}
      />,
    );

    expect(screen.getByTestId('rest-strip-weight').textContent).toContain('10 kg');
    fireEvent.click(screen.getByRole('button', { name: 'Increase weight' }));
    expect(screen.getByTestId('rest-strip-weight').textContent).toContain('12 kg');
    expect(onChange).toHaveBeenCalledWith({
      reps: 10,
      weightKg: 12,
      repConfidence: 'confirmed',
    });
  });
});
