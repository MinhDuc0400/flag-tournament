import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/vi';
import { PasteRoster } from '../PasteRoster';

const paste = (text: string, room = 30) => {
  const onAdd = vi.fn();
  render(<PasteRoster room={room} onAdd={onAdd} />);
  const box = screen.getByLabelText(t.setup.paste.label);
  fireEvent.change(box, { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: t.setup.paste.add }));
  return { onAdd, box };
};

describe('PasteRoster', () => {
  it('adds the good lines and keeps the bad ones in the box', () => {
    const { onAdd, box } = paste('7 Duy\n8 9\n12. Khoa\n???');
    expect(onAdd).toHaveBeenCalledWith([
      { jersey: '7', name: 'Duy' },
      { jersey: '12', name: 'Khoa' },
    ]);
    expect(box).toHaveValue('8 9\n???');
    expect(screen.getByText(t.setup.paste.bad(2))).toBeInTheDocument();
  });

  it('clears the box when every line is understood', () => {
    const { box } = paste('7 Duy\n');
    expect(box).toHaveValue('');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('puts a name alone back as typed when it does not fit', () => {
    const { box } = paste('1 An\nBa', 1);
    expect(box).toHaveValue('Ba');
  });

  it('keeps the lines that no longer fit', () => {
    const { onAdd, box } = paste('1 An\n2 Ba\n3 Cu', 2);
    expect(onAdd.mock.calls[0]?.[0]).toHaveLength(2);
    expect(box).toHaveValue('3 Cu');
    expect(screen.getByText(t.setup.paste.full(1))).toBeInTheDocument();
  });
});
