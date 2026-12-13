// Tells a sliding row (scroll-row.tsx) to hold still: true while a window opened from its cards
// (the facility window) is on the screen. Imported only by client components.
import { createContext } from "react";

export const RowPause = createContext(false);
