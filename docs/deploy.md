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
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/99-keys-only.conf
sshd -t && systemctl reload ssh
```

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
docker image prune -f              # পুরনো ইমেজ মুছে জায়গা খালি
```

## কী কোথায়

- **ডেটা:** Docker volume `db-data` (MySQL) আর `app-storage` (আপলোড করা ফাইল)। কনটেইনার মুছলেও থাকে; `docker compose down -v` দিলে মুছে যায় — কখনো `-v` দেবেন না। ব্যাকআপ: T7.11।
- **শিডিউল:** `cron` সার্ভিস (`scripts/cron.mjs`): SMS কিউ প্রতি মিনিটে, গেটওয়ে ফোন প্রতি ৫ মিনিটে, সাবস্ক্রিপশন ০০:১৫, লেট ফি ০০:৩০, মাসিক বিল মাসের ১–৩ তারিখ ০১:০০ (ঢাকার সময়)।
- **SSL:** Caddy, Let's Encrypt থেকে। কোন নামের সার্টিফিকেট নেবে তা আগে অ্যাপকে জিজ্ঞেস করে (`/api/tls/ask`): আমাদের ডোমেইন, চালু স্কুলের সাবডোমেইন আর স্কুলের নিজস্ব ডোমেইন — আর কিছু না। তাই স্কুলের নিজস্ব ডোমেইনে Cloudflare for SaaS লাগে না: স্কুল CNAME দিলেই হলো।
- **PDF:** অ্যাপ ইমেজে Chromium আছে।
- **গোপন মান:** শুধু সার্ভারের `.env`-এ; ইমেজে ঢোকে না। `SECRET_BOX_KEY` হারালে সেভ করা SMS/পেমেন্ট key আবার দিতে হবে — এর কপি নিরাপদ জায়গায় রাখুন।
