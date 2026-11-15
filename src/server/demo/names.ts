// Made-up but ordinary Bangladeshi names, villages and post offices for the demo import files
// (src/server/demo/import-demo.ts). Bangla with its English spelling, as a school writes them.
// Nobody real: first names and family names are mixed at random.

type Pair = readonly [bn: string, en: string];

export const MUSLIM = {
  boy: [
    ["রাকিব", "RAKIB"], ["তানভীর", "TANVIR"], ["সাকিব", "SAKIB"], ["আরিফ", "ARIF"], ["ইমরান", "IMRAN"], ["নাঈম", "NAIM"], ["রিফাত", "RIFAT"], ["সাব্বির", "SABBIR"],
    ["মাহমুদ", "MAHMUD"], ["ফাহিম", "FAHIM"], ["শাকিল", "SHAKIL"], ["রায়হান", "RAYHAN"], ["জুবায়ের", "ZUBAYER"], ["আসিফ", "ASIF"], ["হাসিব", "HASIB"], ["মেহেদী", "MEHEDI"],
    ["নাহিদ", "NAHID"], ["সজীব", "SAJIB"], ["আবির", "ABIR"], ["রাফি", "RAFI"], ["তামিম", "TAMIM"], ["ইয়াসিন", "YASIN"], ["আলিফ", "ALIF"], ["সিয়াম", "SIAM"],
  ] as Pair[],
  girl: [
    ["নুসরাত", "NUSRAT"], ["সাদিয়া", "SADIA"], ["তাসনিম", "TASNIM"], ["জান্নাতুল", "JANNATUL"], ["মারিয়া", "MARIA"], ["সুমাইয়া", "SUMAIYA"], ["আফসানা", "AFSANA"], ["ফারহানা", "FARHANA"],
    ["নাদিয়া", "NADIA"], ["রুকাইয়া", "RUKAIYA"], ["তানজিলা", "TANZILA"], ["মিম", "MIM"], ["ইশরাত", "ISHRAT"], ["সানজিদা", "SANJIDA"], ["আয়েশা", "AYESHA"], ["লামিয়া", "LAMIA"],
    ["হুমায়রা", "HUMAIRA"], ["রিয়া", "RIA"], ["সামিয়া", "SAMIA"], ["তাহমিনা", "TAHMINA"], ["নাফিসা", "NAFISA"], ["মাহি", "MAHI"],
  ] as Pair[],
  family: [["হাসান", "HASAN"], ["হোসেন", "HOSSAIN"], ["ইসলাম", "ISLAM"], ["আহমেদ", "AHMED"], ["রহমান", "RAHMAN"], ["মিয়া", "MIA"], ["উদ্দিন", "UDDIN"], ["আলী", "ALI"], ["সরকার", "SARKAR"], ["মণ্ডল", "MONDOL"]] as Pair[],
  girlFamily: [["জাহান", "JAHAN"], ["আক্তার", "AKTER"], ["খাতুন", "KHATUN"], ["ইসলাম", "ISLAM"], ["রহমান", "RAHMAN"], ["সুলতানা", "SULTANA"]] as Pair[],
  father: [["আব্দুল করিম", "ABDUL KARIM"], ["আব্দুর রহিম", "ABDUR RAHIM"], ["আনোয়ার হোসেন", "ANWAR HOSSAIN"], ["মোস্তফা কামাল", "MOSTAFA KAMAL"], ["শফিকুল ইসলাম", "SHAFIQUL ISLAM"], ["রফিকুল ইসলাম", "RAFIQUL ISLAM"], ["জাহাঙ্গীর আলম", "JAHANGIR ALAM"], ["আবুল কালাম", "ABUL KALAM"], ["নুরুল আমিন", "NURUL AMIN"], ["হাবিবুর রহমান", "HABIBUR RAHMAN"], ["মিজানুর রহমান", "MIZANUR RAHMAN"], ["আলমগীর হোসেন", "ALAMGIR HOSSAIN"], ["সিরাজুল হক", "SIRAJUL HAQUE"], ["আজিজুল হক", "AZIZUL HAQUE"]] as Pair[],
  mother: [["রহিমা বেগম", "RAHIMA BEGUM"], ["সালমা খাতুন", "SALMA KHATUN"], ["নাজমা আক্তার", "NAZMA AKTER"], ["শাহানা বেগম", "SHAHANA BEGUM"], ["রোকেয়া খাতুন", "ROKEYA KHATUN"], ["ফাতেমা বেগম", "FATEMA BEGUM"], ["হাসিনা আক্তার", "HASINA AKTER"], ["মমতাজ বেগম", "MOMTAZ BEGUM"], ["নাসরিন সুলতানা", "NASRIN SULTANA"], ["শিরিন আক্তার", "SHIRIN AKTER"], ["কোহিনূর বেগম", "KOHINUR BEGUM"], ["জোহরা খাতুন", "JOHORA KHATUN"]] as Pair[],
  other: [["আব্দুল হাই", "চাচা"], ["মোঃ সেলিম", "মামা"], ["আবুল হোসেন", "নানা"], ["মোঃ জলিল", "দাদা"], ["মোঃ বাবুল", "খালু"]] as Pair[],
};

export const HINDU = {
  boy: [["অনিক", "ANIK"], ["প্রসেনজিৎ", "PROSENJIT"], ["সুমন", "SUMON"], ["অর্ণব", "ORNOB"], ["দীপ", "DIP"], ["রাহুল", "RAHUL"], ["সজল", "SAJAL"], ["অভিজিৎ", "OBHIJIT"], ["তন্ময়", "TONMOY"], ["প্রান্ত", "PRANTO"]] as Pair[],
  girl: [["প্রিয়াঙ্কা", "PRIYANKA"], ["অর্পিতা", "ORPITA"], ["মৌমিতা", "MOUMITA"], ["দীপ্তি", "DIPTI"], ["সুপ্রিয়া", "SUPRIYA"], ["অনন্যা", "ANONNA"], ["পূজা", "PUJA"], ["তৃষা", "TRISHA"], ["শ্রাবন্তী", "SRABONTI"]] as Pair[],
  family: [["দাস", "DAS"], ["সরকার", "SARKAR"], ["পাল", "PAL"], ["ঘোষ", "GHOSH"], ["রায়", "ROY"], ["দেবনাথ", "DEBNATH"], ["সাহা", "SAHA"], ["বর্মন", "BARMAN"]] as Pair[],
  girlFamily: [["রানী দাস", "RANI DAS"], ["সরকার", "SARKAR"], ["পাল", "PAL"], ["রায়", "ROY"], ["সাহা", "SAHA"]] as Pair[],
  father: [["শ্যামল", "SHYAMAL"], ["নিখিল", "NIKHIL"], ["প্রদীপ", "PRODIP"], ["গোপাল", "GOPAL"], ["সুবল", "SUBOL"], ["হরিপদ", "HARIPADA"], ["বিমল", "BIMAL"]] as Pair[],
  mother: [["মিনতি রানী", "MINOTI RANI"], ["গীতা রানী", "GITA RANI"], ["সন্ধ্যা রানী", "SONDHYA RANI"], ["শিখা রানী", "SHIKHA RANI"], ["অঞ্জলি রানী", "ONJOLI RANI"]] as Pair[],
  other: [["সুধীর", "কাকা"], ["নির্মল", "মামা"]] as Pair[],
};

export const BUDDHIST = {
  boy: [["সুমিত", "SUMIT"], ["জয়", "JOY"], ["রাজীব", "RAJIB"]] as Pair[],
  girl: [["সুচিত্রা", "SUCHITRA"], ["প্রিয়া", "PRIYA"]] as Pair[],
  family: [["বড়ুয়া", "BARUA"], ["চাকমা", "CHAKMA"]] as Pair[],
  girlFamily: [["বড়ুয়া", "BARUA"], ["চাকমা", "CHAKMA"]] as Pair[],
  father: [["উজ্জ্বল", "UJJAL"], ["সুনীল", "SUNIL"]] as Pair[],
  mother: [["রত্না", "RATNA"], ["শিউলি", "SHIULI"]] as Pair[],
  other: [["বিপুল", "মামা"]] as Pair[],
};

export const CHRISTIAN = {
  boy: [["জন", "JOHN"], ["পিটার", "PETER"], ["রবিন", "ROBIN"]] as Pair[],
  girl: [["মেরি", "MARY"], ["রিনা", "RINA"]] as Pair[],
  family: [["গোমেজ", "GOMES"], ["রোজারিও", "ROZARIO"], ["ডি কস্তা", "D COSTA"]] as Pair[],
  girlFamily: [["গোমেজ", "GOMES"], ["রোজারিও", "ROZARIO"]] as Pair[],
  father: [["স্টিফেন", "STEPHEN"], ["পল", "PAUL"]] as Pair[],
  mother: [["মার্গারেট", "MARGARET"], ["লিলি", "LILY"]] as Pair[],
  other: [["যোসেফ", "মামা"]] as Pair[],
};

/** Jamalpur Sadar: villages with their post office and code. */
export const PLACES: readonly { village: string; office: string; code: string; upazila: string }[] = [
  { village: "চরপাড়া", office: "জামালপুর", code: "2000", upazila: "জামালপুর সদর" },
  { village: "নান্দিনা", office: "নান্দিনা", code: "2001", upazila: "জামালপুর সদর" },
  { village: "শাহবাজপুর", office: "নান্দিনা", code: "2001", upazila: "জামালপুর সদর" },
  { village: "দিগপাইত", office: "দিগপাইত", code: "2002", upazila: "জামালপুর সদর" },
  { village: "নরুন্দি", office: "নরুন্দি", code: "2003", upazila: "জামালপুর সদর" },
  { village: "লক্ষীরচর", office: "জামালপুর", code: "2000", upazila: "জামালপুর সদর" },
  { village: "কেন্দুয়া", office: "জামালপুর", code: "2000", upazila: "জামালপুর সদর" },
  { village: "তুলশীপুর", office: "জামালপুর", code: "2000", upazila: "জামালপুর সদর" },
  { village: "মেষ্টা", office: "মেষ্টা", code: "2004", upazila: "জামালপুর সদর" },
  { village: "শরিফপুর", office: "শরিফপুর", code: "2005", upazila: "জামালপুর সদর" },
  { village: "রানাগাছা", office: "রানাগাছা", code: "2006", upazila: "জামালপুর সদর" },
  { village: "ইটাইল", office: "জামালপুর", code: "2000", upazila: "জামালপুর সদর" },
];
