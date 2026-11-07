// Colours a school can pick for its public home page (T6.8). Each one is a deep main colour
// (white text on it passes contrast), a darker shade for the notice board, and a light tint
// for backgrounds. Pure: the settings form shows the swatches, the page sets CSS variables.
export const SITE_THEMES = {
  green: { main: "#0B6B4B", deep: "#06402D", tint: "#E6F2EC" }, // the flag's green
  navy: { main: "#1F3A7A", deep: "#132550", tint: "#E8EDF7" },
  maroon: { main: "#7C1D2B", deep: "#4F111B", tint: "#F6E9EB" },
  teal: { main: "#0D6672", deep: "#073F47", tint: "#E3F1F2" },
  plum: { main: "#5A2A7E", deep: "#371950", tint: "#F0E9F5" },
  ochre: { main: "#8A5A00", deep: "#553700", tint: "#F6EEDD" },
} as const;

export type SiteTheme = keyof typeof SITE_THEMES;
export const SITE_THEME_KEYS = Object.keys(SITE_THEMES) as SiteTheme[];
export const themeOf = (key: string | null | undefined) => SITE_THEMES[(key && key in SITE_THEMES ? key : "green") as SiteTheme];
