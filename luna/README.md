This is the docker compose setup for [OpenWebUI](https://docs.openwebui.com/), a self-hosted AI chat interface with web search, RAG, image generation, and tool calling capabilities.

- [Understanding the setup](#understanding-the-setup)
  - [Environment variables](#environment-variables)
- [Running](#running)
  - [Pre-requisites](#pre-requisites)
  - [Starting the stack](#starting-the-stack)
  - [Configure the stack](#configure-the-stack)
    - [For your user](#for-your-user)
    - [For the server](#for-the-server)
    - [Configure crw as search + web fetcher](#configure-crw-as-search--web-fetcher)
    - [Connect Open Terminal](#connect-open-terminal)
  - [Tools](#tools)
    - [Smart Browser](#smart-browser)
  - [Back-up](#back-up)
  - [Security](#security)


## Understanding the setup

The setup starts the following services:
- [OpenWebUI](https://docs.openwebui.com/) at port `9707` - can be accessed in browser at [http://localhost:9707](http://localhost:9707)
- [Open Terminal](https://docs.openwebui.com/features/open-terminal/) as `luna-open-terminal` - a sandboxed Linux workstation (Python, Node, build tools, Chromium, XFCE desktop, LibreOffice, LaTeX) built from the official Open Terminal image plus the local tools in [`tools/`](./tools/) (currently `smart-browser`) and their generated skills. The model can run commands in it, with a file browser and terminal pane beside the chat. It publishes **no host port**: it is reachable only from the OpenWebUI container at `http://luna-open-terminal:8000`, and OpenWebUI proxies the browser traffic. Extra host folders can be bind-mounted into per-user homes with `OPEN_TERMINAL_MOUNTS` (see [Environment variables](#environment-variables)).

This stack depends on a SQL database (PostgreSQL) for pgvector and Redis/Valkey for caching. By default it is configured to use a [`datastore-sql`](../datastore-sql/) and [`datastore-memory`](../datastore-memory/) instances already running on the same docker network (`home-lab-net`).

The stack is configured to restart automatically, so on a machine restart, it always starts back automatically (assuming docker service also always starts automatically).

### Environment variables

The setup uses the [`.env`](.env) file to define settings used in the docker compose. [`.env.default`](.env.default) can be used as example. Possible variables that might need changing:

**General settings:**
- `WEBUI_NAME`: display name for your instance (default: `Your-Instance-Name`)
- `WEBUI_URL`: your public URL (e.g., `https://your-instance.your-site.net`) - required for OAuth/SSO
- `DEFAULT_LOCALE`: default language locale (default: `en`)

**LLM Providers:**
- `OPENAI_API_BASE_URL`: OpenAI-compatible API base URL
- `OPENAI_API_KEY`: your API key for the LLM provider (create one and set it depending on what provider you use)

**Web Search / Fetch (direct SearXNG search + crw fetch):**
- `WEB_SEARCH_ENGINE`: web search engine (default: `searxng` — direct, same results as via crw without the extra hop)
- `SEARXNG_QUERY_URL`: SearXNG query URL as seen from this container (default: `http://searxng:8080/search?q=<query>`)
- `WEB_SEARCH_RESULT_COUNT`: search result count (default: `10`)
- `WEB_SEARCH_CONCURRENT_REQUESTS`: parallel searches (default: `1`, avoids rate-limiting/captchas)
- `WEB_LOADER_ENGINE`: web fetch/loader engine (default: `firecrawl` — crw scrape via HTTP + camofox)
- `FIRECRAWL_API_BASE_URL`: crw base URL as seen from this container (default: `http://crw:3000/firecrawl` — OpenWebUI appends `/v2/search`, `/v2/scrape` itself, do not add `/v1`/`/v2` suffix)
- `FIRECRAWL_API_KEY`: must match `CRW_API_KEY` in [`agents-stack`](../agents-stack/) `.env` (all `/v1/*` + `/v2/*` require it)

**Branding overlay base image (official upstream):**
- `OPENWEBUI_BASE_IMAGE`: official OpenWebUI image that the local `Dockerfile` overlays branding onto (default: `ghcr.io/open-webui/open-webui:main` — the standard rolling `main`/`latest` image, not the `-slim` variant). Pin a release tag such as `ghcr.io/open-webui/open-webui:vX.Y.Z` for reproducible deployments.

**Open Terminal (agent terminal container):**
- `OPEN_TERMINAL_BASE_IMAGE`: official Open Terminal image that the local `Dockerfile.open-terminal` overlays the tools and generated skills onto (default: `ghcr.io/open-webui/open-terminal:latest`). Pin a release tag for reproducible deployments.
- `OPEN_TERMINAL_API_KEY`: the key OpenWebUI uses to reach the terminal container (generate with `openssl rand -hex 32`) - anyone holding it can run commands in the sandbox, so treat it like a root password. Set it, restart, then add the connection in the UI (see [Connect Open Terminal](#connect-open-terminal)).
- `OPEN_TERMINAL_MOUNTS`: comma-separated list of extra host folders to bind-mount into `luna-open-terminal`, each in the format `<host-folder>:<container-folder>` (default: `/mnt/sda4/open-terminal/u9b242fc7/shared-data:/home/u9b242fc7/shared-data`). Mount container paths inside a user's home under `/home/<username>/...` so that user sees the folder in the terminal; add one entry per user or folder. `make run` regenerates `docker-compose.override.yml` from this list before starting (`make generate-override` does it separately, `make clean-override` removes it); malformed entries stop the generation instead of writing an invalid override. At container start the entrypoint sets each mounted folder's owner to match the owning user's home (`/home/<username>`), allocating the user's UID when the home was just auto-created, so the terminal user can write to it without manual host `chown`.
- `STACK_UID` / `STACK_GID`: UID and GID of your Linux server user that should also be able to read and edit the `OPEN_TERMINAL_MOUNTS` folders from the host (defaults: `1000` / `1000`, same convention as [`arr-stack`](../arr-stack/)). The entrypoint grants these IDs access with POSIX ACLs (`setfacl` is installed in the image), recursively on existing contents and as default ACLs on directories so files created from either the host user or the terminal user stay editable by both. The host filesystem must support ACLs; ACL failures are logged as warnings without stopping the container.
- The same `FIRECRAWL_API_BASE_URL` and `FIRECRAWL_API_KEY` values from the Web Search / Fetch section are also passed to `luna-open-terminal` for `smart-browser` and written to `/etc/smart-browser/smart-browser.env` at container start. Keep `FIRECRAWL_API_KEY` in sync with `CRW_API_KEY` in [`agents-stack`](../agents-stack/) `.env`; there is no separate tool key to maintain.

**Model Configuration:**
- `DEFAULT_MODELS`: main chat model (default: `moonshotai/kimi-k2.6`) - make sure to use the exact naming from your provider
- `TASK_MODEL_EXTERNAL`: fast model for non-chat tasks like title/follow-up generation (default: `unsloth/gemma-3-4b-it`)

**RAG / Embeddings:**
- `RAG_EMBEDDING_ENGINE`: embedding engine to use (default: `openai`)
- `RAG_OPENAI_API_BASE_URL`: embedding API base URL (default: `${OPENAI_API_BASE_URL}`)
- `RAG_OPENAI_API_KEY`: embedding API key (default: `${OPENAI_API_KEY}`)
- `RAG_EMBEDDING_MODEL`: embedding model (default: `BAAI/bge-m3`)

**Image Generation:**
- `ENABLE_IMAGE_GENERATION`: enable image generation (default: `True`)
- `IMAGE_GENERATION_ENGINE`: image generation engine (default: `openai`)
- `IMAGE_SIZE`: image generation default size, when not specified in the promot - defaults to 1024x1024 (1:1)
- `IMAGE_GENERATION_MODEL`: image generation model (default: `qwen-image`)
- `ENABLE_IMAGE_EDIT`: enable image editing (default: `true`)
- `IMAGE_EDIT_MODEL`: image edit model (default: `qwen-image`)
- `IMAGES_OPENAI_API_BASE_URL`: your open-ai compatible image generator api
- `IMAGES_OPENAI_API_KEY`: your API key for image generation (create one on your provider's website)
- `IMAGES_EDIT_OPENAI_API_BASE_URL`: your open-ai compatible image editor api
- `IMAGES_EDIT_OPENAI_API_KEY`: your API key for image editing (create one on your provider's website)

**Memory & Vector Database:**
- `ENABLE_MEMORIES`: enable memory system (default: `True`)
- `VECTOR_DB`: vector database backend (default: `pgvector`)
- `POSTGRES_USER`: PostgreSQL user (default: `postgres`)
- `POSTGRES_PASSWORD`: the password for your postgresql user

**Auth Settings:**
- `WEBUI_SECRET_KEY`: generate with `openssl rand -hex 32`
- `ENABLE_API_KEYS`: allow users to create API keys for external access (default: `True`)
- `CORS_ALLOW_ORIGIN`: for security (and also for not getting errors) - set this to the adress where you're going to be accessing your instance, e.g. https://your-instance.your-site.net
- `ENABLE_SIGNUP`: allow public registration (default: `False`)

**Default user/password authentication (not recommended, better to use OAuth SSO in production)**
- `ENABLE_PASSWORD_AUTH`: enable password login (default: `False`). Set to true if you do not plan to use OAUTH (3rd party) login (as well as the form-disabling env vars below)
- `ENABLE_LOGIN_FORM`: enable the login user+password form (default: `False`)
- `ENABLE_PASSWORD_CHANGE_FORM`: enable the password reset form from Account settings (default: `False`)

**OAuth SSO Settings**
- `ENABLE_OAUTH_SIGNUP`: allow OAuth signups, auto-creates account on first login (default: `True`)
- `OAUTH_CLIENT_ID`: OAuth client ID from your provider. For all of the OAUTH-x items, you need to create a new application on your auth website (if using one) and add the connection details here - you can find details under [`fusionauth`](../fusionauth/). For valid redirect url use `OPENID_REDIRECT_URI` and for valid URLs use `WEBUI_URL`. Make sure to not enable registration / self-service registration if you do not want random users to create accounts on your auth server. Create an user and register it to your application (this way you can select username for the app and other details)
- `OAUTH_CLIENT_SECRET`: OAuth client secret from your provider
- `OPENID_PROVIDER_URL`: OIDC discovery URL (e.g., `https://auth.yoursite.net/<tenant-id>/.well-known/openid-configuration`) - Make sure to replace the <tenant-id> with your tenant id
- `OAUTH_PROVIDER_NAME`: display name for the OAuth provider
- `OPENID_REDIRECT_URI`: OAuth callback URL (e.g., `https://your-instance.your-site.net/oauth/oidc/callback`)


## Running

### Pre-requisites

1. The stack runs on the docker network `home-lab-net`. To create it you can use the command `make create-network` from the root of this repository [`self-hosting-cookbook`](../).
2. This stack depends on a SQL database (PostgreSQL) and Redis/Valkey. By default it is configured to use [`datastore-sql`](../datastore-sql/) - database name `openwebui` - and [`datastore-memory`](../datastore-memory/) instances already running on the same docker network (`home-lab-net`).
3. Web search and fetch go through [`agents-stack`](../agents-stack/) `crw` (Firecrawl-compatible, host port `9710`, in-network `http://crw:3000`), which itself needs `searxng` + `camofox` healthy — start `agents-stack` first and copy `CRW_API_KEY` from its `.env` into `FIRECRAWL_API_KEY` here.
4. The stack builds two local overlays from official images: OpenWebUI from `ghcr.io/open-webui/open-webui:main` (standard, non-slim) using `Dockerfile` and the local `static/` branding assets, and Open Terminal from `ghcr.io/open-webui/open-terminal:latest` using `Dockerfile.open-terminal` plus `tools/` and the generated skill. No source checkout is required. Copy `.env.default` to `.env` and adjust the values. `make build` pulls the latest base images before rebuilding both overlays.

5. The stack also needs to be exposed through HTTPS to your connecting devices / services and that part is not included here. You can either add a [`caddy`](https://github.com/caddyserver/caddy) reverse proxy (with self-signed certificate) (example [`here`](../firefly/Caddyfile)) and then import the `.crt` certificate to your devices, or use a tunneling service like [cloudflared](https://github.com/cloudflare/cloudflared). If you do not use HTTPS, you won't be able to use the application on mobile phones as PWA.
6. The stack has pre-configured recommended security settings enabled by default (see the compose file)
7. If you do not have an OAUTH Server (e.g. [`fusionauth`](../fusionauth/)), you need to enable the user/password authentication by enabling the environment variables from the section "Default user authentication with username/password" and setting the OAUTH values to empty below. Otherwise, if you have an OAUTH server you want to use, leave them be and set all the values for the OAUTH.
8. The stack allows you (even if OpenWebUI does not theoretically) to customize the logos and visuals of your OpenWebUI instance. You can find all the files that you can replace inside the [`static-example`](./static-example/) directory, including a [`custom.css`](./static/custom.css). You will have to copy this directory into a new `static` directory in the stack's root before the first run, and, if you want, replace the logos with your own. You have the option to also edit the `.manifest` file and put your naming in there. Have fun, explore!

### Starting the stack

You will have to have `docker` and `docker compose` installed on the host machine.

Make sure that you setup the environment variables correctly.

Then use:
- `make pull` - informational only now; both luna services are built from local Dockerfiles, so use `make build` to refresh their official base images
- `make build` - pull the latest official OpenWebUI and Open Terminal base images and build both overlays (`Dockerfile` with `static/` assets; `Dockerfile.open-terminal` with `tools/` and the generated `smart-browser` skill)
- `make run` - to just run the system (basic docker compose up command); additionaly it will also create the database `openwebui` on first run, if connected to postgres, since the application itself does not create it, and it regenerates `docker-compose.override.yml` from `OPEN_TERMINAL_MOUNTS` before starting
- `make run-update` - rebuild both overlays from the latest official base images (build), and then run it (run)

OpenWebUI will be available at [http://localhost:9707](http://localhost:9707).


### Configure the stack

Go to your `WEBUI_URL`. With OAUTH on by default, you will just have to login with the provider (and user) you have set up. Alternatively, if not using OAUTH, you will have to create an username && password. The first user logging in will be the admin.

#### For your user
1. Go to Settings -> Account and fill in your details.
2. Go to Settings -> Personalization and enable Memory if you want the assistant to remember things about you.
3. Go to Settings -> General and set your Theme, Enable Notifications and eventually add a system prompt for your account if you have one. You can also play with the Advanced Parameters section. This will affect your account only.
4. (Optional) Configure a system prompt for memory management:
  ```
  ## Memory System Rules
  You have access to the long-term memory storage for the user. You need to automatically save memories when the user clearly shares a durable fact about themselves, especially identity, preferences, dislikes, possessions, tools, habits, work, goals, or recurring constraints.

  Pay special attention to first-person patterns such as:
  I am, I'm, I like, I love, I prefer, I enjoy, I dislike, I hate, I have, I own, I use, I work as, I live in, I usually, I often, I always, I never, I want, I plan to, I’m trying to, I need.

  Only save memories that are likely to help in future conversations. Do not save temporary moods, one-off events, generic small talk, sensitive private data, or uncertain / hypothetical / sarcastic statements. Store memories as short, clear, atomic statements in third-person form. Avoid duplicates. Update old memories when newer explicit information replaces them. When unsure, do not save or ask the user.
  Always inform the user that a fact about them has been saved.
  ```
5. Go to Settings -> Interface and set-up things like location access, title generation, chat background image, copy/paste settings and similar pretty things.


#### For the server
1. Go to Admin Panel -> Settings -> Models
   1. Go to the top „Settings” button and make sure that in the Model Params, Function Calling is set to Native.
   2. Disable all the models that you do not plan to use (if your provider offers many). 
   3. It is recommended that you create "clones" of the models you want to use and set them up with the settings you want - e.g. custom instructions for each of them if you want to, also enabling / disabling functionalities, setting up parameters, custom names, images and description. And then pointing them as "base model" to the model from your provider - this way if you switch providers, you can always keep your models and just point them to different providers.
   4. Make sure to also mark the models as 'public' to not be visible only to the Admin user, if you plan to have other users using your instance, and in the Admin interface set the models order and the pinned models.
   5. Validate for all the models that you plan to use that Function Calling is set to Native.
   6. You can set system prompts per model if you want to build specialized models. But for general system prompts on how all models behave, you should use the user-level prompt, which takes priority.
   7. If you are planning to use DeepSeek models, use [this pipe](https://openwebui.com/posts/deepseek_v4_reasoning_content_fix_41c885fb) that enables you to do so (by default they break in OUI because they require the reasoning to be sent back to them), with the following notes:
      1. Set Enable Thinking always to true, as the models do not have non-thinking mode (eventually set reasoning to zero)
      2. Edit the pipe code to put the models id to match the IDs from your provider, otherwise it will not work
      3. It does not require direct deepseek api access, you can use any provider, use the same url and api key you set in OUI config
2. Go to Admin Panel - Settings -> WebSearch
   1. Enable it with engine as "searxng" (direct search; crw search returns the same snippets with an extra hop)
   2. For Searxng Query URL set `http://searxng:8080/search?q=<query>` (in-network name + container port)
   3. For Search Result Count the `.env` default `10` is seeded on first start; `5`-`10` suits everyday use (normal responses using search, non-controversial subjects). This will not work for any research, only for answer engines.
   4. Enable "Bypass Embedding and Retrieval" to speed-up searches by sending the full results to the LLM (this may speed-up responses but increase input token usage).
   5. Set Parallel searches to `1` (seeded from `.env`) to avoid getting blocked and captcha'd by search engines.
   6. Set Web Loader Engine to "firecrawl" on the same page so URL fetches (`fetch_url`, RAG URL load) go through crw: for Firecrawl API Base URL set `http://crw:3000/firecrawl` (do not append `/v1` or `/v2`), for Firecrawl API Key set the `CRW_API_KEY` value from [`agents-stack`](../agents-stack/) `.env` (plain markdown only — `summary`/`json`-schema extraction returns `400` in this deployment because crw has no `[extraction.llm]` wired).
3. Go to Admin Panel - Users - Groups
   1. Enable "Open Sharing" if you want people to be able to share chats with a public link or "Public" if you want them to be able to share them with other users from the server only.
4. Go to Admin Panel -> Settings -> Interface:
   1. Under **Context Compaction**, set **Token Threshold** to `800000` for models with a 1M context window (the default `80000` is fine for local models with 100k-200k context windows). Also make sure **Token Cap** is at least as high as the threshold.
   2. **Retained Messages** can stay at `40%` (default). Values are clamped between 10% and 50%.
   3. Leave **Context Compaction Model** on Current Model unless your summarizer produces weak or truncated checkpoints.
   4. Optionally raise **Task Model Parameters / max_tokens** if you want richer summaries for 1M-window models (defaults to 1000 tokens).
5. (Optional) Configure Title Generation to produce emoji-prefixed, descriptive titles:
   1. In the same Admin Panel -> Settings -> Interface page, scroll to the **Title Generation** section (under **Tasks**).
   2. Enable **Title Generation**.
   3. Paste the following prompt into **Title Generation Prompt**:
      ```
      Generate a short, descriptive title for the conversation below.
      Rules:
      - must be short (2-6 words)
      - must summarize the core topic
      - must start with an emoji relevant to the topic
      - must be in the same language as the conversation

      Return only a valid JSON object with the key "title", e.g. {"title": "🌤️ Weather chat"}. 
      Do not add any extra text, no markdown, no explanation.

      Conversation:
      {{prompt}} {{MESSAGES}}
      ```
   4. Choose a capable **Task Model** that follows instructions well and outputs clean JSON.

#### Configure crw as web fetcher
1. [`agents-stack`](./../agents-stack/) `crw` exposes the Firecrawl v2 surface OpenWebUI `main` calls (`POST /v2/search`, `/v2/scrape`, plus `/v2/crawl|map|extract`) under the canonical `/firecrawl/*` prefix (root `/v2/*` is a deprecated alias of the same handlers). That is why `FIRECRAWL_API_BASE_URL=http://crw:3000/firecrawl` — OpenWebUI appends `/v2/...` itself.
2. The `.env` defaults already select direct search plus crw fetch (`WEB_SEARCH_ENGINE=searxng`, `WEB_LOADER_ENGINE=firecrawl`); the Admin Panel values above just mirror them into the DB. After changing `.env`, restart (`make run`) so the env seeds the config.

#### Connect Open Terminal
1. Generate a key with `openssl rand -hex 32`, set it as `OPEN_TERMINAL_API_KEY` in `.env`, and restart the stack (`make run`).
2. Go to Settings -> Integrations -> Open Terminal (the **Machines** section, not **Tools**) and click `+`:
   1. **URL**: `http://luna-open-terminal:8000` - the in-network container name and container port. `localhost` would point at the OpenWebUI container itself, so it never works here.
   2. **API Key**: the value from `.env`.
   3. **Auth**: leave it on `Bearer` - it is the only mode that also authenticates the terminal pane, desktop and streamed output websockets.
   4. **Advanced -> Chat Uploads**: leave it on `Filesystem`, so a file attached in chat is written into the terminal's working folder and the model opens it with its own tools.
3. Save, make sure the toggle next to the connection is on, and refresh the page. The `Access` button limits the machine to specific users or groups.
4. In a chat, click the cloud icon in the message input and select the machine. Multi-step shell work needs a model with strong native tool calling (`DEFAULT_FUNCTION_CALLING_MODE=native` is already set); small models fail at the loop even when they can emit a tool call.
5. Verify the network path from the OpenWebUI container: `docker exec luna-openwebui curl -s http://luna-open-terminal:8000/health` should print `{"status":"ok"}`. If it errors, the two containers cannot see each other on `home-lab-net`.
6. Confirm the loop with a prompt such as "what operating system are you running on?" - the model should run a command in the terminal and answer from its output.

**Making the terminal available to an automation:** [automations](https://docs.openwebui.com/features/automations/) run in the background and can drive the same machine.
1. Grant access first: the machine list in an automation editor only lists connections the account may use, so check the connection's `Access` grants. Non-admin users also need the `Features > Automations` permission (off by default) - enable it in Settings -> Groups, or leave it to admins.
2. Open User Menu -> Automations -> `+` -> Create manually, then under **Properties** pick the machine in the **Machine** list and, if the job should always start in the same place, fill in **Working Directory**. The run starts in that folder and runs commands there; leaving it empty starts in the machine's default folder.
3. If you would rather not set it per automation, set it once on the model: Workspace -> Models -> edit the model -> **Default machine** (the model's **Machine** capability is on by default). A machine picked in the automation editor overrides the model's.
4. Keep the work reproducible: agents write into the terminal's per-user home, so a scheduled job should use a fixed folder (and, for anything important, a small script committed there) rather than relying on whatever an earlier interactive session left behind.

Two limits to plan around: an automation gets the machine's command and file tools but **not** the user-shell tools, which belong to the interactive terminal pane; and an automation pointed at a coding agent (`<agent>/<model>`) needs a machine and always posts its result to a chat - that requires an agent CLI signed in inside the container, which this stack's `latest` image does not preinstall (the upstream `agents` image adds Codex and Claude Code). Runs execute with the automation creator's account, so the creator's access grants are what apply.

The terminal runs in multi-user mode (`OPEN_TERMINAL_MULTI_USER=true`), so each OpenWebUI user gets a separate home folder under `/home` and the file browser only shows their own files. This separates workspaces; it is not a boundary between users, see the Security section below.

### Tools

These tools are baked into the Open Terminal image as CLI commands with generated skills. Each tool lives in `luna/tools/<tool-name>/`; see [`tools/AGENTS.md`](./tools/AGENTS.md) for the conventions used to add more.

#### Smart Browser

The Open Terminal image includes a code-callable `smart-browser` CLI for browsing web pages as Markdown, including JavaScript-rendered single-page applications. The agent should call the installed command directly; **do not use `node smart-browser`** - `/usr/local/bin/smart-browser` is a wrapper that runs Node for you.

`smart-browser` reads `FIRECRAWL_API_BASE_URL` and `FIRECRAWL_API_KEY` from `/etc/smart-browser/smart-browser.env`; the entrypoint creates that file at container start from the values in `.env`, so no separate tool configuration is needed.

```bash
smart-browser tools --json
smart-browser help browse
smart-browser call browse '{"url":"https://www.browserscan.net/"}'
smart-browser call browse '{"url":"https://www.browserscan.net/"}' --raw
```

For code that needs to parse or filter the result before returning it to the model, call the CLI from Python (or Node) with `--raw`; the JSON response has the page Markdown in `data.markdown`:

```python
import json
import subprocess


def browse(url):
    result = subprocess.run(
        ["smart-browser", "call", "browse", json.dumps({"url": url}), "--raw"],
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(result.stdout)


page = browse("https://example.com")
print(page["data"]["markdown"][:2000])
```

**Skill for new and existing terminal users**

New per-user Linux accounts get the skill automatically from `/etc/skel/.agents/skills/smart-browser/SKILL.md`. Existing per-user homes in the `open-terminal-data` volume do not get it on image rebuild, so copy it for all existing users with:

```bash
docker exec -u root luna-open-terminal sh -c '
  for home in /home/*; do
    [ -d "$home" ] || continue
    install -d "$home/.agents/skills/smart-browser"
    install -m 0644 /etc/skel/.agents/skills/smart-browser/SKILL.md "$home/.agents/skills/smart-browser/SKILL.md"
    chown -R --reference="$home" "$home/.agents"
  done
'
```

To copy it for one specific Linux account (list accounts with `docker exec -u root luna-open-terminal ls /home`), replace `<username>` in:

```bash
docker exec -u root luna-open-terminal sh -c '
  home=/home/<username>
  install -d "$home/.agents/skills/smart-browser"
  install -m 0644 /etc/skel/.agents/skills/smart-browser/SKILL.md "$home/.agents/skills/smart-browser/SKILL.md"
  chown -R --reference="$home" "$home/.agents"
'
```

Alternatively, a user can generate it in their own Open Terminal session (no root needed):

```bash
mkdir -p ~/.agents/skills/smart-browser
smart-browser tools --skill ~/.agents/skills/smart-browser/SKILL.md
```

**Configure the skill in OpenWebUI**

1. Make sure the `luna-open-terminal` overlay image is built and running (`make build`, then `make run`) and the machine connection is enabled.
2. **Use the terminal-provided skill (automatic):** after refreshing Open WebUI, the skill from the machine appears in a chat's `$` skill picker and in the model skill manifest as `terminal:smart-browser` (requires Open WebUI to support skills from a connected terminal). Select it with `$` in a chat, or attach it to a model via **Workspace -> Models -> edit model -> Skills** if your version lists the terminal skill there. The model loads the skill with `view_skill` and then runs the `smart-browser` commands through the Open Terminal tools.
3. **Import it manually (alternative):** export the generated skill on the host, then import it in Open WebUI:

   ```bash
   docker exec luna-open-terminal cat /etc/skel/.agents/skills/smart-browser/SKILL.md > smart-browser-SKILL.md
   ```

   In Open WebUI go to **Workspace -> Skills -> Import** and upload `smart-browser-SKILL.md` (or click **Create** and paste its contents). The frontmatter fills in the skill name (`smart-browser` / "Smart Browser") and description. Save it and set its access as needed. Attach it to a model under **Workspace -> Models -> edit model -> Skills**, or invoke it per chat with `$`.
4. **Make sure the model has the terminal:** in chat, click the cloud/machine icon and select `luna-open-terminal`; use a model with native function calling enabled (`DEFAULT_FUNCTION_CALLING_MODE=native`).
5. **If you do not want to use skills**, add this to the model's system prompt or the chat instead:

   ```text
   In Open Terminal, use the `smart-browser` CLI to browse web pages:
   - `smart-browser call browse '{"url":"https://example.com"}'`
   - `smart-browser call browse '{"url":"https://example.com"}' --raw` to get JSON for parsing in code (`data.markdown` is the page content)
   Use this instead of requests, urllib, curl, or similar HTTP clients. It supports JavaScript-rendered SPAs. Only print the filtered result you need, not the full page.
   ```

The agent calls `smart-browser` directly through the Open Terminal shell/code tool; it does not need to know where the script lives or run `node` explicitly.

### Back-up

The configuration and data will be stored in the `openwebui-data` Docker volume and in the `openwebui` PostgreSQL database - so back this up.

The terminal workspace - every file an agent creates, including the per-user home folders - lives in the `open-terminal-data` Docker volume. Back that up too if the files matter. `make delete-volume` removes it together with `openwebui-data`.

Also back up the `.env` file (contains API keys and configuration).

### Security

Open Terminal is a remote command-execution service, so treat it accordingly. See the [upstream security policy](https://github.com/open-webui/open-terminal/blob/main/SECURITY.md) for the authoritative trust model; the points that matter for this stack:

- **`OPEN_TERMINAL_API_KEY` is a full-access credential.** Anyone holding it can run any command, read any file the service can reach, and install whatever they want. Treat it like a root password, keep it only in `.env`, and rotate it by changing the value and updating the connection in the UI.
- **The container ships passwordless `sudo`.** Reaching root *inside* the container is documented behaviour of the full image, and it is needed for runtime package installs. That root is confined to the container, not the host — but do not mount the Docker socket into this service, as that would hand it the host's daemon.
- **No host port is published.** Only `luna-openwebui` reaches it, over `home-lab-net`, and OpenWebUI proxies the browser traffic through the authenticated session. Do not add a `ports:` entry or a reverse-proxy route for `8000`; that would put an API key as the only barrier in front of command execution.
- **The sandbox shares `home-lab-net` and can read the crw key.** It can reach other containers on that network, including `datastore-sql:5432` and `datastore-memory:6379` (Redis/Valkey, which has no password in this lab). The service still has no `env_file`, so `POSTGRES_PASSWORD`, `WEBUI_SECRET_KEY`, `OPENAI_API_KEY` and other luna secrets do not enter its environment. The deliberate exception is `FIRECRAWL_API_BASE_URL` / `FIRECRAWL_API_KEY`: compose passes them to `luna-open-terminal` for `smart-browser`, and the entrypoint writes them to `/etc/smart-browser/smart-browser.env` (mode `0644`, readable by every per-user account in the container). Treat agents and terminal users as able to use the crw API key; its blast radius is limited to crw (the key is not the Camofox access key), but it is still a credential. If you want a hard boundary instead of good hygiene, attach `luna-openwebui` and `luna-open-terminal` to a dedicated docker network and drop `home-lab-net` from the terminal service, or remove the Firecrawl environment wiring/`smart-browser` tool.
- **Multi-user mode is not a security boundary.** `OPEN_TERMINAL_MULTI_USER=true` gives every OpenWebUI user their own Linux account and home folder, which keeps day-to-day work apart, but all users share one kernel, process list, network stack, CPU and memory, and root inside the container is reachable. Run it only where every user of this instance is equally trusted. For mutually untrusted users, the upstream answer is one container per user via [Terminals](https://github.com/open-webui/terminals), which requires an enterprise license.
- **Everything the agent reads reaches your model provider.** Files you attach, repositories you clone and pages the model fetches are copied into the LLM context. Treat terminal/web content as untrusted input — a prompt injected into a fetched page is an instruction your model may follow with shell access — and restrict the machine to specific users or groups with the connection's `Access` grants.
