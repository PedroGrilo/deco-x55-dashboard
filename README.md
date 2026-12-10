<div align="center">

# TP-Link Deco Dashboard

**A self-hosted web dashboard for TP-Link Deco mesh Wi‑Fi.**
Manage your network from any browser: no phone app, no cloud, no telemetry.

[![Live demo](https://img.shields.io/badge/live_demo-try_it_now-257de0?style=for-the-badge)](https://pedrogrilo.github.io/tplink-deco-dashboard/)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Docker](https://img.shields.io/badge/docker-compose-2496ED?logo=docker&logoColor=white)](#quick-start)
[![Node.js 22+](https://img.shields.io/badge/node-22%2B-5FA04E?logo=nodedotjs&logoColor=white)](#run-without-docker)
[![Demo deploy](https://github.com/PedroGrilo/tplink-deco-dashboard/actions/workflows/demo.yml/badge.svg)](https://github.com/PedroGrilo/tplink-deco-dashboard/actions/workflows/demo.yml)

[Live demo](https://pedrogrilo.github.io/tplink-deco-dashboard/) · [Quick start](#quick-start) · [Features](#features) · [Configuration](#configuration) · [Security](#security)

![Dashboard in dark mode](docs/dashboard-dark.jpg)

</div>

> [!NOTE]
> **Try it before installing.** The [live demo](https://pedrogrilo.github.io/tplink-deco-dashboard/) runs entirely in your browser against a simulated Deco network. Nothing you do there reaches a real router.

## Why

TP-Link Deco systems are managed almost exclusively from the Deco phone app. This project gives them the kind of web interface you would expect from a prosumer network: a live overview, a searchable client list, per-node details and the common settings, all on a single page you can keep open on a desktop or a wall tablet.

It runs as one small Docker container on your own hardware (home server, NAS, Raspberry Pi) and talks **directly to the Deco's local API** on your network. Your password never leaves your network, and there is no account, cloud service or tracking.

## Features

| | |
| --- | --- |
| **Dashboard** | Internet status and latency, online clients, Decos, live throughput, mesh topology, busiest Decos and clients, CPU/memory, clients per band and recent events. |
| **Clients** | Searchable, sortable list with Wi‑Fi / wired / guest / offline filters, estimated traffic per client, and a detail panel with IP, MAC, band and the Deco it is connected to. |
| **Client actions** | Custom names and notes, rename on the Deco itself, block and unblock, fixed IPs (DHCP reservations), last-seen time for offline clients, forget old clients. |
| **Decos** | Model, firmware, IP, backhaul, signal and throughput for each node; names, notes, per-node reboot, firmware check and online update. |
| **Wi‑Fi** | Turn the 2.4 / 5 GHz bands, the guest network and the IoT network on or off; change SSIDs and passwords. |
| **Internet** | Connection quality over time (latency and failed probes), WAN and LAN details, and port forwarding rules (add, edit, remove). |
| **Parental controls** | Profiles that group someone's devices: pause their internet, daily time limits for weekdays and weekends, a bedtime and blocked websites, all enforced by the Deco. |
| **Activity** | Network events (clients joining and leaving, Decos or the Internet going down) and the router's own system log. |
| **System** | Router time zone, network-wide reboot and a raw API console for exploring what your firmware supports. |

Also: a command palette (`⌘K` / `Ctrl+K`), light and dark themes, English and Portuguese, and a layout that works on phones.

![Clients page in light mode](docs/clients-light.jpg)

## Quick start

> [!WARNING]
> Unofficial and not affiliated with TP-Link. Written with an AI coding assistant and only partly tested on real hardware; it can change your network configuration. Read the [disclaimer](#disclaimer) before using it.

You need a TP-Link Deco network, the **password of the TP-Link ID that owns it** (the one you use in the Deco app), and a machine on the same network with [Docker](https://docs.docker.com/get-docker/).

```bash
git clone https://github.com/PedroGrilo/tplink-deco-dashboard.git
```

```bash
cd tplink-deco-dashboard
```

```bash
docker compose up -d --build
```

Open `http://<server-ip>:8080`, check the router address (the IP of your **main** Deco, `192.168.1.254` by default) and sign in with your TP-Link ID password.

To change the default router address or any other option, edit the `environment:` block in [`docker-compose.yml`](docker-compose.yml) and run `docker compose up -d` again.

<details>
<summary><strong>Updating and uninstalling</strong></summary>

Update to the latest version:

```bash
git pull
```

```bash
docker compose up -d --build
```

Remove the container and image (custom names and notes stay in the `deco-data` volume):

```bash
docker compose down --rmi all
```

Remove everything, including the saved names and notes:

```bash
docker compose down --rmi all --volumes
```

</details>

<details>
<summary><strong>Prebuilt image (Portainer, no clone)</strong></summary>

Every push to `main` publishes a ready-made image for amd64 and arm64 to `ghcr.io/pedrogrilo/tplink-deco-dashboard:latest`. In Portainer, go to **Stacks → Add stack → Web editor**, paste the stack below and adjust `DECO_HOST`. To update, open the stack and click **Update the stack** with **Re-pull image** on.

```yaml
services:
  deco-dashboard:
    image: ghcr.io/pedrogrilo/tplink-deco-dashboard:latest
    container_name: deco-dashboard
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      DECO_HOST: "192.168.1.254"
      SESSION_TTL_HOURS: "12"
      ALLOW_DEMO: "false"
      LATENCY_TARGETS: "1.1.1.1:443,8.8.8.8:443"
      LOCK_HOST: "false"
      ALLOW_RAW: "true"
      TRUST_PROXY: "false"
      COOKIE_SECURE: "false"
      FORGET_AFTER_DAYS: "30"
    volumes:
      - deco-data:/data
    read_only: true
    tmpfs:
      - /tmp
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true

volumes:
  deco-data:
```

All options are described under [Configuration](#configuration).

</details>

### Run without Docker

Requires Node.js 22 or newer.

```bash
git clone https://github.com/PedroGrilo/tplink-deco-dashboard.git
```

```bash
cd tplink-deco-dashboard
```

```bash
npm ci
```

```bash
npm run build
```

```bash
DECO_HOST=192.168.1.254 npm start
```

The dashboard is then served on `http://localhost:8080`.

## Compatibility

| | Status |
| --- | --- |
| **Deco X55** | Developed and tested against it. |
| **Other Deco models** | Models with the same local web interface (`https://<router>/webpages/`) may work, but have not been tested. Reports are welcome. |
| **Verified on real hardware** | Sign-in, all read-only views, fast data loading, renaming a client on the Deco, block / unblock, changing a DHCP reservation. |
| **Experimental** | Adding and removing DHCP reservations, Wi‑Fi and IoT network changes, reboot, firmware updates, the router log. They follow the protocol of the Deco's own web interface but have not been confirmed on hardware. |

The Deco's local API is undocumented and may change with any firmware update.

## Configuration

All options are environment variables (set them in `docker-compose.yml`).

| Variable | Default | Description |
| --- | --- | --- |
| `DECO_HOST` | `192.168.1.254` | Address of the main Deco, pre-filled on the sign-in screen. |
| `DECO_ACCOUNT_EMAIL` | | E-mail of the TP-Link account that owns the Deco. Port forwarding needs it (see below); you can also enter it on the Internet page, where it is saved in `DATA_DIR`. |
| `PORT` | `8080` | HTTP port of the dashboard. |
| `SESSION_TTL_HOURS` | `12` | Hours of inactivity before a session expires. |
| `ALLOW_DEMO` | `true` | Allow signing in with the address `demo` to explore the UI with fake data. |
| `LATENCY_TARGETS` | `1.1.1.1:443,8.8.8.8:443` | `host:port` targets used to measure latency; empty disables it. |
| `LOCK_HOST` | `false` | Only allow `DECO_HOST`; the address field becomes read-only. |
| `ALLOW_RAW` | `true` | Enable the raw API console on the System page. |
| `ALLOWED_HOSTS` | *(empty)* | Comma-separated accepted `Host` headers, e.g. `deco.lan,192.168.1.10:8080` (DNS-rebinding protection). |
| `ALLOW_PUBLIC_HOSTS` | `false` | Accept router addresses outside private ranges. |
| `TRUST_PROXY` | `false` | Trust `X-Forwarded-*` headers from your own reverse proxy. |
| `COOKIE_SECURE` | `false` | Mark the session cookie `Secure` (use with HTTPS). |
| `DATA_DIR` | `./data` (`/data` in Docker) | Where `dashboard.json` (names, notes, remembered clients) is stored; empty keeps it in memory. |
| `FORGET_AFTER_DAYS` | `30` | Drop remembered offline clients after this many days; `0` keeps them. |
| `UPDATE_CHECK` | `true` | Check GitHub every few hours for a newer release and show a notice in the dashboard; only the public tag list is fetched. |
| `DECO_PARALLEL` | `4` | Router requests sent at once; `1` sends them one by one. |
| `DECO_PASSWORD` | *(empty)* | Router password (the TP-Link account password). Only needed so alerts keep working after the container restarts with nobody signed in; without it, the server watches the router from the first sign-in until it restarts. It is kept in memory only. |
| `TZ` | `UTC` in Docker | Time zone of the server, e.g. `Europe/Lisbon`. The weekly report is sent at its chosen hour in this zone, and alert times are written in it. |

**Alerts.** On the System page you can send alerts to [ntfy](https://ntfy.sh), Telegram or a webhook (a JSON `POST` with `event`, `title`, `message`, `time` and `router`): a new device on the network, a Deco offline for more than 3 minutes, the internet back after an outage, and a weekly report. Channel settings and tokens are stored in `DATA_DIR`. While alerts are on, the server reads the router every minute even with no dashboard open.

Latency, events and per-client traffic are computed by the dashboard from consecutive readings (the Deco has no API for them) and start over when the container restarts. Custom names, notes and previously seen clients are stored by the dashboard in `DATA_DIR`, so they survive restarts and are shared by every browser.

## Security

The dashboard has no accounts of its own: **anyone who knows the Deco password can sign in**. Keep it on your local network and **do not expose it directly to the Internet**; use a VPN, or a reverse proxy with HTTPS and its own authentication (with `TRUST_PROXY=true` and `COOKIE_SECURE=true`).

- **Private addresses only.** The server only connects to private ranges (10/8, 172.16/12, 192.168/16, 100.64/10, IPv6 ULA); loopback and link-local are refused and DNS names are pinned.
- **Rate limiting.** 8 sign-in attempts per IP every 5 minutes (which also keeps the Deco from locking you out), plus a limit on heavy operations.
- **Sessions.** `HttpOnly`, `SameSite=Strict` cookie with a random 256-bit token, kept in memory and expiring on inactivity.
- **CSRF.** State-changing requests must be same-origin JSON.
- **Headers.** Strict Content Security Policy (no inline or external scripts), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`.
- **Container.** Unprivileged user, read-only filesystem, no capabilities.
- **Your password** is held in server memory only, to renew the router session when it expires. It is never written to disk or logged.

With a single router, `LOCK_HOST=true` stops the sign-in form from being used to probe other addresses, and `ALLOW_RAW=false` removes the API console. Note that the Deco's self-signed certificate is accepted without verification, and the CSP allows inline styles, which some UI libraries need.

## How it works

The Deco exposes the same encrypted API its own local web interface uses:

1. `login?form=keys` and `login?form=auth` return two RSA keys (password and signing) and a sequence number.
2. The server signs in with the RSA-encrypted password and a random AES-128 key. Every request body is AES-CBC encrypted and signed over the key, `md5("admin" + password)` and the sequence number.
3. Requests then go to `/cgi-bin/luci/;stok=<token>/admin/...`, for example `admin/client?form=client_list`.

**Port forwarding** is not in that API. The dashboard manages it the way the Deco app does on your network: over the Deco's own SSH service on port 20001, tunnelled to its local app server (TMP protocol). That channel signs in with the TP-Link account, as `sha1(account e-mail)` plus the account password, so the dashboard needs the e-mail once. Nothing goes through TP-Link's cloud. The Deco locks this channel for two hours after 10 failed logins, so the dashboard never retries a rejected e-mail and refuses to try a new one when the router has two attempts or fewer left.

Snapshots are served from memory and refreshed in the background, with several router requests in flight at once, so pages load instantly even though the Deco takes about a second per request. All browsers share one router session, because the Deco keeps only one local admin session alive; signing in to the Deco's own web interface may therefore sign the dashboard out.

## Limitations

- Parental controls, QoS and renaming the Decos on the router are not available through the local API (those modules answer 404 on the X55) and still need the Deco app.
- Port forwarding is built from the Deco app's protocol and has been tested on an X55 (firmware 1.7.5); other models may differ.
- Wi‑Fi transmit power is not exposed by the X55's local API.
- After several failed sign-ins the Deco locks local login for a while.
- History (traffic chart, latency, events, per-client traffic) is not persisted.

## Development

```bash
npm install
```

```bash
npm run dev
```

This starts the API server on `:8080` and Vite on `:5173` (with `/api` proxied). Sign in with the address `demo` to work without a router. Other scripts: `npm run typecheck`, `npm run build` (outputs `dist/` and `dist-server/`) and `npm start`.

**Stack:** React 19, Vite, Tailwind CSS v4, shadcn/ui with components and styling from [Spell UI](https://spell.sh), TanStack Query and Recharts; Node.js and Hono on the server.

```
server/            API server (Hono)
  deco/            Deco protocol: crypto, transport, API mapping, demo router
  memory.ts        custom names, notes and remembered clients (store.ts saves them)
  events.ts        derived events and estimated usage (tracker.ts adds latency probes)
  security.ts      host validation, rate limiting, input validation
shared/            types shared by server and frontend
src/               React app (pages, components, i18n dictionaries)
  lib/demo-api.ts  /api answered in the browser, for the static demo build
```

### Static demo

`npm run build:demo` builds the dashboard with the demo router running in the browser, with no server and no real router. The output in `dist-demo/` works on any static host, and `npm run preview:demo` serves it locally.

- **GitHub Pages:** [`.github/workflows/demo.yml`](.github/workflows/demo.yml) publishes it on every push to `main` (enable *Settings → Pages → Source: GitHub Actions* once). Set `DEMO_BASE` when building for a sub-path yourself.
- **Vercel:** import the repository; [`vercel.json`](vercel.json) sets the build command, output folder and SPA rewrite.

## Contributing

Issues and pull requests are welcome, especially reports from other Deco models: which model and firmware, what works and what does not. The API console on the System page is a quick way to check which forms your firmware answers.

## Acknowledgements

The request formats for renaming, blocking and address reservations follow the documentation of [tplink-deco-api](https://github.com/roquerodrigo/tplink-deco-api) (MIT).

## Disclaimer

This is an independent, unofficial project. It is **not affiliated with, authorized, maintained, sponsored or endorsed by TP-Link** or any of its affiliates. "TP-Link" and "Deco" are trademarks of their respective holders, used here only to describe compatibility.

The code was **written with the help of an AI coding assistant** and has not been independently audited. It talks to an undocumented router API and can change your network configuration (Wi‑Fi settings, reboots, firmware). It may contain errors, security issues or behaviour that differs from this document.

The software is provided **"as is", without warranty of any kind**, express or implied, including but not limited to the warranties of merchantability, fitness for a particular purpose and non-infringement. **In no event shall the author be liable for any claim, damages or other liability** arising from, out of, or in connection with the software or its use, including loss of connectivity, misconfigured or unreachable devices, account lock-outs, data loss or security incidents.

**You use this software entirely at your own risk.**

## License

[MIT](LICENSE)
