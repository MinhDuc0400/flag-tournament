import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/vi';
import { Button } from '../Button';
import { ConfirmSheet } from '../ConfirmSheet';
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

  it('outlines an answer that is not a player', () => {
    render(<Button variant="outline">Ra biên</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-white');
    expect(screen.getByRole('button')).not.toHaveClass('bg-ink');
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

describe('ConfirmSheet', () => {
  // Also after a failure: fake timers must not reach the next test.
  afterEach(() => void vi.useRealTimers());
  const sheet = () => (
    <ConfirmSheet title="Khác" question="Chắc chưa?" onConfirm={() => {}} onClose={() => {}} />
  );
  const confirm = () => screen.getByRole('button', { name: t.score.confirm });

  it('marks the confirm button, not cancel, while its taps are dropped', () => {
    vi.useFakeTimers();
    render(sheet());
    expect(confirm()).toHaveAttribute('data-settling');
    expect(screen.getByRole('button', { name: t.score.cancel })).not.toHaveAttribute('data-settling');
    vi.advanceTimersByTime(299);
    expect(confirm()).toHaveAttribute('data-settling');
    vi.advanceTimersByTime(2);
    expect(confirm()).not.toHaveAttribute('data-settling');
  });

  it('keeps the confirm button black by default', () => {
    render(sheet());
    expect(confirm()).toHaveClass('bg-ink');
  });

  it('names a destructive confirm in red, and drops the taps of the first 300 ms too', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const done = vi.fn();
    render(
      <ConfirmSheet
        title="Khác"
        question="Chắc chưa?"
        danger="Xóa giải"
        onConfirm={done}
        onClose={() => {}}
      />,
    );
    const remove = screen.getByRole('button', { name: 'Xóa giải' });
    expect(remove).toHaveClass('bg-danger');
    expect(screen.queryByRole('button', { name: t.score.confirm })).toBeNull();
    fireEvent.click(remove);
    expect(done).not.toHaveBeenCalled();
    now.mockReturnValue(1301);
    fireEvent.click(remove);
    expect(done).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });

  it('leaves no timer behind when closed early', () => {
    vi.useFakeTimers();
    const { unmount } = render(sheet());
    // jsdom queues a 0 ms timer of its own when the sheet takes the focus: run those first.
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(0);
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

  it('shows a long name from the given name, and still says all of it', () => {
    const player = { id: 'p', name: 'Nguyễn Hoàng Anh', jersey: '1' };
    render(<PlayerGrid players={[player]} side="home" color="#000" question="q" onPick={() => {}} />);
    expect(screen.getByText('Hoàng Anh')).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveAccessibleName('#1 Nguyễn Hoàng Anh');
  });

  it('names players who have only a number or only a name, numbers first', () => {
    const some = [
      { id: 'a', name: 'Nam', jersey: '' },
      { id: 'b', name: 'Duy', jersey: '' },
      { id: 'c', name: '', jersey: '12' },
    ];
    render(<PlayerGrid players={some} side="home" color="#000" question="q" onPick={() => {}} />);
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['#12', 'Duy', 'Nam']);
    expect(screen.getByText('Duy')).toBeInTheDocument();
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
