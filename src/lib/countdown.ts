// A code's countdown (T14.7), no React here so it can be tested: seconds left → minutes and
// seconds to show, whether it is nearly over (last 30 seconds) or over.
export const URGENT_SECONDS = 30;

export function countdown(secondsLeft: number) {
  const left = Math.max(0, Math.ceil(secondsLeft));
  return { m: Math.floor(left / 60), s: left % 60, done: left === 0, urgent: left > 0 && left <= URGENT_SECONDS };
}
