import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/vi';
import { Button } from '../Button';
import { Field } from '../Field';
import { PlayerGrid } from '../PlayerGrid';
import { Segmented } from '../Segmented';
import { Sheet } from '../Sheet';

describe('Button', () => {
  it.each(['md', 'lg', 'huge'] as const)('size %s is at least 46px tall', (size) => {
    render(<Button size={size}>TD</Button>);
    const min = /min-h-\[(\d+)px\]/.exec(screen.getByRole('button', { name: 'TD' }).className);
    expect(Number(min?.[1])).toBeGreaterThanOrEqual(46);
  });

  it('does not submit a form by default', () => {
    render(<Button>Sack</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
  });
});

describe('Field', () => {
  it('labels its input and describes it with the hint', () => {
    render(<Field label="Tên" hint="Gợi ý" />);
    expect(screen.getByLabelText('Tên')).toHaveAccessibleDescription('Gợi ý');
  });
});

describe('Segmented', () => {
  it('marks the selected option and reports a change', () => {
    const onChange = vi.fn();
    render(
      <Segmented
        label="Sân"
        value={1}
        options={[
          { value: 1, label: '1' },
          { value: 2, label: '2' },
        ]}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('button', { name: '1' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(onChange).toHaveBeenCalledWith(2);
  });
});

describe('Sheet', () => {
  it('renders nothing while closed', () => {
    render(
      <Sheet open={false} title="Khác" onClose={() => undefined}>
        nội dung
      </Sheet>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes on Escape, on the backdrop and on the close button, not on its content', () => {
    const onClose = vi.fn();
    render(
      <Sheet open title="Khác" onClose={onClose}>
        nội dung
      </Sheet>,
    );
    expect(screen.getByRole('dialog', { name: 'Khác' })).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByText('nội dung'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.mouseDown(screen.getByTestId('sheet-backdrop'));
    fireEvent.click(screen.getByRole('button', { name: t.common.close }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

describe('PlayerGrid', () => {
  const players = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Tên ${i}`, jersey: String(n - i) }));
  const grid = (n: number, onPick = vi.fn()) => (
    <PlayerGrid players={players(n)} side="home" color="#000" question="q" onPick={onPick} />
  );

  it.each([
    [8, 'grid-cols-2'],
    [9, 'grid-cols-3'],
    [15, 'grid-cols-3'],
  ])('lays out %i players in %s, in jersey order', (n, columns) => {
    render(grid(n));
    expect(screen.getByTestId('players')).toHaveClass(columns);
    expect(screen.getAllByRole('button')[0]).toHaveAccessibleName(`#1 Tên ${n - 1}`);
  });

  it('ignores a tap in the first 300 ms', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const onPick = vi.fn();
    render(grid(5, onPick));
    now.mockReturnValue(1299);
    fireEvent.click(screen.getAllByRole('button')[0]!);
    expect(onPick).not.toHaveBeenCalled();
    now.mockReturnValue(1300);
    fireEvent.click(screen.getAllByRole('button')[0]!);
    expect(onPick).toHaveBeenCalledWith('p4');
    now.mockRestore();
  });
});
