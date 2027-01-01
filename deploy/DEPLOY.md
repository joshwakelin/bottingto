# Deploy (VPS, Ubuntu, root)

The app is `server/`. It needs Node 22 + Postgres, a `server/.env`, Caddy (HTTPS), and a systemd service.
Mail is wired in `server/mailer.js`: real email via Resend when `RESEND_API_KEY` is set, else codes print to the log.

## 1. Code
```
cd ~ && git clone <YOUR_REPO_URL> app && cd ~/app/server
```

## 2. Node + Postgres
```
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt -y install nodejs postgresql
```

## 3. Database (two roles: owner runs migrations, app role runs the site)
```
DBPASS=$(openssl rand -hex 16); APIPASS=$(openssl rand -hex 16)
echo "OWNER=$DBPASS  APP=$APIPASS   (save these)"
sudo -u postgres psql -c "CREATE ROLE bots LOGIN PASSWORD '$DBPASS';"
sudo -u postgres psql -c "CREATE DATABASE botsdb OWNER bots;"
sudo -u postgres psql -c "CREATE ROLE bots_api LOGIN PASSWORD '$APIPASS';"
```

## 4. server/.env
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
Put your Resend key after `RESEND_API_KEY=` (see step 7).

## 5. Install + migrate
```
npm install
npm run migrate
# if it says permission denied for bots_api:
sudo -u postgres psql -d botsdb -c "GRANT ALL ON ALL TABLES IN SCHEMA public TO bots_api; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO bots_api; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO bots_api;"
```

## 6. Caddy + systemd
```
apt -y install caddy
cp ~/app/deploy/Caddyfile /etc/caddy/Caddyfile && systemctl restart caddy
cp ~/app/deploy/bots.service /etc/systemd/system/bots.service
systemctl daemon-reload && systemctl enable --now bots
systemctl status bots --no-pager | head
curl -sI localhost:3000 | head -1   # HTTP/1.1 200
curl -sI https://alts.sc | head -1  # HTTP/2 200
```

## 7. Real email (Resend)
1. resend.com -> sign up -> Domains -> Add `alts.sc` -> add the DNS records it shows at your registrar -> wait for Verified.
2. API Keys -> Create -> copy.
3. `nano ~/app/server/.env` -> set `RESEND_API_KEY=...` -> `systemctl restart bots`.

## Redeploy later
```
cd ~/app && git pull && cd server && npm install && npm run migrate && systemctl restart bots
```
