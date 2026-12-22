// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DayPicker } from 'react-day-picker';
import { describe, expect, it, vi } from 'vitest';
import { CalendarDayButton } from './calendar-day-button';

describe('CalendarDayButton', () => {
  it('moves keyboard focus to the next day with ArrowRight', async () => {
    const selectedDate = new Date(2026, 11, 22);
    const onDayKeyDown = vi.fn();
    render(
      <DayPicker
        mode='single'
        autoFocus
        defaultMonth={selectedDate}
        selected={selectedDate}
        onDayKeyDown={onDayKeyDown}
        components={{ DayButton: CalendarDayButton }}
      />,
    );

    const selectedButton = screen.getByRole('button', { name: /december 22/i });
    fireEvent.keyDown(selectedButton, { key: 'ArrowRight' });
    expect(onDayKeyDown).toHaveBeenCalledOnce();

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: /december 23/i }));
    });
  });
});
