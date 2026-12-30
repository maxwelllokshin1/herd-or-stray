# Herd or Stray: putting it online

The game runs on one DigitalOcean server (a "droplet"), with your GoDaddy domain
pointed at it. Three containers run there:

```
player ──https──> web (Caddy) ──/api──> api (Node) ──> db (Postgres)
                  serves the game
                  + free HTTPS
```

- **web**: Caddy serves the built game and gets the HTTPS certificate from
  Let's Encrypt by itself, then renews it. It's built by `web/Dockerfile.prod`
  and set up in `web/Caddyfile`.
- **api**: the same API as in development, run with `node` (no file watching)
  and not as root.
- **db**: Postgres. It has no open port; only the API can reach it.

| File | What it's for |
|---|---|
| `compose.prod.yaml` | the production setup (`compose.yaml` stays the dev setup) |
| `.env.example` | the settings to copy into `.env` on the server |
| `web/Dockerfile.prod`, `web/Caddyfile` | building and serving the game, HTTPS, security headers, caching |
| `deploy/update.sh` | pulls the latest code from GitHub and restarts (run by GitHub on every push to `main`) |
| `.github/workflows/deploy.yml` | tests every push to `main`, then deploys it |
| `deploy/backup.sh` | the nightly database backup (alerts Discord if it fails) |
| `deploy/diagnose.sh` | the morning Discord report |
| `deploy/watchdog.sh` | checks the server every 5 minutes, 🔴 SYSTEM ALERT in Discord when something breaks |
| `deploy/daily.sh`, `deploy/unlearn.sh` | the game's tools on the server; removing a learned answer |

---

## 1. Before you start (on your Mac)

1. **Commit and push everything.** The server gets the code from GitHub, so only
   what's pushed goes live.
2. **Check that it works locally:** `npm test` in `api/`, then `npm run lint` and
   `npm run build` in `web/`.
3. **Have an SSH key.** Check with `ls ~/.ssh/id_ed25519.pub`. If there isn't one,
   make one with `ssh-keygen -t ed25519`.

## 2. Buy the domain (GoDaddy)

- Buy only the domain. You **don't need** GoDaddy's SSL certificate, hosting,
  website builder or email add-ons, because Caddy gives you HTTPS for free.
- Turn on **auto-renew**, and keep the free **domain privacy** on so your details
  stay out of the public WHOIS record.

## 3. Create the server (DigitalOcean)

Go to **Create → Droplets**:

| Setting | Pick |
|---|---|
| Region | close to most players (for example New York) |
| Image | **Ubuntu 24.04 LTS** |
| Size | Basic, Regular SSD. **2 GB / 1 CPU ($12 a month)** is comfortable. 1 GB ($6) also works if you add swap (step 5). |
| Authentication | **SSH key**: paste the contents of `~/.ssh/id_ed25519.pub` |
| Extras | turn on **Backups** (weekly snapshots, +20% of the droplet's price) and **Monitoring** (free graphs and alerts) |
| Hostname | `herd-or-stray` |

Copy the droplet's **IPv4 address** (for example `203.0.113.10`).

**Optional, recommended:** add a **Networking → Firewall** that allows inbound
TCP 22 (SSH; your own IP only, if it doesn't change), TCP 80, TCP 443 and UDP 443,
and apply it to the droplet.

## 4. Point the domain at the server (GoDaddy DNS)

Go to GoDaddy → **My Products** → your domain → **DNS** → **DNS Records**:

| Type | Name | Value | TTL |
|---|---|---|---|
| A | `@` | your droplet's IP | 1 hour |
| CNAME | `www` | `@` | 1 hour |

- **Edit** the existing `@` A record (it says "Parked") rather than adding a
  second one. Two A records would send some players to GoDaddy's parking page.
- If `www` already exists as a CNAME to `@`, leave it.

Changes usually take a few minutes, sometimes up to an hour. Check from your Mac
with `dig +short yourdomain.com`; it should print the droplet's IP.

## 5. Set up the server (one time)

```bash
ssh root@YOUR_IP
```

```bash
# updates, plus automatic security updates from now on
apt update && apt upgrade -y
apt install -y unattended-upgrades ufw git
dpkg-reconfigure -plow unattended-upgrades   # answer Yes

# a normal user to run the game, with your SSH key
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh && cp ~/.ssh/authorized_keys /home/deploy/.ssh/
chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh
passwd deploy   # a password for sudo

# no root or password logins over SSH (keys only)
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/; s/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
systemctl restart ssh

# firewall
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp
ufw --force enable

# Docker
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy

# swap: needed on the 1 GB droplet, harmless on 2 GB (building the game uses memory)
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

Before you log out, check in a **new** terminal that `ssh deploy@YOUR_IP` works.
Use the `deploy` user from here on.

> Docker opens published ports past `ufw`. That's fine here: only the web
> container publishes ports (80 and 443, which are meant to be open). The
> database and API publish none.

## 6. Start the game

```bash
ssh deploy@YOUR_IP
git clone https://github.com/maxwelllokshin1/herd-or-stray.git
cd herd-or-stray
cp .env.example .env
openssl rand -hex 32      # copy this for POSTGRES_PASSWORD
nano .env                 # set SITE_DOMAIN, POSTGRES_PASSWORD, and the feedback repo and token
chmod 600 .env

docker compose -f compose.prod.yaml up -d --build
```

- The first build takes a few minutes.
- Caddy then gets the certificate. That only works once the DNS from step 4
  points at this server; if it doesn't yet, Caddy keeps retrying on its own.

Check that it's up:

```bash
docker compose -f compose.prod.yaml ps       # all three "Up", api "(healthy)"
curl https://yourdomain.com/api/health       # {"ok":true,"db":"up","version":"1.0.0"}
```

Then open `https://yourdomain.com` on your phone and play a round.

> The repo is **public**. Secrets live only in `.env` on the server, which git
> ignores. Never commit it. If you make the repo private later, cloning needs a
> GitHub deploy key or token.

## 7. Nightly backups

```bash
mkdir -p ~/backups
crontab -e
# add this line:
15 4 * * * /home/deploy/herd-or-stray/deploy/backup.sh >> /home/deploy/backups/backup.log 2>&1
```

- This keeps 14 days of database dumps in `~/backups`. DigitalOcean's weekly
  snapshot is the second copy.
- Do one practice restore before launch; the command is at the top of
  `deploy/backup.sh`.
- For an off-server copy, download one now and then with
  `scp deploy@YOUR_IP:backups/herd-*.sql.gz .`, or use DigitalOcean Spaces later.

## 8. Discord report and alerts

1. **Make the webhook.** In Discord, pick (or make) a private channel, then
   channel settings → Integrations → Webhooks → New Webhook → Copy Webhook URL.
2. **Put it in `.env`** on the server (it's a password: never commit it):

   ```bash
   nano ~/herd-or-stray/.env     # DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...
   cd ~/herd-or-stray && docker compose -f compose.prod.yaml up -d   # the api picks it up
   ```

3. **Add the two jobs** next to the backup line (`crontab -e`):

   ```
   0 9 * * * /home/deploy/herd-or-stray/deploy/diagnose.sh >> /home/deploy/backups/diagnose.log 2>&1
   */5 * * * * /home/deploy/herd-or-stray/deploy/watchdog.sh >> /home/deploy/backups/watchdog.log 2>&1
   ```

   Cron uses the server's clock (UTC on a new droplet): `0 9` is 9:00 UTC,
   4am Eastern. For 9am Eastern use `0 14`.

4. **Test it:** `./deploy/diagnose.sh` should post the report now.

**What you get**

- **Every morning:** the report. It covers whether the game is up and today's daily is live,
  repeats coming up in the next week, yesterday's players, answers and
  Unlimited rounds, the answers learned from players (each with the command
  that removes it), backup, disk and memory, how many questions are left, and
  any errors.
- **🔴 SYSTEM ALERT, any time:** what happened, where, what to do, where to
  look and who to blame (an update shipped in the last 24 hours is named
  first). It's sent when:
  - the site stops answering, or a container stops (watchdog, within 10 min)
  - the disk passes 90%, memory runs out, the backup is missing or fails, or
    the HTTPS certificate isn't renewing
  - the daily isn't live, can't be planned, or the scheduler keeps failing
  - many requests crash at once, the API crashes, or `prompts.json` won't load
  - an update fails (`deploy/update.sh`)

  The same alert repeats at most every 6 hours while it lasts, and a ✅ message
  says when the watchdog sees it fixed.

**Learned answers.** Players' guesses become new answers by themselves (see
`api/src/daily/learn.js`). To limit tricks, only players who came back on a
second day (or answered 30 questions) count, a busy question needs 2% of its
players to agree, and rude words are never learned
(`api/content/blocked-learn.txt`). Anything wrong that still gets in shows up
in the morning report. Paste its command to remove it for good:

```bash
./deploy/unlearn.sh fruit "kiwi"
```

**Refused guesses.** The stats page (`/api/stats`) lists what players typed that
wasn't on the list. Accept one, make it another name for an answer, or turn it
down; it works in the game right away, without a deploy.

## 9. Shipping updates

**Push to `main` and it ships by itself** (`.github/workflows/deploy.yml`):

1. GitHub runs the API tests, the web lint and the build. If any fail, nothing
   ships; GitHub emails you, and the run is under the repo's **Actions** tab.
2. If they pass, it logs into the server and runs `deploy/update.sh`, which
   pulls, rebuilds, restarts and waits for the game to be healthy.
3. Discord gets **🚀 Deployed …**, or a 🔴 SYSTEM ALERT if the update failed.

Changes only to `docs/` or `.md` files don't deploy. To deploy again without a
push: Actions → Test and deploy → Run workflow. By hand on the server still
works too: `cd ~/herd-or-stray && ./deploy/update.sh`.

**How it's locked down.** GitHub has its own SSH key (`DEPLOY_SSH_KEY`), not
yours. On the server that key is limited, in `~/.ssh/authorized_keys`, to
running `deploy/update.sh` and nothing else (`command="…",restrict`): no shell
or file access, even if the key leaks. `DEPLOY_KNOWN_HOSTS` pins the server's
identity, and `DEPLOY_HOST` is its IP. If you ever rebuild the droplet, set up
the key and secrets again:

```bash
# on your Mac (IP = the droplet's IP)
ssh-keygen -t ed25519 -N "" -C "github-actions-deploy herd-or-stray" -f ~/.ssh/herd_deploy
echo "command=\"/home/deploy/herd-or-stray/deploy/update.sh\",restrict $(cat ~/.ssh/herd_deploy.pub)" | ssh deploy@IP 'cat >> ~/.ssh/authorized_keys'
gh secret set DEPLOY_HOST --body IP
gh secret set DEPLOY_SSH_KEY < ~/.ssh/herd_deploy
ssh-keyscan -t ed25519 IP | gh secret set DEPLOY_KNOWN_HOSTS
```

To turn auto-deploy off: delete that line from the server's
`~/.ssh/authorized_keys`, or disable the workflow in the Actions tab.

- Changes to `api/content/prompts.json` load on restart. Answer counts that
  players added are kept.
- Players get the new game files on their next visit, because `index.html` is
  never cached.
- Each release, bump the version in `web/src/version.js` (the "Beta v1.0" in the
  corner) and in both `package.json` files.

## 10. Everyday commands (on the server, in `~/herd-or-stray`)

```bash
alias dc='docker compose -f compose.prod.yaml'   # add to ~/.bashrc

dc ps                                   # what's running
dc logs -f api                          # API log (Ctrl-C to stop)
dc logs --since 1h web                  # Caddy / HTTPS log
dc exec db psql -U herd herd            # look in the database
dc exec api npm run daily -- report     # today's daily: plays, misses
dc exec api npm run daily -- learn --dry
./deploy/daily.sh rejects --check       # the 200 most refused guesses, sorted by why (checks them on Wikidata)
./deploy/daily.sh learned               # answers learned this week, with remove commands
./deploy/unlearn.sh fruit "kiwi"        # remove one, for good
./deploy/diagnose.sh                    # send the Discord report now
dc restart api
```

To see the database in a visual tool (TablePlus, DBeaver and so on), use an SSH
tunnel. Nothing gets opened to the internet:

```bash
# on your Mac. First find the db container's address on the server:
#   docker inspect -f '{{range.NetworkSettings.Networks}}{{.IPAddress}}{{end}}' herd-or-stray-db-1
ssh -L 15432:THAT_IP:5432 deploy@YOUR_IP
# then connect the tool to localhost:15432, user herd, database herd, password from .env
```

---

## Before you announce it: checklist

**Must**

- [x] **More questions.** 1,177 prompts: about 7 months before repeats. The
      morning report warns as they run low.
- [ ] **Discord report and alerts** set up (step 8), and the test report posted.
- [ ] **Fix the feedback token:** give it access to `herd-or-strayed-feedback`
      (Contents: Read and write). Send a test message and check that an issue
      appears.
- [ ] **Try it on real phones** (iPhone Safari and Android Chrome): the daily,
      Unlimited, share, delete-my-data and feedback.
- [ ] **A practice restore** of one backup, so you know the commands work.
- [ ] **Privacy notice:** update the "Last updated" date in
      `web/src/privacy/Privacy.jsx`. Name DigitalOcean as the host if you want to
      be specific.

**Soon after**

- [ ] **An outside uptime check:** UptimeRobot or Better Stack (free) on
      `https://yourdomain.com/api/health`. The watchdog runs on the server, so
      it can't tell you if the whole server is off.
- [ ] **Error tracking in the browser** (Sentry free tier). Server errors are
      already in the morning report; this catches bugs in the game page itself.
- [ ] **CI:** a GitHub Action that runs tests, lint and build on every push.
- [ ] **Terms of use page**, next to the privacy notice.

**Later, if it grows**

- [ ] **Cloudflare in front** (free): DDoS protection and caching.
  - Move DNS to Cloudflare (or keep GoDaddy as the registrar and point its
    nameservers to Cloudflare).
  - Set SSL to "Full (strict)".
  - Change `TRUST_PROXY` to `"2"` in `compose.prod.yaml`.
- [ ] **A bigger droplet** (resize in DigitalOcean; a few minutes of downtime),
      or move the database to DigitalOcean Managed Postgres (about $15 a month),
      with automatic backups and failover. See
      [backend-decisions.md](backend-decisions.md) Part 5.
- [ ] **Analytics:** if you add any, add it to the privacy notice too.

## If something goes wrong

| What you see | Likely cause |
|---|---|
| Browser says the certificate is invalid, or "connection refused" | DNS doesn't point at the droplet yet (`dig +short yourdomain.com`), or ports 80/443 are blocked (ufw or the DigitalOcean firewall). Check `dc logs web`. |
| GoDaddy's parking page | the old "Parked" A record is still there |
| The page loads, but answers fail | the API is down. Check `dc ps` and `dc logs api`. |
| `api` keeps restarting | a wrong `POSTGRES_PASSWORD`. The database keeps the password it was **first** created with; changing `.env` later doesn't change it inside Postgres. |
| A build gets "Killed" | out of memory: add the swap from step 5 |
