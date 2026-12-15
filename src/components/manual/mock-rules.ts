// The practice screen's rules (manual-mock.tsx), no React: where a part sits on the picture as
// percentages (the picture shrinks on a phone), and what a press does.

export type Box = { x: number; y: number; w: number; h: number };

/** A part's place on the picture, in % of its size (so it stays put when the picture is scaled). */
export const toPercent = (b: Box, width: number, height: number) => ({
  left: `${(b.x / width) * 100}%`,
  top: `${(b.y / height) * 100}%`,
  width: `${(b.w / width) * 100}%`,
  height: `${(b.h / height) * 100}%`,
});

export type MockState = { at: number; missed: boolean; done: boolean };
export const START: MockState = { at: 0, missed: false, done: false };

/** A press on the picture: the right part moves on (the last one finishes), anywhere else shows where. */
export function press(state: MockState, right: boolean, total: number): MockState {
  if (state.done) return state;
  if (!right) return { ...state, missed: true };
  const at = state.at + 1;
  return at >= total ? { at: total - 1, missed: false, done: true } : { at, missed: false, done: false };
}
