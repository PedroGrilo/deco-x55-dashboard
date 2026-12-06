# Deco X55 Dashboard

A self-hosted web dashboard for TP-Link Deco mesh Wi‑Fi systems — a UniFi-style interface for a router that can otherwise only be managed from the phone app. It runs as a single Docker container on your own server and talks directly to the Deco's local API. No cloud service, no extra account, no telemetry.

![Dashboard in dark mode](docs/dashboard-dark.jpg)

> [!WARNING]
> **Unofficial software — use at your own risk.**
> This project is **not affiliated with, endorsed by, or supported by TP-Link**. "TP-Link" and "Deco" are trademarks of their respective owners.
> It was **written with an AI coding assistant** and has had limited testing on real hardware, so it **may contain bugs**. It talks to an undocumented router API and can change your network configuration (Wi‑Fi settings, reboots).
> The software is provided "as is", without warranty of any kind. **The author accepts no responsibility** for any damage, data loss, misconfiguration, lock-out, downtime or other consequence of using it. You are solely responsible for what you do with it. See the full [disclaimer](#disclaimer).

## Features

- **Dashboard** — Internet status and latency, online clients, Deco nodes (with a firmware-update notice), live throughput, mesh topology, busiest Decos and clients, CPU/memory, clients per band and recent events.
- **Clients** — searchable, sortable table with filters (Wi‑Fi / wired / guest / offline), estimated traffic per client and a detail panel (IP, MAC, band, which Deco it is connected to). Give clients your own names and notes (or rename them on the Deco itself, so the Deco app shows the new name too), block and unblock clients, give them a fixed IP (DHCP address reservation), see when an offline client was last online, and forget old offline clients one by one or all at once.
- **Devices** — every Deco with model, firmware, IP, backhaul, signal, throughput and a per-node reboot. Rename Decos, add notes, check for firmware updates and install them.
- **Wi‑Fi** — turn the 2.4 / 5 GHz bands on and off, enable the guest network, change SSID and password. Turn the IoT network on and off, put it on 5 GHz too, and change its SSID and password.
- **Internet** — connection quality over time (latency and failed probes), WAN details (connection type, IP, gateway, DNS) and LAN.
- **Activity** — network events (clients joining/leaving, Decos or the Internet going down and coming back), which you can clear, and the router's own system log.
- **System** — language, theme, refresh interval, the router's time zone, reboot the whole network, and a raw **API console** for sending encrypted requests to the Deco.
- **Command palette** (`⌘K` / `Ctrl+K`) to jump to pages, clients and actions.
- Light and dark themes, **English and Portuguese (PT)**, responsive layout.
- **Demo mode** — type `demo` as the router address to explore the UI with fake data, no router needed.

![Clients page in light mode](docs/clients-light.jpg)

Latency, events and per-client traffic are computed by the dashboard server from consecutive readings, because the Deco has no API for them. They live in memory and start over when the container restarts.

Custom names, notes and the list of clients seen before are kept by the dashboard, not by the router (renaming a client *on the Deco* is a separate option in the same dialog). They are saved in one small JSON file in the `deco-data` Docker volume (`DATA_DIR`), so they survive restarts and are the same in every browser. The Deco app keeps showing its own names unless you choose to rename on the Deco.

## Compatibility and status

- Developed against a **TP-Link Deco X55**. Other Deco models that expose the same local web interface (`https://<router>/webpages/`) may work, but none have been tested.
- **Verified on real hardware:** sign-in and the read-only views (nodes, clients, WAN, Wi‑Fi settings, CPU/memory), plus the requests behind renaming a client on the Deco, blocking/unblocking and changing an address reservation (tested with scripts, not yet through the dashboard UI).
- **Not yet verified on real hardware:** adding and removing address reservations, Wi‑Fi and IoT network changes, reboot, firmware updates, the router log view and the firmware-update notice. They follow the protocol used by the Deco's own web UI (the IoT network write follows the same format as the main network), but treat them as experimental.
- The Deco's local API is undocumented and can change with any firmware update.

## Requirements

- A TP-Link Deco network and the **password of the TP-Link ID that owns it** (the one you use in the Deco app).
- A machine on the same network as the main Deco (a home server, NAS, Raspberry Pi…) with [Docker](https://docs.docker.com/get-docker/) and Docker Compose — or Node.js 22+ if you prefer to run it without Docker.

## Install with Docker (recommended)

```bash
git clone https://github.com/PedroGrilo/deco-x55-dashboard.git
```

```bash
cd deco-x55-dashboard
```

```bash
docker compose up -d --build
```

Then:

1. Open `http://<server-ip>:8080` in a browser.
2. Check the router address. It defaults to `192.168.1.254`; use the IP of your **main** Deco (the app shows it under the Deco's details).
3. Sign in with your TP-Link ID password.

To change the default router address or any other option, edit the `environment:` block in [`docker-compose.yml`](docker-compose.yml) and run `docker compose up -d` again.

### Updating

```bash
git pull
```

```bash
docker compose up -d --build
```

### Uninstalling

```bash
docker compose down --rmi all
```

That keeps your custom names and notes in the `deco-data` volume. To delete them too:

```bash
docker compose down --rmi all --volumes
```

## Install without Docker

Requires Node.js 22 or newer.

```bash
git clone https://github.com/PedroGrilo/deco-x55-dashboard.git
```

```bash
cd deco-x55-dashboard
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

## Configuration

All options are environment variables.

| Variable | Default | Description |
| --- | --- | --- |
| `DECO_HOST` | `192.168.1.254` | Address of the main Deco. Pre-filled on the login screen; each user can change it there. |
| `PORT` | `8080` | HTTP port of the dashboard. |
| `SESSION_TTL_HOURS` | `12` | Hours of inactivity before a session expires. |
| `ALLOW_DEMO` | `true` | Allow demo mode (router address `demo`). |
| `LATENCY_TARGETS` | `1.1.1.1:443,8.8.8.8:443` | `host:port` targets used to measure latency. Empty disables the measurement. |
| `LOCK_HOST` | `false` | Only allow connecting to `DECO_HOST`; the address field on the login screen becomes fixed. |
| `ALLOW_RAW` | `true` | Enable the raw API console on the System page. |
| `ALLOWED_HOSTS` | *(empty)* | Comma-separated list of accepted `Host` headers, e.g. `deco.lan,192.168.1.10:8080`. Protects against DNS rebinding. |
| `ALLOW_PUBLIC_HOSTS` | `false` | Accept router addresses outside private network ranges. |
| `TRUST_PROXY` | `false` | Set to `true` behind your own reverse proxy (uses `X-Forwarded-*` headers). |
| `COOKIE_SECURE` | `false` | Mark the session cookie as `Secure`. Use it when serving over HTTPS. |
| `DATA_DIR` | `./data` (`/data` in Docker) | Folder for `dashboard.json` (custom names, notes, remembered clients). Empty keeps them in memory only. |
| `FORGET_AFTER_DAYS` | `30` | Offline clients the dashboard remembers are dropped after this many days. `0` keeps them until you forget them. |

## Security

The dashboard has no accounts of its own: **anyone who knows the Deco password can sign in**. Keep it on your local network. **Do not expose it directly to the Internet** — use a VPN, or a reverse proxy with HTTPS and its own authentication (and set `TRUST_PROXY=true` and `COOKIE_SECURE=true`).

What it does to protect itself:

- **Private addresses only.** Signing in makes the server connect to the address you type, so only private ranges are accepted (10/8, 172.16/12, 192.168/16, 100.64/10 and IPv6 ULA). Loopback and link-local addresses are refused, and DNS names are resolved once and pinned.
- **Rate limiting.** 8 sign-in attempts per IP every 5 minutes (which also keeps the Deco from locking you out), with a separate limit for heavy operations (logs, Wi‑Fi changes, reboot, console).
- **Sessions.** `HttpOnly`, `SameSite=Strict` cookie holding a random 256-bit token, expiring on inactivity. Sessions are kept in memory only.
- **CSRF.** State-changing requests must be same-origin and `application/json`.
- **Headers.** Content Security Policy without inline scripts or external resources, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`.
- **Container.** Runs as an unprivileged user with a read-only filesystem and no capabilities.
- **Your password.** It is held in server memory only, so the session with the router can be renewed when the Deco expires it. It is never written to disk or logged.

If you only have one router, `LOCK_HOST=true` stops the login form from being used to probe other addresses on your network, and `ALLOW_RAW=false` removes the API console.

Things to be aware of: the Deco uses a self-signed HTTPS certificate, which the server accepts without verification; and the CSP allows inline styles, which some of the UI libraries need.

## Development

```bash
npm install
```

```bash
npm run dev
```

This starts the API server on `:8080` and Vite on `:5173` (with `/api` proxied to the server). Sign in with `demo` to work without a router.

Other scripts: `npm run typecheck`, `npm run build` (outputs `dist/` and `dist-server/`), `npm start` (serves the production build).

### Static demo (GitHub Pages, Vercel)

`npm run build:demo` builds the dashboard with the demo router running in the browser: no server, no real router, and nothing leaves the page (edits last until it is reloaded). The output in `dist-demo/` can go on any static host; `npm run preview:demo` serves it locally.

- **GitHub Pages:** `.github/workflows/demo.yml` publishes it on every push to `main`. Turn it on once in *Settings → Pages → Source: GitHub Actions*; it is then at `https://<user>.github.io/<repo>/`. Set `DEMO_BASE` (e.g. `/deco-x55-dashboard/`) when building it yourself for a sub-path.
- **Vercel:** import the repository; `vercel.json` already sets the build command, the output folder and the rewrite that lets deep links work.

**Stack:** React 19, Vite, Tailwind CSS v4, shadcn/ui with components and styling from [Spell UI](https://spell.sh), TanStack Query and Recharts on the frontend; Node.js and Hono on the backend.

```
server/          API server (Hono)
  deco/          Deco protocol: crypto, transport, API mapping, demo data
  security.ts    host validation, rate limiting, input validation
  memory.ts      custom names, notes and remembered clients (store.ts saves them to disk)
  events.ts      derived events and estimated usage (tracker.ts adds latency probes)
shared/          types shared by server and frontend
src/             React app (pages, components, i18n dictionaries)
  lib/demo-api.ts  /api answered in the browser, for the static demo build
```

## How it works

The Deco exposes the same API its own local web interface uses:

1. `login?form=keys` and `login?form=auth` return two RSA keys (one for the password, one for signing) and a sequence number.
2. The server generates a random AES-128 key and IV and signs in with the RSA-encrypted password. Every request body is AES-CBC encrypted and carries an RSA signature over the AES key and IV, `md5("admin" + password)` and `sequence + body length`.
3. After signing in, requests go to `/cgi-bin/luci/;stok=<token>/admin/...` — for example `admin/device?form=device_list`, `admin/client?form=client_list` or `admin/wireless?form=wlan`.

Every browser connected to the same router shares one server-side session, because the Deco only keeps a single local admin session alive at a time. For the same reason, signing in to the Deco's own web interface while the dashboard is running may sign the dashboard out, and vice versa.

## Limitations

- Parental controls, QoS, port forwarding and renaming the Decos themselves are not available through the local API (on the X55 those modules answer 404) and still require the Deco app. The API console on the System page helps you explore what your firmware supports.
- Wi‑Fi transmit power is not exposed by the X55's local API.
- After several failed sign-ins the Deco locks the local login for a while.
- History (traffic chart, latency, events, per-client traffic) is not persisted.

## Acknowledgements

The request formats for renaming, blocking and address reservations follow the documentation of [tplink-deco-api](https://github.com/roquerodrigo/tplink-deco-api) (MIT).

## Disclaimer

This is an independent, unofficial project. It is **not affiliated with, authorized, maintained, sponsored or endorsed by TP-Link** or any of its affiliates. All product and company names are trademarks or registered trademarks of their respective holders, and their use here does not imply any affiliation or endorsement.

The code was **generated with the help of an AI coding assistant** and has not been independently audited. It may contain errors, security issues or behaviour that differs from what this document describes.

The software is provided **"as is", without warranty of any kind**, express or implied, including but not limited to the warranties of merchantability, fitness for a particular purpose and non-infringement. **In no event shall the author be liable for any claim, damages or other liability** arising from, out of, or in connection with the software or its use — including, without limitation, loss of connectivity, misconfigured or unreachable devices, account lock-outs, data loss or security incidents.

**You use this software entirely at your own risk and under your own responsibility.**

## License

Released under the [MIT License](LICENSE).
