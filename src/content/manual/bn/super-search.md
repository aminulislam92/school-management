---
title: স্কুলের ওয়েবসাইট Google-এ জমা
books: [super]
order: 45
page: /super/search
permission: super.manage
---
প্রতিটা চালু স্কুলের ওয়েবসাইটের sitemap সফটওয়্যার নিজেই Google Search Console-এ জমা দেয়: নতুন স্কুল খুললে সঙ্গে সঙ্গে, তারপর রোজ রাত ৪টায় যেগুলো বাকি। প্রতি ৩ দিনে দেখে নেয় Google sitemap পড়েছে কি না, আর হোমপেজ Google-এ এসেছে কি না। এজন্য একবার Google-এর সাথে সংযোগ করতে হয়। মেনুর **সার্চ ইঞ্জিন** পাতা খুলুন।

```tour
google-connection | Google-এর service account আর property — একবারই বসাতে হয়।
search-totals | কতগুলো স্কুল Google-এ আছে, কতগুলো অপেক্ষায়, কোথায় সমস্যা।
search-filter | শুধু যেগুলো এখনো Google-এ নেই।
search-table | প্রতিটা স্কুল: কবে জমা, Google শেষ কবে পড়েছে, হোমপেজ আছে কি না; "আবার জমা দিন" আর "এখন দেখুন"।
```

## একবারের সংযোগ (প্রায় ২০ মিনিট)

1. **মূল ডোমেইন যাচাই:** [Search Console](https://search.google.com/search-console)-এ **Add property → Domain** বেছে মূল ডোমেইন লিখুন (যেমন `diverceit.com`)। যে TXT রেকর্ড দেখায়, ডোমেইনের DNS-এ বসান (Namecheap: Domain List → Manage → Advanced DNS → Add new record → TXT, Host `@`)। কয়েক মিনিট পরে **Verify** চাপুন। এতে সব স্কুলের সাবডোমেইন একসাথে ঢেকে যায়।
2. **Google Cloud প্রজেক্ট:** [Google Cloud Console](https://console.cloud.google.com)-এ একটা নতুন প্রজেক্ট খুলুন (নাম যেমন `shikkhadesk-seo`)। **APIs & Services → Library**-তে "Google Search Console API" খুঁজে **Enable** চাপুন।
3. **Service account:** **IAM & Admin → Service accounts → Create service account**। নাম দিন (যেমন `search-console`), কোনো role লাগবে না, **Done**। তারপর সেটা খুলে **Keys → Add key → Create new key → JSON**। একটা `.json` ফাইল নামবে; এটা পাসওয়ার্ডের মতো, কাউকে দেবেন না।
4. **Owner করা:** Search Console-এ মূল ডোমেইনের property খুলে **Settings → Users and permissions → Add user**। service account-এর ইমেইল (`…@….iam.gserviceaccount.com`) বসিয়ে অনুমতি **Owner** দিন।
5. **এখানে বসানো:** এই পাতায় **ফাইল বেছে নিন** চেপে ওই `.json` ফাইলটা দিন (বা ভেতরের লেখা বসান)। property খালি রাখলে মূল ডোমেইনের property ধরে নেয়; আপনি ওপরের ডোমেইন যাচাই করে থাকলে সেটা লিখুন (যেমন `sc-domain:diverceit.com`)। **সেভ করুন**, তারপর **সংযোগ পরীক্ষা**।

"সংযোগ ঠিক আছে" দেখালে কাজ শেষ। রাতের মধ্যে সব স্কুল জমা হয়ে যায়; তাড়া থাকলে তালিকায় প্রতিটার পাশে **জমা দিন** চাপুন।

> **খেয়াল রাখুন:** key সেভ হওয়ার পরে আর কখনো দেখায় না, শুধু ইমেইলটা দেখায়। key বদলাতে নতুন ফাইল দিন। সার্ভারের `SECRET_BOX_KEY` বদলালে key আবার বসাতে হয়।

## অবস্থা পড়া

- **জমা হয়নি:** এখনো পাঠানো হয়নি, আজ রাতে যাবে।
- **জমা হয়েছে:** Google জানে। পাতা আসতে সাধারণত কয়েক দিন থেকে দুই সপ্তাহ লাগে। "Google শেষ পড়েছে" কলামে তারিখ এলে বুঝবেন Google sitemap পড়েছে।
- **Google-এ আছে:** হোমপেজ Google-এর তালিকায় এসেছে।
- **যাচাই বাকি:** স্কুলের নিজের ডোমেইন (যেমন `school.edu.bd`) আপনার মূল ডোমেইনের বাইরে, তাই সেটা আলাদা করে যাচাই লাগে। স্কুলের ওয়েবসাইট সেটিংসে **Google যাচাই কোড** অংশে ধাপগুলো দেওয়া আছে (সেখানে আপনার service account-এর ইমেইলও দেখায়)। স্কুল যাচাই করে service account-কে Owner করলে পরের রাতে নিজে থেকে জমা হয়, বা এখান থেকে **আবার জমা দিন**।
- **সমস্যা:** লাল লেখায় কারণ থাকে, যেমন key বাতিল, অনুমতি নেই, বা Google-এর আজকের সীমা শেষ।

ডেমো আর বন্ধ স্কুল কখনো জমা হয় না, তালিকাতেও নেই।

## Bing ও অন্যান্য

ওয়েবসাইটে নোটিশ বা ভর্তির বিজ্ঞপ্তি প্রকাশ হলে সফটওয়্যার IndexNow দিয়ে Bing, Yandex ইত্যাদিকে সঙ্গে সঙ্গে জানায়। এর জন্য কিছু সেট করতে হয় না। Google IndexNow নেয় না, তাই Google-এর জন্য ওপরের সংযোগ।
