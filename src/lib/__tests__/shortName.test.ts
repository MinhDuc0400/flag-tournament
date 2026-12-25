import { describe, expect, it } from 'vitest';
import { shortName } from '../shortName';

describe('shortName', () => {
  it.each([
    ['Nguyễn Hoàng Anh', 14, 'Hoàng Anh'],
    ['Trần Đức Khoa', 14, 'Trần Đức Khoa'],
    ['Nguyễn Hoàng Anh', 11, 'Hoàng Anh'],
    ['Hoàng Phương', 11, 'Phương'],
    ['Wolfeschlegelstein', 14, 'Wolfeschlegelstein'],
    ['', 14, ''],
  ])('%s in %i characters is %s', (name, max, short) => {
    expect(shortName(name, max)).toBe(short);
  });

  it('counts a name in decomposed Unicode, or with double spaces, as it reads', () => {
    expect(shortName('Nguyễn  Hoàng Anh '.normalize('NFD'), 14)).toBe('Hoàng Anh');
    expect(shortName('Trần Đức Khoa'.normalize('NFD'), 14)).toBe('Trần Đức Khoa');
  });
});
