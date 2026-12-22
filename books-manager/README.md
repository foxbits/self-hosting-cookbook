This is the docker compose setup for [BookOrbit](https://github.com/bookorbit/bookorbit) — a self-hosted library and reading platform for ebooks, PDFs, audiobooks, and comics, with web, Kobo/KOReader, OPDS, and native mobile clients.

A full setup and integration guide can be found on [thefoxdiaries.substack.com](https://thefoxdiaries.substack.com).

- [Understanding the setup](#understanding-the-setup)
  - [Environment variables](#environment-variables)
  - [Books folder](#books-folder)
- [Setting up FusionAuth as the OIDC provider](#setting-up-fusionauth-as-the-oidc-provider)
  - [1. Tenant and issuer URL](#1-tenant-and-issuer-url)
  - [2. Create the FusionAuth application](#2-create-the-fusionauth-application)
  - [3. Register users](#3-register-users)
  - [4. Configure the OIDC provider in BookOrbit](#4-configure-the-oidc-provider-in-bookorbit)
  - [5. Optional: disable password sign-in](#5-optional-disable-password-sign-in)
- [Running](#running)
  - [Pre-requisites](#pre-requisites)
  - [Starting the stack](#starting-the-stack)
  - [Configure the stack](#configure-the-stack)
- [Mobile apps](#mobile-apps)
- [Back-up](#back-up)
- [Security](#security)


## Understanding the setup

The setup starts the following service:
- [BookOrbit](https://bookorbit.app) at port `9865` — can be accessed in browser locally at [http://localhost:9865](http://localhost:9865), or through your HTTPS reverse proxy/tunnel at the URL configured in `APP_URL` (this repository's examples use `https://books.example.com`). The stack does not include a reverse proxy or tunnel.

This stack depends on a PostgreSQL 16+ database with the `uuid-ossp`, `pg_trgm`, `unaccent`, and `vector` (pgvector) extensions. By default it is configured to use a [`datastore-sql`](../datastore-sql/) instance already running on the same docker network (`home-lab-net`). The database `bookorbit` and its extensions are created by the `make create-db` target (also run automatically by `make run`). BookOrbit does **not** use Redis/Valkey, so [`datastore-memory`](../datastore-memory/) is not required.

Authentication supports local accounts plus external OIDC. The reference OIDC provider is the [`fusionauth`](../fusionauth/) stack in this repository; OIDC providers are configured inside the BookOrbit web interface (**Settings > OIDC / SSO**) and stored in the database, so no auth-server environment variable is needed. The first local account created by the setup wizard is a superuser.

Your book files are bind-mounted from a host folder (`BOOKS_HOST_PATH`, default `/mnt/sda4/books`) into `/books` inside the container (read-write). BookOrbit application state is bind-mounted from `./data/app` into `/data`. No Docker named volumes are used.

The stack is configured to restart automatically, so on a machine restart it always starts back automatically (assuming the docker service also starts automatically).

### Environment variables

The setup uses the [`.env`](.env) file to define settings used in docker compose. [`.env.default`](.env.default) can be used as an example. Copy it to `.env` and update the values:

- `APP_IMAGE` — BookOrbit container image (default `ghcr.io/bookorbit/bookorbit:latest`); pin a release tag if you want stricter upgrades.
- `APP_URL` — public URL where BookOrbit is reachable, including scheme (example: `https://books.example.com`). Used for OIDC callbacks, emails, and Kobo endpoints; must match the address used in the browser and mobile apps. Set it to your actual HTTPS URL when running behind a reverse proxy/tunnel.
- `TZ` — timezone for the container (example: `Europe/Bucharest`), used for scan schedules and timestamps.
- `BOOKS_HOST_PATH` — host folder bind-mounted to `/books` in the container (default: `/mnt/sda4/books`). Must be writable by `STACK_UID`/`STACK_GID`; back it up.
- `STACK_UID` and `STACK_GID` — UID/GID used by BookOrbit to write files (defaults: `1000`). They are mapped to BookOrbit's `PUID`/`PGID`. Set them to the owner of your books folder (check with `id $USER` or `ls -ldn <folder>`).
- `POSTGRES_HOST` — PostgreSQL hostname on `home-lab-net` (default: `datastore-sql`).
- `POSTGRES_PORT` — PostgreSQL port (default: `5432`).
- `POSTGRES_USER` — PostgreSQL user (default: `postgres`, matching the `datastore-sql` repository pattern).
- `POSTGRES_PASSWORD` — password for `POSTGRES_USER`; must match `POSTGRES_PASSWORD` in `../datastore-sql/.env`.
- `POSTGRES_DB` — BookOrbit database name (default: `bookorbit`); created by `make create-db`.
- `JWT_SECRET` — signs login tokens; generate with `openssl rand -hex 32`.
- `SETUP_BOOTSTRAP_TOKEN` — one-time token required by the initial setup wizard; generate with `openssl rand -hex 16`.
- `LIBRARY_BROWSE_ROOT` — root folder shown in the library folder picker (default: `/books`); keeps the container's other folders hidden.

Optional upstream variables (not present in `.env.default`; add to `.env` only if needed, then restart):
- `OIDC_ALLOW_LOCAL_ISSUERS=true` — allows an OIDC issuer on a private/local network address. Use only in trusted networks; not needed for a public HTTPS issuer.
- `NODE_EXTRA_CA_CERTS=/path/in/container/ca.pem` — trust a private CA for OIDC; mount the CA file read-only into the container.
- `DISABLE_LOCAL_AUTH=true` — removes password sign-in after OIDC is verified. See [step 5](#5-optional-disable-password-sign-in).

### Books folder

The library folder is a host **bind mount**, not a Docker volume:

```yaml
volumes:
  - "${BOOKS_HOST_PATH}:/books"
  - ./data/app:/data
```

Prepare the host folder and give it to the configured UID/GID (BookOrbit repairs ownership for `/data` automatically, but not for `/books`):

```bash
mkdir -p /mnt/sda4/books
sudo chown -R 1000:1000 /mnt/sda4/books
```

Replace `1000:1000` with your `STACK_UID:STACK_GID`. BookOrbit needs read/write access to `/books` for scanning, uploads, Library Dock filing, and writing metadata/covers back to files. Keep writable libraries on local storage. If the folder is on SMB/NFS or shared with another manager, mount it read-only (`:ro`), enable **Read-only library** in the library settings, and make sure `STACK_UID`/`STACK_GID` can read it.

In BookOrbit, create libraries using the **container path** (`/books` or a subfolder such as `/books/ebooks`, `/books/audiobooks`, `/books/comics`), never the host path. `LIBRARY_BROWSE_ROOT=/books` keeps the folder picker inside the mounted library. Typical layout:

- **Folder as Book** (default, recommended): give each book/audiobook its own directory; multiple formats (e.g. EPUB + MOBI) and sidecars (`cover.jpg`, `.opf`) in the same directory become one book. Multi-disc audiobooks use `Disc 1`, `CD 1`, `Part 1`, etc.
- **File as Book**: flat folder where every file is a separate title.
- **Series folders**: for comics/manga organized one folder per series (one file per issue), this uses File as Book with folders treated as series.

The scan mode is fixed when a library is created, so choose it before importing.

## Setting up FusionAuth as the OIDC provider

BookOrbit supports any OIDC-compliant identity provider; the reference setup in this repo is the [`fusionauth`](../fusionauth/) stack. The steps below use a generic example auth server (`https://auth.example.com`) and application URL (`https://books.example.com`) — replace them with your actual URLs.

### 1. Tenant and issuer URL

FusionAuth issuers are **tenant-scoped**: the tenant ID is part of the issuer URL. Use the tenant-prefixed issuer format:

```text
https://auth.example.com/<tenant-id>
```

where `<tenant-id>` is your FusionAuth tenant UUID.

In FusionAuth, open **Tenants → your tenant → General** and set **Issuer** to exactly the same value, for example `https://auth.example.com/<tenant-id>` (including the `https://` scheme and the tenant-id path). Verify that the discovery document returns the same issuer:

```bash
curl -s https://auth.example.com/<tenant-id>/.well-known/openid-configuration | jq -r .issuer
# must print: https://auth.example.com/<tenant-id>
```

BookOrbit appends `/.well-known/openid-configuration` to the issuer you enter and requires the returned `issuer` to match it **exactly** (scheme, host, port, and path). The discovery, token, JWKS, and userinfo endpoints must be reachable from the BookOrbit container and the authorization endpoint must be reachable from users' browsers/phones. Use a public HTTPS URL or tunnel; if you use a login proxy such as Cloudflare Access, make sure it does not block these OIDC endpoints or the BookOrbit callback.

### 2. Create the FusionAuth application

In **FusionAuth → Applications**, add a new application (for example `BookOrbit`) and configure its **OAuth** tab:

- **Authorization Code grant**: enabled.
- **PKCE**: `Required` (BookOrbit always uses PKCE).
- **Client Authentication**: `Required` with a client secret (recommended). BookOrbit runs server-side and sends the secret with the token request. (Alternatively set it to `Not required` and leave the BookOrbit client secret blank for a public client.)
- **Authorized redirect URLs** — add both of these with exact matching (no wildcards):
  - `https://books.example.com/oauth2-callback` (web/PWA; use your actual `APP_URL`)
  - `bookorbit://oauth2-callback` (required for OIDC sign-in in the iOS app)
- **Scopes**: BookOrbit requests `openid profile email` by default. Group mappings are not configured in this stack, so no `groups` scope/claim setup is needed.

Save the application and copy its **Client ID** (a UUID/GUID, not the display name) and **Client Secret**.

### 3. Register users

In **FusionAuth → Users**, ensure each user who should access BookOrbit is registered to the `BookOrbit` application (**Registrations** tab). Make sure their username, name, and email are populated so the standard `preferred_username`, `name`, and `email` claims are available (BookOrbit can fall back to email or `sub` for username if needed).

### 4. Configure the OIDC provider in BookOrbit

Log in to BookOrbit as the local administrator created during first-run setup (or another user with `manage_app_settings`), then open **Settings > OIDC / SSO → Add Provider**:

1. **Provider identity**: slug `fusionauth` (lowercase letters, numbers, hyphens; cannot be changed after creation), display name `FusionAuth`, optional icon URL.
2. **Connection**:
   - **Issuer URI**: the tenant-scoped URL from step 1, e.g. `https://auth.example.com/<tenant-id>`.
   - **Client ID**: the FusionAuth application GUID.
   - **Client Secret**: the application secret from step 2.
   - **Scopes**: `openid profile email`.
3. Click **Test** and confirm the provider reports **Connected** (this verifies discovery from the BookOrbit container).
4. **Claim mapping** — keep the defaults: username `preferred_username`, name `name`, email `email`, groups `groups` (unused here).
5. **Auto-Provisioning** — enable **Auto-provision users** to create BookOrbit accounts on first OIDC login, and enable **Allow local account linking** so existing local accounts (including the bootstrap administrator) can be linked to their FusionAuth identity by matching username. Pick sensible default permissions for newly auto-provisioned users (for example `Download books`); superusers always have full access. Default library access for new accounts is managed under **Settings > Admin > Users**.
6. Enable/save the provider.
7. Link the existing local administrator: open **Settings > Account** and link the FusionAuth identity, or sign out and sign in using the FusionAuth button on the login page. Confirm the OIDC login works. Without local account linking, an existing local user can see "Your account has not been set up" or get a duplicate account.

Group mappings are intentionally not configured in this setup. If you later want permissions driven by FusionAuth groups, configure a FusionAuth JWT populate lambda (or equivalent) to emit a `groups` array in the ID token/userinfo and then add group mappings in BookOrbit (each group maps to one BookOrbit permission).

### 5. Optional: disable password sign-in

After OIDC works and at least one active **superuser** has linked a FusionAuth identity (and successfully signed in through it), you can set `DISABLE_LOCAL_AUTH=true` in `.env` and restart (`make run`). The login form then shows only OIDC provider buttons and password login/registration/reset endpoints are rejected. BookOrbit refuses to start if this would lock out all superusers. To recover during a provider outage, set `DISABLE_LOCAL_AUTH=false` and restart.

## Running

### Pre-requisites

1. `docker` and `docker compose` are installed on the host machine.
2. The stack runs on the docker network `home-lab-net`. To create it, run `make create-network` from the root of this repository [`self-hosting-cookbook`](../).
3. [`datastore-sql`](../datastore-sql/) is running on `home-lab-net` with PostgreSQL 16+ and pgvector support. Set `POSTGRES_PASSWORD` in `books-manager/.env` to match `datastore-sql/.env`. The `create-db` target creates the `bookorbit` database and the required extensions (`uuid-ossp`, `pg_trgm`, `unaccent`, `vector`); it needs the `datastore-sql` container to be running.
4. Copy `.env.default` to `.env` and update at least `APP_URL`, `BOOKS_HOST_PATH`, `STACK_UID`/`STACK_GID`, `POSTGRES_PASSWORD`, `JWT_SECRET`, and `SETUP_BOOTSTRAP_TOKEN`.
5. Prepare the host books folder and set its ownership/permissions for `STACK_UID`/`STACK_GID` (see [Books folder](#books-folder)).
6. An HTTPS reverse proxy or tunnel (Caddy, Nginx, Cloudflare Tunnel, etc.) forwards your `APP_URL` hostname to host port `9865`. TLS terminates at the proxy and BookOrbit listens on HTTP inside the container.
7. Optional: [`fusionauth`](../fusionauth/) is running and reachable at its public tenant-scoped issuer URL for OIDC. You can start with local authentication first and configure OIDC after the initial setup.

### Starting the stack

- `make pull` — pull the BookOrbit image.
- `make create-db` — create the `bookorbit` database and required extensions on `datastore-sql` (idempotent; requires `datastore-sql` running).
- `make run` — stop the stack, run `make create-db`, then start the stack with `docker compose up -d`.
- `make run-update` — `make pull`, then `make run`, then `make clean-disk`.
- `make update-run` — alias for `make run-update` (used by the root `make run-update-all`).

BookOrbit is available locally at [http://localhost:9865](http://localhost:9865) and via your configured `APP_URL` (for example `https://books.example.com`). Database migrations run automatically on container start. The container health check probes `GET /api/v1/health`.

### Configure the stack

1. Open BookOrbit at `APP_URL` (or `http://localhost:9865` locally). The first visit shows the setup wizard; enter `SETUP_BOOTSTRAP_TOKEN` from `.env` and create the administrator account. The first account is a superuser; the bootstrap token is only for initial setup.
2. Configure FusionAuth OIDC as described in [Setting up FusionAuth as the OIDC provider](#setting-up-fusionauth-as-the-oidc-provider), link the administrator, and test the OIDC login.
3. Create your first library in **Settings > Libraries → Add library** (or the dashboard prompt): choose name/icon, add `/books` or a subfolder such as `/books/ebooks`, pick the scan mode (remember it cannot be changed later), and save. The first scan starts automatically.
4. Adjust user access and default library access under **Settings > Admin > Users** as needed. Self-registration is off by default; add users through FusionAuth (with auto-provisioning and local account linking as configured above) or create local accounts here.
5. Optional: configure SMTP, request clients, metadata providers, or AI providers in the app settings. Features that store credentials at rest use optional encryption keys (`EMAIL_ENCRYPTION_KEY`, `MIGRATION_ENCRYPTION_KEY`, `BOOK_REQUEST_ENCRYPTION_KEY`, `AI_ENCRYPTION_KEY`); generate a 32-byte hex key with `openssl rand -hex 32` and add it to `.env` before configuring that feature, then restart.

## Mobile apps

BookOrbit has official iPhone/iPad and Android apps, and an Apple Watch companion.

- **Requirements**: iPhone/iPad requires iOS/iPadOS 18.4+ and server v3.0.0+ (Apple Watch requires watchOS 11+ and comes with the iPhone app); Android requires Android 12+ with server v3.8.0+ recommended. Install from the App Store or Google Play.
- **Connect**: open the app, enter your BookOrbit server address — the same URL as `APP_URL` (for example `https://books.example.com`) — and sign in with your BookOrbit account or the FusionAuth OIDC login button.
- **Remote access**: the phone must be able to reach `APP_URL` when away from your home network. Use the HTTPS reverse proxy or tunnel that forwards to host port `9865`; plain LAN access works only while on the LAN. If you add an interactive login proxy (Cloudflare Access, Authelia, etc.), configure the device-path bypasses documented in the [BookOrbit authentication proxies guide](https://bookorbit.app/auth-proxies/) so OPDS/KOReader/Kobo paths are not intercepted.
- **SSO on iOS**: the `bookorbit://oauth2-callback` redirect URI must be present in the FusionAuth application (see step 2), otherwise OIDC login in the iOS app fails. The web redirect URI `https://<your-app-url>/oauth2-callback` is still required.
- Offline downloads and reading/listening progress sync back to the server when connectivity returns.

## Back-up

Back up all of the following:

- The `bookorbit` PostgreSQL database on `datastore-sql` — preferably a `pg_dump` of the `bookorbit` database, or the `datastore-sql` PostgreSQL data volume (`postgres_data`, normally `datastore-sql_postgres_data`).
- The `./data/app` bind mount (`/data` in the container): covers, `book-bucket`, `book-dock`, and any read-aloud job data.
- The books folder at `BOOKS_HOST_PATH` (default `/mnt/sda4/books`): backup this as well, especially because BookOrbit is mounted read-write and can rename files or write metadata/covers back to them.
- The `.env` file (database password, `JWT_SECRET`, `SETUP_BOOTSTRAP_TOKEN`, configuration).
- If using this stack's FusionAuth integration, back up FusionAuth as well (its `fusionauth_config` volume) since it stores the user accounts, registrations, and OIDC application configuration.

Keep the database backup, `./data/app`, and `.env` together; changing `JWT_SECRET` invalidates active login tokens, and restoring the DB without the matching app data loses covers/import folders.

## Security

- **Public exposure**: port `9865` is bound on all host interfaces (`9865:3000`). Expose it only through your HTTPS reverse proxy/tunnel and restrict direct access to port `9865` with the host firewall. Do not serve plain HTTP to the internet; set `APP_URL` to your HTTPS URL.
- **Secrets**: replace every `CHANGE_ME` placeholder with a unique strong value. Keep `.env` private. `POSTGRES_PASSWORD` must match the `datastore-sql` credential; `JWT_SECRET` and `SETUP_BOOTSTRAP_TOKEN` must be random (`openssl rand -hex 32` / `openssl rand -hex 16`). Treat password-reset links, magic links, API keys, KOReader credentials, and Kobo sync URLs as passwords.
- **Authentication**: keep local password auth enabled until OIDC is verified and linked to an active superuser; only then consider `DISABLE_LOCAL_AUTH=true` (with the recovery procedure above). The first setup account is a superuser and bypasses all permission checks. Self-registration is off by default; control access through FusionAuth users/registrations and BookOrbit permissions/library access.
- **OIDC hardening**: use the tenant-scoped HTTPS issuer, verify the discovery issuer matches exactly, and keep the auth server reachable from both the BookOrbit container and client devices. Only enable `OIDC_ALLOW_LOCAL_ISSUERS=true` on a trusted network when using a private/LAN issuer; prefer a publicly trusted certificate, or mount a private CA and set `NODE_EXTRA_CA_CERTS` rather than disabling TLS verification.
- **Books library**: BookOrbit has read-write access to `/books` and can delete or rewrite files there; keep backups and limit permissions. If the folder is shared with other applications or on a network share, mount it read-only (`:ro`) and enable **Read-only library** in BookOrbit instead of relying on app settings alone.
