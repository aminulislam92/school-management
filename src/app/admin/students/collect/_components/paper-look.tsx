/** The families' form inside the office's panel: white like the paper, in the panel's own blue. */
export const PaperLook = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-md border bg-white p-5 text-[#17212B] sm:p-6" style={{ "--site-main": "#1e3a8a", "--site-deep": "#172e6e", "--site-tint": "#eef2fb" } as React.CSSProperties}>{children}</div>
);
