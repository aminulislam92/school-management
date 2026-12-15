# সার্ভারে চালানো (Docker, T7.8)

একটা VPS-এ (Ubuntu 24.04, কমপক্ষে ৪ GB RAM) পুরো সাইট: MySQL, অ্যাপ, শিডিউলার আর Caddy (HTTPS)।
ফাইলগুলো: `Dockerfile`, `docker-compose.yml`, `deploy/Caddyfile`, `.env.production.example`, `scripts/cron.mjs`।

## ১. DNS (একবার)

ডোমেইনের DNS-এ (Namecheap: Advanced DNS):

| Type | Host | Value |
| --- | --- | --- |
| A | `@` | সার্ভারের IP |
| A | `*` | সার্ভারের IP |

`*` থাকায় প্রতিটা স্কুলের সাবডোমেইন (`abc.yourdomain.com`) আর `schools.yourdomain.com` (স্কুলের নিজস্ব ডোমেইনের CNAME-এর লক্ষ্য) এই সার্ভারে আসে।

## ২. সার্ভার প্রস্তুত (একবার, root হিসেবে SSH করে)

```bash
apt update && apt upgrade -y
# Docker (অফিসিয়াল স্ক্রিপ্ট)
curl -fsSL https://get.docker.com | sh
# ফায়ারওয়াল: শুধু SSH, http, https
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
# সময় অঞ্চল (লগ পড়তে সুবিধা; অ্যাপ নিজে ঢাকার সময় হিসাব করে)
timedatectl set-timezone Asia/Dhaka
# লগইন করলেই প্রজেক্ট ফোল্ডারে (docker compose শুধু সেখানে চলে)
echo 'cd /opt/school-management' >> ~/.bashrc
```

SSH শুধু key দিয়ে: key দিয়ে ঢুকতে পারার পরে চালান, তারপর পুরনো উইন্ডো খোলা রেখে নতুন উইন্ডোতে আবার ঢুকে দেখুন
(key হারালে Hostinger প্যানেলের Browser terminal দিয়ে ঢোকা যায়):

```bash
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/00-keys-only.conf
sshd -t && systemctl reload ssh
sshd -T | grep -iE '^(passwordauthentication|kbdinteractiveauthentication|permitrootlogin)'
```

শেষ লাইনে `passwordauthentication no` আসতে হবে। ফাইলের নাম `00-` দিয়ে শুরু, কারণ `sshd_config.d`-এর ফাইলগুলো নামের
ক্রমে পড়া হয় আর **প্রথম মানটাই টেকে**। Hostinger-এর `50-cloud-init.conf`-এ `PasswordAuthentication yes` থাকে।
আমাদের ফাইল `99-` নামে থাকলে সেটা পরে পড়া হয়, ফলে পাসওয়ার্ড দিয়ে ঢোকা খোলাই থেকে যায়।

GitHub থেকে কোড আনার জন্য সার্ভারের নিজের **deploy key** (শুধু পড়ার, শুধু এই রিপোর):

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "vps-deploy"
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
cat ~/.ssh/github_deploy.pub    # GitHub → রিপো → Settings → Deploy keys → Add (write access ছাড়া)
ssh -T git@github.com
```

কোড আনা:

```bash
mkdir -p /opt && cd /opt
git clone git@github.com:<you>/school-management.git
cd school-management
cp .env.production.example .env
# নিজের ডোমেইন আর ইমেইল, আর গোপন মানগুলো সার্ভারেই তৈরি:
sed -i 's|^ROOT_DOMAIN=.*|ROOT_DOMAIN="edu.example.com"|' .env
sed -i 's|^ACME_EMAIL=.*|ACME_EMAIL="you@example.com"|' .env
for k in DB_PASSWORD DB_ROOT_PASSWORD CRON_SECRET; do sed -i "s|^$k=.*|$k=\"$(openssl rand -hex 24)\"|" .env; done
sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=\"$(openssl rand -hex 48)\"|" .env
sed -i "s|^SECRET_BOX_KEY=.*|SECRET_BOX_KEY=\"$(openssl rand -base64 32)\"|" .env
chmod 600 .env
grep SECRET_BOX_KEY .env   # এর কপি পাসওয়ার্ড ম্যানেজারে রাখুন
```

## ৩. চালু করা

```bash
docker compose up -d --build
docker compose ps                  # db, app, cron, caddy: running; migrate: exited (0)
docker compose logs -f app         # Ctrl+C দিয়ে বের হন
```

প্রথম সুপার অ্যাডমিন (একবার):

```bash
docker compose run --rm -e SUPER_ADMIN_EMAIL=you@example.com -e SUPER_ADMIN_PASSWORD='লম্বা-পাসওয়ার্ড' \
  migrate node --import tsx scripts/create-super-admin.ts
```

তারপর `https://yourdomain.com/login` → প্রথম লগইনে পাসওয়ার্ড বদলাতে হবে → `/super`-এ প্ল্যান ও স্কুল বানান।
প্রথমবার কোনো ঠিকানা খুললে Caddy কয়েক সেকেন্ডে তার SSL সার্টিফিকেট নেয়।

## ৪. নতুন ভার্সন

```bash
cd /opt/school-management
git pull
docker compose up -d --build       # নতুন মাইগ্রেশন নিজে থেকেই চলে
docker compose restart cron caddy  # cron নতুন কাজের তালিকা (scripts/cron.mjs) পড়ে, caddy নতুন Caddyfile — দুটোই চালু অবস্থায় বদল দেখে না
docker image prune -f              # পুরনো ইমেজ মুছে জায়গা খালি
docker builder prune -f --reserved-space 5GB  # পুরনো build cache মুছে, শেষ ৫ GB রেখে (পরের build দ্রুত থাকে; পুরনো Docker-এ নাম ছিল --keep-storage)
```

- **cron আর caddy কেন রিস্টার্ট:** `--build` শুধু app আর migrate নতুন বানায়। `cron` সার্ভিস `scripts/cron.mjs` একবারই পড়ে, তাই নতুন
  কাজ (যেমন `/api/cron/ta-sync`, `/api/cron/demo-reset`) রিস্টার্ট না করলে চলেই না; `caddy` তেমনই `deploy/Caddyfile`। রিস্টার্ট কয়েক সেকেন্ডের।
- **build cache কেন মুছতে হয়:** প্রতিটা `--build` npm install, Next.js build আর Chromium-এর ধাপ cache-এ রাখে, পুরনোগুলো নিজে
  থেকে মোছে না। না মুছলে কয়েক মাসে ২০ GB-র বেশি জমে (একবার ২৬ GB হয়েছিল)। কতটা জমেছে দেখতে: `docker system df`
  (Build Cache-এর RECLAIMABLE)। একবারে সবটা খালি করতে: `docker builder prune -a -f` — চলতি অ্যাপ বা ডেটায় হাত দেয় না,
  শুধু পরের build প্রথমবার একটু ধীর হয়।
- **কখনো চালাবেন না:** `docker volume prune` বা `docker system prune --volumes` — এগুলো ডেটাবেস (`db-data`) আর আপলোড
  করা ফাইল (`app-storage`) মুছে দেয়। ফেরত আনা যাবে শুধু ব্যাকআপ থেকে।

## ব্যাকআপ (T7.11, T7.6)

প্রতি রাতে ডেটাবেস আর আপলোড করা ফাইল একটা `.tar`-এ (`scripts/backup.sh`), সার্ভারে শেষ ১৪ দিনের
(`/opt/backups`)। `.env`-এ `BACKUP_S3_*` দিলে একটা কপি সার্ভারের বাইরে যায়, `BACKUP_PASSPHRASE` দিয়ে
এনক্রিপ্ট করা। `.env` নিজে ব্যাকআপে থাকে না: `SECRET_BOX_KEY` আর `BACKUP_PASSPHRASE`-এর কপি আলাদা রাখুন।

```bash
chmod +x scripts/backup.sh scripts/restore.sh
scripts/backup.sh                                   # এখনই একবার
ls -lh /opt/backups
# প্রতি রাতে ০২:৩০ (সার্ভারের সময় ঢাকা) — রাতের কাজগুলোর (০০:১৫–০১:০০) পরে
(crontab -l 2>/dev/null; echo '30 2 * * * /opt/school-management/scripts/backup.sh >> /var/log/school-backup.log 2>&1') | crontab -
crontab -l
```

**রিস্টোর পরীক্ষা (নিরাপদ, সাইটে কিছু বদলায় না):** আলাদা একটা অস্থায়ী MySQL-এ পুরো ডেটাবেস লোড করে সারি গোনে।
মাসে একবার করুন — কাজ করে কিনা না দেখা ব্যাকআপ ব্যাকআপ না।

```bash
scripts/restore.sh --check /opt/backups/school-backup-YYYYMMDD-HHMM.tar
```

**আসল রিস্টোর** (সব ডেটা ব্যাকআপের সময়ে ফিরে যায়; আগে বর্তমান অবস্থার একটা ব্যাকআপ নিজে থেকে নেয়):

```bash
scripts/restore.sh /opt/backups/school-backup-YYYYMMDD-HHMM.tar     # RESTORE লিখে নিশ্চিত করতে হয়
```

বাকেট থেকে আনা `.tar.enc` কপিও একইভাবে দেওয়া যায় (`BACKUP_PASSPHRASE` চায়)। R2 থেকে ফেরত আনার পরীক্ষা
(২০২৬-১১-১৯-এ একবার করা হয়েছে): Cloudflare-এ ফাইলটা Download করুন (নামের শুরুতে `backups_` যোগ হয়), নিজের কম্পিউটার
থেকে `scp ~/Downloads/backups_school-backup-....tar.enc root@<IP>:/tmp/` (Git Bash-এ `/`, `\` না), তারপর সার্ভারে
`scripts/restore.sh --check /tmp/backups_school-backup-....tar.enc` আর `rm /tmp/backups_*.enc`। বাকেটে পুরনো কপি মুছতে
Cloudflare R2-তে bucket → Settings → Object lifecycle rules: `backups/` ৩০ দিন পরে মুছে দিন।
ব্যাকআপ লগ: `tail -50 /var/log/school-backup.log`।

## হাজিরার মেশিন (ZKTeco, T23.2)

অনেক ZKTeco মেশিন শুধু সাধারণ `http`-এ কথা বলে, `https`-এ নয়। তাই `deploy/Caddyfile`-এ শুধু `/iclock/` পথ http-এ খোলা,
বাকি সব আগের মতো https-এ। Caddyfile বদলালে নতুন ভার্সনের পরে একবার: `docker compose restart caddy`। মেশিনে সার্ভারের
ঠিকানা: মূল ডোমেইন (`ROOT_DOMAIN`), পোর্ট ৮০ — স্কুলের পাতা `/admin/time-attendance/devices`-এ ধাপগুলো লেখা আছে।
সার্ভারের ফায়ারওয়ালে ৮০ খোলা থাকতে হবে (সেটআপে আগেই খোলা)। মেশিনে কী কী বসাতে হয়, সমস্যা হলে কী দেখবেন: [`docs/time-attendance.md`](time-attendance.md)।

## ডেমো স্কুল (ফেজ ২২)

আসল স্কুলের পাশে একটি ডেমো স্কুল: ডেমো চিহ্ন, ডেমো ডাটা, ডেমো লগইন, নিজে থেকে রিসেট (`cron` সার্ভিস,
`/api/cron/demo-reset`)। পুরো ধাপ, কী বন্ধ থাকে, কী মোছে: [`docs/demo.md`](demo.md)।

## সার্ভার বদল (T7.12)

পুরো সাইট নতুন VPS-এ সরানো (প্রস্তুতি, বদলের দিন, ফেরত যাওয়া, টেস্ট সার্ভারে অনুশীলন): [`docs/hosting-migration.md`](hosting-migration.md)।

## রক্ষণাবেক্ষণ মোড (T7.10)

- **বড় কাজের আগে** (ডেটাবেসে হাত, বড় আপডেট, রিস্টোর): `/super/settings` → রক্ষণাবেক্ষণ মোড চালু, পেজের লেখা আর আনুমানিক
  শেষ সময় দিয়ে সেভ। ১০ সেকেন্ডে সব স্কুলের সাইট "রক্ষণাবেক্ষণ চলছে" দেখায়, কেউ কিছু সেভ করতে পারে না, নির্ধারিত কাজ থামে।
  `/super` চালু থাকে। কাজ শেষে টিক তুলে সেভ — নিজে থেকে বন্ধ হয় না।
- **ডেটাবেসই যখন বন্ধ বা নষ্ট:** সার্ভারের `.env`-এ `MAINTENANCE_MODE="1"`, তারপর `docker compose up -d app`; বন্ধ করতে লাইনটা
  সরিয়ে আবার একই কমান্ড।
- **অ্যাপ নিজেই বন্ধ থাকলে** (`docker compose up -d --build`-এর কয়েক সেকেন্ড, `scripts/restore.sh`): Caddy নিজে থেকে
  `deploy/maintenance.html` দেখায়, কিছু করতে হয় না।
- অনলাইন পেমেন্টের ফেরত-বার্তা (bKash, SSLCommerz) রক্ষণাবেক্ষণের সময়ও নেওয়া হয়: অভিভাবকের কাটা টাকা হারায় না।

## কী কোথায়

- **ডেটা:** Docker volume `db-data` (MySQL) আর `app-storage` (আপলোড করা ফাইল)। কনটেইনার মুছলেও থাকে; `docker compose down -v` দিলে মুছে যায় — কখনো `-v` দেবেন না। ব্যাকআপ: উপরে।
- **ডিস্ক:** বেশি জায়গা নেয় build cache (উপরে, "নতুন ভার্সন"); ইমেজ ~৫–৬ GB, ডেটাবেস আর ফাইল সাধারণত কয়েকশো MB। দেখতে: `docker system df`, `sudo du -sh /var/lib/docker/volumes/* /opt/backups`।
- **শিডিউল:** `cron` সার্ভিস (`scripts/cron.mjs`): SMS কিউ প্রতি মিনিটে, গেটওয়ে ফোন প্রতি ৫ মিনিটে, সাবস্ক্রিপশন ০০:১৫, লেট ফি ০০:৩০, মাসিক বিল মাসের ১–৩ তারিখ ০১:০০ (ঢাকার সময়)।
- **SSL:** Caddy, Let's Encrypt থেকে। কোন নামের সার্টিফিকেট নেবে তা আগে অ্যাপকে জিজ্ঞেস করে (`/api/tls/ask`): আমাদের ডোমেইন, চালু স্কুলের সাবডোমেইন আর স্কুলের নিজস্ব ডোমেইন — আর কিছু না। তাই স্কুলের নিজস্ব ডোমেইনে Cloudflare for SaaS লাগে না: স্কুল CNAME দিলেই হলো।
- **PDF:** অ্যাপ ইমেজে Chromium আছে।
- **গোপন মান:** শুধু সার্ভারের `.env`-এ; ইমেজে ঢোকে না। `SECRET_BOX_KEY` হারালে সেভ করা SMS/পেমেন্ট key আবার দিতে হবে — এর কপি নিরাপদ জায়গায় রাখুন।
