// The border of the signboard on a school's home page, as the school picks it (website settings).
// No database: the form, the server and the home page share it. Except STATIC, the border draws
// itself around the board as the page opens (once), then:
//   STATIC  a plain white border, still (the old look)
//   LIGHT   a golden light runs slowly round the white border, a round every 8 seconds (the default)
//   BULBS   a dark frame with a row of little lights chasing round, like a fair's signboard
//   GLINT   a glint crosses the white border every 10 seconds
// Visitors whose device asks for less motion see it still (globals.css).
export const SIGNBOARD_BORDERS = ["STATIC", "LIGHT", "BULBS", "GLINT"] as const;
export type SignboardBorder = (typeof SIGNBOARD_BORDERS)[number];
export const DEFAULT_SIGNBOARD: SignboardBorder = "LIGHT";

/** A stored or sent value → a known border (anything else: the default). */
export const signboardBorderOf = (v: unknown): SignboardBorder => ((SIGNBOARD_BORDERS as readonly unknown[]).includes(v) ? (v as SignboardBorder) : DEFAULT_SIGNBOARD);
/** The form's value, only one we offer. */
export const parseSignboardForm = (v: string): SignboardBorder | null => ((SIGNBOARD_BORDERS as readonly string[]).includes(v) ? (v as SignboardBorder) : null);
