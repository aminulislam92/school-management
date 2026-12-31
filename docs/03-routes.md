# 03-routes — পেজ, Server Action ও API

> Version: 0.1 · Date: 2026-10-31
> ভিত্তি: `docs/01-PRD.md` (v0.3), `prisma/schema.prisma`
> নিয়ম: ডেটা পড়া হবে Server Component-এ, ফর্ম সাবমিট ও পরিবর্তন হবে Server Action-এ। Route Handler (`/api/...`) শুধু সেখানে, যেখানে বাইরের কেউ কল করে (SMS ওয়েবহুক, Android গেটওয়ে, cron) অথবা ফাইল ফেরত দিতে হয় (PDF, Excel)।

---

## 1. ডোমেইন ও স্কুল চেনা (Multi-tenant routing)

| URL | কী |
| --- | --- |
| `yourapp.com` | প্রোডাক্টের পরিচিতি পেজ (পরে) ও সুপার অ্যাডমিন লগইন |
| `yourapp.com/super/...` | সুপার অ্যাডমিন প্যানেল |
| `{schoolCode}.yourapp.com/...` | একটা নির্দিষ্ট স্কুলের অ্যাপ |

- `src/proxy.ts` (Next.js 16; পুরনো ভার্সনে `middleware.ts`) হোস্টনেম থেকে `schoolCode` বের করে রিকোয়েস্ট হেডারে বসাবে।
- `getCurrentSchool()` হেডার থেকে কোড নিয়ে ডাটাবেস থেকে স্কুল আনবে; স্কুল না পেলে বা SUSPENDED/CLOSED হলে নির্দিষ্ট পেজ দেখাবে।
- লোকাল ডেভেলপমেন্টে: `demo.localhost:3000` (ব্রাউজার `*.localhost` নিজেই চেনে)।
- রক্ষণাবেক্ষণ মোড (T7.10) এখানেই: চালু থাকলে স্কুলের হোস্টে `proxy.ts` নিজেই "রক্ষণাবেক্ষণ চলছে" পেজ (503) দেয়, পাতা পর্যন্ত যায় না (§৭-এর শেষে কী খোলা থাকে)।
- লগইন করা ইউজারের `schoolId` আর সাবডোমেইনের স্কুল না মিললে সেশন বাতিল।

---

## 2. ফোল্ডার কাঠামো

```text
src/
  proxy.ts                      # subdomain → schoolCode, auth redirect
  app/
    (auth)/                     # login, OTP, password pages
    super/                      # SUPER_ADMIN panel
    admin/                      # school staff panel (ADMIN, OFFICE_STAFF, ACCOUNTANT, TEACHER, CLASS_TEACHER)
    portal/                     # STUDENT and GUARDIAN portal (mobile-first)
    api/                        # route handlers (webhooks, gateway, cron, files)
  server/
    actions/                    # server actions, one file per module
    services/                   # business logic: gpa.ts, fees.ts, late-fee.ts, promotion.ts ...
    sms/                        # adapter.ts, drivers/provider-api.ts, drivers/mobile-gateway.ts, providers/*
    pdf/                        # marksheet, receipt, id-card, admit-card templates
    queries/                    # reusable read queries for server components
  lib/
    db.ts                       # Prisma client + tenant extension (auto schoolId)
    auth.ts                     # Auth.js config (credentials + OTP)
    permissions.ts              # role → permission map, can(), requireRole()
    tenant.ts                   # getCurrentSchool()
    validation/                 # zod schemas shared by forms and actions
    i18n/                       # bn.json, en.json
  components/                   # ui (shadcn), forms, tables, layout
```

---

## 3. লগইন পেজ — `(auth)`

| পেজ | কে | কাজ | US |
| --- | --- | --- | --- |
| `/login` | স্টাফ, শিক্ষার্থী | ইমেইল/ফোন/Student ID + পাসওয়ার্ড | 1.1, 1.3 |
| `/login/guardian` | অভিভাবক | মোবাইল নম্বর → OTP | 1.2 |
| `/forgot-password` | স্টাফ, শিক্ষার্থী, সুপার অ্যাডমিন | ধাপ ১: ৬ সংখ্যার কোড পাঠানো; ধাপ ২: কোড + নতুন পাসওয়ার্ড (একই পেজে) | 1.5 |
| `/change-password` | সবাই | পাসওয়ার্ড বদল (প্রথম লগইনে বাধ্যতামূলক) | 1.3, 1.5 |
| `/suspended` | সবাই | সাবস্ক্রিপশন বন্ধের বার্তা | 0.3 |

**Actions — `server/actions/auth.ts`**

| Action | কাজ |
| --- | --- |
| `requestOtp(phone)` | `/login/otp`: যেকোনো নম্বরে একই উত্তর; সন্তান পড়ছে এমন অভিভাবক হলে কোড SMS-এ (সাথে সাথে পাঠানো); মিনিটে ১টা, ঘণ্টায় ৫টার বেশি নয় |
| `verifyOtp(phone, code)` | OTP যাচাই, লগইন সেশন |
| `changePassword(old, new)` | পাসওয়ার্ড বদল, `mustChangePassword = false` |
| `requestPasswordReset(identifier)` / `resetPassword(token, new)` | পাসওয়ার্ড রিসেট |

লগইন ও লগআউট Server Action দিয়ে (`loginAction`, `logoutAction` — `src/server/auth/actions.ts`); সেশন `jose` দিয়ে সাইন করা কুকি। ৫ বার ভুলে ১৫ মিনিট লক।

---

## 4. সুপার অ্যাডমিন — `/super` (শুধু SUPER_ADMIN)

| পেজ | কাজ | US |
| --- | --- | --- |
| `/super` | সব স্কুলের সারাংশ: চালু / বন্ধ স্কুল, সাবস্ক্রিপশনের অবস্থা (টাকা দেওয়া, ট্রায়াল, ৭ দিনে শেষ, বাড়তি সময়, শুধু দেখা, নেই), শিক্ষার্থী, এ মাসের সাবস্ক্রিপশন আয় (গত মাসের তুলনা, গত ৬ মাস), মাসিক নিয়মিত আয়, SMS লাভ, ক্রেডিট কম স্কুল, নবায়নের জন্য যাদের ফোন করতে হবে (জরুরি আগে), বড় স্কুল, গেটওয়ে ফোন | 0.5 |
| `/super/schools` | স্কুল তালিকা, স্ট্যাটাস ফিল্টার | 0.1 |
| `/super/schools/new` | নতুন স্কুল + প্রথম ADMIN | 0.1 |
| `/super/schools/[id]` | স্কুলের তথ্য, সাবস্ক্রিপশন ইতিহাস, SMS ক্রেডিট বিক্রি (প্যাকেজ বা নিজে লিখে; কমাতে কারণ লাগে), গত ৬ মাসের ক্রেডিট কেনা ও ব্যবহার (কী কাজে কত, ফেরত, সংশোধন) ও সাম্প্রতিক লেনদেন, স্তর চালু/বন্ধ (প্রতি স্তরে ক্লাস ও শিক্ষার্থী; শিক্ষার্থী থাকলে বন্ধ হয় না), নিজস্ব ডোমেইন (সেভ / সরানো, DNS ধাপ, "DNS দেখুন"), ডেমো স্কুল চালু/বন্ধ (কোড আবার লিখে; টাকা দেওয়া বা নিজের ডোমেইনের স্কুল নয় — `setSchoolDemoAction`, T22.1), ডেমো স্কুলে "ডেমো ডাটা" ধাপে ধাপে ভরা ও শেষ চালানো (`fillDemoAction`, T22.3), "এখনই রিসেট করুন" (কোড লিখে, `resetDemoAction`, T22.5), "স্বয়ংক্রিয় রিসেট" সময়সূচি ও শেষ ফল, "দেখেছি" (`saveDemoScheduleAction`, `seenDemoAlertAction`, T22.6), স্ট্যাটাস বদল | 0.3, 0.4, 22.1, 22.3, 22.5, 22.6 |
| `/super/plans` | প্ল্যান তালিকা ও এডিট; T18.2 ফাইল রাখার জায়গা (MB, খালি = সীমা নেই) | 0.2 |
| `/super/search` | T19.4–T19.6 সার্চ ইঞ্জিন: Google service account (JSON key সিল করা, শুধু ইমেইল দেখায়), property (খালি = `sc-domain:<ROOT_DOMAIN>`), "সংযোগ পরীক্ষা", মোছা (`saveGoogleAction`, `testGoogleAction`, `clearGoogleAction`, `src/server/seo/google-settings.ts`); চালু অ-ডেমো স্কুলের তালিকা — জমা, Google শেষ কবে পড়েছে, হোমপেজ Google-এ আছে কি না, ভুল; "আবার জমা দিন" / "এখন দেখুন" (`superSchoolSearchAction`); ছাঁকনি `?show=missing` | — |
| `/super/storage` | T18.5 ফাইল স্টোরেজ: প্রতি স্কুলের ব্যবহার প্ল্যানের সীমার তুলনায় (ট্র্যাশসহ, বার ও %), সবচেয়ে ভরা আগে; "সীমার কাছে" (৮০%+) ছাঁকনি; ট্র্যাশ ও অব্যবহৃত ফাইলের জায়গা; মোট হিসাব (`src/server/super/storage.ts`) | — |
| `/super/subscriptions` | মেয়াদ শেষের পথে ও GRACE অবস্থার স্কুল | 0.3 |
| `/super/manual`, `/super/manual/super/[slug]` | সুপার অ্যাডমিনের সহায়িকা: অধ্যায়ের তালিকা আর অধ্যায় ("দেখিয়ে দিন" ট্যুরসহ); প্যানেলের ওপরে "?" সেই পাতার অধ্যায় খোলে (T24.7) | — |
| `/super/sms` | প্ল্যাটফর্মের SMS: প্রোভাইডার অ্যাকাউন্ট (API কী এনক্রিপ্ট), রাউটিং (প্রথম পথ, OTP-র পথ, জরুরিতে ফলব্যাক), টেস্ট SMS; সব আসল স্কুলের ক্রেডিট শূন্য (RESET লিখে; ডেমো বাদ; অপেক্ষার SMS বাতিল, ফেরত নয়; ইতিহাসে একটা সংশোধন) | 8.3 |
| `/super/sms/devices` | গেটওয়ে ফোন যোগ (টোকেন/QR), প্রতিটি সিম: নম্বর, অপারেটর, দৈনিক সীমা (১৯০), প্রতি মিনিট, খরচ; আজ কত গেছে, অনলাইন কিনা | 8.3 |
| `/super/schools/[id]/users` | একটি স্কুলের সব লগইন (সুপার অ্যাডমিন): খোঁজা (সবাই/অ্যাডমিন/স্টাফ/শিক্ষার্থী/অভিভাবক), চালু/বন্ধ, সব ডিভাইস থেকে লগআউট, অস্থায়ী পাসওয়ার্ড, লগইনের ইমেল/ফোন, অ্যাডমিন ভূমিকা দেওয়া/সরানো (স্টাফ, শেষ অ্যাডমিন নয়), নতুন অ্যাডমিন; স্পর্শকাতর কাজে আবার পাসওয়ার্ড (১০ মিনিট, `super_reauth` কুকি); স্কুলের অডিট লগে "প্ল্যাটফর্ম", স্কুলের অ্যাডমিনের বেলে `platform.userChanged` | 6.15 |
| `/super/users?q=` | সব স্কুলে ইমেল/মোবাইল/লগইন নাম/স্টাফের নাম দিয়ে খোঁজা (৫০টি), স্কুলের ইউজার পাতার লিংক | 6.15 |
| `/super/schools/[id]` → "স্কুল হিসেবে প্রবেশ" | স্কুলের একজন সক্রিয় অ্যাডমিনের অ্যাকাউন্টে নতুন ট্যাবে স্কুলের প্যানেল (`startImpersonationAction` → `https://<code>.<root>/api/impersonate?t=…`, এক-বারের টোকেন ৬০ সেকেন্ড; সেশন সর্বোচ্চ ১ ঘণ্টা, ওপরে বেগুনি ব্যানর ও "বের হোন" — `leaveImpersonationAction`, শুধু-দেখার মোডেও খোলা); যা সেভ হয় তা সেই অ্যাডমিনের নামে; প্রবেশের তথ্য শুধু প্ল্যাটফর্ম-লগে (একই পাতায় শেষ ১০টি) | 6.17 |
| `/super/help?status=` | সব স্কুলের সাহায্যের অনুরোধ (খোলা/কাজ চলছে/সমাধান/বন্ধ/সব), খোলার সংখ্যা | 6.16 |
| `/super/help/[id]` | একটি অনুরোধ: লেখা, উত্তরের ধারা, উত্তর + অবস্থা (`answerHelpAction`), PDF (`/super/help/[id]/pdf`), স্কুলের ইউজার পাতার লিংক | 6.16 |
| `/super/profile` | সুপার অ্যাডমিনের নিজের প্রোফাইল: নাম ও মোবাইল, ইমেল বদল (পাসওয়ার্ড + নতুন ঠিকানায় কোড; পুরোনো ঠিকানায় জানানো), পাসওয়ার্ড বদলের লিংক, অন্য সব ডিভাইস থেকে লগআউট, শেষ লগইন ও সাম্প্রতিক কাজ | 6.14 |
| `/super/settings` | প্ল্যাটফর্ম সেটিংস: রক্ষণাবেক্ষণ মোড (চালু/বন্ধ, পেজের লেখা, আনুমানিক শেষ; `.env`-এর `MAINTENANCE_MODE` চালু থাকলে জানায়); সব স্কুলের সব PDF-এর প্রতিটি পাতার নিচের লেখা ("Developed by …", খালি = নেই); লগইন OTP ও পাসওয়ার্ড রিসেট কোডের মেয়াদ (মিনিট); ইমেলের মেইল সার্ভার (SMTP; পাসওয়ার্ড এনক্রিপ্ট, দেখানো হয় না; পরীক্ষা ইমেল নিজের ঠিকানায়) | 7.10, 6.12, 6.13; ওয়েবসাইটের নিচের ক্রেডিট লাইন — চালু/বন্ধ, শুরুর লেখা, নাম, লিংক (ডিফল্ট "Designed & Developed by Diverce IT" → https://diverceit.com, নামটি ব্যাকলিংক; স্কুল সরাতে পারে না; অডিট লগে); প্রোডাক্ট ওয়েবসাইটের দাম (মাসে প্রতি শিক্ষার্থী টাকা, বাৎসরিক প্ল্যানে কত মাস ছাড়) আর ফোন/WhatsApp ও ইমেইল (অডিট লগে) |
| `/super/leads` | ডেমোর অনুরোধ (লিড): প্রোডাক্ট ওয়েবসাইট থেকে যারা ফ্রি ডেমো চেয়েছেন — স্কুল, জেলা, নাম, শিক্ষার্থী, মোবাইল (চাপলে ফোন), বার্তা; অবস্থা (নতুন → কথা হয়েছে → ডেমো দেখানো হয়েছে → চুক্তি হয়েছে / হয়নি) আর নোট; অবস্থা দিয়ে ছাঁকা; অডিট লগে | প্রোডাক্ট সাইট |
| `/scan/<token>` | মোবাইল স্ক্যানার (পাবলিক, QR-এর টোকেনই প্রমাণ): ক্যামেরায় বারকোড/QR পড়ে কম্পিউটারে পাঠায়, হাতে কোডও লেখা যায় | — |
| `/admin/settings/payments` | অভিভাবকের পেমেন্ট (ADMIN): SSLCommerz, বিকাশ মার্চেন্ট, সোনালী পেমেন্ট গেটওয়ে (T10.8: API Username/Password সিল করা, সোনালী অ্যাকাউন্ট, UAT), অফিসে নগদ — প্রতিটি ভর্তি ফি আর মাসিক/অন্যান্য ফি-র জন্য আলাদা চালু (`/admin/admission/payment` এখানে চলে আসে) | — |
| `/admin/fees/online` | অনলাইনে আসা ফি (ACCOUNTANT/ADMIN): সব চেষ্টা, রিসিট; টাকা এসেছে কিন্তু রিসিট হয়নি এমনগুলো আলাদা করে দেখায় | — |
| `/portal/fees` (পরিবর্তন) | অভিভাবক এই বছরের বকেয়া (বা কম) বিকাশ/SSLCommerz-এ দেন; ফিরে এসে `?pay=` ফলাফল আর রিসিটের লিংক | — |
| API: `POST /api/fees/pay` (অভিভাবক), `GET /api/fees/bkash/callback`, `POST /api/fees/sslcommerz/<success\|fail\|cancel\|ipn>`, `GET\|POST /api/fees/spg/return?t=` (T10.8) | গেটওয়ের নিজের API নিশ্চিত করলেই রিসিট (PaymentMethod SSLCOMMERZ / BKASH_PGW / SPG) আর রিসিট SMS | — |
| `/super/sms/report` | ক্রেডিটের দাম ও প্যাকেজ; স্কুলভিত্তিক মাসিক ব্যবহার, আয়, খরচ, লাভ (Excel/PDF); ক্রেডিট কম এমন স্কুলের তালিকা (বিক্রির লিংক) | 0.4, 8.3 |

**Actions — `server/actions/super.ts`**

| Action | কাজ |
| --- | --- |
| `createSchool(data)` | স্কুল + SchoolSetting + ডিফল্ট মাস্টার ডেটা (ক্লাস, গ্রেড স্কেল, ফি-এর ধরন, SMS টেমপ্লেট) + ADMIN ইউজার, এক ট্রানজ্যাকশনে |
| `updateSchool(id, data)` / `setSchoolStatus(id, status)` | তথ্য ও স্ট্যাটাস |
| `createPlan` / `updatePlan` | প্ল্যান |
| `createSubscription(schoolId, planId, dates)` / `recordSubscriptionPayment(...)` | সাবস্ক্রিপশন ও পেমেন্ট এন্ট্রি |
| `addSmsCredits(schoolId, credits, amount)` | SMS ক্রেডিট যোগ |
| `saveSmsProvider`, `saveSmsRouting`, `sendTestSms` | `/super/sms` (`server/super/sms-actions.ts`) |
| `zeroAllCreditsAction`, `zeroSchoolCreditsAction` (স্কুলের পাতায়, টিক দিয়ে) | `/super/sms`, `/super/schools/[id]` (`server/super/sms-report-actions.ts`, নিয়ম `server/super/sms-zero.ts`) |
| `registerGatewayDevice`, `saveGatewaySim`, `revokeGatewayDevice`, `removeDeviceAction`, `removeSimAction` (শুধু যে ফোন/সিম দিয়ে কোনো SMS যায়নি; ইতিহাস থাকলে বন্ধ করুন) | `/super/sms/devices` |
| `savePdfCreditAction`, `saveFooterCreditAction` | `/super/settings` |
| `saveMaintenanceAction` | `/super/settings` |
| `saveProductSiteAction` | `/super/settings` |
| `updateLeadAction` | `/super/leads` |
| `requestDemoAction` | `/` (মূল ডোমেইন; লগইন ছাড়া, এক ঠিকানা থেকে ঘণ্টায় ৫টা) |
| `saveCodeMinutesAction` | `/super/settings` |
| `saveSuperProfileAction`, `emailChangeAction`, `logoutOtherDevicesAction` | `/super/profile` |
| `superReauthAction`, `superSetUserActiveAction`, `superResetPasswordAction`, `superLogoutUserAction`, `superSetAdminAction`, `superEditLoginAction`, `superAddAdminAction` | `/super/schools/[id]/users` |
| `saveSmtpAction`, `clearSmtpAction`, `testSmtpAction` | `/super/settings` |
| `startScannerAction`, `endScannerAction`, `removeScannerPhoneAction` (student.read) | স্কুল প্যানেলের হেডার: মোবাইল স্ক্যানার |
| API: `POST /api/scan/join`, `POST /api/scan/send` (ফোন, টোকেন/কী দিয়ে), `GET /api/scan/stream` (কম্পিউটার, SSE) | মোবাইল স্ক্যানার |

---

## 5. স্কুল প্যানেল — `/admin`

মেনু রোল অনুযায়ী দেখাবে; প্রতিটি Action-এর ভেতরে আবার `requireRole()` চেক হবে।
নিচে "রোল" কলামে সংক্ষেপ: **A** = ADMIN, **O** = OFFICE_STAFF, **C** = ACCOUNTANT, **T** = TEACHER, **CT** = CLASS_TEACHER।

### 5.1 ড্যাশবোর্ড

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin` | সবাই | রোল অনুযায়ী কার্ড: "বিদ্যালয় এক নজরে" (A, O: ছাত্র, ছাত্রী — চলতি সেশনে পড়ছে; A: শিক্ষক, কর্মচারী — কর্মরত, পুরুষ/নারী/লিঙ্গ লেখা নেই; প্রতিটা বক্স থেকে মিলিয়ে তালিকা) ও শ্রেণিভিত্তিক ছাত্র/ছাত্রী টেবিল (গ্রুপ থাকলে গ্রুপ অনুযায়ী ভাগ, প্রতিটা সংখ্যা থেকে সেই শিক্ষার্থীদের তালিকা), আজকের উপস্থিতি, কালেকশন, বকেয়া, SMS ক্রেডিট ও গেটওয়ে, মেয়াদ, নোটিশ; শিক্ষকের জন্য "আজকের হাজিরা বাকি"; টানা অনুপস্থিতদের তালিকা (নিজের সেকশন), এই সেশনে চলে যাওয়া (TC / ড্রপআউট / অন্য); "ওয়েবসাইট Google-এ" কার্ড (`settings.manage`, Google সংযোগ থাকলে, ডেমো নয়: Google-এ আছে / জমা হয়েছে / যাচাই বাকি / সমস্যা, "আবার জমা দিন" দিনে একবার — `schoolAskAgainAction`, T19.6) | 10.1 |
| টপবারের খোঁজা (Ctrl K, ⌘K, `/`) | সবাই (প্রতিটি ধরন নিজের অনুমতিতে) | মেনুর পাতা ও কিছু ভেতরের পাতা (নামে, দুই ভাষায়), সহায়িকার অধ্যায় (নিজের পড়ার মতো বইয়ের; শিরোনাম বা উপশিরোনামে, T24.8), শিক্ষার্থী (`student.read`; শিক্ষক শুধু নিজের ক্লাস/সেকশন — `studentScope`; Student ID, রোল, অভিভাবকের মোবাইল, নাম; সাথে "ফি আদায়" `fee.collect`, "আইডি কার্ড" `certificate.print`), অভিভাবক (`student.write`), শিক্ষক-কর্মচারী (`staff.manage`), রসিদ (`fee.collect`, প্ল্যানে ফি থাকলে); NID, বেতন, ব্যাংক নয়; শুধু পড়া, তাই view-only স্কুলেও চলে (`src/server/search/panel-search.ts`) | `GET /api/admin/search?q=` |

### 5.2 সেটিংস — `server/actions/settings.ts`

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/settings/school` | A | স্কুল প্রোফাইল, লোগো, স্বাক্ষর | 2.1 |
| `/admin/settings/general` | A | ভাষা, সাপ্তাহিক ছুটি, শিক্ষার্থী লগইন কোন ক্লাস থেকে, শিক্ষার্থী ফি দেখবে কিনা, SMS চালু/বন্ধ (T11.5: প্রোফাইল বদলের অনুরোধ ও ব্যাংক অ্যাকাউন্ট বদল — `smsOnProfileChange`), টানা কত দিন অনুপস্থিত (ডিফল্ট ৭) | 1.3, 9.2 |
| `/admin/settings/grade-scales` | A | গ্রেড স্কেল তৈরি ও এডিট | 7.3 |
| `/admin/settings/late-fees` | A | ফি-এর ধরন অনুযায়ী জরিমানার নিয়ম | 6.5 |

Actions: `updateSchoolProfile`, `updateGeneralSettings`, `saveGradeScale`, `saveLateFeeRule` (SMS প্রোভাইডার ও গেটওয়ে স্কুলের নয়: সুপার অ্যাডমিনের `/super/sms`)

### 5.3 একাডেমিক সেটআপ — `server/actions/academic.ts`

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/academic/sessions` | A | session তৈরি, "চলতি" করা | 2.2 |
| `/admin/academic/classes` | A | ক্লাস, স্তর, ক্রম | 2.3 |
| `/admin/academic/groups` | A | গ্রুপ | 2.3 |
| `/admin/academic/sections` | A | সেকশন (ক্লাস + নাম + ভার্সন + শিফট + গ্রুপ) | 2.3 |
| `/admin/academic/subjects` | A | বিষয়, কোড, দুই-পত্রের বিষয়, স্তর (সব শ্রেণি / প্রাক-প্রাথমিক / প্রাথমিক / মাধ্যমিক / উচ্চ মাধ্যমিক: কোড একই স্তরে একবার — এসএসসির ১০৯ গণিত আর এইচএসসির ১০৯+১১০ অর্থনীতি পাশাপাশি; "সব শ্রেণি"-র কোড সব স্তরে নেওয়া; স্তর বদল শুধু যদি বিষয়টি যেসব শ্রেণিতে আছে সেগুলোর সঙ্গে মেলে) | 2.4 |
| `/admin/academic/subjects/import` | A (`academic.manage`) | CSV ফাইল (বা পেস্ট) দিয়ে একসাথে অনেক বিষয়: কলাম code, name_bn, name_en, paper2_code, religion, stage (বাংলা/ইংরেজি শিরোনাম; stage ফাঁকা = সব শ্রেণি; একই কোড দুই স্তরে চলে); "যাচাই করুন" প্রতিটি লাইনের ফল দেখায় (নতুন / আগে থেকেই আছে / ভুল ও কারণ), তারপর নতুনগুলো এক transaction-এ যোগ (`importSubjectsAction`, সর্বোচ্চ ৩০০ লাইন), অডিট লগে IMPORT; নমুনা CSV | — |
| `/admin/academic/class-subjects/import` | A (`academic.manage`) | CSV দিয়ে একসাথে অনেক ক্লাসে বিষয়: class, subject_code, group, type, written/mcq/practical full ও pass (বাংলা/ইংরেজি শিরোনাম; ক্লাস ও বিভাগ নামে, বিষয় কোডে — শ্রেণির নিজের স্তরে, না থাকলে "সব শ্রেণি"-তে; অন্য স্তরের কোড ভুল; পত্রের কোড দিলে দুই পত্রই; ফাঁকা পাস = ৩৩%); "যাচাই করুন" প্রতিটি লাইন ফর্মের নিয়মে দেখায় (নতুন / ক্লাসে আগেই আছে / ভুল ও কারণ, ফাইলের ভেতরের দ্বন্দ্ব), নতুনগুলো এক transaction-এ (`importClassSubjectsAction`, সর্বোচ্চ ৫০০ লাইন), অডিট লগে IMPORT; নমুনা CSV | — |
| `/admin/academic/class-subjects` | A | ক্লাস/গ্রুপ অনুযায়ী বিষয় ও নম্বর বণ্টন; বাছাইযোগ্য বিষয়ে "শুধু ৪র্থ" চিহ্ন (কৃষি, গার্হস্থ্য); ৯ম–১২শ শ্রেণিতে প্রতিটি শ্রেণি/বিভাগের নিয়ম — কয়টা বাছাইযোগ্য বিষয় নিতে হবে, ৪র্থ বাধ্যতামূলক কি না (`saveElectiveRuleAction`, বিভাগের নিয়ম আগে, না থাকলে শ্রেণির; ফাঁকা = নিয়ম নেই; অডিট লগ); ভর্তি ও সম্পাদনার ফর্ম এই নিয়মে যাচাই করে; আবশ্যিক বিষয়ে "রেজাল্টে গণ্য" টিক (না থাকলে GPA/পাস-ফেল/মোট/মেধার বাইরে, তালিকায় ব্যাজ); T9.1: আবশ্যিক বিষয়ে "নম্বর" — আবশ্যক / ঐচ্ছিক (খালি রাখা যায়, কখনো গণ্য নয়) / নেই (শিট ও রেজাল্টে নেই), আর সব বিষয়ে "পরীক্ষার রুটিন ও প্রবেশপত্রে থাকবে"; এগুলো ক্লাসের ডিফল্ট, প্রতিটি পরীক্ষা নিজের কপি রাখে | 2.4, 7.3, T9.1 |
| `/admin/academic/teachers` | A | বিষয় শিক্ষক ও শ্রেণি শিক্ষক অ্যাসাইন | 2.5 |
| `/admin/academic/teachers/import` | A (`academic.manage`) | CSV দিয়ে শিক্ষক বণ্টন: class, section, subject_code (বা "শ্রেণি শিক্ষক"), teacher (মোবাইল বা একক নাম), ঐচ্ছিক shift/version/session (ফাঁকা = চলতি); "যাচাই করুন" প্রতিটি লাইন দেখায় (নতুন / বদলাবে — এখন কে আছেন / আগেই আছে / ভুল ও কারণ; শিক্ষক রোল না থাকলে সতর্কতা), ভালোগুলো এক transaction-এ (`importTeachersAction`, সর্বোচ্চ ১০০০ লাইন), কাউকে মোছে না; অডিট লগে আগে-পরের নাম; নমুনা CSV | — |
| `/admin/academic/routine` | A | সেকশনের সাপ্তাহিক রুটিন গ্রিড, শিক্ষক ডাবল বুকিং চেক | 9.2 |
| `/admin/academic/holidays` | A | ছুটির তালিকা; T27.2 আংশিক দিনের ছুটি ("কখন ছুটি", শুধু এক দিন; হাজিরায় ক্লাসের দিন — `off-days.ts`), "ওয়েবসাইটে দেখাও" (শুরুতে চালু; তালিকা থেকে চালু/বন্ধ `setHolidayWebsiteAction`) | 2.6 |

Actions: `saveSession`, `setCurrentSession`, `saveClass`, `saveGroup`, `saveSection`, `saveSubject`, `saveClassSubjects`, `saveSectionTeachers` (one section: class teacher + subject teachers), `copyTeachers` (from the previous session), `saveRoutinePeriod`, `deleteRoutinePeriod`, `saveHoliday`, `deleteHoliday`

### 5.4 শিক্ষার্থী ও অভিভাবক — `server/actions/students.ts`

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/students` (`?groupId=` গ্রুপ, `?gender=MALE\|FEMALE\|OTHER`) | A, O, C, CT | খোঁজা ও ফিল্টার (সেশন, ক্লাস, সেকশন, গ্রুপ — শুধু যে ক্লাসে গ্রুপওয়ালা শিক্ষার্থী আছে, ছাত্র/ছাত্রী, অবস্থা), ওপরে পুরো ফিল্টার করা তালিকার ছাত্র/ছাত্রী সংখ্যা, Excel/PDF এক্সপোর্ট একই ফিল্টারে | 3.3 |
| `/admin/students/new` (`?application=` নির্বাচিত অনলাইন আবেদন থেকে ভরা ফর্ম; ভর্তি হলে আবেদন ADMITTED) | A, O | ভর্তি ফর্ম (শিক্ষার্থী + অভিভাবক + এনরোলমেন্ট) | 3.1, 3.2 |
| `/admin/students/import` | A, O | তালিকা থেকে শিক্ষার্থী (Excel/CSV): আগে পুরো তালিকা যাচাই (কিছু সেভ হয় না, প্রতিটা ভুল ঘর দেখায়), সব ঠিক হলে admitStudent() দিয়ে সবাই; একই মোবাইলে ভাই-বোন এক অভিভাবকে; পিতা-মাতার নাম Student.fatherName/motherName | 3.1 |
| `/admin/students/collect` (`?session=`) | A, O (`student.write`) | T28 তথ্য সংগ্রহ: শ্রেণি ধরে ফরম চালু/বন্ধ ও শেষ তারিখ (`setClassFormAction`), লিংক, নতুন লিংক (`renewFormCodeAction`), QR পোস্টার, কাগজের ফরম, জমার সংখ্যা; T28.9 শ্রেণি ধরে "মোবাইল যাচাই (SMS কোড)" চালু/বন্ধ, শুরুতে বন্ধ (`setPhoneCheckAction`, চালুর আগে ক্রেডিট দেখিয়ে প্রশ্ন); T28.11 শ্রেণি ধরে "এক ফোন থেকে দিনে" (শুরুতে ৫, ১–২০০; `setDeviceLimitAction`, ক্লাস টিচার পুরো ক্লাস ভরলে বাড়ানো; যাচাই চালু থাকলে হলুদ সতর্কতা; লাল চিহ্ন এই সীমা মেনে) | 3.1 |
| `/admin/students/collect/[id]` (`?status=&section=&q=`), `/new`, `/[entryId]` | A, O (`student.write`) | T28 জমার তালিকা ও একসাথে অনুমোদন (`approveEntriesAction`, একবারে ৫০, প্রত্যেকে `admitStudent()` দিয়ে); কাগজের ফরম তোলা (`officeEntryAction`); একজনের তথ্য ঠিক করা (`officeCorrectAction`), ফেরত/বাদ/আবার অপেক্ষায় (`decideEntryAction`); T28.9 সন্দেহজনক চিহ্ন (একই ফোন থেকে ৩টার বেশি, অদ্ভুত নাম), `?device=` এক ফোনের সব জমা, টিক দিয়ে কারণসহ একসাথে বাদ (`rejectEntriesAction`, একবারে ২০০) | 3.1 |
| `/admin/students/[id]` | A, O, C, CT | প্রোফাইল ট্যাব: তথ্য, অভিভাবক, এনরোলমেন্ট ইতিহাস, হাজিরা, ফি, রেজাল্ট | 3.4 |
| `/admin/students/[id]/edit` | A, O | এডিট (অডিট লগসহ) | 3.4 |
| `/admin/students/[id]/class-fix` | A, O (`student.write`) | T2.21 শ্রেণি সংশোধন (ভুল শ্রেণিতে ভর্তি): এই সেশনেই নতুন শ্রেণি-সেকশন-রোল-গ্রুপ-বিষয় (`checkEnrollment`); "দেখুন কী বদলাবে" (`planClassFix`) তারপর প্রয়োগ (`correctClass`); আটকায় — ফি জমা, নম্বর, রেজাল্ট/মন্তব্য/সংশোধন, বোর্ড পরীক্ষার্থী; একটুও জমা না হওয়া বিল মুছে নতুন হারে আবার (`generateInvoices` + `enrollmentIds`), পরীক্ষার ফির বিল মুছে যায়; অডিট `CLASS_FIX`, প্রোফাইলের ইতিহাসে | — |
| `/admin/students/session-fix` | A, O (`student.write`) | T2.23 সেশন সংশোধন (ভুল সেশনে ভর্তি, যেমন ২০২৭-এর ষষ্ঠ শ্রেণি ২০২৬-এ): `?from=&class=&to=` (একই ধরনের সেশন); তালিকায় প্রতিজনের নতুন রোল (ফাঁকা থাকলে একই, নইলে পরের) বা আটকানোর কারণ (`sessionFixSetup`) — টাকা জমা, নম্বর, রেজাল্ট, বোর্ড, হাজিরা, হোমওয়ার্ক চেক, ছুটি, নতুন সেশনে আগেই ভর্তি; টিক দিয়ে সরানো (`moveToSessionAction` → `moveToSession`): ভর্তির রেকর্ডটাই নতুন সেশনে (শ্রেণি/সেকশন/বিষয় একই), না-দেওয়া বিল মুছে এককালীন ফি নতুন সেশনের হারে আবার; অডিট `SESSION_FIX`, প্রোফাইলের ইতিহাসে; `?done=সরানো-বিল-এককালীন` | — |
| `/admin/students/[id]/tc` | A, O | চলে যাওয়া: ধরন (TC / পড়া ছেড়ে দিয়েছে / অন্য; ড্রপআউট TC পায় না), "চলে গেছে" স্ট্যাটাস, বকেয়া সতর্কতা; T13.3 TC হলে চরিত্র (ঐচ্ছিক) আর একই transaction-এ ছাড়পত্র রেজিস্টারে (নম্বর, ছাপার লেখার স্থায়ী কপি); প্রোফাইলে "ছাড়পত্র প্রিন্ট"; TC ফিরিয়ে নিলে ছাড়পত্র বাতিল (কারণসহ); T16.6 লাইব্রেরি: চালু কার্ড একই transaction-এ বাতিল (TC ফিরিয়ে নিলে আবার চালু), ফেরত না দেওয়া বইয়ের সতর্কতা ও অডিট লগে, স্কুলের নিয়মে (`tcBlocks`) বই বাকি থাকলে TC হয় না | 3.7 |
| `/admin/students/[id]/testimonial` | A, O (`certificate.print`), প্ল্যানে certificates | T13.4 প্রশংসাপত্র: পরীক্ষা (এসএসসি/এইচএসসি/দাখিল/আলিম), পাসের বছর, বোর্ড (স্কুলের বোর্ড দিয়ে শুরু), শিক্ষাবর্ষ, রোল, রেজিস্ট্রেশন, বিভাগ, জিপিএ, চরিত্র — অনিয়মিত পরীক্ষার্থীর বোর্ড তালিকা থেকে রেজিস্ট্রেশন/শিক্ষাবর্ষ/জিপিএ আগে থেকে বসে; সেভ করলে রেজিস্টারে (`issueTestimonialAction`); প্রোফাইলের "সনদ" সারিতে শিক্ষার্থীর সব সনদ (বাতিলগুলো কাটা দাগে), প্রতিটি থেকে প্রিন্ট | — |
| `/admin/students/[id]/attestation` | A, O (`certificate.print`), প্ল্যানে certificates | T13.5 প্রত্যয়নপত্র (শুধু এখন পড়ছে এমন — সক্রিয়, এই সেশনে ভর্তি) বা চারিত্রিক সনদ (প্রাক্তনের জন্যও: "ছিল" লেখা): সব তথ্য রেকর্ড থেকে (নাম, পিতা-মাতা, জন্ম তারিখ, শ্রেণি, শাখা, রোল, বিভাগ, সেশন), অফিস দেয় কী কাজে (ঐচ্ছিক) ও চরিত্র; `?kind=CHARACTER`; সেভ করলে রেজিস্টারে (`issueAttestationAction`) | — |
| `/admin/staff/[id]/certificate` | A (`staff.manage`), প্ল্যানে certificates | T13.6 শিক্ষক-কর্মচারীর অভিজ্ঞতা সনদ বা চাকরির প্রত্যয়নপত্র (শুধু কর্মরতের): তথ্য প্রোফাইল থেকে (নাম, পিতা-মাতা, জন্ম তারিখ, পদবি, চাকরির ধরন, যোগদান, শিক্ষকের বিষয়, এমপিও থাকলে ইনডেক্স), মেয়াদ আজ পর্যন্ত বা — যিনি চলে গেছেন — অফিসের দেওয়া শেষ কর্মদিবস পর্যন্ত; অফিস দেয় কী কাজে (ঐচ্ছিক) ও আচরণ; ওপরে তাঁর দেওয়া সনদের তালিকা (প্রিন্ট লিংক); সেভ করলে রেজিস্টারে (`issueStaffCertificateAction`) | — |
| `/admin/students/id-cards` | A, O | একজন বা পুরো সেকশনের আইডি কার্ড | 3.5 |
| `/admin/students/subjects?class=&section=&group=&q=` | A, O, T (নিজের শ্রেণি/শাখা) | বিষয় তালিকা: শ্রেণি (আবশ্যিক), শাখা, বিভাগ, শিক্ষার্থী (নাম/আইডি/রোল) দিয়ে ফিল্টার; কে কোন বিষয় (✓/৪র্থ/ধর্ম), প্রতি বিষয়ে কতজন, যাদের হিসাব মেলে না; Excel, PDF; `&edit=1` (student.write): অনেকের গ্রুপ/ঐচ্ছিক/৪র্থ একসাথে সংশোধন (`saveSubjectsAction`) | — |
| `/admin/students/promotion` | A | session শেষে প্রমোশন উইজার্ড | 3.6 |
| `/admin/guardians` | A, O | অভিভাবক তালিকা, ফোন দিয়ে খোঁজা, পোর্টাল লগইন চালু | 3.2 |
| `/admin/students/logins` | A | সেকশন ধরে একসাথে শিক্ষার্থী লগইন তৈরি ও স্লিপ প্রিন্ট | 1.3 |

Actions: `admitStudent`, `updateStudent`, `uploadStudentPhoto`, `findGuardianByPhone`, `linkGuardian`, `setPrimaryGuardian`, `issueTc`, `createStudentLogin`, `createSectionLogins` (reset/on-off: `adminResetPassword`, `setUserActive`), `previewPromotion`, `runPromotion`

### 5.5 স্টাফ ও ইউজার — `server/actions/staff.ts`

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/staff` (`?category=TEACHER\|STAFF`) | A | স্টাফ তালিকা, শিক্ষক / কর্মচারী আলাদা করে দেখা (Excel/PDF-ও) | 4.1 |
| `/admin/staff/new`, `/admin/staff/[id]` | A | প্রোফাইল, লগইন অ্যাকাউন্ট ও রোল; T2.17 নতুন স্টাফ: "সেভ করে তালিকায় ফিরুন" (`/admin/staff?added=<id>`) / "সেভ করে আরেকজন যোগ করুন"; T2.20 নিচে "ভুলে যোগ করেছেন?" — কাজের রেকর্ড না থাকলে মোছা (`deleteStaffAction`, `staff-delete.ts`: লগইন কখনো ব্যবহার না হলে সেটাও, ছবি-কাগজ ট্র্যাশে, অডিট), থাকলে কী কী আছে দেখায় | 4.1, 1.4 |
| `/admin/staff/[id]/personal`, `/job`, `/education`, `/training`, `/experience`, `/documents`, `/bank` | A (`staff.manage`) | T11.2 প্রোফাইলের (PDS) ট্যাব: ব্যক্তিগত (পিতা-মাতা, জন্মতারিখ, NID, TIN …), জরুরি যোগাযোগ, দুই ঠিকানা (তালিকা থেকে বা হাতে); চাকরি (ধরন, প্রথম যোগদান, অবসর; শিক্ষকদের মূল বিষয়, এমপিও, NTRCA); শিক্ষা / প্রশিক্ষণ / আগের চাকরি (লাইন যোগ, বদল, মোছা, সর্বোচ্চ ৩০); ব্যাংক (অ্যাকাউন্ট নম্বর সিল করা, শেষ ৪ অঙ্ক, পুরোটা দেখলে অডিটে VIEW) — `server/staff/profile-actions.ts`; সারসংক্ষেপে বয়স, চাকরির বয়স, অবসর ও বাকি সময়; NID ও অ্যাকাউন্ট নম্বর অডিট লগে যায় না; T11.3 কাগজপত্র (`/documents`): সনদ, NID, নিয়োগপত্র, এমপিও, NTRCA … ছবি বা PDF ৫ MB পর্যন্ত, `POST /api/files/upload` kind `staffDocument` (`staff.manage`), বিষয়বস্তু দেখে যাচাই, গোপন ফাইল (`signedFileUrl`), সর্বোচ্চ ৩০টি, মুছলে ফাইলও যায় (`removeStaffDocumentAction`), অডিটসহ | — |
| `/admin/staff/requests` | A (`staff.manage`) | T11.5 প্রোফাইল বদলের অনুরোধ: অপেক্ষার অনুরোধগুলো (এখন → চাওয়া হয়েছে, পাশাপাশি), মঞ্জুর (প্রোফাইলের নিজের save দিয়েই বসে: একই যাচাই, একই অডিট; মোবাইল বদলালে লগইনও; অন্যের মোবাইল/ই-মেইল হলে বা লাইন মুছে গেলে বসে না) বা কারণসহ নামঞ্জুর (`decideChangeAction`), নিচে সম্প্রতি সিদ্ধান্ত; স্টাফ তালিকা আর ড্যাশবোর্ডে অপেক্ষার সংখ্যা; SMS: সিদ্ধান্ত হলে স্টাফকে | — |
| `/admin/my-profile` | শিক্ষক/স্টাফ (`profile.own`) | T11.5 নিজের প্রোফাইল (লগইন থেকে নিজের স্টাফ সারি, URL-এ id নেই; ব্যবহারকারী মেনুতে "আমার প্রোফাইল"): অফিসের রেকর্ড (শুধু দেখা, ব্যাংকের শেষ ৪ অঙ্ক), PDS; যোগাযোগ (মোবাইল = লগইন, ই-মেইল, জরুরি যোগাযোগ), ঠিকানা, শিক্ষা ও প্রশিক্ষণ (যোগ/বদল/সরানো) বদলের অনুরোধ — `server/staff/change-request-actions.ts` (`askContactAction`, `askAddressAction`, `askRowAction`, `askRemoveRowAction`, `withdrawChangeAction`); একই জিনিস আবার চাইলে আগেরটা বদলে যায়, একসাথে সর্বোচ্চ ১০টি অপেক্ষায়; ব্যাংকের তথ্য শুধু অফিস বদলায়; SMS: অনুরোধে অ্যাডমিনদের | — |
| `/admin/staff/import` | A (`staff.manage`) | CSV দিয়ে একসাথে স্টাফ যোগ: name_en, designation, phone লাগবেই; name_bn, email, joining_date (YYYY-MM-DD বা DD/MM/YYYY), qualification, index_no ঐচ্ছিক; T11.6 প্রোফাইলের ঘর (ঐচ্ছিক, প্রোফাইল ফর্মের নিয়মে, তারিখ একে অপরের সঙ্গে মিলিয়ে): father_name, mother_name, date_of_birth, gender, blood_group, employment_type, first_joining_date, শিক্ষকদের mpo_date, ntrca_reg_no, ntrca_year (কর্মচারীর হলে বাদ); NID/TIN/ব্যাংক ফাইল দিয়ে নয়; roles (শিক্ষক, শ্রেণি শিক্ষক, অফিস স্টাফ, হিসাবরক্ষক — অ্যাডমিন নয়) দিলে লগইন ও অস্থায়ী পাসওয়ার্ড (শুধু একবার দেখায়, CSV নামানো যায়, প্রথম লগইনে বদলাতে হয়); "যাচাই করুন" ফর্মের নিয়মে প্রতিটি লাইন (নতুন / আগেই আছে — একই মোবাইল / ভুল ও কারণ, ফাইলে একই মোবাইল/ইমেইল, অন্য লগইনে নম্বর), নতুনরা এক transaction-এ (`importStaffAction`, সর্বোচ্চ ৩০০ লাইন); অডিট লগে IMPORT (পাসওয়ার্ড নয়); নমুনা CSV | — |
| `/admin/staff/attendance` | A | স্টাফ হাজিরা; মঞ্জুর ছুটির দিনে সেই স্টাফ "ছুটি" দিয়ে শুরু হন, মাসের ছকে কেউ হাজিরা না দিলেও আজ পর্যন্ত "ছুটি" দেখায় (সারি আগাম লেখা হয় না) | 4.2, T8 |
| `/admin/users` | A | সব ইউজার, সক্রিয়/নিষ্ক্রিয়, পাসওয়ার্ড রিসেট | 1.4 |

Actions: `saveStaff`, `createStaffLogin`, `setUserRoles`, `setUserActive`, `adminResetPassword`, `saveStaffAttendance`

### 5.5a স্টাফের ছুটি (T8) — `server/staff/leave-actions.ts`

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/leave?year=` | সব স্টাফ (`leave.apply`) | আমার ছুটি: এ বছর প্রতিটি ধরনের বাকি/নেওয়া/অপেক্ষার দিন, আমার আবেদন (অপেক্ষায় বা শুরু না হওয়া মঞ্জুর ছুটি তুলে নেওয়া যায়), নতুন আবেদন (ধরন, কবে থেকে–কবে পর্যন্ত, কারণ; ৩০ দিন আগে পর্যন্ত, এক বছর পরে পর্যন্ত, এক আবেদনে ২০০ দিনের বেশি নয়)। লগইনের সাথে স্টাফ প্রোফাইল না থাকলে আবেদন নেই | T8.3 |
| `/admin/leave/requests?status=&staff=&year=` | A (`leave.approve`) | সবার আবেদন (ডিফল্ট: অপেক্ষায়, পুরনোটা আগে); মন্তব্যসহ মঞ্জুর/নামঞ্জুর; বছরের সীমা ছাড়ালে সতর্কতা (আটকায় না); মঞ্জুর ছুটি বাতিল (হাজিরার "ছুটি" মুছে যায়); কারও হয়ে আবেদন, চাইলে সাথে সাথে মঞ্জুর | T8.4 |
| `/admin/leave/balances?year=` | A | স্টাফ × ছুটির ধরন: মঞ্জুর দিন / সীমা, অপেক্ষার দিন; Excel/PDF (`/api/export/leave-balances?year=`) | T8.5 |
| `/admin/leave/types`, `/admin/leave/types/[id]/edit` | A | ছুটির ধরন (বাংলা/ইংরেজি নাম, বছরে দিন — খালি = সীমা নেই, ক্রম, "যোগদানের বছরে মাস অনুযায়ী কম"); চালু/বন্ধ; কখনো ব্যবহার না হলে মোছা | T8.1, T8.7 |
| `/admin/leave/register/[staffId]?year=` | A যে কারও, স্টাফ শুধু নিজের (`leave.apply`) | কাগজের মতো বার্ষিক ছুটির রেজিস্টার: নাম, পদবি, গ্রেড, ইনডেক্স নম্বর, যোগদান; জের; প্রতি মাসে ছুটির তারিখ (মাসে কেটে), প্রতিটি ধরনে পাওনা/ভোগ/অবশিষ্ট (সীমা নেই: ভোগ/মোট ভোগ), মঞ্জুরকারী; মোট; অপেক্ষার আবেদন আলাদা; প্রিন্টে স্বাক্ষরের ঘর; Excel/PDF (`/api/export/leave-register?staff=&year=`); অ্যাডমিন "জের" (সফটওয়্যারের আগে নেওয়া দিন, `LeaveOpening`) বসান | T8.7 |

নিয়ম (`server/staff/leave-schema.ts`, টেস্টসহ): দিন = স্কুল খোলার দিন (সাপ্তাহিক ছুটি ও ছুটির তালিকা বাদ), মঞ্জুরের সময় আবার গোনা; মাস বা বছর পেরোনো ছুটি আসল তারিখ ধরে ভাগ (বছরের হিসাব ও রেজিস্টার একই নিয়মে); বছরের সীমা = ধরনের দিন, আনুপাতিক হলে যোগদানের বছরে বাকি মাসের হিসাবে; জের ভোগ হিসেবে গোনা; একই স্টাফের অপেক্ষার/মঞ্জুর ছুটি একই দিনে দুটো নয়; অর্ধদিবস নেই। মঞ্জুর হলে আজ পর্যন্ত যে হাজিরা আগে দেওয়া ছিল তা LEAVE হয় (অডিটসহ)। SMS (`smsOnLeaveRequest`): নিজে আবেদন করলে অ্যাডমিনদের `LEAVE_REQUEST`, সিদ্ধান্তে স্টাফকে `LEAVE_APPROVED`/`LEAVE_DECLINED`। ড্যাশবোর্ডে অপেক্ষার সংখ্যা ও আজ কে ছুটিতে। প্ল্যান মডিউল: attendance। সংযুক্তি (ডাক্তারের কাগজ) এখনো নেই।

Actions: `applyLeaveAction`, `applyForStaffAction`, `cancelLeaveAction`, `decideLeaveAction`, `revokeLeaveAction`, `saveLeaveTypeAction`, `setLeaveTypeActiveAction`, `deleteLeaveTypeAction`

### 5.6 হাজিরা — `server/actions/attendance.ts`

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/attendance` | T, CT, A | সেকশন ও তারিখ বেছে মোবাইল-বান্ধব হাজিরা (ডিফল্ট উপস্থিত) | 5.1 |
| `/admin/attendance/report` | CT, A | মাসিক গ্রিড ও শতকরা হার, প্রিন্ট | 5.3 |

Actions: `saveAttendance(sectionId, date, entries)` → সেভের পর আজকের নতুন অনুপস্থিতদের SMS কিউতে (১০ মিনিট পর যায়; এর মধ্যে উপস্থিত করলে বাতিল, ক্রেডিট ফেরত) (5.2)


### 5.6a শিক্ষার্থীর ছুটি (T8.6) — `server/attendance/student-leave-actions.ts`

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/student-leave?status=&section=&year=` | CT (নিজের সেকশন), A (`studentLeave.decide`) | অভিভাবকদের আবেদন (ডিফল্ট: অপেক্ষায়, পুরনোটা আগে); মন্তব্যসহ মঞ্জুর/নামঞ্জুর; মঞ্জুর বাতিল (হাজিরার "ছুটি" মুছে যায়); শিক্ষার্থীর আইডি দিয়ে অভিভাবকের হয়ে আবেদন, চাইলে সাথে সাথে মঞ্জুর | T8.6 |

নিয়ম (`server/attendance/student-leave-schema.ts`, টেস্টসহ): দিন গোনা, একই দিনে দুটো নয়, তুলে নেওয়া — স্টাফের ছুটির মতো; ধরন ও বছরের সীমা নেই। মঞ্জুর হলে আজ পর্যন্ত দেওয়া হাজিরা LEAVE হয় (অডিটসহ) আর সেই দিনগুলোর অপেক্ষার "অনুপস্থিত" SMS বাতিল হয়; হাজিরার শিটে সেই শিক্ষার্থী "ছুটি" দিয়ে শুরু, মাসের রিপোর্ট/Excel ও পোর্টালের ক্যালেন্ডারে আজ পর্যন্ত "ছুটি" (সারি আগাম লেখা হয় না; "হাজিরা নেওয়া হয়নি" দিন আগের মতোই)। টানা অনুপস্থিতির হিসাবে ছুটি আগের মতোই ধারা ভাঙে। SMS (`smsOnStudentLeave`): আবেদনে শ্রেণি শিক্ষককে (না থাকলে অ্যাডমিনদের) `STUDENT_LEAVE_REQUEST`, সিদ্ধান্তে অভিভাবককে `STUDENT_LEAVE_APPROVED`/`STUDENT_LEAVE_DECLINED` (SMS লগে উদ্দেশ্য "ছুটি", `LEAVE`)। ড্যাশবোর্ডে অপেক্ষার সংখ্যা।

Actions: `applyChildLeaveAction`, `cancelChildLeaveAction` (পোর্টাল), `applyForStudentAction`, `decideStudentLeaveAction`, `revokeStudentLeaveAction`
### 5.7 ফি ও হিসাব — `server/actions/fees.ts`

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/fees/types` | A | ফি-এর ধরন | 6.1 |
| `/admin/fees/structures` | A | session × ক্লাস × গ্রুপ অনুযায়ী টাকা | 6.2 |
| `/admin/fees/discounts` | A | শিক্ষার্থীভিত্তিক ছাড় | 6.3 |
| `/admin/fees/invoices` | A, C | ইনভয়েস তালিকা ও ফিল্টার | 6.4 |
| `/admin/fees/invoices/generate` | A | হাতে ইনভয়েস তৈরি (পরীক্ষা ফি ইত্যাদি) | 6.4 |
| `/admin/fees/transport` | A (`fee.setup`; মডিউল `transport`) | T17.3 যাতায়াত ফি: রুটের মাসিক ফি, দূরত্ব অনুযায়ী থামার আলাদা ফি (`saveRouteFeesAction`, অডিট লগে নামসহ); এই মাস পর্যন্ত বিল (`billTransportAction`): যে মাসে যাওয়া শুরু সে মাস থেকে, শেষ হলে সে মাস পর্যন্ত (পরের মাস থেকে বন্ধ), মাসে একটি বিল, ছাত্রের ছাড়সহ, কখনো দুবার নয়; ফি ঠিক না হওয়া বরাদ্দ গোনা হয়। ফি-এর ধরন "Transport Fee" প্রথম বিলে নিজে তৈরি হয়; ফি-এর পরিমাণ ও সাধারণ ইনভয়েস তৈরির পাতায় আসে না | T17.3 |
| `/admin/fees/collect` | A, C | শিক্ষার্থী খুঁজে বকেয়া দেখা ও টাকা নেওয়া; "অগ্রিম মাস যোগ করুন": এই সেশনের আগামী মাসগুলো (মাসিক ফি) টাকা নেওয়ার সময়েই বিল হয়ে শোধ হয়, শুধু পুরো টাকায়। আগামী মাসের বিল কোথাও বকেয়া ধরা হয় না, মাস এলে ধরা হয় (`src/server/fees/upcoming.ts`) | 6.6 |
| `/admin/fees/library-dues` | পাতা | ব্রাউজার | ACCOUNTANT, ADMIN (`fee.collect`; মওকুফ `lateFee.waive`) | T16.5 শিক্ষক-স্টাফের লাইব্রেরির বকেয়া (কার্ড ফি, জরিমানা): রসিদ নম্বরসহ "পরিশোধিত" / কারণসহ মওকুফ (`settleDueAction`, অডিট লগে); মডিউল `library` |
| `/admin/fees/payments` | A, C | রিসিট তালিকা | 6.6 |
| `/admin/fees/payments/[id]` | A, C | রিসিট দেখা, প্রিন্ট, VOID | 6.6, 6.7 |
| `/admin/fees/reports` | A, C | দৈনিক, তারিখ পরিসর, বকেয়া, কালেক্টর, জরিমানা রিপোর্ট | 6.8 |
| `/admin/expenses` | A, C | খরচ এন্ট্রি ও মাসিক আয়-ব্যয়; T21.1 খাত তালিকা থেকে বেছে নিতে হয় (`expenseHeadNamed`); T21.4 অনুদান থেকে খরচ, ভাউচার (`/api/files/upload` kind `expenseVoucher` + `expenseId`, গোপন), সীমার বেশি হলে অনুমোদনের অপেক্ষা — অ্যাডমিনের জন্য "অপেক্ষায়" তালিকা, অনুমোদন (রেজোলিউশন নং) / নাকচ (`decideExpenseAction`, `finance.approve`) | 6.9 |
| `/admin/finance/heads` | A (`finance.setup`; মডিউল `fees`) | T21.1 আয়-ব্যয়ের খাত: প্রথমবার তৈরি তালিকা + পুরোনো খরচের খাত মিলিয়ে (`ensureHeads`), নাম বদল (এন্ট্রিও নতুন নামে), যোগ (একই ধরনে নাম একবার, সর্বোচ্চ ৬০), বন্ধ/চালু, ক্রম; অডিট (`heads-actions.ts`) | — |
| `/admin/finance/accounts` | A, C (`report.finance`; হিসাব যোগ/বদল ও সরানো বাতিল `finance.setup`, সরানো `expense.manage`) | T21.2 নগদ ও ব্যাংক হিসাব: প্রথমবার "নগদ ক্যাশ" (`ensureAccounts`), প্রতিটির ব্যালান্স ও তার ভাগ (শুরু, ফি, খরচ, সরানো), কোনো হিসাবে নেই এমন পদ্ধতি, হিসাব যোগ/বদল (নম্বর সিল, শেষ ৪ অঙ্ক), টাকা সরানো ও বাতিল (`accounts-actions.ts`) | — |
| `/admin/finance/income` | A, C (`expense.manage`; মডিউল `fees`) | T21.3 অন্যান্য আয়: মাস ধরে তালিকা ও মোট, এন্ট্রি (খাত, যার কাছ থেকে, পদ্ধতি, হিসাব, অনুদান), রসিদ নম্বর, রসিদ ছাপা, বাতিল (`income-actions.ts`) | — |
| `/admin/finance/grants` | A, C (`report.finance`; যোগ ও বন্ধ `finance.setup`) | T21.3 অনুদান: এসেছে, খরচ, বাকি; নতুন অনুদান; বন্ধ/চালু | — |
| `/admin/finance/budget` | A, C (`report.finance`; বাজেট দেওয়া ও আগের বছরেরটা নেওয়া `finance.setup`) | T21.5 বাজেট: `?fy=2026` (জুলাই ২০২৬–জুন ২০২৭), খাত ধরে বাজেট, আসল, বাকি, %; ৯০%/বেশি সতর্কতা; এক সেভে পুরো বছর (`budget-actions.ts`) | — |
| `/admin/finance/reports` | A, C (`report.finance`) | T21.6 হিসাব বই ও বিবরণী: `?kind=book|heads|rp|grants|donors&from=&to=&account=` — ক্যাশ/ব্যাংক বই, খাতভিত্তিক আয়-ব্যয়, প্রাপ্তি ও প্রদান, অনুদানের ব্যবহার, দাতার তালিকা; শুধু বৈধ এন্ট্রি ও অনুমোদিত খরচ; Excel/PDF একই টেবিল (`src/server/finance/reports.ts`) | — |

Actions: `saveFeeType`, `saveFeeStructure`, `saveDiscount`, `toggleDiscount`, `generateInvoices(classIds, feeTypeId, period)`, `collectPayment(enrollmentId, amount, method, trxId)` → অভিভাবককে SMS রিসিট (6.6), `voidPayment(id, reason)`, `waiveLateFee(invoiceId, amount, reason)`, `sendDueReminders(filter)`, `saveExpense`

### 5.8 পরীক্ষা ও রেজাল্ট — `server/actions/exams.ts`, `server/actions/results.ts`

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/exams` | A | পরীক্ষা তালিকা | 7.1 |
| `/admin/exams/new`, `/admin/exams/[id]` | A | পরীক্ষা, ক্লাস, বিষয়ভিত্তিক নম্বর বণ্টন, তারিখ; "এই পরীক্ষায়" — নম্বর আবশ্যক/ঐচ্ছিক/নেই, রেজাল্টে গণ্য, রুটিনে (T9.1; নম্বর দেওয়া থাকলে "নেই" নয়; পরীক্ষা তৈরিতে ক্লাসের সেটআপ থেকে কপি, সাথে কে বসবে — `ExamSubject.sits` — তাই পরে সেটআপ বদলালে পুরনো পরীক্ষা ও রেজাল্ট বদলায় না, আর নম্বরসহ পরীক্ষা থাকলেও ক্লাস থেকে বিষয় সরানো যায়); মার্কস এন্ট্রির শেষ সময় ও শিক্ষককে অনুমতি (পুরো পরীক্ষা বা এক শিট, কখন পর্যন্ত, কারণ; তুলে নেওয়া); শিক্ষকদের অনুরোধ মঞ্জুর/নামঞ্জুর (অপেক্ষমাণ অনুরোধ অ্যাডমিনের ড্যাশবোর্ডেও) | 7.1, 7.2 |
| `/admin/exams/[id]/marks` | T, CT, A | সেকশন-বিষয় বেছে মার্কস এন্ট্রি; Excel টেমপ্লেট ও আপলোড; পুরো শাখার সব বিষয় এক Excel-এ (যাচাই করে সেভ); শেষ সময়ের পরে শিক্ষকের শিট শুধু দেখা (অনুমতি থাকলে খোলা), সেখান থেকে অনুমতির অনুরোধ ও তার ফল | 7.2 |
| `/admin/exams/[id]/admit-cards` | A, O | অ্যাডমিট কার্ড ও সিট প্ল্যান | 7.6 |
| `/admin/exams/[id]/routine` | A | পরীক্ষার রুটিন (T9.2): পরীক্ষার সাধারণ সময় (`Exam.startTime/endTime`), বিষয় অনুযায়ী তারিখ ও নিজের সময় সব ক্লাসে একসাথে (ক্লাসভেদে আলাদা থাকলে খালি = যেমন আছে), তারিখ/বার × ক্লাস ছক, সতর্কতা (একই সময়ে দুই বিষয় — ভিন্ন ধর্ম/গ্রুপ/৪র্থ বিষয় বা অনিয়মিত হলে নয়; ছুটির দিন; পরীক্ষার তারিখের বাইরে; তারিখ নেই; ভুল সময়), PDF/প্রিন্ট, এক ক্লিকে সবার জন্য নোটিশ (PDF সংযুক্ত, চাইলে ওয়েবসাইটে)। শুধু "রুটিনে" চালু বিষয় | 7.1 |
| `/admin/results/config` | A | ক্লাসভিত্তিক পদ্ধতি: শুধু বার্ষিক / ওয়েটেড, ওয়েটেজ | 7.4 |
| `/admin/results/scales`, `/admin/results/scales/new`, `/admin/results/scales/[id]` | A | গ্রেড স্কেল: স্তরভিত্তিক, স্তরের ডিফল্ট, শুধু মন্তব্যভিত্তিক (গ্রেড নেই); ব্যবহৃত স্কেল মোছা যায় না; ভগ্নাংশ নম্বরের নিয়ম (`saveMarksRoundingAction`) | 7.3 |
| `/admin/results` | A, CT | রেজাল্ট ব্যাচ তালিকা | 7.5 |
| `/admin/results/[batchId]` | A, CT | প্রসেস করা রেজাল্ট রিভিউ, প্রকাশ; প্রকাশের আগে প্রত্যেকের জন্য শিক্ষকের মন্তব্য (CT শুধু নিজের সেকশন); "ওয়েবসাইটে দেখাও" (A, শুরুতে চালু; `setBatchWebsiteAction`, অডিট লগ) আর ওয়েবসাইট থেকে কতবার খোঁজা হয়েছে | 7.5, 7.3 |
| `/admin/results/[batchId]/tabulation` | A, CT | ট্যাবুলেশন শিট | 7.6 |
| `/admin/results/[batchId]/merit` (`?list=meritAll\|failed`) | A, CT | মেধাতালিকা (উত্তীর্ণ), সবার মেধাতালিকা (উত্তীর্ণ তারপর অকৃতকার্য, একটানা মেধাক্রম), অকৃতকার্যদের মেধাতালিকা (মেধা ও শাখায় মেধা, ফেল বিষয়); অকৃতকার্যদের মেধাক্রম উত্তীর্ণদের পর থেকে: কম বিষয়ে ফেল → বেশি মোট নম্বর → রোল (রেজাল্ট প্রসেসে) | 7.6 |

Actions: `saveExam`, `saveExamSubjects`, `saveMarks(examSubjectId, sectionId, rows)`, `importMarksFromExcel(file)`, `setMarksLocked(examId, locked)`, `setMarksDeadlineAction(examId)`, `grantExtensionAction(examId)`, `revokeExtensionAction(examId)`, `requestExtensionAction(examId, sectionId, examSubjectId)` (T), `decideRequestAction(examId, requestId)` (দুটোই পরে SMS: `marksRequestSms`, `marksDecisionSms` — `server/sms/auto.ts`), `saveResultConfig`, `processResults(sessionId, classId, kind, examId?)`, `publishResults(batchId)` → SMS কিউতে (নির্ধারিত সময় হলে সেই সময়ে; `rescheduleBatch` সময় সরায়, `unpublishBatch` বাতিল করে), `sendResultSms(batchId)` → যারা পায়নি শুধু তাদের, `saveScaleAction(id?)`, `deleteScaleAction`, `saveRemarkAction(batchId, enrollmentId)`

GPA হিসাব থাকবে `server/services/gpa.ts`-এ, শুদ্ধ (pure) ফাংশন হিসেবে, যাতে ইউনিট টেস্ট সহজ হয়।

### 5.9 নোটিশ ও SMS — `server/actions/notices.ts`, `server/actions/sms.ts`

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/notices` | A | নোটিশ তালিকা (সব / খসড়া / প্রকাশিত) | 8.1 |
| `/admin/notices/new`, `/admin/notices/[id]` | A | লেখা ও বদলানো, লক্ষ্য দর্শক, PDF (`/api/files/upload` kind `noticePdf`), প্রকাশ / খসড়ায় ফেরা, খসড়া মোছা | 8.1 |
| `/admin/sms/send` | A | গ্রুপ (পুরো স্কুল / ক্লাস / সেকশন / বকেয়াদার / স্টাফ), ভেরিয়েবল, বকেয়া রিমাইন্ডার টেমপ্লেট, প্রিভিউ (প্রাপক, অংশ, ক্রেডিট, নমুনা), তারপর পাঠানো (`bulkSmsAction`) | 8.2, 6.8 |
| `/admin/sms/logs` | A | SMS লগ ও স্ট্যাটাস (ধরন, অবস্থা, মাস, নম্বর দিয়ে ফিল্টার), ক্রেডিটের হিসাব | 8.2 |
| `/admin/sms/templates` | A | টেমপ্লেট এডিট (অনুপস্থিতি, টানা অনুপস্থিতি, রিসিট, রেজাল্ট, বকেয়া; বাংলা ও ইংরেজি; `saveTemplateAction`, আগের লেখায় ফেরা) | 8.2 |

Actions: `saveNotice`, `publishNotice`, `previewBulkSms(filter, templateKey)`, `sendBulkSms(filter, body)`, `saveSmsTemplate`, `retrySms(id)`

### 5.10 রিপোর্ট ও অডিট

| পেজ | রোল | কাজ | US |
| --- | --- | --- | --- |
| `/admin/reports` | সব স্টাফ (`student.read`) | সব রিপোর্টের এক জায়গা: শুধু নিজের ভূমিকায় দেখার মতো কার্ড, পেজে যাওয়ার লিংক, পুরো তালিকা হলে এখান থেকেই Excel/PDF | 10.2 |
| `/admin/audit-logs` | A (`audit.read`) | কে কখন কী বদলালো, আগে → পরে; কী / কাজ / কে / তারিখ / আইডি দিয়ে ফিল্টার, পাতা ৫০টি করে; শুধু পড়া যায়; Excel/PDF (সর্বোচ্চ ৫,০০০ লাইন) | 10.2, NFR |
| `/admin/files` | A, O (`file.manage`; প্রতিটি ধরনের ফাইল তার নিজের পাতার অনুমতি ও মডিউলে — `src/server/files/file-access.ts`) | T18.3 ফাইল ম্যানেজার: স্টোরেজের ব্যবহার (সীমা, ট্র্যাশ), ধরন / ব্যবহৃত-অব্যবহৃত / ক্রম (নতুন, পুরোনো, বড়) ছাঁকনি, খোঁজ (ফাইলের নাম, আপলোডার, যার ফাইল — শিক্ষার্থীর নাম-কোড, শিক্ষক, নোটিশ-হোমওয়ার্কের শিরোনাম, আবেদনকারী, কমিটি, গ্যালারি …), ছবির প্রিভিউ (গোপন ফাইল `signedFileUrl`), কোথায় ব্যবহার (লিংকসহ), পাতা ৫০টি করে; ট্র্যাশের ফাইল দেখায় না; টিক দিয়ে বা পুরো পাতা বাছাই করে একসাথে মোছা (`trashFilesAction`, একই সতর্কবার্তা একসাথে); T18.8 "ছবি বদলান" (`POST /api/files/replace`); T18.9 "ছোট করুন" একটা বা টিক দেওয়াগুলো — হালকা/মাঝারি/নিজে (চওড়া বা KB), আগে মেপে দেখানো (`shrinkPreviewAction`), প্রয়োগ (`shrinkFilesAction`, আসলটা ট্র্যাশে, অডিট SHRINK), ছাঁকনি "আকার: বড় ছবি (৫০০ KB+)"; T18.10 অব্যবহৃত ফাইলের কার্ড ও "সব ট্র্যাশে" (`trashUnusedAction`, চাইলে শুধু ৩০ দিনের বেশি পুরনো), অবস্থা ছাঁকনি "৩০ দিনের বেশি পুরনো অব্যবহৃত" — `src/server/files/rework.ts`, `image-rules.ts` | — |
| `/admin/files/trash` | A, O (`file.manage`; ধরন অনুযায়ী) | T18.4 ট্র্যাশ: মোছা ফাইল ৩০ দিন (জায়গা নেয়), আগে কোথায় ছিল, কে কবে মুছল, কত দিন বাকি; ফেরানো (`restoreFileAction`: আগের জায়গা খালি থাকলে সেখানে — স্লাইড, গ্যালারির ছবি, শিক্ষকের কাগজের সারি আবার তৈরি; নইলে অব্যবহৃত ফাইল হিসেবে), চিরতরে মোছা (`purgeFileAction`, সতর্কবার্তার পরে); একসাথে অনেক বাছাই করে ফেরানো / চিরতরে মোছা (`restoreFilesAction`, `purgeFilesAction`); ফাইল তালিকার "মুছুন" (`trashFileAction`): ব্যবহৃত ফাইলে আগে কোথায় ব্যবহার ও মুছলে কী হবে দেখায়; সব অডিট লগে (`StoredFile` DELETE / RESTORE / PURGE); শুধু-দেখার স্কুলে মোছা যায় না; ট্র্যাশের ফাইল পাবলিক ঠিকানায় আসে না | — |
| `/admin/view-only` | সব স্টাফ | শুধু দেখার মোডে (সাবস্ক্রিপশন SUSPENDED) সেভ আটকালে এখানে আসে: কী চলছে, কী বন্ধ, নবায়নের যোগাযোগ; নবায়ন হলে "সব চালু আছে" | 0.3 |
| `/admin/upgrade?feature=` | সব স্টাফ | প্ল্যানে নেই এমন মডিউলের মেনু/পেজ/সেভ এখানে আসে: মডিউলটা কী, এখনকার প্ল্যানে কী আছে, কোন প্ল্যানে এটা আছে (দাম, শিক্ষার্থী সীমা), যোগাযোগ | 0.3 |
| `/admin/settings/website` | A (`settings.manage`) | হোমপেজের রং, এক লাইনের পরিচয়, স্থাপিত সাল, পরিচিতি, প্রধানের বাণী, সভাপতির (ম্যানেজিং কমিটি / গভর্নিং বডি) বাণী, ছবির স্লাইডার (সর্বোচ্চ ৯টি, ৫:২, ক্রম ও ছবির লেখা; `siteSlide`, `moveSlideAction`, `removeSlideAction`, `saveSlideCaptionAction`); সাইনবোর্ডের বর্ডার (স্থির / চলমান আলো / মেলার বাতি / ঝিলিক, ডিফল্ট চলমান আলো; `saveSignboardAction`, `signboard.ts`); অ্যানিমেশন — মিলিয়ে যাওয়া / সরে যাওয়া / ধীরে জুম / জুম ও সরে যাওয়া, প্রতিটি ছবি ৩/৫/৭/১০ সেকেন্ড, `saveSliderSettingsAction`, `src/server/school/slider-settings.ts`), প্রধান ও সভাপতির ছবি (`/api/files/upload` kind `siteSlide`, `siteHead`, `siteChair`), সংখ্যা/শিক্ষক দেখানো; ফুটার: অফিস সময়, ম্যাপ (স্থানাঙ্ক বা নাম-ঠিকানা; ছোট শেয়ার লিংক নয়, `src/server/school/site-links.ts`), Facebook/YouTube লিংক; "ওয়েবসাইটে রেজাল্ট খোঁজা": চালু/বন্ধ (শুরুতে বন্ধ), জন্ম তারিখ দিতে হবে (শুরুতে চালু), বিষয়ের নম্বর ও মার্কশিট দেখাও (শুরুতে বন্ধ) — `saveResultSearchAction`, অডিট লগ; নিজের ডোমেইন থাকলে "Google যাচাই কোড" (T19.7: পুরো meta ট্যাগ বা কোড, হোমপেজে `google-site-verification`, নিচে প্ল্যাটফর্মের service account-এর ইমেইল; `saveGoogleVerificationAction`) | — |
| `/admin/settings/certificates` | A (`settings.manage`), প্ল্যানে certificates | T13.7 সনদের লেখা ও নম্বর: লেটারহেডে নামের নিচের লাইন ও স্বাক্ষরকারীর পদবি (বাংলা/ইংরেজি; লোগো ও স্বাক্ষরের ছবি স্কুল প্রোফাইলে); প্রতিটি সনদের নম্বরের প্রথম অংশ (ইংরেজি বড় হাতের অক্ষর, সংখ্যা, "-"; গোনা চলতে থাকে) আর মূল বাক্য বাংলা ও ইংরেজিতে (চারিত্রিক ও অভিজ্ঞতা সনদে দুটি: এখন / আগে), শুধু তালিকার `{জায়গাধারী}` দিয়ে, খালি = ডিফল্ট; নতুন সনদ বাক্যটা নিজের `data`-তে রাখে, তাই পরে বদলালে আগের সনদের পুনর্মুদ্রণ বদলায় না (`saveCertificateKindAction`, `saveLetterheadAction`; অডিটে শুধু যা বদলেছে) | — |
| `/admin/settings/website/facilities` | A (`settings.manage`) | সুবিধাসমূহ: যোগ/সম্পাদনা (নাম, বর্ণনা ≤৬০০), ছবি (`/api/files/upload` kind `siteFacility` + `facilityId`, ৪:৩, পাবলিক), ক্রম, মোছা; সর্বোচ্চ ২০ (`facilities-actions.ts`); হোমপেজে নিজে থেকে সরা চালু/বন্ধ (`setFacilitiesAutoAction`, ডিফল্ট চালু, প্রতি ৪ সেকেন্ডে এক কার্ড) | — |
| `/admin/settings/website/side-links` | A (`settings.manage`) | পাশের লিংক কলাম (শুধু ≥১৭৬০px পর্দায়, সব পাবলিক পাতায়, পাশে আটকে থাকে): চালু/বন্ধ; বাঁ (সাইটের পাতা) আর ডান (সরকারি শিক্ষা-সাইট) তালিকা সাজানো — তালিকা থেকে যোগ, নিজের লিংক (https বা `/…`), ক্রম, বাদ, ডিফল্টে ফেরা; এক পাশে ≤১০ (`side-links-actions.ts`, নিয়ম `side-links.ts`; ডিফল্ট তালিকা `null` হিসেবে রাখা) | — |
| `/admin/settings/website/gallery` | A (`settings.manage`) | গ্যালারি: একসাথে অনেক ছবি (`/api/files/upload` kind `sitePhoto` + `album`/`takenOn`/`caption`; পুরো ছবি ১৬০০ px + ৪:৩ থাম্বনেইল, পাবলিক), প্রতিটার লেখা/অ্যালবাম/তারিখ বদল, মোছা (সর্বোচ্চ ৩০০); ভিডিও যোগ/সরানো (সর্বোচ্চ ১০০): YouTube লিংক থেকে id; T26 Facebook ভিডিও ও রিল — লিংক থেকে নম্বর ও পরিষ্কার লিংক (`facebookVideo`, ছোট লিংক `fbShort`), "লম্বা ভিডিও" (রিলে নিজে থেকে), কভার ছবি (`/api/files/upload` kind `siteVideo` + `videoId`, পুরো ছবি ১২৮০ px, পাবলিক; সরানো `removeVideoCoverAction`); ওয়েবসাইটে Facebook-এর প্লেয়ার (`facebookEmbed`), রিল ৯:১৬, নিচে "Facebook-এ দেখুন"; কভার না থাকলে নীল কার্ড (`gallery-actions.ts`) | — |
| `/admin/settings/website/committee` | A (`settings.manage`) | কমিটি: অংশের শিরোনাম, সদস্য যোগ/সম্পাদনা (নাম, পদ, মোবাইল + "নম্বর দেখাবে"), ছবি (`/api/files/upload` kind `siteMember` + `memberId`, ৩:৪, পাবলিক), ক্রম, সরানো; সর্বোচ্চ ৩০ জন (`committee-actions.ts`) | — |
| `/admin/settings/website/popups` | A (`settings.manage`) | T20.1 পপআপ বার্তা: যোগ/সম্পাদনা (শিরোনাম ≤১০০ — ঐচ্ছিক: শুধু ছবির পপআপ, লেখা ≤৪০০, বোতামের লেখা ও লিংক — সাইটের পাতা বা https), কবে থেকে কবে (ঢাকার সময়), নিজে বন্ধ (০/৫/৮/১০/১৫/২০/৩০ সেকেন্ড), শুধু হোমপেজ / সব পাতা, চালু-বন্ধ, ক্রম, ছবি (`/api/files/upload` kind `sitePopup` + `popupId`, পাবলিক WebP), সেভ না করে প্রিভিউ; সর্বোচ্চ ১০টি; সাইটে চালু সবগুলো ক্রমে একটার পর একটা (‹ ›, "১ / ৩", সব বন্ধ; শিরোনাম-লেখা-ছবি কিছুই নেই এমনটা বাদ); অডিট (`popups-actions.ts`) | — |
| `/admin/settings/website/people` | A (`settings.manage`) | ওয়েবসাইটে শিক্ষক ও কর্মচারী: ধরন (শিক্ষক/কর্মচারী), দেখাবে কি না, ছবি ও ফোন (দুটোই টিক না দিলে বন্ধ), ক্রম (`savePeopleAction`); টিক দেওয়া ছবি লগইন ছাড়া খোলে | — |
| `/` (স্কুলের সাইট) | সবার জন্য | স্কুলের পাবলিক হোমপেজ | — |
| `/facilities` (স্কুলের সাইট) | সবার জন্য | স্কুলের সুবিধাসমূহ (মাঠ, বিজ্ঞানাগার, লাইব্রেরি…): ছবি, নাম, পুরো বর্ণনা, স্কুলের ক্রমে; হোমপেজে সরানো যায় এমন সারি (বর্ণনা ৩ লাইন); থাকলে মেনুতে "সুবিধাসমূহ" | — |
| `/holidays` (`?year=` আগের/পরের বছর) (স্কুলের সাইট) | সবার জন্য | T27.4 ছুটির তালিকা: ওয়েবসাইটে দেখানো ছুটি, সামনেরগুলো আগে, টানা ছুটি এক সারিতে (নতুন বছর পেরোলেও পুরোটা), আংশিক দিনে সময়; মেনুর "ছুটি" (এ বছর ছুটি থাকলে), সাইট সার্চ, sitemap; হোমপেজে T27.3 বার — আজ বা ৩ দিনের মধ্যে ছুটি (`site-holidays.ts`) |
| `/gallery` (স্কুলের সাইট) | সবার জন্য | ফটো গ্যালারি (নতুনগুলো আগে, `?album=` দিলে একটা অ্যালবাম; ছবিতে চাপলে বড় করে দেখা, ‹ › / তীর-চাবি / সোয়াইপ) আর YouTube ভিডিও (youtube-nocookie-তে পাতার ভেতরেই চলে); হোমপেজে ১২টা ছবি আর ৬টা ভিডিওর সারি; কিছু থাকলে মেনুতে "গ্যালারি" | — |
| `/committee` (স্কুলের সাইট) | সবার জন্য | ম্যানেজিং কমিটি / গভর্নিং বডির সব সদস্য, স্কুলের ক্রমে; ফোন শুধু টিক দেওয়া থাকলে (`src/server/school/committee.ts`); হোমপেজে ১২ জনের সারি; সদস্য থাকলে মেনুতে "কমিটি" | — |
| `/teachers` (স্কুলের সাইট) | সবার জন্য | ওয়েবসাইটে দেখানো শিক্ষক, তারপর কর্মচারী (ক্রম অনুযায়ী); ছবি ও ফোন নম্বর শুধু যার জন্য টিক দেওয়া (`src/server/school/site-people.ts`); হোমপেজে ১২ জন করে সরানো যায় এমন সারি; প্রতিটি কার্ড থেকে তাঁর নিজের পাতা | — |
| `/teachers/[id]` (স্কুলের সাইট) | সবার জন্য | T11.6 একজন শিক্ষক/কর্মচারীর পাতা — শুধু যিনি ওয়েবসাইটে দেখানো (সক্রিয়, "ওয়েবসাইটে" টিক): পদবি, এই প্রতিষ্ঠানে যোগদানের বছর, শিক্ষকের মূল বিষয় ও এই শিক্ষাবর্ষে যা পড়ান, শিক্ষাগত যোগ্যতা (ফল ছাড়া), প্রশিক্ষণ, আগের কর্মস্থল; ছবি ও ফোন টিক অনুযায়ী। ব্যক্তিগত তথ্য (পিতা-মাতা, জন্মতারিখ, NID, ঠিকানা, ব্যাংক) কখনো নয় (`siteProfile`) | — |
| `/notices` (স্কুলের সাইট) | সবার জন্য | ওয়েবসাইটে দেওয়া সব নোটিশ, নতুনগুলো ওপরে, ২০টি করে পাতা (`?page=2`) | — |
| `/search?q=…` (স্কুলের সাইট) | সবার জন্য | সাইটে খোঁজা (মেনু বারের 🔍): শুধু যা সাইটে সবাই দেখে — ওয়েবসাইটের প্রকাশিত নোটিশ, ওয়েবসাইটে দেখানো শিক্ষক-কর্মচারী, কমিটি (নাম ও পদ), সুবিধা, ছবি-ভিডিও, খোলা ভর্তি বিজ্ঞপ্তি, সাইটের পাতা; ছাত্রছাত্রী কখনো নয়; প্রতিটি শব্দ মিলতে হবে, বাংলা-ইংরেজি অঙ্ক একই; ধরন অনুযায়ী ভাগ, শব্দ হাইলাইট; noindex (`site-search.ts`, নিয়ম `site-search-rules.ts`) | `GET /api/site/search?q=` — টাইপের সময় ৬টি পরামর্শ, প্রতি ঠিকানা মিনিটে ৬০ |
| `/notices/[id]` (স্কুলের সাইট) | সবার জন্য | ওয়েবসাইটে দেওয়া একটি নোটিশ ও তার PDF | — |
| সব পাবলিক পাতার ওপরে | সবার জন্য | মেনু (হোম, বাণী, নোটিশ, ভর্তি, শিক্ষকমণ্ডলী, যোগাযোগ — যা আছে শুধু সেটাই) আর চলমান শিরোনাম (সর্বশেষ ৮টি পাবলিক নোটিশ, ৭ দিনের কম পুরোনো হলে "নতুন") | — |
| সব পাবলিক পাতার নিচে (ফুটার) | সবার জন্য | পরিচয় ও Facebook/YouTube; প্রয়োজনীয় লিংক (মাউশি — মাদ্রাসা/কারিগরিতে নিজ অধিদপ্তর, শিক্ষা মন্ত্রণালয়, জাতীয় তথ্য বাতায়ন, প্রোফাইলের শিক্ষা বোর্ড, বোর্ড ফলাফল); যোগাযোগ ও অফিস সময়; ম্যাপ; © সাল; সুপার অ্যাডমিনের লেখা (`/super/settings`, PDF-এর একই লাইন, স্কুল সরাতে পারে না) | — |
| `/results` (`?r=` রেজাল্ট বাছাই করা) (স্কুলের সাইট) | সবার জন্য (লগইন নেই) | ওয়েবসাইটে রেজাল্ট খোঁজা: পরীক্ষা, শাখা (একাধিক থাকলে), রোল, জন্ম তারিখ (স্কুল চাইলে) আর ছোট যোগ অঙ্ক (`lookupResultAction`; প্রতি ঠিকানায় মিনিটে ১০ বার); শুধু প্রকাশিত ও সময় পার হওয়া রেজাল্ট, যেটা ওয়েবসাইটে রাখা (`ResultBatch.onWebsite`), আর স্কুলের সুইচ চালু থাকলে (`SchoolWebsite.showResults`, নইলে 404); ভুল রোল আর ভুল জন্ম তারিখে একই উত্তর; গ্রেড ও পয়েন্ট, মেধাক্রম; নম্বর শুধু `resultsShowMarks` চালু থাকলে; বাবা-মা, ফোন, ঠিকানা কখনো নয়; noindex; মেনুতে "রেজাল্ট", হোমপেজে গত ৩০ দিনে প্রকাশিত রেজাল্টের খবর, পাশের লিংকে "রেজাল্ট" এখানে খোলে | — |
| `/results/marksheet/[code]` (স্কুলের সাইট) | সবার জন্য (লগইন নেই) | খোঁজায় পাওয়া রেজাল্টের মার্কশিট PDF: code = `<resultId>-<মেয়াদ>-<HMAC>`, এক ঘণ্টা চলে; শুধু নম্বর দেখানো চালু থাকলে ও রেজাল্ট এখনো ওয়েবসাইটে থাকলে; বাবা-মায়ের নাম ছাড়া | — |
| `/r/[code]` (স্কুলের সাইট) | সবার জন্য (লগইন নেই) | রসিদ যাচাই: রসিদের QR এখানে খোলে; code = `<paymentId>-<HMAC>` (AUTH_SECRET, `src/server/fees/receipt-verify.ts`)। দেখায় শুধু রসিদ নং, টাকা, তারিখ, পদ্ধতি, বৈধ/বাতিল, শিক্ষার্থীর নাম ও শ্রেণি — অভিভাবকের ফোন নয় | 6.6 |
| `/verify/[code]` (স্কুলের সাইট) | সবার জন্য (লগইন নেই) | T13.2 সনদ যাচাই: সনদের QR এখানে খোলে; code = `<certificateId>-<HMAC>` (AUTH_SECRET, স্কুল অনুযায়ী আলাদা, `src/server/certificates/register.ts`)। দেখায় শুধু সনদের ধরন, নম্বর, যার নামে, দেওয়ার তারিখ, বৈধ/বাতিল (বাতিলের তারিখ) — বাতিলের কারণ বা সনদের বাকি লেখা নয়; সার্চ ইঞ্জিনে যায় না | — |
| `/admin/admission` | A, O (`admission.manage`, মডিউল `admission`) | ভর্তি বিজ্ঞপ্তির তালিকা: খসড়া / শীঘ্রই / চলছে / শেষ, আসন ও আবেদন সংখ্যা | — |
| `/admin/admission/new`, `/admin/admission/[id]` | A, O | শিরোনাম, শিক্ষাবর্ষ, আবেদনের তারিখ, নির্দেশনা; শ্রেণিভিত্তিক আসন, আবেদন ফি, লটারি/ভর্তি পরীক্ষা, শ্রেণির অবস্থা (চালু/বন্ধ), নিজস্ব তারিখ (বিজ্ঞপ্তির তারিখের ভেতরে), বয়সসীমা (একটি নির্দিষ্ট তারিখে গোনা), একাদশ-দ্বাদশে SSC GPA মেধা (`saveCircularAction`); প্রতি শ্রেণির আবেদন আলাদা করে বন্ধ/চালু (`setSeatOpenAction`); আবেদন আসার পর সেই শ্রেণি বাদ বা ফি/শিক্ষাবর্ষ বদল হয় না; প্রকাশ / খসড়ায় ফেরা (`publishCircularAction`); আবেদনহীন খসড়া মোছা; অডিট লগ; বিজ্ঞপ্তির পাতার উপরে ভর্তির ড্যাশবোর্ড (T10.1): শ্রেণিভিত্তিক ধাপের সংখ্যা, দিনভিত্তিক আবেদন, আদায়, ছেলে-মেয়ে, এলাকা; শ্রেণিভিত্তিক কাগজপত্র (T10.4, `saveSeatDocsAction`); কোটা ও যমজের নিয়ম (T10.5, `saveQuotasAction`) | — |
| `/admin/admission/[id]/applications` | A, O | আবেদনের তালিকা: শ্রেণি, অবস্থা, খোঁজ (নাম, আবেদন নম্বর, মোবাইল, জন্ম নিবন্ধন); Excel/PDF | — |
| `/admin/admission/[id]/applications/[appId]` | A, O | একটি আবেদন: সব তথ্য; ফি — অফিসে নগদ (`cashAction`), অনলাইন পেমেন্ট (SSLCommerz/বিকাশ) নিজে থেকেই; আগের Send Money-র TrxID যাচাই বাকি থাকলে "টাকা পাওয়া গেছে" (`verifyPaymentAction`) বা কারণসহ "পাওয়া যায়নি" (`rejectPaymentAction`); সিদ্ধান্ত — বিনা ফিতে গ্রহণ (`acceptAction`), কারণসহ বাতিল ও SMS (`rejectApplicationAction`), আবার বিবেচনা (`reopenAction`); অডিট লগ; কাগজপত্র: আপলোড দেখা (signed), মূল দেখা হয়েছে টিক (T10.4, `saveDocChecksAction`); কোটার দাবি যাচাই — বদলানো, "মানা হয়নি" (T10.5, `setQuotaAction`); ঐচ্ছিক ও ৪র্থ বিষয় (অভিভাবকের পছন্দ) দেখা ও ভর্তির আগে একই নিয়মে বদলানো, অডিটে বিষয়ের কোড (T10.10, `changeApplicationSubjectsAction`) | — |
| `/admin/admission/[id]/selection?class=` | A, O | শ্রেণিভিত্তিক বাছাই (আবেদন বন্ধ হওয়ার পর, শুধু গৃহীত আবেদন): ভর্তি পরীক্ষার নম্বর/অনুপস্থিত (`saveExamMarksAction`); লটারি (প্রকাশযোগ্য কোড, SHA-256 ক্রম) / নম্বর / SSC GPA অনুযায়ী মেধা, অপেক্ষমাণ ও বাকিরা (`runSelectionAction`, প্রকাশের আগে আবার করা বা বাতিল `undoSelectionAction`; অভিভাবক তখনো "গৃহীত" দেখেন); নির্দেশনাসহ ফলাফল প্রকাশ ও প্রত্যেককে SMS (`publishResultAction`, `resendResultSmsAction`) — এরপর তালিকা স্থির, আসন সংখ্যা/পদ্ধতি বদল হয় না; কারণসহ তালিকা থেকে বাদ (`cancelSelectedAction`), অপেক্ষমাণ থেকে পরেরজন (`callNextAction`); নির্বাচিতদের একসাথে একটি সেকশনে ভর্তি (`admitSelectedAction`, `student.write`ও লাগে) বা একজন একজন ভর্তি ফর্মে; অডিট লগ; T10.2: ভর্তির শেষ তারিখ (প্রকাশের সময় ও পরে `setAdmitByAction`; ডাকা জনের নিজের তারিখ), সময় পেরোনোদের বাদ দিয়ে অপেক্ষমাণ থেকে পরের জনদের ডাকা (`lapseAndCallAction`, SMS-সহ); T10.3: ভর্তি ফি অনলাইনে চালু/বন্ধ (`setAdmitFeeOnlineAction`, ফি সেটআপের এককালীন ফি দেখে), "ভর্তি নিশ্চিত" চিহ্ন; ভর্তি করলে অনলাইনের ফি শিক্ষার্থীর ইনভয়েস ও রসিদ; T10.7: ভর্তি পরীক্ষার কক্ষ (`saveExamRoomsAction`, রোল পাওয়া সবার আসন না হলে সেভ হয় না) ও বিষয়-পূর্ণমান (`saveExamSubjectsAction`, নম্বর শুরু হলে বদলায় না), বিষয়ভিত্তিক নম্বরে মোট নিজে থেকে | — |
| `/admin/admission/[id]/sms` | A (`admission.manage` + `sms.send`) | আবেদনকারীদের অবস্থাভিত্তিক SMS (T10.6): দল (ফি বাকি, গৃহীত, ভর্তি পরীক্ষা, নির্বাচিত, অপেক্ষমাণ, নির্বাচিত হয়নি, ভর্তি হয়েছে, সবাই), শ্রেণি, নিজের লেখা বা টেমপ্লেট, ভেরিয়েবল; প্রিভিউ ও পাঠানো (`applicantSmsAction`, purpose ADMISSION, refKey `adm-bulk:<token>:<আবেদন>`); আগের পাঠানো (অডিট লগ থেকে) | 6.10 |
| `/admin/admission/payment` | A (`settings.manage`) | ফি নেওয়ার সেটিংস: বিকাশ/নগদ/রকেট নম্বর ও ধরন, নির্দেশনা, স্কুলের SSLCommerz Store ID/Password (সিল করা, আর দেখানো হয় না), sandbox, IPN URL (`savePaySettingsAction`) | — |
| `/admission` (স্কুলের সাইট) | সবার জন্য | চলমান/আসন্ন (আর ৬০ দিনের মধ্যে শেষ হওয়া) ভর্তি বিজ্ঞপ্তি; "আমার আবেদন খুঁজুন" (আবেদন নম্বর + মোবাইল, `findApplicationAction`) | — |
| `/admission/[id]` (স্কুলের সাইট) | সবার জন্য | একটি বিজ্ঞপ্তি: আসন, ফি, বাছাই পদ্ধতি, নির্দেশনা; চলাকালে ধাপে ধাপে আবেদন ফরম (শ্রেণি → শিক্ষার্থী → SSC তথ্য (একাদশ-দ্বাদশ) → অভিভাবক → যাচাই ও জমা; প্রতি ধাপ সার্ভারের নিয়মে যাচাই, অসমাপ্ত আবেদন এই ব্রাউজারে রাখা), শ্রেণি অনুযায়ী বদলায়: প্রথম শ্রেণির ওপরে আগের প্রতিষ্ঠান বাধ্যতামূলক, নবম-দ্বাদশে বিভাগ ও (শ্রেণি/বিভাগে থাকলে) ঐচ্ছিক ও ৪র্থ বিষয় — ভর্তির নিয়মেই, অভিভাবকের পছন্দ (T10.9), একাদশ-দ্বাদশে SSC রোল/রেজি./বোর্ড/সাল/GPA, বয়সসীমা যাচাই (`applyAction`: এক বিজ্ঞপ্তিতে এক জন্ম নিবন্ধনে একবার, লুকানো ফাঁদ-ঘর, ঠিকানাপ্রতি ঘণ্টায় ২০টি, মোবাইলপ্রতি বিজ্ঞপ্তিতে ৫টি) | — |
| `/admission/a/[token]` (স্কুলের সাইট) | লিংক যার কাছে | অভিভাবকের কপি: আবেদন নম্বর, তথ্য, অবস্থা (বাতিল হলে কারণ), ফি; ফি বাকি থাকলে বিকাশে (স্কুলের মার্চেন্ট অ্যাকাউন্ট) বা SSLCommerz-এ অনলাইনে দেওয়া (`POST /api/admission/pay/[token]`, `via`), আর অফিসে নগদের নির্দেশনা; প্রকাশের পর ফলাফল; প্রিন্ট (সার্চ ইঞ্জিনে নয়); নির্বাচিত হলে ভর্তির শেষ তারিখ (T10.2); নির্বাচিত হলে ভর্তি ফি (শ্রেণির এককালীন ফি) অনলাইনে, তারপর "ভর্তি নিশ্চিত" (T10.3); কাগজপত্রের ছবি/PDF আপলোড (T10.4, `POST /api/admission/docs/[token]`); কোটা ও যমজের দাবি (T10.5, `POST /api/admission/quota/[token]`) | — |
| `/admission/[id]/result/[seatId]` (স্কুলের সাইট) | সবার জন্য | একটি শ্রেণির প্রকাশিত ফলাফল: নির্বাচিত ও অপেক্ষমাণ তালিকা (আবেদন নম্বর ও নাম), নির্দেশনা, লটারি কোড; প্রকাশের আগে পাওয়া যায় না; অভিভাবকের কপিতে প্রকাশের পর ফল, অপেক্ষমাণ ক্রম ও নির্দেশনা | — |
| `/f/[code]` (স্কুলের সাইট) | লিংক যার কাছে | T28 শ্রেণির তথ্য ফরম, আগে থেকে পড়ুয়া শিক্ষার্থীর জন্য; পিতা-মাতার ইংরেজি নাম সব শ্রেণিতে বাধ্যতামূলক (T28.10, অনুমোদনে শুধু নবম-দ্বাদশে লাগে — আগের জমার জন্য); চালু ও শেষ তারিখের মধ্যে (`sendEntryAction`: এক শিশু একবার, ঠিকানাপ্রতি ঘণ্টায় ৩০০, লুকানো ফাঁদ-ঘর; T28.9 ফোনের চিহ্ন cookie `sd_entry` — এক ফোন থেকে দিনে শ্রেণির সীমা পর্যন্ত (শুরুতে ৫, T28.11), এক মোবাইলে সেশনে ৪টা; মোবাইল যাচাই চালু থাকলে `sendEntryCodeAction` SMS কোড (নম্বরে মিনিটে ১টা ও ঘণ্টায় ৫টা, ঠিকানায় ঘণ্টায় ২০টা, স্কুলে দিনে ৩০০টা; ডেমো স্কুলে কোড পর্দায়), `checkEntryCodeAction` → ৬০ মিনিটের প্রমাণ, জমায় ও নিজের কপিতে নম্বর বদলালে লাগে); জমা নম্বর + মোবাইলে নিজেরটা খোঁজা (`findEntryAction`); মেনু, sitemap বা সার্চ ইঞ্জিনে নেই | — |
| `/f/e/[token]` (স্কুলের সাইট) | লিংক যার কাছে | T28 পরিবারের নিজের কপি: জমা নম্বর, অবস্থা, ফেরতের কারণ; অনুমোদনের আগে ঠিক করা (`correctEntryAction`) | — |
| `/portal-off` | অভিভাবক, শিক্ষার্থী | স্কুলের প্ল্যানে পোর্টাল নেই: বার্তা আর লগআউট | 0.3 |

---

## 6. পোর্টাল — `/portal` (STUDENT, GUARDIAN; মোবাইল-ফার্স্ট)

অভিভাবকের একাধিক সন্তান থাকলে "সক্রিয় সন্তান" কুকিতে থাকবে; প্রতিটি কোয়েরিতে যাচাই হবে যে সেই শিক্ষার্থী সত্যিই এই অভিভাবকের।
প্রতিটি পোর্টাল পেজ ও অ্যাকশন শুরু হয় `const p = await requirePortal()` দিয়ে (`src/server/portal/children.ts`), ডেটা পড়ে শুধু `p.child` থেকে; URL-এ id এলে (রেজাল্ট, পেমেন্ট) `ownsEnrollment(p, id)` না হলে 404।

| পেজ | কে | কাজ | US |
| --- | --- | --- | --- |
| `/portal` | উভয় | সারাংশ: আজকের হাজিরা, বকেয়া, সর্বশেষ নোটিশ ও রেজাল্ট | 9.1, 9.2 |
| `/portal/switch` | অভিভাবক | সন্তান বদল | 1.2 |
| `/portal/profile` | উভয় | শিক্ষার্থীর প্রোফাইল (শুধু দেখা) | 9.1, 9.2 |
| `/portal/attendance` | উভয় | মাসিক হাজিরা ক্যালেন্ডার (মঞ্জুর ছুটির দিন "ছুটি"); "ছুটির আবেদন" লিংক | 9.1, 9.2 |
| `/portal/leave` | উভয় (আবেদন শুধু GUARDIAN, `portal.leave`) | বাছাই করা সন্তানের ছুটির আবেদন: কবে থেকে–কবে পর্যন্ত, কারণ (৭ দিন আগে পর্যন্ত, ৯০ দিন পরে পর্যন্ত, এক আবেদনে ৩০ দিন, শিক্ষাবর্ষের ভেতরে); আগের আবেদন ও স্কুলের মন্তব্য; অপেক্ষায় বা শুরু না হওয়া মঞ্জুর ছুটি তুলে নেওয়া। শিক্ষার্থী নিজে শুধু দেখে | T8.6 |
| `/portal/routine` | উভয় | ক্লাস রুটিন | 9.2 |
| `/portal/lesson-plans` | উভয় | এই সপ্তাহের প্রকাশিত পাঠ পরিকল্পনা (`?week=`), স্কুলের নিয়মে পুরোটা বা শুধু বিষয়বস্তু ও শিখনফল; মডিউল `lessonplan` | T15.4 |
| `/portal/homework` | উভয় | সেকশনের হোমওয়ার্ক (দুই সপ্তাহ আগে থেকে জমার তারিখ, কাছেরটি আগে), ফাইল স্বাক্ষরিত লিংকে; মডিউল `lessonplan` | T15.7 |
| `/portal/library` | উভয় | সন্তানের লাইব্রেরি কার্ড (নম্বর, মেয়াদ, অবস্থা), কাছে থাকা বই (ফেরতের তারিখ, দেরির দিন, আজ ফেরত দিলে জরিমানা), সম্প্রতি ফেরত দেওয়া ১০টি; মডিউল `library` | T16.6 |
| `/portal/transport` | উভয় | সন্তানের স্কুল বাস: রুট, থামা ও সেখানে বাসের সময়, স্কুল থেকে ছাড়ার সময়, সব থামা ক্রম অনুযায়ী (নিজেরটি চিহ্নিত), গাড়ি, চালক ও সহকারীর নাম-ফোন (চাপলে কল), রুটের ও নিজের থামার শেষ ১০টি বার্তা; মডিউল `transport` | T17.4 |
| `/portal/exam-routine` | উভয় | সামনের পরীক্ষার রুটিন — শুধু সন্তান যে বিষয়ে বসবে, তারিখ ও সময়সহ (T9.2; প্ল্যানে "exams" লাগে) | 9.2 |
| `/portal/results` | উভয় | প্রকাশিত রেজাল্ট তালিকা | 9.1, 9.2 |
| `/portal/results/[id]` | উভয় | মার্কশিট ও PDF ডাউনলোড (`/portal/results/[id]/pdf`); নিজের সন্তানের নয় বা সময় না হলে 404 | 9.1, 9.2 |
| `/portal/fees` | অভিভাবক (শিক্ষার্থী সেটিংস অনুযায়ী) | ইনভয়েস, বকেয়া, জরিমানা | 9.1 |
| `/portal/payments/[id]` | অভিভাবক (শিক্ষার্থী সেটিংস অনুযায়ী) | রিসিট ও PDF (`/portal/payments/[id]/pdf`); অন্যের হলে 404 | 9.1 |
| `/portal/notices` | উভয় | নোটিশ | 9.1, 9.2 |
| `/portal/manual`, `/portal/manual/[book]/[slug]` | উভয় | ব্যবহারের সহায়িকা: নিজের বই (অভিভাবক / শিক্ষার্থী), অধ্যায়, "দেখিয়ে দিন" ট্যুর; পোর্টালের ওপরে "?" সেই পাতার অধ্যায় খোলে (T24.7) | — |

Actions: `switchChild(studentId)` — বাকি সব শুধু পড়া (Server Component)।

---

## 7. API Route Handlers — `/api`

| রুট | মেথড | কে কল করে | সুরক্ষা | কাজ |
| --- | --- | --- | --- | --- |
| `/api/files/upload` | POST | ব্রাউজার | লগইন + রোল | ছবি/সংযুক্তি আপলোড; T18.0 সব ছবি WebP-তে সংরক্ষণ (লোগো-স্বাক্ষর lossless; শিক্ষার্থী-স্টাফের ছবি ৩০০×৪০০, সর্বোচ্চ ২০০ KB), আপলোড ৫ MB পর্যন্ত; T18.1 স্টোরেজ নিজেই প্রতিটি ফাইল `StoredFile` রেজিস্টারে লেখে (ধরন, আকার), আপলোডার রুট থেকে; T18.2 প্ল্যানের স্টোরেজ (`Plan.storageMb`) পূর্ণ হলে 413 `storageFull` (ট্র্যাশের ফাইলও ধরা), আপলোডের পরে ৮০%/১০০% পার হলে অ্যাডমিনের বেলে `storage.alert` |
| `/api/favicon` | GET | ব্রাউজার | — (পাবলিক) | প্রতিটি সাইটের ট্যাবের আইকন: স্কুলের লোগো বর্গাকারে (`?size=16…512`), লোগো না থাকলে ওয়েবসাইটের রঙে বই; `/favicon.ico` proxy এখানে পাঠায় |
| `/api/og-image` | GET | ব্রাউজার, Facebook/WhatsApp | — (পাবলিক) | T19.1 শেয়ার করা লিংকের ছবি: হোমপেজের প্রথম স্লাইড, নইলে ওয়েবসাইটের রঙে লোগো; ১২০০×৬৩০ JPEG |
| `/api/pdf/income-receipt/[id]` | GET | ব্রাউজার | `expense.manage` বা `report.finance` + মডিউল `fees` | T21.3 অন্যান্য আয়ের A5 রসিদ (দাতার জন্য): স্কুল, রসিদ নং, তারিখ, যার কাছ থেকে, খাত, অনুদান, টাকা ও কথায়, মাধ্যম, গ্রহণকারী, দুই স্বাক্ষর; বাতিল হলে সিল |
| `/<key>.txt` → `/api/indexnow-key?k=` | GET | Bing, Yandex | — (পাবলিক) | T19.8 IndexNow-এর key ফাইল: proxy ৩২ অক্ষরের hex `.txt` স্কুলের সাইটে এখানে পাঠায়; key এই স্কুলের হলে key-টাই লেখা হিসেবে, নইলে 404 |
| `/robots.txt` | GET | সার্চ ইঞ্জিন | — (পাবলিক) | T19.2 প্রতিটি সাইটের নিজের (proxy স্কুল বুঝিয়ে দেয়): পাবলিক পাতা ও ছবি খোলা; `/admin`, `/portal`, `/super`, লগইন, ব্যক্তিগত লিংক, `/api/` বন্ধ; sitemap-এর ঠিকানা; ACTIVE নয় এমন স্কুলে সব বন্ধ |
| `/sitemap.xml` | GET | সার্চ ইঞ্জিন | — (পাবলিক) | T19.2 স্কুলের পাবলিক পাতা (যেগুলোতে কিছু আছে), প্রকাশিত পাবলিক নোটিশ (সর্বোচ্চ ২০০০), ভর্তির বিজ্ঞপ্তি; নিজের ডোমেইন থাকলে সেই ঠিকানায় (`src/server/school/sitemap.ts`) |
| `/api/files/library` | GET | ব্রাউজার | লগইন + `settings.manage` | T18.7 "আগের ছবি থেকে বাছুন": `?for=<জায়গা>&q=&page=` ওয়েবসাইটের ছবির তালিকা (২৪টি করে; শিক্ষার্থী-স্টাফের ছবি, কাগজ, ট্র্যাশ কখনো নয়), `?check=<key>` জায়গার জন্য ছোট কিনা; বাছাই করা ছবি `/api/files/upload`-এ `from=<key>` দিয়ে — নতুন কপি জায়গার মাপে |
| `/api/files/staff-photos` | GET | ব্রাউজার | লগইন + `settings.manage` + `staff.manage` | T18.11 "শিক্ষকের প্রোফাইল থেকে": `?for=siteHead|siteChair|siteMember&q=` — এখন কর্মরত যাঁদের প্রোফাইলে ছবি আছে, প্রধান শিক্ষক/অধ্যক্ষ/সুপার আগে (`staffRank`), ছবি গোপন ঠিকানায় (`signedFileUrl`); বাছালে `/api/files/upload`-এ `fromStaff=<staffId>` — ছবির খোলা কপি সেই জায়গায়, প্রোফাইলের ছবি গোপনই; অডিট `PUBLISH_PHOTO` |
| `/api/files/replace` | POST | ব্রাউজার | লগইন + `file.manage` (ধরন অনুযায়ী) | T18.8 ছবি বদলান: `key` + নতুন `file`; যেখানে যেখানে পুরনো ছবি সবখানে নতুনটা নিজের মাপে (নতুন নাম), গ্যালারির থাম্বনেইলও; পুরনোটা ট্র্যাশে (ফেরালে আগের জায়গায়); অডিট REPLACE; শুধু-দেখার স্কুলে বন্ধ |
| `/api/files/[...key]` | GET | ব্রাউজার | লগইন + signed URL | ফাইল দেখা |
| `/api/pdf/receipt/[paymentId]` | GET | ব্রাউজার | লগইন + মালিকানা | রিসিট PDF: default A4 দুই কপি (শিক্ষার্থী + অফিস), `?size=a5`, `?size=thermal`; A4/A5-এ যাচাইয়ের QR, রসিদ নম্বরের বারকোড, প্রিন্টের সময়ের বকেয়া, পরিশোধিত সিল |
| `/api/pdf/marksheet/[resultId]` | GET | ব্রাউজার | লগইন + মালিকানা | মার্কশিট PDF |
| `/api/pdf/marksheets/[batchId]` | GET | ব্রাউজার | লগইন + `result.review` (CT: নিজের শাখা) | একটা রেজাল্ট ব্যাচের সবার মার্কশিট, `?section=` দিলে এক শাখা |
| `/api/pdf/result-sheet/[batchId]` | GET | ব্রাউজার | লগইন + `result.review` (CT: নিজের শাখা) | `?list=tabulation\|merit\|meritAll\|failed&section=`: ট্যাবুলেশন (A4 আড়াআড়ি), মেধাতালিকা, সবার মেধাতালিকা, অকৃতকার্যদের মেধাতালিকা |
| `/api/pdf/id-cards` | GET | ব্রাউজার | A, O | আইডি কার্ড PDF (CR80); `&layout=pvc`: PVC কার্ড প্রিন্টারের জন্য প্রতি পাতায় এক পিঠ, পাতা ঠিক ৫৪ × ৮৫.৬ মিমি (সামনে, পেছন, … — দুই পিঠে ছাপা), কাটার দাগ নেই |
| `/api/pdf/class-routine` | GET | ব্রাউজার | `student.read` (সেকশন), নিজের রুটিন যেকোনো স্টাফ, অন্য শিক্ষকের `academic.manage`; প্ল্যানে routine | সাপ্তাহিক ক্লাস রুটিনের PDF (A4 আড়াআড়ি): `?section=` একটি সেকশন (দিন × পিরিয়ড, সময়, ফাঁকে "বিরতি", বিষয়-শিক্ষক-কক্ষ, শ্রেণিশিক্ষক), `?all=1` রুটিন আছে এমন সব সেকশন (প্রতিটি আলাদা পাতায়), `?mine=1` নিজের সপ্তাহ, `?staff=` একজন শিক্ষকের সপ্তাহ। ড্যাশবোর্ডের "ক্লাস রুটিন প্রিন্ট" কার্ড ও রুটিনের পাতা থেকে |
| `/api/pdf/admit-cards/[examId]` | GET | ব্রাউজার | A, O | অ্যাডমিট কার্ড PDF (`?class=`/`?section=`/`?student=`, প্রতি A4-এ ২টি; T9.2 থেকে পরীক্ষার সাধারণ সময় একবার উপরে, বিষয়ের নিজের সময় তারিখের নিচে) |
| `/api/pdf/exam-routine/[examId]` | GET | ব্রাউজার | `student.read` | পরীক্ষার রুটিন PDF (T9.2; ৪টির বেশি ক্লাস হলে A4 আড়াআড়ি) |
| `/api/pdf/lesson-plans` | GET | ব্রাউজার | অনুমোদনকারী যেকোনো সেকশন; শিক্ষক যে সেকশনে পড়ান | T15.6 `?section=&week=` সেকশনের সপ্তাহের প্রকাশিত পাঠ পরিকল্পনা, A4 আড়াআড়ি, প্রধান শিক্ষকের স্বাক্ষরসহ; মডিউল `lessonplan` |
| `/api/pdf/library-cards` | GET | ব্রাউজার | `library.manage` | T16.4 `?card=` একটি, `?scope=section:ID` / `class:ID` / `staff` (`&new=1`: শুধু নতুন বা নবায়ন হওয়া, এখনো প্রিন্ট হয়নি) — লাইব্রেরি কার্ড, A4-এ ১০টি (CR80), বারকোড ও QR-এ কার্ড নম্বর; বদলানো কার্ডে "নতুন কপি", আবার ছাপলে "পুনঃমুদ্রণ"; প্রিন্ট হলে চিহ্ন, অডিট লগে; মডিউল `library` |
| `/api/pdf/book-labels` | GET | ব্রাউজার | `library.manage` | T16.8 `?book=` একটি বইয়ের কপি, `?copies=101-150,160` অ্যাকসেশন নম্বর, `?new=1` লেবেল না হওয়া সব কপি (`book`/`copies`-এর সাথে `&new=1`: শুধু নতুন); `&layout=24|65` A4 স্টিকার শিট, `&skip=N` আধা-ব্যবহৃত শিটে শুরুর ঘর খালি — অ্যাকসেশন নম্বর ও Code 128 বারকোড, বই, তাক, বিষয়; প্রিন্ট হলে কপিতে চিহ্ন, অডিট লগে; বাদ দেওয়া কপি নয়; মডিউল `library` |
| `/api/pdf/seat-plan/[examId]` | GET | ব্রাউজার | A, O | সিট প্ল্যান PDF (`?classes=&rooms=&mix=1`: সারাংশ + প্রতি রুমের দরজার তালিকা) |
| `/api/pdf/tabulation/[batchId]` | GET | ব্রাউজার | A, CT | ট্যাবুলেশন PDF |
| `/api/students/photos` | GET | ব্রাউজার | লগইন + `student.read` (শিক্ষক নিজের শ্রেণি) | T2.22 শিক্ষার্থী তালিকার ছাঁকনি অনুযায়ী সবার ছবি এক ZIP-এ (`?size=board|asIs` — বোর্ডের জন্য JPG ৩০০×৩০০ <১০০ KB, বা ৩০০×৪০০); নাম "রোল - ইংরেজি নাম.jpg", ভেতরে "ছবি নেই.csv"; একবারে ২০০০ জন পর্যন্ত (`photo-zip.ts`, ZIP `src/lib/zip.ts` বাড়তি প্যাকেজ ছাড়া); অডিট `EXPORT StudentPhoto`; তালিকার পাতায় "ছবি ডাউনলোড (ZIP)" |
| `/api/export/[report]` | GET | ব্রাউজার | রিপোর্ট অনুযায়ী পারমিশন + সারির সীমা | পেজের একই ফিল্টারে Excel; `&format=pdf` দিলে একই টেবিল PDF-এ (সর্বোচ্চ ৩,০০০ লাইন)। রিপোর্ট: `students`, `guardians`, `staff`, `attendance-month`, `staff-attendance`, `fee-collection`, `fee-dues`, `fee-late`, `expenses`, `result-sheet`, `sms-log`, `audit-log`, `admission-applications` (`?circular=&class=&status=&q=`), `library` (T16.7 `?kind=&scope=&cards=&from=&to=`; `library.manage`, বকেয়া `report.finance`), `finance` (T21.6 `?kind=&from=&to=&account=`; `report.finance`), `transport-riders` (T17.5 `?route=`: থামা অনুযায়ী যারা যায়, শ্রেণি-রোল, প্রথম অভিভাবকের ফোন; গাড়ি, চালক-সহকারীর ফোন, সময়; `transport.manage`)। শিক্ষার্থী, অভিভাবক ও স্টাফের তালিকা নামালে অডিট লগে `EXPORT`। T11.6: `staff`-এর Excel-এ প্রোফাইলের ঘরও (ধরন, চাকরির ধরন, পিতার নাম, জন্মতারিখ, লিঙ্গ, রক্তের গ্রুপ, প্রথম যোগদান, অবসর, মূল বিষয়, এমপিও, NTRCA, সর্বশেষ ডিগ্রি, প্রশিক্ষণের সংখ্যা, ব্যাংক ও শাখা) — PDF-এ নয়; NID, TIN, অ্যাকাউন্ট নম্বর কোনো ফাইলে নয় |
| `/api/admission/pay/[token]` | POST | অভিভাবকের ব্রাউজার (কপির "অনলাইনে দিন") | স্কুলের সাইট, আবেদনে ফি বাকি; `purpose=ADMISSION`: নির্বাচিতের ভর্তি ফি (T10.3) | স্কুলের SSLCommerz স্টোরে সেশন খুলে গেটওয়ে পাতায় পাঠায় (303); না হলে কপিতে `?pay=` কারণ |
| `/api/admission/docs/[token]` | POST | অভিভাবকের কপি | লগইন ছাড়া (আবেদনের গোপন লিংক) | একটি কাগজ আপলোড (T10.4): `kind` + `file` (JPEG/PNG/WebP বা PDF, ৫ MB; বিষয়বস্তু দেখে যাচাই, ছবি ছোট করা), গোপন ফাইল; কপিতে ফেরা `?doc=<ফল>` |
| `/api/admission/quota/[token]` | POST | অভিভাবকের কপি | লগইন ছাড়া (আবেদনের গোপন লিংক) | কোটা দাবি ও যমজ/ভাই-বোনের আবেদন নম্বর (T10.5): `quota`, `twin`; শ্রেণির বাছাইয়ের আগে পর্যন্ত, অফিস "মানা হয়নি" দিলে আর নয়; কপিতে ফেরা `?quota=<ফল>` |
| `/api/admission/sslcommerz/[success\|fail\|cancel\|ipn]` | POST | SSLCommerz (ব্রাউজার ফেরত / সার্ভারের IPN) | পাঠানো কিছুই বিশ্বাস নয়: `val_id` দিয়ে Order Validation API-তে নিজেদের `tran_id` ও পুরো টাকা মিললে তবেই VERIFIED | পেমেন্ট নিশ্চিত হলে আবেদন গৃহীত; ব্রাউজার কপিতে ফেরে `?pay=done\|unconfirmed\|fail\|cancel` |
| `/api/admission/bkash/callback` | GET | বিকাশ (অভিভাবককে ফেরত পাঠায়, `paymentID`, `status`) | ঠিকানার `status` বিশ্বাস নয়: সার্ভার নিজে বিকাশে execute করে (উত্তর অস্পষ্ট হলে status জিজ্ঞেস করে); শুধু Completed, আমাদের invoice (tranId) আর হুবহু টাকা হলে VERIFIED ও আবেদন গৃহীত; অন্য স্কুলের paymentID পাওয়া যায় না |
| `/api/admission/spg/return?t=` | GET, POST | সোনালী পেমেন্ট গেটওয়ে (অভিভাবককে ফেরত পাঠায়, `Mode`) | T10.8: `Mode` বিশ্বাস নয়: সার্ভার SPG-র যাচাই API-তে জিজ্ঞেস করে; শুধু paid, আমাদের invoice (tranId) আর হুবহু ফি (চার্জ ছাড়া) হলে VERIFIED (আবেদন গৃহীত / ভর্তি নিশ্চিত); অমীমাংসিত PENDING থাকে; অন্য স্কুলের tranId পাওয়া যায় না |
| `/dev/spg-demo/[session]`, `POST /api/dev/spg-demo/[session]` | GET, POST | ডেভেলপার | শুধু ডেভেলপমেন্টে (প্রোডাকশনে 404) | নকল SPG-র পাতা: ফি, চার্জ, মোট; সফল / ব্যর্থ / বাতিল |
| `/api/super/export/[report]` | GET | ব্রাউজার | SUPER_ADMIN, শুধু মূল সাইটে | `sms-money?month=` (SMS আয়-লাভ, স্কুলভিত্তিক), Excel; `&format=pdf` দিলে PDF |
| `/api/templates/marks/[examSubjectId]` | GET | ব্রাউজার | T, CT, A | মার্কস এন্ট্রির Excel টেমপ্লেট |
| `/api/templates/marks-section?exam=&section=` | GET | ব্রাউজার | T, CT, A | এক শাখার সব বিষয়ের নম্বরের একটা Excel (শিক্ষক শুধু নিজের বিষয়) |
| `/api/geo/[upazilaId]` | GET | ব্রাউজার | সবাই (লগইন ছাড়া) | এক উপজেলার ইউনিয়ন ও ডাকঘরের তালিকা (অনলাইন ভর্তির ঠিকানা; দেশের পাবলিক তালিকা) |
| `/api/pdf/admission-cards/[seatId]` | GET | ব্রাউজার | A, OS (admission.manage) | ভর্তি পরীক্ষার প্রবেশপত্র: এক শ্রেণির রোল পাওয়া সবাই, রোলের ক্রমে, A4-এ ২টি; কক্ষ থাকলে কক্ষ ও আসন (T10.7) |
| `/api/pdf/admission-seat-plan/[seatId]` (`?sheet=attendance`) | GET | ব্রাউজার | A, OS (admission.manage) | T10.7: ভর্তি পরীক্ষার সিট প্ল্যান (সব কক্ষের রোল, তারপর প্রতি কক্ষের দরজার তালিকা) বা হাজিরা শিট (প্রতি কক্ষ, স্বাক্ষরের ঘর — বিষয় থাকলে প্রতি বিষয়ের); অডিট লগ |
| `/api/pdf/certificate/[id]` | GET | ব্রাউজার | A, O (`certificate.print`), প্ল্যানে certificates | T13.3 রেজিস্টারের সনদ A4-এ (ছাড়পত্র; T13.4 প্রশংসাপত্র; T13.5 প্রত্যয়নপত্র ও চারিত্রিক সনদ; T13.6 অভিজ্ঞতা সনদ ও চাকরির প্রত্যয়নপত্র): লেটারহেড, স্মারক নং ও তারিখ, শিরোনাম, তথ্যসহ লেখা (সনদের নিজের কপি থেকে, আজকের রেকর্ড থেকে নয়), তথ্যের ছক, যাচাইয়ের QR (`/verify/<code>`), প্রধান শিক্ষকের স্বাক্ষর; দ্বিতীয় প্রিন্ট থেকে "অনুলিপি", বাতিল হলে "বাতিল" জলছাপ; প্রতিটি প্রিন্ট গোনা ও অডিটে PRINT |
| `/api/pdf/staff-id-cards` | GET | ব্রাউজার | A (`staff.manage`), প্ল্যানে certificates | T11.7 শিক্ষক/কর্মচারীর আইডি কার্ড, শিক্ষার্থীর কার্ডের মাপে (CR80, সামনের নিচে পেছন, A4 আড়াআড়ি পাতায় ৫টি): `?staffId=` একজন, `?category=TEACHER\|STAFF\|ALL` সব কর্মরত। সামনে ছবি, নাম, পদবি, আইডি নং (ST-0012, বারকোডও), ইনডেক্স নং, শিক্ষকের বিষয়, রক্তের গ্রুপ, যোগদান, প্রধান শিক্ষকের স্বাক্ষর, ইস্যুর তারিখ; পেছনে জন্মতারিখ, মোবাইল, জরুরি যোগাযোগ, ঠিকানা, প্রোফাইলের QR, ফেরত দেওয়ার ঠিকানা। কর্মচারীর কার্ড সবুজ। NID/TIN/ব্যাংক নয়। `&layout=pvc`: PVC কার্ড প্রিন্টারের জন্য, শিক্ষার্থীর কার্ডের মতো। অডিটে PRINT |
| `/api/pdf/staff-profile/[staffId]` | GET | ব্রাউজার | A (`staff.manage`) যে কারও, স্টাফ শুধু নিজের | T11.4: ব্যক্তিগত তথ্য-বিবরণী (PDS), A4: ছবি, ব্যক্তিগত, চাকরি (চাকরির বয়স, অবসর; শিক্ষকের মূল বিষয়, এমপিও, NTRCA, এই সেশনে যা পড়ান), শিক্ষা, প্রশিক্ষণ, আগের চাকরি, ব্যাংক (অ্যাকাউন্টের শুধু শেষ ৪ অঙ্ক), স্বাক্ষরের ঘর; অডিটে PRINT |
| `/admission/a/[token]/admit-card` | GET | ব্রাউজার | অভিভাবক (লগইন ছাড়া, আবেদনের গোপন লিংক) | নিজের সন্তানের ভর্তি পরীক্ষার প্রবেশপত্র (তারিখ ও রোল দেওয়ার পরে) |
| `/admission/a/[token]/form` | GET | ব্রাউজার | অভিভাবক (লগইন ছাড়া, আবেদনের গোপন লিংক) | নিজের আবেদন ফরম PDF ডাউনলোড (A4: আবেদন নম্বর, শ্রেণি, ফি, শিক্ষার্থী, পিতা-মাতা, অভিভাবক, ঠিকানা, স্বাক্ষর) |
| `/api/students/subjects?class=&section=&group=&q=` | GET | ব্রাউজার | student.read (শিক্ষক: নিজের শ্রেণি/শাখা) | বিষয় তালিকা Excel (পাতার একই ফিল্টার): কে কোন বিষয়, মোট, সমস্যা |
| `/api/pdf/subject-list?class=&section=&group=&q=` | GET | ব্রাউজার | student.read (শিক্ষক: নিজের শ্রেণি/শাখা) | বিষয় তালিকা PDF (A4 আড়াআড়ি, একই ফিল্টার) |
| `/api/pdf/admission-form/[studentId]` | GET | ব্রাউজার | student.read (যে শিক্ষার্থীকে দেখতে পারেন) | ভর্তি ফরম PDF (A4): শ্রেণি, শাখা, রোল, বিভাগ, শিক্ষার্থী, পিতা-মাতা, অভিভাবক, ঠিকানা, সব বিষয়, স্বাক্ষর |
| `/api/pdf/entry-form/[id]` (`?kind=poster`) | GET | ব্রাউজার | student.write | T28 শ্রেণির তথ্য ফরম কাগজে (A4), অথবা লিংকের QR পোস্টার |
| `/api/pdf/application/[appId]` | GET | ব্রাউজার | admission.manage + প্ল্যানে admission | একটি অনলাইন আবেদনের ফরম PDF (A4; অভিভাবক যেটা ডাউনলোড করেন সেটাই) |
| `/admin/board-exams?exam=SSC&year=&kind=&stage=&fee=&q=` | পাতা | ব্রাউজার | student.write | অনিয়মিত এসএসসি / এইচএসসি পরীক্ষার্থীর তালিকা: ধরন, রেজিস্ট্রেশন, বিষয়, ফরম পূরণ ফি (বিল / পরিশোধ), বোর্ডের ফরমের অবস্থা; ধরন অনুযায়ী ফি নির্ধারণ; Excel / PDF (`/api/export/board-candidates`) |
| `/admin/certificates?kind=&year=&status=&q=&page=` | পাতা | ব্রাউজার | certificate.print, প্ল্যানে certificates | T13.8 সনদ রেজিস্টার: দেওয়া সব সনদ, নতুনগুলো আগে, ৫০টি করে পাতা; নম্বর বা নামে খোঁজ, ধরন / সাল / বৈধ-বাতিল ছাঁকনি; নম্বরে ক্লিক = আবার প্রিন্ট ("অনুলিপি"); নামে ক্লিক = শিক্ষার্থী বা স্টাফের পাতা; কারণসহ বাতিল (`cancelCertificateAction`, `certificate.cancel` — টিসি নয়: টিসি ফিরিয়ে নিলে নিজেই বাতিল হয়); Excel / PDF (`/api/export/certificates`, ৫০০০টি পর্যন্ত); "লেখা ও নম্বর" → `/admin/settings/certificates` |
| `/admin/help` | পাতা | ব্রাউজার | ADMIN (`help.request`, শুধু-দেখার মোডেও) | T6.16 প্ল্যাটফর্মের কাছে সাহায্যের অনুরোধ (`createHelpRequestAction`) ও এই স্কুলের অনুরোধের তালিকা |
| `/api/pdf/manual/[book]` | PDF | ব্রাউজার | যিনি সেই বই পড়তে পারেন (`booksFor`) | T24.8 সহায়িকার একটা পুরো বই: সূচিপত্র, প্রতিটি অধ্যায় নতুন পাতায়; বইয়ের পাতায় "পুরো সহায়িকা PDF" (প্যানেল, পোর্টাল, `/super`) |
| `/admin/help/[id]` | পাতা | ব্রাউজার | ADMIN | T6.16 অনুরোধ, উত্তরের ধারা, উত্তর (`replyHelpAction`), PDF `/api/pdf/help/[id]` (যাচাই-কোডসহ) |
| `/admin/lesson-plans` | পাতা | ব্রাউজার | ADMIN, শিক্ষক (`lessonPlan.write`; শিক্ষক শুধু নিজের বরাদ্দ সেকশন-বিষয়) | T15.2 সপ্তাহের ছক `?week=YYYY-MM-DD` (সাপ্তাহিক: প্রতি জোড়ায় এক ঘর; দৈনিক: স্কুলের দিন, রুটিন থাকলে শুধু সেই বিষয়ের দিন); অনুমোদনকারীর জন্য স্কুলের নিয়ম (`saveLessonPlanSettingsAction`, `lessonPlan.approve`) |
| `/admin/lesson-plans/edit` | পাতা | ব্রাউজার | ঐ | T15.2 `?section=&subject=&kind=&date=` প্ল্যান লেখা/বদল/জমা (`saveLessonPlanAction`, `intent=save|submit`), `&copy=1` আগের প্ল্যান থেকে কপি, অন্য সেকশনে একই প্ল্যান (খসড়া হিসেবে); জমা/প্রকাশিত হলে শুধু দেখা, ফেরত এলে মন্তব্যসহ আবার বদল; T15.5 জমা/প্রকাশিত প্ল্যানের দিন শুরু হলে "ক্লাসের পরে": পড়ানো / আংশিক / হয়নি + মন্তব্য (`markTaughtAction`), চাইলে বাকি অংশ পরের ক্লাসের প্ল্যানে (নতুন খসড়া, বা বদলানো যায় এমন প্ল্যানের পদ্ধতির উপরে; জমা হওয়া প্ল্যানে নয়) |
| `/admin/lesson-plans/review` | পাতা | ব্রাউজার | ADMIN (`lessonPlan.approve`) | T15.3 অনুমোদনের অপেক্ষায় থাকা প্ল্যান, আগে জমা পড়াগুলো আগে; ড্যাশবোর্ডের কার্ড ও ছকের পাতার বোতামে সংখ্যা |
| `/admin/lesson-plans/review/[id]` | পাতা | ব্রাউজার | ADMIN (`lessonPlan.approve`) | T15.3 পুরো প্ল্যান, অনুমোদন (→ প্রকাশিত) বা মন্তব্যসহ ফেরত (`reviewLessonPlanAction`); "পরেরটি"; জানানো: জমা দিলে অনুমোদনকারীদের বেলে `lessonPlan.submitted`, সিদ্ধান্তে লেখক ও সেকশনের ঐ বিষয়ের শিক্ষকের বেলে `lessonPlan.reviewed` |
| `/admin/lesson-plans/report` | পাতা | ব্রাউজার | ADMIN (`lessonPlan.approve`) | T15.6 `?week=` প্রতি শিক্ষক: প্রাপ্য, লেখা, জমা, প্রকাশিত, পড়ানো / আংশিক / হয়নি / জানানো হয়নি, জমার হার (কম আগে); প্রতি সেকশনের সপ্তাহের PDF |
| `/admin/homework` | পাতা | ব্রাউজার | ADMIN, শিক্ষক (`lessonPlan.write`; শিক্ষক নিজের বরাদ্দ সেকশন-বিষয়) | T15.7 দেওয়া হোমওয়ার্ক, জমার তারিখ নতুনটি আগে |
| `/admin/homework/new` | পাতা | ব্রাউজার | ঐ | T15.7 হোমওয়ার্ক দেওয়া (`saveHomeworkAction`); `?plan=` পাঠ পরিকল্পনা থেকে (বিষয়বস্তু ও মূল্যায়ন দিয়ে শুরু), `?section=&subject=`; দিলেই সেকশনের শিক্ষার্থী ও অভিভাবকের বেলে `homework.assigned` |
| `/admin/homework/[id]` | পাতা | ব্রাউজার | ঐ | T15.7 বদল, ফাইল (PDF/ছবি, ব্যক্তিগত; আপলোড `homeworkFile`), বাতিল (`cancelHomeworkAction`: পোর্টাল ও বেল থেকে সরে); T15.8 কে জমা দিয়েছে — টিক (`saveHomeworkChecksAction`), পোর্টালে সন্তানেরটা |
| `/admin/library` | পাতা | ব্রাউজার | ADMIN, LIBRARIAN (`library.manage`; মডিউল `library`) | T16.0 সদস্য খোঁজা `?q=` (শিক্ষার্থী: Student ID/নাম → আইডি, নাম, শ্রেণি-সেকশন, রোল, ছবি; স্টাফ: নাম → নাম, পদবি, ছবি); T16.2 প্রত্যেকের লাইব্রেরি কার্ড (নম্বর, মেয়াদ / মেয়াদ শেষ / হারানো) |
| `/admin/library/books` | পাতা | ব্রাউজার | ADMIN, LIBRARIAN (`library.manage`) | T16.1 বইয়ের তালিকা `?q=&page=` (নাম, লেখক, ISBN, অ্যাকসেশন নম্বর), তাকে / মোট কপি |
| `/admin/library/books/new` | পাতা | ব্রাউজার | ঐ | T16.1 নতুন বই ও কপি (`saveBookAction`): স্কুলের নিজের অ্যাকসেশন নম্বর (পরিসর 101-105) বা পরের চলতি নম্বর |
| `/admin/library/books/[id]` | পাতা | ব্রাউজার | ঐ | T16.1 বই বদল/বন্ধ, প্রতিটি কপি (তাক, অবস্থা, তাকে / হারানো / বাদ — `updateCopyAction`; ধার দেওয়া কপি হাতে বদলায় না), আরও কপি (`addCopiesAction`) |
| `/admin/library/books/import` | পাতা | ব্রাউজার | ঐ | T16.1 CSV থেকে বই (`importBooksAction`: মিলিয়ে দেখা, তারপর সংরক্ষণ; একই ISBN-এর বই থাকলে তাতে কপি) |
| `/admin/library/books/labels` | পাতা | ব্রাউজার | ঐ | T16.8 লেবেল প্রিন্টের ফর্ম (`?book=` একটি বইয়ের): অ্যাকসেশন নম্বর বা "শুধু নতুন", শিট (২৪ / ৬৫), খালি ঘর → নতুন ট্যাবে `/api/pdf/book-labels`; লেবেল না হওয়া কপির সংখ্যা |
| `/admin/library/settings` | পাতা | ব্রাউজার | ADMIN বদলান (`library.settings`), LIBRARIAN দেখেন | T16.2 লাইব্রেরির নিয়ম (`saveLibrarySettingsAction`, অডিট লগে): কার্ডের ধরন (আলাদা / আইডি কার্ড), মেয়াদ (শিক্ষাবর্ষ / মাস), কার্ড ও হারানো কার্ডের ফি, শিক্ষার্থী-স্টাফ ও শ্রেণির বইয়ের সীমা, ফেরতের দিন, দিনপ্রতি জরিমানা, দেরি থাকলে নতুন বই আটকায় কি না; T16.6 বই বাকি থাকলে TC আটকায় কি না |
| `/admin/library/member` | পাতা | ব্রাউজার | ADMIN, LIBRARIAN (`library.manage`) | T16.3 `?student=` / `?staff=` একজন সদস্য (লাইব্রেরি যতটুকু দেখে), চালু কার্ড ও ইতিহাস, কার্ড দেওয়া / নবায়ন / হারালে নতুন (`memberCardAction`, ফি টিক দিলে: শিক্ষার্থীর বিলে "Library Fee", স্টাফের লাইব্রেরি বকেয়ায়; অডিট লগে), স্টাফের বকেয়া |
| `/admin/library/cards` | পাতা | ব্রাউজার | ঐ | T16.3 সেকশন / পুরো শ্রেণি / সব স্টাফ: যাদের কার্ড নেই তাদের দেওয়া, সবার নবায়ন (`bulkCardAction`; নবায়নে নম্বর একই, মেয়াদ বাড়ে — মাসভিত্তিক মেয়াদে শেষ ৩০ দিনে বা মেয়াদ শেষে) |
| `/admin/library/desk` | পাতা | ব্রাউজার | ADMIN, LIBRARIAN (`library.manage`) | T16.5 বই দেওয়া-ফেরত: একটি ঘরে স্ক্যান (`deskScanAction`) — লাইব্রেরি কার্ড বা Student ID → সদস্য (`?member=`), বইয়ের অ্যাকসেশন নম্বর → বই দেওয়া (কার্ড চালু ও মেয়াদে, পড়ছে / কর্মরত, সীমার মধ্যে, দেরি থাকলে আটকায় বা সতর্কতা), বাইরে থাকা বই → ফেরত (`?return=`, `returnLoanAction`; দেরির জরিমানা শিক্ষার্থীর বিলে / স্টাফের বকেয়ায়, অ্যাডমিন কারণসহ মওকুফ — অডিট লগে); মোবাইল স্ক্যানার লাইব্রেরিতে এই পাতায় আনে |
| `/admin/library/reports` | পাতা | ব্রাউজার | ADMIN, LIBRARIAN (`library.manage`; বকেয়া শুধু `report.finance`) | T16.7 `?kind=` বাইরে থাকা বই, দেরি (আজ ফেরত দিলে জরিমানা), বেশি পড়া (`&from=&to=`, প্রথম ১০০টি বই), হারানো বই (শেষ কে নিয়েছিল), সদস্যদের কার্ড (`&scope=all|class:ID|section:ID|staff&cards=all|has|none|expired`), হারানো/বদলানো কার্ড, বকেয়া (শিক্ষার্থীর লাইব্রেরি বিল + স্টাফের বকেয়া, মোট); পাতায় ৩০০ লাইন, Excel / PDF (`/api/export/library`, একই ফিল্টার, ৫০০০ পর্যন্ত); NID-ফোন-ঠিকানা নেই |
| `/admin/transport` | পাতা | ব্রাউজার | ADMIN, OFFICE_STAFF (`transport.manage`; মডিউল `transport`) | T17.1 মেনুর "যাতায়াত" → রুটের তালিকায় |
| `/admin/time-attendance/devices` | পাতা | ব্রাউজার | ADMIN (`timeAttendance.setup`; মডিউল `timeAttendance`) | T23.2 মেনুর "টাইম অ্যাটেনড্যান্স" (`/admin/time-attendance` এখানে আনে): মেশিনের তালিকা (অনলাইন/অফলাইন, শেষ যোগাযোগ, মেশিনে কতজন-আঙুল-মুখ), যোগ ও বদল (সিরিয়াল, নাম, কাদের জন্য, চালু — `saveDeviceAction`; অডিট), মেশিনে কী সেট করতে হবে |
| `/iclock/cdata`, `/iclock/getrequest`, `/iclock/devicecmd` | GET/POST | ZKTeco মেশিন (লগইন নয়) | নিবন্ধিত সিরিয়াল নম্বর | T23.2 ADMS / iClock push: হ্যালো, পাঞ্চ ও অন্য রেকর্ড আপলোড, কমান্ড নেওয়া ও তার ফল; শুধু নিবন্ধিত চালু মেশিন, খোলা স্কুল, মডিউল, শুধু-দেখার মোড নয়, ডেমো নয় (`src/server/time-attendance/adms-server.ts`); রক্ষণাবেক্ষণে থামে; Caddy-তে http-এও |
| `/admin/time-attendance` | পাতা | ব্রাউজার | ADMIN (`timeAttendance.setup`; মডিউল `timeAttendance`) | T23.7 আজ এখন পর্যন্ত: স্টাফ ও শিক্ষার্থীর সংখ্যা, মেশিন অনলাইন, শেষ পাঞ্চগুলো; প্রতি মিনিটে নতুন |
| `/admin/time-attendance/staff` | পাতা | ব্রাউজার | ADMIN (`timeAttendance.setup`; মডিউল `timeAttendance`) | T23.5 স্টাফের দিন (`?date=`): শিফট, ঢোকা, বের হওয়া, দেরি, আগে যাওয়া, কাজের সময়, অবস্থা (অর্ধদিবস, হাতে ঠিক করা ও কারণ, অগ্রাহ্য পাঞ্চ); কারণসহ সংশোধন (`correctStaffDayAction`), "মেশিনের হিসাবে ফেরান" (`backToMachineAction`), "এখনই হিসাব করুন" (`recomputeDayAction`) |
| `/admin/time-attendance/students` | পাতা | ব্রাউজার | ADMIN (`timeAttendance.setup`; মডিউল `timeAttendance`) | T23.7 একটি সেকশনের একদিন (`?section=&date=`): রোল, নাম, PIN, ঢোকা, বের হওয়া, অবস্থা (মেশিন/শিক্ষক) |
| `/admin/time-attendance/monthly` | পাতা | ব্রাউজার | ADMIN (`timeAttendance.setup`; মডিউল `timeAttendance`) | T23.7 স্টাফের মাস (`?month=`): দিন, অর্ধদিবস, "কাটা", দেরি/আগে যাওয়ার মিনিট, কাজের সময়; Excel/PDF `/api/export/ta-staff-month` |
| `/admin/time-attendance/people` | পাতা | ব্রাউজার | ADMIN (`timeAttendance.setup`; মডিউল `timeAttendance`) | T23.3 মেশিনে কে কে: শিক্ষার্থী (শ্রেণি, সেকশন) / স্টাফ, PIN, আঙুল-মুখ-তালু, কার্ড (এক এক করে `setCardAction`; তালিকা `importCardsAction`), "শুধু নিবন্ধন বাকি", Excel (`/api/export/ta-people`), অচেনা PIN-এর পাঞ্চ; মেশিনের পাতায় "এখনই পাঠান" (`syncDeviceAction`), "সব আবার পাঠান" (`resendAllAction`) |
| `/admin/time-attendance/settings` | পাতা | ব্রাউজার | ADMIN (`timeAttendance.setup`; মডিউল `timeAttendance`) | T23.1 মেনুর "টাইম অ্যাটেনড্যান্স": সকাল ও দিবা শিফটের ডিউটির সময়, গ্রেস, অর্ধদিবস, আগে যাওয়া, "N দেরি = ১ অনুপস্থিত", বের হওয়া ধরার ন্যূনতম সময়, শিক্ষার্থীর দেরির সময় (শিফট ধরে), শিক্ষার্থী ও স্টাফ কোন পদ্ধতিতে পাঞ্চ দেবে, অভিভাবকের SMS (পৌঁছেছে/বের হয়েছে); স্টাফের শিফট (`saveTaSettingsAction`, `saveStaffShiftsAction`; অডিট) |
| `/admin/transport/routes` | পাতা | ব্রাউজার | ঐ | T17.1 রুট: গাড়ি (আসন), সকাল/বিকেলে ছাড়ার সময়, থামা ক্রম অনুযায়ী; বন্ধগুলো শেষে |
| `/admin/transport/routes/new`, `/admin/transport/routes/[id]` | পাতা | ব্রাউজার | ঐ | T17.1 রুট তৈরি/বদল/বন্ধ (`saveRouteAction`): নাম (স্কুলে একবার), গাড়ি (চালু গাড়ি, অন্য স্কুলের নয়), সময় (২৪ ঘণ্টা), থামা প্রতি লাইনে "নাম, সকাল, বিকেল" — নাম একই থাকলে থামা (ও তার id) একই থাকে; T17.2 কেউ যে থামা থেকে যায় তা সরানো যায় না (একবার ব্যবহৃত থামা বন্ধ হয়, মোছে না), যাত্রী থাকলে গাড়ি ছাড়া বা আসনের কম গাড়ি দেওয়া যায় না |
| `/admin/transport/routes/[id]/riders` | পাতা | ব্রাউজার | ঐ | T17.2 রুটে এ বছর যারা যায় (থামা, শ্রেণি, রোল অনুযায়ী), আসন নেওয়া / খালি; Student ID দিয়ে যোগ (`assignRiderAction`: এ বছর পড়ছে, একবারে একটি রুট, রুটের থামা, আসন পূর্ণ হলে নয়), থামা বদল বা নির্দিষ্ট দিনে শেষ (`riderAction`) — সব অডিট লগে (রুট ও থামার নামসহ); TC দিলে সেদিন থেকে নিজে শেষ; T17.4 রুটের পরিবারকে বার্তা (`sendRouteNoticeAction`): পুরো রুট বা একটি থামা, যারা এখন যায় তাদের শিক্ষার্থী ও অভিভাবকের বেলে `transport.notice` (প্রতি লগইনে একবার), চাইলে প্রথম অভিভাবককে SMS (শুধু `sms.send`, প্ল্যানে SMS, ক্রেডিট সব-বা-কিছুই না); শেষ ৫টি বার্তা, অডিট লগে; T17.5 রুটের তালিকা PDF / Excel (`/api/export/transport-riders?route=`) |
| `/admin/transport/vehicles` | পাতা | ব্রাউজার | ঐ | T17.1 গাড়ি: নম্বর, ধরন, আসন, চালক, যে রুটে চলে; কাগজের মেয়াদ শেষ / ৩০ দিনের মধ্যে শেষ হলে চিহ্ন |
| `/admin/transport/vehicles/new`, `/admin/transport/vehicles/[id]` | পাতা | ব্রাউজার | ঐ | T17.1 গাড়ি তৈরি/বদল/বন্ধ (`saveVehicleAction`): নিবন্ধন নম্বর (স্কুলে একবার), ধরন, আসন (১–১০০), চালক ও সহকারীর নাম-ফোন, ফিটনেস / ট্যাক্স টোকেন / রুট পারমিট / ইন্স্যুরেন্সের শেষ দিন; কিছুই মোছা হয় না; T17.2 আসন কোনো রুটের যাত্রীর চেয়ে কম করা যায় না |
| `/admin/notifications?unread=1&page=` | পাতা | ব্রাউজার | যেকোনো স্টাফ (নিজের) | T14.2 নিজের সব নোটিফিকেশন: সব / না-পড়া, ৩০টি করে পাতা, ক্লিকে পড়া ও সংশ্লিষ্ট পাতা, সব পড়া (`markNotificationsReadAction` — শুধু নিজের, শুধু-দেখার মোডেও খোলা); হেডারের বেলে না-পড়ার সংখ্যা ও শেষ ১০টি, ওপরে অপেক্ষমাণ কাজ (T14.5); নিচে কোন গ্রুপ পাবেন (T14.6 `saveNotificationPrefsAction` — শুধু নিজের, শুধু-দেখার মোডেও খোলা) |
| `/portal/notifications` | পাতা | ব্রাউজার | অভিভাবক, শিক্ষার্থী (নিজের) | T14.2 একই, পোর্টালে; পোর্টালের গ্রুপ (অনুপস্থিতি, ফল, ফি, উত্তর, নোটিশ) T14.6 |
| `/api/notifications` | GET | বেল (প্রতি মিনিটে, পাতা সামনে থাকলে) | লগইন করা যে কেউ | T14.2 নিজের না-পড়ার সংখ্যা ও শেষ ১০টি, লেখাসহ; ক্যাশ নয় |
| `/admin/board-exams/new?exam=&q=&student=` | পাতা | ব্রাউজার | student.write | বোর্ড শ্রেণির (দশম / দ্বাদশ) আগের শিক্ষার্থী খুঁজে যোগ (IRREGULAR এনরোলমেন্ট, রোল ৯০১…), বা এবছরের রেগুলারকে অনিয়মিত করা |
| `/admin/board-exams/[id]` | পাতা | ব্রাউজার | student.write | একজন পরীক্ষার্থী: তথ্য সম্পাদনা, অবস্থা, ফি বিল → ফি আদায়ের পাতা, বোর্ডের ফল, তালিকা থেকে সরানো |

পুরনো কারিকুলাম (T8.8): পরীক্ষার্থীর ফর্মে "পুরনো কারিকুলামে (বিষয় নিজে বাছুন)" — এখনকার বিষয়ের সাথে ওই স্তরের বন্ধ করা বা ক্লাসে নেই এমন বিষয়ও (কোডসহ); সব বিষয়ের ধরন হলেও তালিকা নিজে, ফি পুরোটা। স্কুলের পরীক্ষায় সেই বিষয়গুলো "শুধু অনিয়মিত" (`ExamSubject.irregularOnly`) হিসেবে আপনা-আপনি যোগ হয় — পরীক্ষা তৈরিতে, ক্লাস যোগে, "সেটআপের মতো করুন"-এ, আর পরীক্ষার্থী যোগ/সম্পাদনায় এই সেশনের সব পরীক্ষায়; দুই পত্রের বিষয় হলে দুটো পত্র। নম্বর বণ্টন: বিষয় পাতায় "পুরনো কারিকুলামে নম্বর বণ্টন" (`Subject.oldSplit`), না থাকলে পরীক্ষায় শেষবারের, তাও না থাকলে ১০০ লিখিত। মার্কস শিট শুধু যে সেকশনে এমন পরীক্ষার্থী আছে, শিটে শুধু তারা; নিয়মিতদের শিট, রেজাল্ট, মার্কশিটে আসে না (`sitsSubject`)।
| `/api/templates/students?format=xlsx\|csv` | GET | ব্রাউজার | A, O | শিক্ষার্থী তালিকার খালি টেমপ্লেট (ড্রপডাউন, টেক্সট কলাম, নির্দেশনা শিট) |
| `/api/sms/webhook/[providerKey]?token=…` | GET, POST | SMS প্রোভাইডার | ঠিকানার গোপন টোকেন (`SmsProviderConfig.dlrToken`) | ডেলিভারি রিপোর্ট (query, form বা JSON, একটা বা তালিকা): পৌঁছেছে/পৌঁছায়নি |
| `/api/sms/gateway/[token]` | POST | গেটওয়ে সার্ভিস (SMS Gateway for Android) | URL-এর গোপন টোকেন + HMAC স্বাক্ষর (`X-Signature`, `X-Timestamp`) | `sms:sent`, `sms:delivered`, `sms:failed`, `system:ping` (সিদ্ধান্ত ১৫) |
| `/api/cron/monthly-invoices` | POST | Scheduler | `CRON_SECRET` | প্রতি মাসের ১ তারিখে ইনভয়েস; T17.3 যাতায়াত মডিউল থাকলে যাতায়াত ফি-ও (বরাদ্দ অনুযায়ী) |
| `/api/cron/late-fees` | POST | Scheduler | `CRON_SECRET` | প্রতিদিন জরিমানা হিসাব |
| `/api/cron/ta-sync` | POST | Scheduler | `CRON_SECRET` | প্রতি ৫ মিনিটে: মেশিন আছে এমন প্রতিটি স্কুলের (খোলা, মডিউল, শুধু-দেখা নয়, ডেমো নয়) নতুনদের PIN, মেশিনে বদল ও চলে যাওয়াদের মোছা (T23.3); চলে যাওয়াদের টেমপ্লেট মোছা, বাকি মেশিনে নতুন/বদলানো টেমপ্লেট (T23.4); স্টাফের দিন — আজ, গতকাল ও দেরিতে আসা পাঞ্চের দিন (T23.5); শিক্ষার্থীর উপস্থিত/দেরি আর অভিভাবককে "পৌঁছেছে"/"বের হয়েছে" SMS (T23.6); অ্যাডমিনের ঘণ্টা — স্টাফ আসেননি, মেশিন বন্ধ, আগের মাসের দেরি (T23.8) |
| `/api/cron/demo-reset` | POST | Scheduler | `CRON_SECRET` | প্রতি ৫ মিনিটে: যে ডেমো স্কুলের স্বয়ংক্রিয় রিসেটের সময় হয়েছে (শুধু ডেমো স্কুল), একটির পর একটি (T22.6) |
| `/api/cron/admission-reminders` | POST | Scheduler | `CRON_SECRET` | প্রতিদিন সকাল ১০টা: নির্বাচিতদের ভর্তির শেষ তারিখের ২ দিন আগে ও শেষ দিনে SMS (T10.2) |
| `/api/cron/lesson-plans` | POST | Scheduler | `CRON_SECRET` | প্রতিদিন সন্ধ্যা ৬টা: সেকশনের পাঠ পরিকল্পনা প্রকাশিত হলে শিক্ষার্থী ও অভিভাবকের বেলে `lessonPlan.week` (শুক্রবার: আগামী সপ্তাহ, অন্য দিন: চলতি সপ্তাহ; প্রতি সন্তান-সপ্তাহে একবার) (T15.4) |
| `/api/cron/library` | POST | Scheduler | `CRON_SECRET` | প্রতিদিন সকাল ৮টা: লাইব্রেরির বেল — ফেরতের ২ দিন আগে থেকে `library.dueSoon` (একবার), দেরি হলে `library.late` (প্রথম দিন, তারপর সপ্তাহে একবার), কার্ডের মেয়াদ শেষের ১৫ দিন আগে `library.cardEnding` (প্রতি মেয়াদে একবার); শিক্ষার্থীর বেল শিক্ষার্থী ও অভিভাবকের (পোর্টাল মডিউল লাগে), স্টাফের নিজের; মডিউল `library` (T16.6) |
| `/api/cron/transport-papers` | POST | Scheduler | `CRON_SECRET` | প্রতিদিন সকাল ৯টা: চালু গাড়ির কাগজের (ফিটনেস, ট্যাক্স টোকেন, রুট পারমিট, ইন্স্যুরেন্স) মেয়াদ ৩০ দিনের মধ্যে শেষ হলে একবার, শেষ হলে আরেকবার — `transport.manage`-এর বেলে `transport.papers` (প্রতি কাগজ ও শেষ দিনে); মডিউল `transport` (T17.5) |
| `/api/cron/search-console` | POST | Scheduler | `CRON_SECRET` | প্রতিদিন রাত ৪টা: Google সংযোগ থাকলে জমা না হওয়া চালু স্কুলের sitemap Search Console-এ, ৩ দিনের পুরোনো অবস্থা নতুন করে (sitemap + হোমপেজ URL Inspection); রাতে সর্বোচ্চ ৪০টি স্কুল, কোটা শেষে থামে; ডেমো/বন্ধ বাদ (T19.5) |
| `/api/cron/storage` | POST | Scheduler | `CRON_SECRET` | প্রতিদিন সকাল ৭টা: যে স্কুলের ফাইল প্ল্যানের স্টোরেজের ৮০% বা ১০০%-এ পৌঁছেছে — `settings.manage`-এর বেলে `storage.alert` (প্রতি ধাপ ও সীমায় একবার; সীমা বদলালে আবার) (T18.2) |
| `/api/cron/files-purge` | POST | Scheduler | `CRON_SECRET` | প্রতি রাত ৩টা: ৩০ দিন ট্র্যাশে থাকা ফাইল চিরতরে মোছে (স্টোরেজ থেকেও), প্রতিটি স্কুলের অডিট লগে `PURGE`; এর মধ্যে আবার ব্যবহারে এলে ট্র্যাশ থেকে বের করে (T18.4) |
| `/api/cron/payment-reconcile` | POST | Scheduler (১৫ মিনিট পরপর) | `CRON_SECRET` | T10.8: সোনালী গেটওয়ের যে চেষ্টায় অভিভাবক ফেরেননি (১০ মিনিট থেকে ২ দিন পুরনো, PENDING বা শুধু ব্রাউজারের কথায় বাতিল) SPG-কে আবার জিজ্ঞেস; paid হলে VERIFIED/রিসিট ও SMS; ২ দিনের বেশি PENDING হলে বন্ধ |
| `/api/cron/subscriptions` | POST | Scheduler | `CRON_SECRET` | **প্রতিদিন** (যেমন রাত ১২:১৫): মেয়াদ শেষ → GRACE (৭ দিন) → SUSPENDED (শুধু দেখা), অডিট লগে "system"; অ্যাডমিনদের SMS সতর্কতা (৭ দিন বাকি / GRACE / SUSPENDED), প্রতিটি একবার, স্কুলের ক্রেডিট লাগে না, রাতে নয় (সকাল ৯টায়); SMS ক্রেডিট ৫০-এর কম হলে অ্যাডমিনদের একটি ফ্রি SMS, প্রতি কেনার পর একবার |
| `/api/cron/sms-queue` | POST | Scheduler | `CRON_SECRET` | **প্রতি মিনিটে**: কিউ রাউট (ফোনে / প্রোভাইডারে / সকাল ৯টার অপেক্ষা), প্রোভাইডারে পাঠানো, রিট্রাই (১, ৫, ১৫ মিনিট), শেষে ব্যর্থ হলে ক্রেডিট ফেরত |
| `/api/cron/gateway-health` | POST | Scheduler | `CRON_SECRET` | **প্রতি ৫ মিনিটে**: ১০ মিনিট নীরব ফোন বা বিশ্রামে যাওয়া সিম → সুপার অ্যাডমিনের সতর্কতা নম্বরে একটি SMS (প্রোভাইডার দিয়ে), সমস্যা প্রতি একবার |
| `/api/tls/ask` | GET | Caddy (Docker-এর ভেতরে) | — (বাইরে থেকে Caddy 404 দেয়) | `?domain=` নামটা আমাদের বা চালু স্কুলের হলে 200, নইলে 404: তবেই SSL সার্টিফিকেট (T7.8) |
| `/api/maintenance/state` | GET | `src/proxy.ts` (একই সার্ভার, ১০ সেকেন্ড পরপর) | — (বাইরে থেকে Caddy 404 দেয়) | সুপার অ্যাডমিনের রক্ষণাবেক্ষণ সুইচ: `{ on, note, until }` (T7.10) |

রক্ষণাবেক্ষণ মোড চালু থাকলে (`src/lib/maintenance.ts`) স্কুলের সাইটের সব পাতা আর ফর্ম 503 পেজ পায়, `/api/cron/*` সব হোস্টে থেমে থাকে; খোলা থাকে শুধু পেমেন্ট গেটওয়ের callback, SMS গেটওয়ে/webhook, `/api/tls/ask` আর মূল সাইট ও `/super`।

---

## 8. অনুমতি (permissions.ts) — সারাংশ

| Permission | A | O | C | T | CT | L | STUDENT | GUARDIAN |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| settings.manage | ✔ | | | | | | | |
| academic.manage | ✔ | | | | | | | |
| student.read | ✔ | ✔ | ✔ | নিজের ক্লাস | নিজের সেকশন | | নিজে | নিজের সন্তান |
| student.write | ✔ | ✔ | | | | | | |
| student.promote | ✔ | | | | | | | |
| staff.manage | ✔ | | | | | | | |
| profile.own | নিজের | নিজের | নিজের | নিজের | নিজের | নিজের | | |
| attendance.take | ✔ | | | অ্যাসাইন করা সেকশন | নিজের সেকশন | | | |
| attendance.editPast | ✔ | | | | | | | |
| leave.apply | ✔ | ✔ | ✔ | নিজের ছুটি | নিজের ছুটি | নিজের ছুটি | | |
| leave.approve | ✔ | | | | | | | |
| studentLeave.decide | ✔ | | | | নিজের সেকশন | | | |
| portal.leave | | | | | | | দেখা | নিজের সন্তান |
| fee.setup | ✔ | | | | | | | |
| fee.collect | ✔ | | ✔ | | | | | |
| payment.void | ✔ | | | | | | | |
| lateFee.waive | ✔ | | | | | | | |
| finance.setup | ✔ | | | | | | | |
| finance.approve | ✔ | | | | | | | |
| marks.enter | ✔ | | | অ্যাসাইন করা বিষয় | অ্যাসাইন করা বিষয় | | | |
| lessonPlan.write | ✔ | | | অ্যাসাইন করা বিষয় | অ্যাসাইন করা বিষয় | | | |
| lessonPlan.approve | ✔ | | | | | | | |
| library.manage | ✔ | | | | | ✔ | | |
| library.settings | ✔ | | | | | | | |
| transport.manage | ✔ | ✔ | | | | | | |
| timeAttendance.setup | ✔ | | | | | | | |
| result.process | ✔ | | | | | | | |
| result.review | ✔ | | | | নিজের সেকশন | | | |
| result.publish | ✔ | | | | | | | |
| notice.manage | ✔ | | | | | | | |
| admission.manage | ✔ | ✔ | | | | | | |
| sms.send | ✔ | | | | | | | |
| report.finance | ✔ | | ✔ | | | | | |
| audit.read | ✔ | | | | | | | |
| file.manage | ✔ | ✔ (শুধু শিক্ষার্থীর ছবি, ভর্তির ফাইল) | | | | | | |
| portal.fees | | | | | | | সেটিংস অনুযায়ী | ✔ |
| super.manage | | | | | | | | |
| user.manage | ✔ | | | | | | | |
| help.request | ✔ | | | | | | | |
| certificate.print | ✔ | ✔ | | | | | | |
| certificate.cancel | ✔ | | | | | | | |
| attendance.report | ✔ | | | | ✔ | | | |
| exam.manage | ✔ | | | | | | | |
| expense.manage | ✔ | | ✔ | | | | | |
| portal.view | | | | | | | ✔ | ✔ |

L = লাইব্রেরিয়ান (T16.0): স্টাফ, কিন্তু শিক্ষার্থীর প্রোফাইল, ফি, নম্বর, হাজিরা দেখেন না; `library.manage`-এ বই দেওয়ার জন্য সীমিত খোঁজ (Student ID, নাম, শ্রেণি-সেকশন, রোল, ছবি; স্টাফের নাম-পদবি)। অফিস স্টাফকে লাইব্রেরি দিতে চাইলে তাঁর লগইনে বাড়তি ভূমিকা "লাইব্রেরিয়ান"। কোড: `src/server/auth/permissions.ts` (টেস্ট: `permissions.test.ts`)। `super.manage` শুধু SUPER_ADMIN-এর। SUPER_ADMIN স্কুলের ভেতরের ডেটায় সরাসরি হাত দেবে না, শুধু লগইন সামলাবে (T6.15: `/super/schools/[id]/users`, অডিট লগে "প্ল্যাটফর্ম", অ্যাডমিনের বেলে জানানো); "স্কুল হিসেবে প্রবেশ" (T6.17) করা যায় — প্রবেশ শুধু প্ল্যাটফর্ম-লগে, তখনকার বদল সেই অ্যাডমিনের নামে।
