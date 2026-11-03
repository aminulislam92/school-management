// Money in words for receipts: 12550.50 → "বারো হাজার পাঁচশত পঞ্চাশ টাকা পঞ্চাশ পয়সা মাত্র"
// / "Twelve thousand five hundred fifty taka and fifty paisa only".
// Bangladesh counts in lakh (1,00,000) and crore (1,00,00,000), in both languages.
// Pure function: no database.
import { toPaisa, type Money } from "./fees";

// Bangla numbers 1–99 have their own words (একুশ, বাহাত্তর ...), so they are a list, not a rule.
const BN = [
  "", "এক", "দুই", "তিন", "চার", "পাঁচ", "ছয়", "সাত", "আট", "নয়", "দশ",
  "এগারো", "বারো", "তেরো", "চৌদ্দ", "পনেরো", "ষোলো", "সতেরো", "আঠারো", "উনিশ", "বিশ",
  "একুশ", "বাইশ", "তেইশ", "চব্বিশ", "পঁচিশ", "ছাব্বিশ", "সাতাশ", "আটাশ", "ঊনত্রিশ", "ত্রিশ",
  "একত্রিশ", "বত্রিশ", "তেত্রিশ", "চৌত্রিশ", "পঁয়ত্রিশ", "ছত্রিশ", "সাঁইত্রিশ", "আটত্রিশ", "ঊনচল্লিশ", "চল্লিশ",
  "একচল্লিশ", "বিয়াল্লিশ", "তেতাল্লিশ", "চুয়াল্লিশ", "পঁয়তাল্লিশ", "ছেচল্লিশ", "সাতচল্লিশ", "আটচল্লিশ", "ঊনপঞ্চাশ", "পঞ্চাশ",
  "একান্ন", "বায়ান্ন", "তিপ্পান্ন", "চুয়ান্ন", "পঞ্চান্ন", "ছাপ্পান্ন", "সাতান্ন", "আটান্ন", "ঊনষাট", "ষাট",
  "একষট্টি", "বাষট্টি", "তেষট্টি", "চৌষট্টি", "পঁয়ষট্টি", "ছেষট্টি", "সাতষট্টি", "আটষট্টি", "ঊনসত্তর", "সত্তর",
  "একাত্তর", "বাহাত্তর", "তিয়াত্তর", "চুয়াত্তর", "পঁচাত্তর", "ছিয়াত্তর", "সাতাত্তর", "আটাত্তর", "ঊনআশি", "আশি",
  "একাশি", "বিরাশি", "তিরাশি", "চুরাশি", "পঁচাশি", "ছিয়াশি", "সাতাশি", "অষ্টাশি", "ঊননব্বই", "নব্বই",
  "একানব্বই", "বিরানব্বই", "তিরানব্বই", "চুরানব্বই", "পঁচানব্বই", "ছিয়ানব্বই", "সাতানব্বই", "আটানব্বই", "নিরানব্বই",
];

const EN_ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const en99 = (n: number) => (n < 20 ? EN_ONES[n] : EN_TENS[Math.floor(n / 10)] + (n % 10 ? `-${EN_ONES[n % 10]}` : ""));

type Words = { below100: (n: number) => string; hundred: (n: number) => string; thousand: string; lakh: string; crore: string };
const WORDS: Record<"bn" | "en", Words> = {
  bn: { below100: (n) => BN[n], hundred: (n) => `${BN[n]}শত`, thousand: "হাজার", lakh: "লক্ষ", crore: "কোটি" },
  en: { below100: en99, hundred: (n) => `${EN_ONES[n]} hundred`, thousand: "thousand", lakh: "lakh", crore: "crore" },
};

/** A whole number in words, lakh/crore style. 0 → "". */
export function numberWords(n: number, lang: "bn" | "en"): string {
  const w = WORDS[lang];
  if (!Number.isInteger(n) || n < 0) throw new RangeError("whole number expected");
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  if (crore) parts.push(numberWords(crore, lang), w.crore); // 100+ crore: "একশত কোটি"
  let rest = n % 10_000_000;
  for (const [size, word] of [[100_000, w.lakh], [1_000, w.thousand]] as const) {
    const k = Math.floor(rest / size);
    if (k) parts.push(w.below100(k), word);
    rest %= size;
  }
  if (rest >= 100) parts.push(w.hundred(Math.floor(rest / 100)));
  if (rest % 100) parts.push(w.below100(rest % 100));
  return parts.join(" ");
}

/** "৳700" → "সাতশত টাকা মাত্র"; paisa when there are any. */
export function amountInWords(amount: Money, lang: "bn" | "en"): string {
  const p = toPaisa(amount);
  const taka = Math.floor(p / 100);
  const paisa = p % 100;
  if (lang === "bn") {
    const t = `${taka ? numberWords(taka, "bn") : "শূন্য"} টাকা`;
    return `${t}${paisa ? ` ${numberWords(paisa, "bn")} পয়সা` : ""} মাত্র`;
  }
  const t = `${taka ? numberWords(taka, "en") : "zero"} taka`;
  const s = `${t}${paisa ? ` and ${numberWords(paisa, "en")} paisa` : ""} only`;
  return s[0].toUpperCase() + s.slice(1);
}
