/** A player has a jersey number, a name or both; every screen names them through here. */
interface Named {
  jersey: string;
  name: string;
}

/** "#7 Duy", "#7" or "Duy". */
export function playerTitle({ jersey, name }: Named): string {
  return [jersey.trim() && `#${jersey.trim()}`, name.trim()].filter(Boolean).join(' ');
}

/** The number when there is one, else the name. */
export function playerTag({ jersey, name }: Named): string {
  return jersey.trim() ? `#${jersey.trim()}` : name.trim();
}

/** By number, then the players without one by name. */
export function byJersey(a: Named, b: Named): number {
  const [x, y] = [a.jersey.trim(), b.jersey.trim()];
  if (x && y) return Number(x) - Number(y);
  if (x || y) return x ? -1 : 1;
  return a.name.localeCompare(b.name, 'vi');
}
