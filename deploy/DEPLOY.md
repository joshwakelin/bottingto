# Deploy alts.sc — full guide

There is one version: the live site. Mail is real email via Resend (`server/mailer.js`).
Flow: pull the fixed code from the source repo → push it to your deploy repo → the VPS pulls it → configure → run.

---

## A. Sync the code to your deploy repo (on your Mac)

`~/bottingto` has a clean history (authored `deploy@localhost`) and `origin` = your deploy repo.
Bring in the latest source *files* WITHOUT adopting the source repo's commit history (which carries real identity).
Rule: the source repo is VPN OFF; the deploy repo is VPN ON.

```
# 1. add the source once (SOURCE = where the fixed code lives)
cd ~/bottingto
git remote add source <SOURCE_REPO_URL> 2>/dev/null || git remote set-url source <SOURCE_REPO_URL>

# 2. pull the files (VPN OFF) and overlay them — your history stays yours
git fetch source
git checkout source/main -- .

# 3. safety: refuse to push if any real identity is in the history
git log --format='%ae' | grep -qiE 'gmail|wakelin' && echo "STOP: PII in history — do not push" || echo "history clean"

# 4. sanity: no PII left in the files
grep -rniE "wakelin|/Users/josh|/home/josh" . --exclude-dir=node_modules --exclude-dir=.git || echo "tree clean"

# 5. commit + push to the deploy repo (VPN ON)
git add -A && git commit -m "sync"
git push origin main
```

---

## B. Get it on the VPS

```
cp ~/app/server/.env ~/env.bak 2>/dev/null
cd ~ && rm -rf app
git clone <YOUR_DEPLOY_REPO_URL> app
cp ~/env.bak ~/app/server/.env 2>/dev/null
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

The app role (`bots_api`) must stay least-privilege — `migrate` grants it exactly the rows it needs.
Do NOT `GRANT ALL` to it; the API refuses to start if it can change tables or the audit log.

```
DBPASS=$(openssl rand -hex 16); APIPASS=$(openssl rand -hex 16)
echo "SAVE THESE -> OWNER=$DBPASS  APP=$APIPASS"
sudo -u postgres psql -c "CREATE ROLE bots LOGIN PASSWORD '$DBPASS';"
sudo -u postgres psql -c "CREATE ROLE bots_api LOGIN PASSWORD '$APIPASS';"
sudo -u postgres psql -c "CREATE DATABASE botsdb OWNER bots;"
sudo -u postgres psql -c "REVOKE ALL ON DATABASE botsdb FROM PUBLIC;"
sudo -u postgres psql -c "GRANT CONNECT ON DATABASE botsdb TO bots_api;"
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
# migrate (run as the owner) grants bots_api exactly what it needs. Do not add any GRANT yourself.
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
