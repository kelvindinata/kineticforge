import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createDefaultPlanState } from '../../engines/planEngine';
import { CircuitStartCard } from './CircuitStartCard';

describe('CircuitStartCard swap and save favorite', () => {
  it('swaps an exercise in place and saves the customized preset', () => {
    const onSaveCircuit = vi.fn();
    const plan = { ...createDefaultPlanState(), ownedToolIds: ['adjustable_dumbbells'] };

    render(
      <CircuitStartCard
        plan={plan}
        logs={[]}
        referenceDateKey="2026-12-29"
        onStartCircuit={vi.fn()}
        onSaveCircuit={onSaveCircuit}
      />,
    );

    const swapButtons = screen.getAllByRole('button', { name: /^Swap /i });
    expect(swapButtons.length).toBeGreaterThan(0);
    const firstLabel = swapButtons[0].getAttribute('aria-label')!;
    fireEvent.click(swapButtons[0]);

    const updatedFirstLabel = screen.getAllByRole('button', { name: /^Swap /i })[0].getAttribute('aria-label');
    expect(updatedFirstLabel).not.toBe(firstLabel);

    fireEvent.click(screen.getByTestId('save-circuit-btn'));
    expect(onSaveCircuit).toHaveBeenCalledTimes(1);
    const saved = onSaveCircuit.mock.calls[0][0];
    expect(saved.blocks.length).toBeGreaterThan(0);
    expect(screen.getByTestId('save-circuit-btn').textContent).toContain('Saved!');
  });
});
