"use client";

// "Easier work for everyone": a tab per role (head teacher, accountant, teacher, guardian,
// committee); the chosen one's points and a picture of what they see.
import { useState } from "react";

type Role = { name: string; points: string[]; img: string; alt: string; pos: string };

export function RoleTabs({ roles, label }: { roles: Role[]; label: string }) {
  const [i, setI] = useState(0);
  const r = roles[i];
  return (
    <>
      <div role="tablist" aria-label={label} className="mt-6 flex flex-wrap gap-2">
        {roles.map((x, k) => (
          <button
            key={x.name}
            type="button"
            role="tab"
            id={`role-tab-${k}`}
            aria-selected={k === i}
            aria-controls="role-panel"
            onClick={() => setI(k)}
            className={`min-h-11 rounded-full border px-5 font-semibold transition-colors ${k === i ? "border-[#0E3B2B] bg-[#0E3B2B] text-white" : "border-[#CFDDD5] bg-white text-[#0E3B2B] hover:bg-[#EEF5F0]"}`}
          >
            {x.name}
          </button>
        ))}
      </div>
      <div id="role-panel" role="tabpanel" aria-labelledby={`role-tab-${i}`} className="mt-6 grid items-center gap-8 rounded-3xl bg-[#F6FAF8] p-6 sm:p-8 md:grid-cols-2">
        <div>
          <p className="text-2xl font-bold text-[#0E3B2B]">{r.name}</p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-lg text-[#2C3833]">
            {r.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- our own screenshots, already sized */}
        <img src={r.img} alt={r.alt} loading="lazy" className="max-h-80 w-full rounded-xl border border-[#DDE6E1] bg-white object-cover" style={{ objectPosition: r.pos }} />
      </div>
    </>
  );
}
