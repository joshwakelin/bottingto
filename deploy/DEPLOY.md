# Deploy alts.sc — full guide

There is one version: the live site. Mail is real email via Resend (`server/mailer.js`).
Flow: pull the fixed code from the source repo → push it to your deploy repo → the VPS pulls it → configure → run.

---

## A. Sync the code (on your Mac)

Pull the latest source and push it to the repo the VPS pulls from.

```
# 1. fresh copy of the source (VPN on)
git clone https://github.com/joshwakelin/bottingto.git alts-src
cd alts-src

# 2. point it at your deploy repo and push (VPN on)
git remote set-url origin <YOUR_DEPLOY_REPO_URL>
git push -f origin main
```

---

## B. Get it on the VPS

```
cd ~ && rm -rf app
git clone <YOUR_DEPLOY_REPO_URL> app
cd ~/app/server
```
(Already cloned before? Just update it: `cd ~/app && git pull` )

---

## C. Node + Postgres (first time only)

```
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt -y install nodejs postgresql
```

## D. Database — two roles (owner runs migrations, app role runs the site)

```
DBPASS=$(openssl rand -hex 16); APIPASS=$(openssl rand -hex 16)
echo "SAVE THESE -> OWNER=$DBPASS  APP=$APIPASS"
sudo -u postgres psql -c "CREATE ROLE bots LOGIN PASSWORD '$DBPASS';"
sudo -u postgres psql -c "CREATE DATABASE botsdb OWNER bots;"
sudo -u postgres psql -c "CREATE ROLE bots_api LOGIN PASSWORD '$APIPASS';"
```

## E. server/.env  (put your Resend key in RESEND_API_KEY — see step H)

```
cd ~/app/server
cat > .env <<ENV
DATABASE_URL=postgres://bots_api:$APIPASS@127.0.0.1:5432/botsdb
MIGRATE_DATABASE_URL=postgres://bots:$DBPASS@127.0.0.1:5432/botsdb
PASSWORD_PEPPER=$(openssl rand -base64 32)
SECRETS_KEY=$(openssl rand -base64 32)
TOKEN_KEY=$(openssl rand -base64 32)
ORIGIN=https://alts.sc
LEAKED_PASSWORDS=hibp
PORT=3000
RESEND_API_KEY=
MAIL_FROM=alts.sc <noreply@alts.sc>
ENV
```

## F. Install + create tables

```
npm install
npm run migrate
# if it says permission denied for bots_api:
sudo -u postgres psql -d botsdb -c "GRANT ALL ON ALL TABLES IN SCHEMA public TO bots_api; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO bots_api; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO bots_api;"
```

## G. HTTPS (Caddy) + run on boot (systemd)

```
apt -y install caddy
cp ~/app/deploy/Caddyfile /etc/caddy/Caddyfile && systemctl restart caddy
cp ~/app/deploy/bots.service /etc/systemd/system/bots.service
systemctl daemon-reload && systemctl enable --now bots
systemctl status bots --no-pager | head
curl -sI localhost:3000 | head -1     # HTTP/1.1 200
curl -sI https://alts.sc | head -1    # HTTP/2 200
```

## H. Real email (Resend)

1. resend.com → sign up → Domains → Add `alts.sc` → add the DNS records it shows at your registrar → wait for Verified.
2. API Keys → Create → copy the key.
3. `nano ~/app/server/.env` → set `RESEND_API_KEY=...` → `systemctl restart bots`.

(Before the domain verifies you can test by setting `MAIL_FROM=onboarding@resend.dev` in `.env`.)

## I. Make the first user an admin

Open https://alts.sc, sign up an account with username **admin**. Then on the VPS:

```
cd ~/app/server && node make-admin.js admin
```

That user now has the admin dashboard (instances, money, prices, stock). To add more admins later: `node make-admin.js <username>`.

---

## Redeploy later (after new code is pushed to your deploy repo)

```
cd ~/app && git pull && cd server && npm install && npm run migrate && systemctl restart bots
```
