# krpc-starter

> Working name — pick your own when you fork this.

**One Java interface → gRPC + MCP tools + typed clients.** krpc-starter is a whole-stack starter
for [krpc](https://krpc.tech) built for **agent-era service development**: you write one
contract-first Java `*-api` interface and it becomes, at once, a gRPC service, a browser/agent-
reachable HTTP gateway, an **MCP tool surface** an LLM can call, and a generated, committed
TypeScript client — protobuf-free, with no hand-written client. This is a **contract-first agent
backend**: the *contract* is the single source of truth, and the server impl, MCP tools, typed
client, and frontend screens all derive from it.

The `bookshelf` example proves it end to end. The same `BookshelfService` interface serves gRPC
on `:50051`, answers the frontend over the HTTP agent gateway, and — with `KRPC_MCP=true` —
exposes a curated MCP tool subset (`getBook`, `listBooks`) at `POST /mcp` that any MCP client or
LLM can discover and call, while `countBooks` deliberately stays off the tool surface. That is
**agent-native RPC**: your service interface *is* the tool surface, so shipping an **MCP gateway
microservice** is a build output, not a bespoke integration. It's a working template for
**multi-agent-era server-side / microservice development** — an **agent-OS-era coding
architecture** where the primary caller may be an autonomous agent, not just a browser.

The repo pairs that backend with a universal React Native + Web frontend, in one monorepo,
connected by a **generated, committed TypeScript client**, so the whole loop is learnable in one
clone — the *contract* is the single source of truth, and the frontend consumes a client
generated from it.

- **`frontend/`** — a universal RN + Web app (iOS / Android / mobile web). One codebase renders on
  native (Expo) and web (Next.js + react-native-web), sharing screens, a design system, and a single
  backend-access layer. pnpm + Turborepo.
- **`backend/`** — a JDK 21 / Quarkus krpc service. One example domain, `bookshelf`, walks the full
  workflow: **contract (SoT) → implementation → generated TS client → fitness gates → native**.

The two halves meet at the krpc contract: the backend's `*-api` Java interface is the whole-stack
source of truth, and `backend/scripts/gen-ts.sh` generates the TypeScript client the frontend's
List/Detail screens consume. A CI gate keeps the committed client in lock-step with the contract.

---

## Quickstart (about five minutes)

Prerequisites: **JDK 21**, **Docker**, **Node ≥ 20**, **pnpm ≥ 9** (`corepack enable` or
`npm i -g pnpm`).

### 1. Start the backend

```bash
cd backend

# Dev Postgres — isolated: project `bookshelf-starter`, host port 5435 (never collides with
# another local Postgres). Tables are Flyway's job at app startup.
docker compose up -d

# Run the server in dev mode (gRPC :50051 + plain-HTTP agent/MCP gateway :8080). The %dev profile
# reads a throwaway dev DB password from application.properties — no env needed locally.
./gradlew :bookshelf-server:quarkusDev
```

Sanity-check the agent HTTP gateway (the path the frontend calls):

```bash
curl -X POST http://127.0.0.1:8080/agent/invoke -H 'Content-Type: application/json' \
  -d '{"service":"Bookshelf","method":"listBooks","input":{}}'
# → {"code":0,"data":{"list":[ ...four seeded books... ]}}
```

### 2. Start the frontend

```bash
cd frontend
pnpm install

# Web (Next.js + react-native-web) — http://localhost:3000
pnpm dev:web

# Native (Expo) — press i / a for iOS / Android, or scan the QR with Expo Go
pnpm dev:mobile
```

Open **http://localhost:3000**:

- The **Catalog** tab (`/catalog`) is the list/detail template. It calls the **local backend**
  through the generated Bookshelf client and renders the four seeded books; tap one for the detail
  screen. The web app reaches the backend via a same-origin proxy (`/backend/*` →
  `localhost:8080`, see `frontend/apps/web/next.config.mjs`) to avoid browser CORS.
- The **Home** tab is a **zero-backend** demo: it calls `HelloService.hello` on the public krpc
  sandbox `demo.krpc.tech`, so it works even if you skip step 1.

> If the Catalog screen shows *"Could not load books… Is the backend running?"*, the backend from
> step 1 isn't up (or Postgres isn't healthy yet).

#### Reaching the dev backend from a device or emulator

The default backend host is `http://localhost:8080` (`frontend/packages/api/src/bookshelf.ts`),
but "localhost" means a different machine depending on where the native app runs:

- **iOS Simulator** — shares the host's network namespace, so the default just works.
- **Android Emulator** — `localhost` resolves to the emulator itself, not your dev machine. Point
  it at the emulator's host-loopback alias:
  `EXPO_PUBLIC_BACKEND_HOST=http://10.0.2.2:8080 pnpm dev:mobile`
- **Expo Go on a physical device** — the device is on your LAN, not the dev machine. Use your dev
  machine's LAN IP:
  `EXPO_PUBLIC_BACKEND_HOST=http://192.168.x.x:8080 pnpm dev:mobile`

The Home tab's `EXPO_PUBLIC_KRPC_HOST` (default the public `demo.krpc.tech` sandbox, see
`frontend/packages/api/src/transport.ts`) follows the same rule if you self-host that sandbox.

---

## The whole-stack contract seam

The backend `*-api` interface (`backend/bookshelf-api/…/BookshelfService.java`) is the **single
source of truth** for the data shape. From it:

- **`backend/scripts/gen-ts.sh`** runs krpc's generator (`ext-rpc-gen`) over the contract and
  assembles the `@krpc-starter/api-client` TS package.
- That package is **committed** at `frontend/packages/api-client/` and imported by the frontend's
  backend-access layer (`frontend/packages/api`), which injects a krpc HTTP transport.
- A CI gate (`api-client-freshness`) **regenerates and diffs** it on every PR — if the contract
  changes and the client isn't regenerated (or someone hand-edits the generated client), the build
  fails. The generator output is deterministic (timestamps + validation decorators are normalized
  out), so a clean regenerate is a no-op diff.

Regenerate the client after editing a contract:

```bash
cd backend && bash scripts/gen-ts.sh ../frontend/packages/api-client   # then commit the result
```

---

## Checks

Frontend (pure Node, no JDK):

```bash
cd frontend
pnpm typecheck   # tsc across every package/app
pnpm lint        # eslint
pnpm test        # vitest (packages/core, packages/api)
pnpm depcruise   # architectural boundaries (only packages/api may reach the backend)
pnpm ds:check    # design-token drift gate
```

Backend (JDK 21 + Docker):

```bash
cd backend
docker compose up -d
./gradlew build  # compile + @QuarkusTest against Postgres + the ArchUnit fitness laws + import guard
```

---

## Platform support

| Target | Supported | How |
| --- | --- | --- |
| iOS / Android | ✅ | Expo (`frontend/apps/mobile`) |
| Mobile / desktop web | ✅ | Next.js + react-native-web (`frontend/apps/web`) |
| WeChat in-app browser (H5) | ✅ | It's just mobile web — the `apps/web` build runs inside WeChat's WebView |
| **WeChat Mini-Program** | ❌ | **Not supported.** Mini-Programs run in a different runtime (no DOM, no react-native-web), so this stack does not target them. If you need a Mini-Program, use a framework built for it such as [Taro](https://taro.jd.com/) as a separate target. |

> Web in the browser is served by the Next.js app (`frontend/apps/web`), not by Expo's own web
> target: `frontend/apps/mobile` only ships iOS/Android, and running `expo start --web` from it is
> not supported — the same-origin backend proxies (`/backend/*`, `/krpc/*`) only exist in
> `apps/web`'s `next.config.mjs`, so Metro's web bundle can't reach the backend.

---

## Graduation path — growing out of the starter

This monorepo is deliberately a single repo so the whole stack is learnable in one clone. As a real
product grows, the seams here are where you split:

1. **Split the repos.** Move `frontend/` and `backend/` into their own git repos. Each is already a
   self-contained root (its own toolchain, CI, `.gitignore` roots). When you do, the backend's
   **`japicmp` API-compatibility gate** (shipped as a standalone `./gradlew japicmp` task) becomes
   wire-able into CI — its git-worktree baseline mechanism assumes the gradle root *is* the git root,
   which holds once the backend stands alone.
2. **Publish `@krpc-starter/api-client` to a registry.** In the monorepo the client is a committed
   workspace package + a freshness gate. Once the repos split, publish it from the backend's CI
   (`scripts/gen-ts.sh` already writes a `publishConfig`; set `NPM_REGISTRY`) and have the frontend
   depend on a versioned release instead of the workspace copy. The contract version
   (`gradle.properties: apiClientVersion`) becomes the client's published version.
3. **Add auth + a gateway.** The frontend auth seam is documented in
   `frontend/apps/web/lib/errors.ts`; the backend puts auth + rate-limiting in front of the krpc
   gateway (see the `@UnsafeWeb` notes). Neither is implemented here — the starter is a public,
   read-only demo.
4. **Wire deployment.** `backend/.github/workflows` ship a native-image build with the registry-push
   stage left as a commented placeholder; fill in your registry + a secret.

---

## Versions

| Component | Version |
| --- | --- |
| Node | ≥ 20 |
| pnpm | ≥ 9 |
| JDK | 21 |
| Quarkus | 3.33.2 |
| krpc | 1.1.1 |
| ext-rpc | 1.0.5 |
| ext-mybatis | 1.0.2 |

Backend artifacts resolve from Maven Central; the frontend from the npm registry. `com.example`
(backend package) and the `@krpc-starter` npm scope are placeholders — rename them for your project.

---

## For AI agents

Working in this repo with an AI coding agent? Start at **[`AGENTS.md`](AGENTS.md)** — repository map,
the contract-is-SoT decision order, the unified command surface, verification recipes (including the
gate negative-probes), generated-artifact guardrails, and the five krpc rules that bite first.

The official **krpc skill comes pre-installed** at [`.claude/skills/krpc/`](.claude/skills/krpc/SKILL.md)
(Claude Code picks it up automatically; it bundles the full krpc `SPEC.md` handbook). Upstream:
<https://github.com/martin1847/krpc/tree/dev/skills/krpc>.

## License

Add your license of choice (e.g. MIT) before publishing.
