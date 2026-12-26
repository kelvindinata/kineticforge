import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ExerciseVideoGuide } from './ExerciseVideoGuide';

describe('ExerciseVideoGuide', () => {
  it('renders fallback for exercises without a CC0 video guide', () => {
    render(
      <ExerciseVideoGuide
        id="nonexistent_move"
        title="Unknown Move"
        active
        fallback={<span data-testid="guide-fallback">Fallback</span>}
      />,
    );
    expect(screen.getByTestId('guide-fallback')).toBeTruthy();
    expect(screen.queryByTestId('exercise-video-guide')).toBeNull();
  });

  it('renders fallback cleanly in jsdom without fetching network media', () => {
    render(
      <ExerciseVideoGuide
        id="goblet_squat"
        title="Dumbbell Goblet Squat"
        active
        fallback={<span data-testid="guide-fallback">Anatomy Fallback</span>}
      />,
    );
    expect(screen.getByTestId('guide-fallback')).toBeTruthy();
  });
});
