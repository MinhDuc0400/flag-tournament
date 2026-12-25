/** A long name loses words from the front; the given name, the last word, always stays. */
export function shortName(name: string, max: number): string {
  // Pasted from a Mac, an accented letter can be two or three code points.
  const words = name.normalize('NFC').split(/\s+/).filter(Boolean);
  while (words.length > 1 && words.join(' ').length > max) words.shift();
  return words.join(' ');
}
