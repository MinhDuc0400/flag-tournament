/**
 * What may be logged about an error. Scorer links are credentials, and database errors quote the query
 * parameters in their message, so neither the error object nor that part of the message is ever logged.
 */
export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return `non-error thrown (${typeof err})`;
  const frames = framesOf(err);
  const cause = err.cause;
  const code = cause instanceof Error && 'code' in cause ? ` (${String(cause.code)})` : '';
  const because = cause instanceof Error ? `\ncaused by ${cause.name}: ${withoutParams(cause)}${code}` : '';
  return `${err.name}: ${withoutParams(err)}${because}${frames}`;
}

/** Only the `at …` lines that follow the message, which the stack repeats in full. */
function framesOf(err: Error): string {
  const stack = err.stack ?? '';
  const start = stack.indexOf(err.message);
  if (start < 0) return '';
  return stack
    .slice(start + err.message.length)
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .map((line) => `\n${line}`)
    .join('');
}

const withoutParams = (err: Error): string => err.message.split('\nparams:')[0] ?? '';
