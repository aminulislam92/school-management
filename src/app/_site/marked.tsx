// A text with the searched words in bold (<mark>), for the search results and the suggestions.
import { highlight } from "@/server/school/site-search-rules";

export function Marked({ text, terms }: { text: string; terms: string[] }) {
  return (
    <>
      {highlight(text, terms).map((p, i) => (p.hit ? <mark key={i} className="rounded-sm bg-[#FFE58F] px-0.5 text-inherit">{p.text}</mark> : p.text))}
    </>
  );
}
