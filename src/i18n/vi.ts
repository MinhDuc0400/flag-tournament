/** Every UI string. Pure module (no imports): domain and server code may use it too. */
export const t = {
  app: {
    name: 'Flag Tournament',
    tagline: 'Giải flag football 5v5',
    notFound: 'Không tìm thấy trang',
    home: 'Về trang chủ',
  },
  common: {
    close: 'Đóng',
  },
  match: {
    label: (round: number, field: number) => `Lượt ${round} Sân ${field}`,
    semi: 'Bán kết',
    third: 'Tranh hạng 3',
    final: 'Chung kết',
  },
  play: {
    unknown: 'chưa rõ ai',
    outOfBounds: 'ra biên',
    pull: (d: string) => `${d} pull flag`,
    tdPass: (r: string, passer: string) => `TD: ${r}, ${passer} ném`,
    tdRun: (r: string) => `TD: ${r} chạy`,
    xpGood: (points: number, r: string) => `Extra point ${points} điểm: ${r}`,
    xpMissed: 'Extra point: không được',
    int: (d: string) => `${d} interception`,
    sack: (d: string) => `${d} sack`,
    catch: (r: string, end: string) => `${r} bắt, ${end}`,
    incomplete: 'Ném trượt',
    brokenUp: (d: string) => `Ném trượt, ${d} phá bóng`,
    run: (r: string, end: string) => `${r} chạy, ${end}`,
    safety: (d: string, team: string) => `Safety: ${d}, +2 ${team}`,
    dtd: (d: string) => `TD phòng thủ: ${d}`,
    dtdFromInt: (d: string) => `TD phòng thủ: ${d}, từ interception`,
    adjust: (team: string, delta: number, reason: string) =>
      `Chỉnh điểm ${team} ${delta < 0 ? '\u2212' : '+'}${Math.abs(delta)}${reason ? `: ${reason}` : ''}`,
    possession: (team: string) => `Đổi bóng, ${team} tấn công`,
    timeout: (team: string) => `Timeout ${team}`,
    qb: (team: string, r: string) => `QB mới của ${team}: ${r}`,
    period: (n: number) => `Sang hiệp ${n}`,
  },
};
