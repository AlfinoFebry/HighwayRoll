# Deploy Highway Roll on the shared Ubuntu VPS

Each room supports 2–6 people including the host. Run one game container. Rooms live in memory and disappear on restart. The software limits the server to 256 rooms. Actual capacity depends on your hardware and traffic.

**Already running Highway Roll?** Go straight to [Updates and rollback](#updates-and-rollback).

The hostname is **higwayroll.alfino.dev**, spelled exactly as reserved. It and inkduel.alfino.dev resolved to 172.232.224.187 during preparation. Confirm the VPS address before uploading. This guide assumes the existing Ubuntu host runs Nginx and uses Certbot, as in the GeometryDuel deployment.

| Site | Private backend |
| --- | --- |
| Ink Duel | Keep the existing port, normally 4174 |
| Highway Roll | 127.0.0.1:4175 → container port 4173 |

Only Nginx handles public game traffic on 80 and 443. Keep SSH as configured. Leave port 4175 private. [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/) describes loopback binding and a caveat for Docker versions older than 28.

## 1. Upload from Windows

The deployment archive is ready. Run in PowerShell using your usual SSH username. If your VPS uses an SSH alias, enter that alias as the entire value of $server.

```powershell
Set-Location D:\playground\HighwayRoll
$server = 'YOUR_USER@172.232.224.187'
scp .\highway-roll.tar.gz "${server}:~/highway-roll.tar.gz"
ssh $server
```

## 2. Check the shared host

On the VPS, run each block in order. Stop if a step fails.

```bash
sudo systemctl is-active nginx
sudo nginx -t
sudo docker compose version
sudo docker compose ls
sudo docker ps --format 'table {{.Names}}\t{{.Ports}}'
sudo ss -ltn 'sport = :4175'
sudo certbot plugins
```

Confirm Nginx is active and valid, Certbot lists nginx, and Compose supports [up --wait](https://docs.docker.com/reference/cli/docker/compose/up/). Do not replace the running proxy or Docker installation. If there is already a highway-roll project, inspect it before proceeding. If port 4175 has a listener or appears in Docker's host ports, use a different unused port below.

## 3. Start the container

For a first install use a fresh directory. If it already exists, inspect it before extracting. A failed mkdir should stop this step.

```bash
mkdir ~/highway-roll && cd ~/highway-roll && tar -xzf ~/highway-roll.tar.gz
```

Only if 4175 was occupied, copy `.env.example` to `.env` here and edit `HIGHWAY_ROLL_PORT` to an unused port. The site installer reads the actual published port. No Node installation on Ubuntu is needed.

```bash
cd ~/highway-roll
sudo docker compose up -d --build --wait
sudo docker compose ps
backend=$(sudo docker compose port game 4173)
curl -fsS "http://$backend/healthz"
sudo docker compose exec -T game node deploy/check.mjs http://127.0.0.1:4173 6
```

Expect a healthy container, `highway-roll ok`, then PASS messages for the bundle, rejection of a seventh player, rider contact and motion on six clients. For startup problems run `sudo docker compose logs --tail=80 game`.

## 4. Enable this hostname once

```bash
cd ~/highway-roll
sudo bash deploy/enable-nginx.sh
curl -fsS http://higwayroll.alfino.dev/healthz
```

Expect `highway-roll ok`. The installer checks the running backend, refuses conflicting sites and adds one file under /etc/nginx/sites-available plus a sites-enabled link. It tests the configuration before reload and rolls back its changes on failure. The [/race WebSocket proxy](https://nginx.org/en/docs/http/websocket.html) preserves Host and forwards Upgrade and Connection.

If the health check shows a different site, stop and check DNS and Nginx. Use curl for this initial HTTP check. Keep port 80 reachable for [HTTP validation](https://letsencrypt.org/docs/challenge-types/). If an IPv6 AAAA record is added later, ensure the same site also works on that IPv6 address.

## 5. Enable HTTPS

Use the existing [Certbot Nginx plugin](https://eff-certbot.readthedocs.io/en/stable/using.html#nginx) with only the new name. Follow its prompts.

```bash
sudo certbot --nginx --redirect -d higwayroll.alfino.dev
sudo nginx -t
curl -fsS https://higwayroll.alfino.dev/healthz
sudo certbot renew --cert-name higwayroll.alfino.dev --dry-run
```

If Certbot assigned a suffixed certificate name, use the name in `sudo certbot certificates` for the dry run. Verify the existing renewal timer or cron job. Check both older sites still work.

## 6. Test from outside the VPS

Back in local PowerShell in the game directory, run the check against the public URL. It creates its own temporary room on the public server, starts a race, waits for every client to see movement and disconnects. It uses the project's installed ws dependency. On a fresh development machine run `npm.cmd ci` first.

```powershell
node deploy/check.mjs https://higwayroll.alfino.dev 6
```

To investigate stutter, take a longer sample from your PC over the same connection used to play. The final number selects seconds of race time, from 1.5 to 60.

```powershell
node deploy/check.mjs https://higwayroll.alfino.dev 6 30
```

For comparison you can run the same check inside the game container from `~/highway-roll` on the VPS. Run the samples one at a time.

```bash
sudo docker compose exec -T game node deploy/check.mjs http://127.0.0.1:4173 6 30
```

- **Server scheduling delay** measures how late the server ran a physics step. Look for spikes in this number on both routes.
- **Snapshot arrival gap** is the time between messages at the first client. The usual target is 50 ms. Large gaps on the public route with stable server timing suggest checking the connection or proxy. The receiving device can delay messages too.
- **Round trip** measures an application ping through the same WebSocket. The p95 value is the time that 95% of samples met or beat. The maximum helps find a short stall.
- Both tests run without rendering graphics. Compare these figures with the in-game overlay. A sharp increase in frame time with steady server timing can indicate a device-side slowdown.

Open [Highway Roll](https://higwayroll.alfino.dev/) on two devices. Choose Multiplayer, create a room, join with the five-character code on the other device and start as host. If the homepage works but rooms fail, check the exact /race location and `sudo tail -n 40 /var/log/nginx/error.log`. If Nginx reports 502, check the loopback health URL and compare `sudo docker compose port game 4173` with the upstream in the installed site.

## Updates and rollback

This update includes both the browser and race server. It preserves the current hostname, proxy, certificate and port. Ask players to finish their races before restarting. In PowerShell, upload the prepared archive under a separate name. Replace the SSH target with your usual alias or username and host.

```powershell
Set-Location D:\playground\HighwayRoll
$server = 'YOUR_USER@YOUR_VPS'
scp .\highway-roll.tar.gz "${server}:~/highway-roll-update.tar.gz"
ssh $server
```

On the VPS, run the following in the existing game directory. This saves the current source files in a dated backup before replacing them. The existing `.env` stays in place.

```bash
cd ~/highway-roll &&
backup="$HOME/highway-roll-$(date +%Y%m%d-%H%M%S).tar.gz" &&
tar -czf "$backup" Dockerfile .dockerignore .env.example compose.yaml package.json package-lock.json index.html vite.config.js public src server deploy DEPLOY.md &&
echo "Previous version saved to $backup" &&
tar -xzf ~/highway-roll-update.tar.gz &&
sudo docker compose up -d --build --wait game &&
sudo docker compose exec -T game node deploy/check.mjs http://127.0.0.1:4173 6 &&
curl -fsS https://higwayroll.alfino.dev/healthz
```

The six-client check should report working multiplayer, rider contact and a rejected seventh rider. Refresh the game on both devices to load the new client. Choose **Settings → Show FPS and connection** during a test race. The check inside Docker bypasses the network and Nginx. To include the public route, run the [external test](#6-test-from-outside-the-vps) on your PC.

To roll back in that same SSH session, run the following. In a new session set `backup` to the saved path first.

```bash
cd ~/highway-roll && tar -xzf "$backup" && sudo docker compose up -d --build --wait game
```

### Rebuilding the upload

When you change the source, refresh the archive in Windows PowerShell before uploading again. This allowlist excludes credentials, node_modules and local test files.

```powershell
Set-Location D:\playground\HighwayRoll
tar.exe -czf highway-roll.tar.gz Dockerfile .dockerignore .env.example compose.yaml package.json package-lock.json index.html vite.config.js public src server deploy DEPLOY.md
```

### Stopping the game

To stop only this game run `sudo docker compose stop game` inside ~/highway-roll. To resume run `sudo docker compose up -d --wait`.

To disable the new Nginx route, remove only the installer’s symlink and keep its source file and certificate.

```bash
site=/etc/nginx/sites-enabled/higwayroll.alfino.dev.conf
if [ "$(readlink "$site")" = /etc/nginx/sites-available/higwayroll.alfino.dev.conf ]; then
  sudo unlink "$site" && sudo nginx -t && sudo systemctl reload nginx
fi
```
