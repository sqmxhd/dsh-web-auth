# @sqmxhd/dsh-web-auth

[GitHub](https://github.com/sqmxhd/dsh-web-auth) · [Upstream](https://github.com/GDWhisper/dsh-web-startup-auth)

[中文](README.md) | **English**

A [DSH (DeepSeek Harness)](https://github.com/deepseek-ai/deepseek-harness) plugin that enables **remote web startup with username/password authentication**.

This fork isolates session cookies by instance. Install with `dsh plugin --profile web add @sqmxhd/dsh-web-auth@latest`. Do not enable both forks together.

![Login](https://raw.githubusercontent.com/sqmxhd/dsh-web-auth/main/docs/login-page.png)

## Install

```sh
git clone https://github.com/sqmxhd/dsh-web-auth.git
cd dsh-web-auth
npm ci
npm run build
dsh plugin --profile web add .
```

To update this checkout, run `git pull --ff-only`, `npm ci` and `npm run build`, then restart DSH Web. For bundled installations, rebuild the image.

## Usage

1. Open `http://<host-ip>:<port>/` in a browser (from the same machine use `http://127.0.0.1:<port>/`, which needs no login). IPv6 addresses must be bracketed in URLs: `http://[<ipv6-address>]:<port>/`. Note: with `--host ::` the terminal prints only the loopback URL (upstream LAN derivation enumerates IPv4 only), so build LAN IPv6 URLs by hand in the bracketed form. The printed loopback URL is always `http://127.0.0.1:<port>/` (upstream hardcodes it); on `bindv6only=1` systems a `::` bind is an IPv6-only socket and that URL is dead — use `http://[::1]:<port>/` locally.
2. A remote first visit redirects to `/login`, showing the "set admin credentials" registration form.
3. After registering you are auto-logged-in and land in the UI; subsequent visits require login.
4. Sign out / change username / change password / adjust the session lifetime / turn the slider puzzle on or off: open the **Settings panel → Auth** tab in the UI (there is also a standalone entry; `POST /api/auth/logout` clears the session cookie). The **Plugin info** card at the bottom of that tab shows the current plugin version and links to the repository via a GitHub icon/name.

Credentials and the session secret live in `$DSH_HOME/web-auth.json` (that is `~/.dsh/web-auth.json` when `$DSH_HOME` is unset, alongside dsh's own data; the `DSH_WEB_AUTH_FILE` environment variable overrides the whole path):

- Passwords are stored as **scrypt** hashes (random salt, 64 bytes); plaintext is never saved.
- Session cookies are signed with a random key using **HMAC-SHA256** to prevent forgery. The lifetime choice (`sessionMaxAgeDays`, default 14) is persisted in this same file and adjustable in the settings panel; changes only affect freshly issued sessions.
- **Forgot password**: on the server machine run `dsh --profile web auth-reset` for an interactive reset (or `dsh --profile web auth-reset --password <new-password>` non-interactively). Resetting **rotates the session secret and invalidates every issued session**.
- **Change username / repair a username containing control characters**: `dsh --profile web auth-reset --username <new-username>` (can be combined with `--password`). Also rotates the session secret. Usernames are normalized at register/login/change time by stripping C0 control characters (0x00–0x1F) and DEL (0x7F) — if an older version already stored a DEL-polluted username verbatim, this command repairs it.
- Fallback: delete the credential file (`$DSH_HOME/web-auth.json`, default `~/.dsh/web-auth.json`) and restart to re-register (also invalidates all sessions, but requires a restart).

## Security notes

- This plugin provides authentication but **not transport encryption**. Over plaintext HTTP, credentials and traffic can be sniffed on the same network — **use only on a trusted LAN** or put an HTTPS reverse proxy in front; as of dsh 0.2.1 you can also run HTTPS directly via `--tls-cert`/`--tls-key`, in which case the session cookie and the minted native cookies automatically carry `; Secure` (a dsh older than 0.2.1 lacks TLS support and errors out with an explicit "requires dsh >= 0.2.1" when the flags are used).
- Sessions last 14 days by default, adjustable in the settings panel's "Auth" tab (3/7/14/30/60/90/180 day choices, persisted in the credential file); changes only affect freshly issued sessions — existing ones keep the lifetime they were signed with.
- Password hashing uses Node's built-in `crypto.scryptSync`; no third-party dependency.
- **Sessions cannot be revoked server-side**: `dsh_sid` is a self-contained signed cookie; `/api/auth/logout` only clears it on the browser side. A leaked cookie (e.g. sniffed over plaintext HTTP) cannot be individually revoked within its lifetime (bounded by the session-lifetime choice made in the settings panel). **Exceptions**: `dsh --profile web auth-reset`, the "Change password" and "Change username" actions in the settings panel all **rotate the session secret**, invalidating all sessions at once (after the change the current session is re-issued, so you stay signed in).
- **First-registration window**: while no credentials are set, any visitor can register as admin. **Complete the first registration before exposing the service to an untrusted network.**
- **Login throttling**: login failures are rate-limited per client IP — 5 consecutive failures lock the client out for 30 seconds (in-memory only, not persisted); registration requires a password of at least 8 characters. Throttling covers `/api/auth/login`, `/api/auth/change-password`, and `/api/auth/change-username` (a wrong old/current password also counts). For stricter protection, add general rate limiting at your reverse proxy.
- **Two-layer API session gate**: every protected route is denied by default at the registration layer (unauthenticated navigations get a 302 to the login page, everything else 401); the shared API additionally carries a session gate mounted on upstream's official `connection/request` extension point. The two layers insure each other: if an upstream interface change disables one, the other still guarantees that **only a revocable session (or a genuine loopback caller) can reach the API** — the upstream native cookie, which cannot be revoked on its own for 30 days, never works as an API credential by itself. Handler/upgrade routes the host declares `anonymous` are outside this gate (the route validates its own caller — it is the host's public extension point); the login wall itself is unaffected: the SPA entry `/`, `/index.html` and `/plugins/*` still require a session (public dist artifacts such as `/favicon.svg`, and the static assets of the login page, stay anonymous as before), and the printed launch-token URL is not a bypass.
- **Credential file permissions**: `$DSH_HOME/web-auth.json` (default `~/.dsh/web-auth.json`; password hash + session signing key) is saved with `0600`, its directory with `0700`; the plugin repairs overly-broad permissions left by older versions at startup.
- **`--trusted-host`**: passed through to upstream dsh's Host trust fence (`connection`'s `trustedHosts`); it **plays no part in this plugin's auth decisions** — remote clients always need a valid session; there is no "trusted host skips login".
- **Reverse-proxy deployments (nginx, …)**: binding dsh to `127.0.0.1` and letting the proxy terminate TLS and forward is supported. The proxy **must forward the real `Host`** (nginx does by default via `proxy_set_header Host $host;`; pass `--trusted-host <domain>` so DSH's own Host fence accepts it); once authenticated, the plugin mints the upstream native browser cookie under the request's **real `Host`** (the public domain), so upstream's gate accepts the request. If the proxy instead hard-codes `Host: 127.0.0.1`, the plugin reads the request as local and **lets all traffic through unauthenticated** — do not configure it that way. `X-Forwarded-For` is never consulted (a client can forge it); trust is decided solely by the TCP peer address and `Host`.
- **Upstream compatibility (dsh 0.1.7 baseline)**: From dsh rc.8 through 0.1.1, DSH's frontend decided loopback-ness from the **browser address bar hostname** (`connection.isLoopback`), so in a remote browser the settings mirror ran in memory mode and plugin-config cards / the Models page were unusable; this plugin injected a script into the SPA index flipping that flag to a constant `true` the moment the connection plugin activated. 0.1.2's real cookie authentication gets a remote browser **into the UI**, but the settings mirror still keys off the same flag — a LAN browser still gets a `memory` mirror that never reads the host, and the Models (provider directory) section of the settings panel reports "settings are unavailable in this browser". Restoring the old getter override breaks the web boot (A/B verified: 26 frontend plugins stayed pending), so as of 0.1.2 the fix is instead injecting **`window.__DSH_TRANSPORT__ = { ownsHost: true }`**: the connection client reads that hook at construction and reports `isLoopback` as `true` (api/rpc fields fall back safely when absent, and the cordis service is not rewritten), so every settings surface — Models included — renders normally from both LAN and loopback browsers. Remaining browser-side shims: that transport hook and the `crypto.randomUUID` polyfill (needed for plaintext-HTTP non-secure contexts).

## Development

```sh
npm install
npm run typecheck   # tsc --noEmit
npm test            # vitest
npm run build       # tsc -p tsconfig.json + tsdown, output to lib/
```

- `tsc` compiles the node-side source (`src/*.ts`) and type declarations to `lib/` and `lib/types/`.
- `tsdown` bundles the frontend plugin (`src/client/index.tsx`) into the browser bundle `lib/client.js` (the `window.__ModuleLoader__.load` registration format). Rebuild after changing frontend code; a `link:` install in the profile picks up new artifacts automatically.
- The `@deepseek-ai/dsh-client-*` packages the frontend plugin depends on are used only for types and building; at runtime they are provided by DSH's frontend module table.

## License

[MIT](./LICENSE)
