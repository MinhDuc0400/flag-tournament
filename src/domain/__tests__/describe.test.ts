import { describe, expect, it } from 'vitest';
import { describePlay } from '../describe';
import type { Play, Side } from '../types';

const NAMES: Record<string, string> = {
  huy: '#4 Huy',
  khoa: '#12 Khoa',
  duy: '#7 Duy',
  long: '#3 Long',
  minh: '#88 Minh',
  nam: '#5 Nam',
};
const name = (id: string) => NAMES[id] ?? id;
const team = (s: Side) => (s === 'home' ? 'Cá Mập' : 'Sao Đỏ');
const say = (p: Play) => describePlay(p, name, team);
const base = { side: 'home', period: 1 } as const;

describe('describePlay', () => {
  it.each<[Play, string]>([
    [{ ...base, type: 'pull', d: 'huy' }, '#4 Huy pull flag'],
    [{ ...base, type: 'td', r: 'khoa', passer: 'duy' }, 'TD: #12 Khoa, #7 Duy ném'],
    [{ ...base, type: 'td', r: 'long', passer: 'none' }, 'TD: #3 Long chạy'],
    [{ ...base, type: 'xp', points: 2, r: 'minh' }, 'Extra point 2 điểm: #88 Minh'],
    [{ ...base, type: 'xp', points: 1, r: 'minh' }, 'Extra point 1 điểm: #88 Minh'],
    [{ ...base, type: 'xp', points: 0, r: null }, 'Extra point: không được'],
    [{ ...base, type: 'catch', r: 'khoa', d: 'huy', passer: 'duy' }, '#12 Khoa bắt, #4 Huy pull flag'],
    [{ ...base, type: 'catch', r: 'khoa', d: 'out', passer: 'duy' }, '#12 Khoa bắt, ra biên'],
    [{ ...base, type: 'incomplete', d: 'none', passer: 'duy' }, 'Ném trượt'],
    [{ ...base, type: 'incomplete', d: 'nam', passer: 'duy' }, 'Ném trượt, #5 Nam phá bóng'],
    [{ ...base, type: 'safety', d: 'huy' }, 'Safety: #4 Huy, +2 Sao Đỏ'],
    [{ ...base, type: 'dtd', d: 'nam', fromInt: false, passer: 'duy' }, 'TD phòng thủ: #5 Nam'],
    [
      { ...base, type: 'dtd', d: 'nam', fromInt: true, passer: 'duy' },
      'TD phòng thủ: #5 Nam, từ interception',
    ],
    [{ ...base, type: 'adjust', delta: -1, reason: 'nhầm' }, 'Chỉnh điểm Cá Mập \u22121: nhầm'],
    [{ ...base, type: 'adjust', delta: 2, reason: '' }, 'Chỉnh điểm Cá Mập +2'],
    [{ ...base, type: 'int', d: 'nam', passer: 'duy' }, '#5 Nam interception'],
    [{ ...base, type: 'sack', d: 'nam' }, '#5 Nam sack'],
    [{ ...base, type: 'run', r: 'long', d: 'huy' }, '#3 Long chạy, #4 Huy pull flag'],
    [{ ...base, type: 'run', r: 'long', d: 'out' }, '#3 Long chạy, ra biên'],
    [{ ...base, type: 'timeout' }, 'Timeout Cá Mập'],
    [{ ...base, type: 'qb', r: 'duy' }, 'QB mới của Cá Mập: #7 Duy'],
    [{ ...base, side: 'away', type: 'possession' }, 'Đổi bóng, Sao Đỏ tấn công'],
    [{ ...base, type: 'period' }, 'Sang hiệp 2'],
  ])('%o', (play, text) => {
    expect(say(play)).toBe(text);
  });

  it.each<[Play, string]>([
    [{ ...base, type: 'pull', d: null }, 'chưa rõ ai pull flag'],
    [{ ...base, type: 'td', r: null, passer: null }, 'TD: chưa rõ ai, chưa rõ ai ném'],
    [{ ...base, type: 'td', r: null, passer: 'none' }, 'TD: chưa rõ ai chạy'],
    [{ ...base, type: 'xp', points: 1, r: null }, 'Extra point 1 điểm: chưa rõ ai'],
    [{ ...base, type: 'int', d: null, passer: null }, 'chưa rõ ai interception'],
    [{ ...base, type: 'sack', d: null }, 'chưa rõ ai sack'],
    [{ ...base, type: 'catch', r: null, d: null, passer: null }, 'chưa rõ ai bắt, chưa rõ ai pull flag'],
    [{ ...base, type: 'incomplete', d: null, passer: null }, 'Ném trượt, chưa rõ ai phá bóng'],
    [{ ...base, type: 'run', r: null, d: null }, 'chưa rõ ai chạy, chưa rõ ai pull flag'],
    [{ ...base, type: 'safety', d: null }, 'Safety: chưa rõ ai, +2 Sao Đỏ'],
    [{ ...base, type: 'dtd', d: null, fromInt: false, passer: null }, 'TD phòng thủ: chưa rõ ai'],
  ])('unknown player: %o', (play, text) => {
    expect(say(play)).toBe(text);
  });
});
