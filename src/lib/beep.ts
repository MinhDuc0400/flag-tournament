/** The time-is-up signal, synthesised so there is no sound file to load. */
let context: AudioContext | null = null;

/** Call from a tap: browsers only let a page make sound once the user has started it. */
export function primeBeep(): void {
  if (typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  if (context.state !== 'running') {
    context.resume().catch((err: unknown) => console.warn('sound not available', err));
  }
}

export function beep(): void {
  if (!context) return;
  const start = context.currentTime;
  for (const offset of [0, 0.35, 0.7]) {
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = 'square';
    tone.frequency.value = 1760;
    volume.gain.value = 0.5;
    tone.connect(volume).connect(context.destination);
    tone.start(start + offset);
    tone.stop(start + offset + 0.25);
  }
}
