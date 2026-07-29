# AGENTS.md — krpc-starter

Agent entry point for this monorepo. Humans start at [`README.md`](README.md); this file is the map
+ discipline for an AI coding agent. Read it before editing.

## What this is

A whole-stack krpc starter in one repo: a universal RN + Web **`frontend/`** and a contract-first
JDK 21 / Quarkus **`backend/`**, joined by a generated, committed TypeScript client. The backend
`*-api` interface is the whole-stack single source of truth; the frontend consumes a client
generated from it.

## Onboarding checklist (run once, first session in a fresh clone)

1. **krpc skill present & fresh?** The official krpc skill is vendored at `.claude/skills/krpc/`
   (Claude Code loads it automatically; other agents: read its `SKILL.md` first). It bundles the
   full authoring handbook `references/SPEC.md` — the SoT for krpc semantics — plus native-image /
   operations / MCP-bridge references. It is a snapshot of
   <https://github.com/martin1847/krpc/tree/dev/skills/krpc>; refresh when stale (trigger below):
   ```bash
   rm -rf .claude/skills/krpc \
     && git clone --depth 1 -b dev --filter=blob:none --sparse https://github.com/martin1847/krpc /tmp/krpc-up \
     && git -C /tmp/krpc-up sparse-checkout set skills/krpc \
     && cp -R /tmp/krpc-up/skills/krpc .claude/skills/krpc && rm -rf /tmp/krpc-up
   ```
2. **`rpcurl` installed?** The krpc debugging CLI (machine-JSON output, schema introspection,
   validation errors with field names — friendlier than raw curl for both humans and agents).
   Grab your platform binary + SHA256SUMS from
   <https://github.com/martin1847/krpc-crates/releases/latest>, then e.g.
   `rpcurl http://127.0.0.1:50051/bookshelf-server/Bookshelf/listBooks -d '{}'`.
3. **Toolchain sanity**: JDK 21 + Docker (backend), Node 20 + pnpm (frontend) — or skip the
   host setup entirely: `.devcontainer/` ships JDK 21 + Node 20 + pnpm, a default-deny egress
   firewall (blast-radius reduction for agent sessions, not a security boundary), and
   pre-wired git hooks. Then
   `docker compose -f backend/docker-compose.yml up -d` → `cd backend && ./gradlew build` →
   `cd frontend && pnpm i && pnpm typecheck`.
4. **Read the gates before touching code**: "Verification recipes" below — every gate has a
   negative probe; run one to see it bite.
5. **Install the push gates**: `git config core.hooksPath .githooks` — diff-scoped pre-push
   checks distilled from real findings (`docs/PR_SELF_CHECK.md` is the human/agent-side
   checklist; the `selfcheck` CI workflow re-runs the same script, so `--no-verify` only
   skips the local reminder).

**Standing trigger — whenever you bump the krpc version** (`backend/gradle.properties`
`krpcVersion`/`extRpcVersion`): re-run the skill refresh in step 1 in the same change — the
skill/SPEC snapshot must move together with the framework version it documents.

## Repository map

```
krpc-starter/
├── README.md, AGENTS.md, docs/         # human quickstart · this file · governance skeleton
├── .github/workflows/                  # frontend-ci · backend-ci · api-client-freshness · native-ci · secret-scan
├── k8s/                                # the deploy path: Deployment (probes/limits/DB-via-env) + Service. No DB, no helm/kustomize
├── frontend/                           # pnpm + Turborepo workspace root (pure Node, no JDK)
│   ├── apps/web/                        Next.js + react-native-web (owns web routing + the /backend + /krpc proxies)
│   ├── apps/mobile/                     Expo + expo-router (owns native routing)
│   ├── packages/app/                    cross-platform screens + 8 DS primitives (navigation via props)
│   ├── packages/api/                    the ONLY backend-access layer: transports + RpcResult envelope + Query
│   ├── packages/api-client/             GENERATED krpc client (committed; do not hand-edit — see guardrails)
│   ├── packages/core/                   pure logic (money/format), zero UI, unit-tested
│   └── packages/config/                 shared build/lint presets
└── backend/                            # Gradle root (JDK 21)
    ├── bookshelf-api/                    the CONTRACT: @RpcService interface + @Doc DTOs (whole-stack SoT)
    ├── bookshelf-server/                 the IMPLEMENTATION: RpcResult impl, MyBatis, Flyway V1, @QuarkusTest
    ├── fitness-tests/                    ArchUnit gate: three laws over the *-api bytecode
    ├── ts-gen/                           build-time TS client generator (krpc ext-rpc-gen)
    ├── scripts/gen-ts.sh                 generate + normalize + assemble @krpc-starter/api-client
    └── docker-compose.yml, db/init/      dev-only Postgres (isolated: project bookshelf-starter, host port 5435)
```

## Source of Truth — decision order

When two things disagree, resolve in this order:

1. **The krpc contract** — `backend/bookshelf-api/**` (`*-api` interface + DTOs). The whole-stack
   data shape. Everything downstream (server impl, generated TS client, frontend screens) derives
   from it.
2. **The generated client** — `frontend/packages/api-client/**` is a *projection* of (1), never an
   independent truth. If it disagrees with the contract, regenerate it (never hand-edit).
3. **This file + `README.md`** — repo-level conventions.
4. **`docs/`** — governance skeleton (ADRs, module notes) if/when populated.

## Unified command surface

Frontend (from `frontend/`, pure Node):

| Command | What it gates |
| --- | --- |
| `pnpm typecheck` | tsc across every package/app |
| `pnpm lint` | eslint |
| `pnpm test` | vitest (`packages/core`, `packages/api`) |
| `pnpm mutation` | **assertion strength** — Stryker mutates the pure logic and re-runs the suite (~5s); per-file undetected-mutant ratchet |
| `pnpm depcruise` | architectural boundaries (only `packages/api` may reach the backend) |
| `pnpm ds:check` | design-token drift (runtime `theme.ts` ↔ tailwind tokens) |
| `pnpm dev:web` / `pnpm dev:mobile` | run the web / native app |

Backend (from `backend/`, JDK 21 + Docker):

| Command | What it gates |
| --- | --- |
| `docker compose up -d` | dev Postgres (host :5435) |
| `./gradlew build` | compile + @QuarkusTest + ArchUnit fitness laws + observability import guard |
| `./gradlew :bookshelf-server:quarkusDev` | run the server (gRPC :50051 + agent/MCP HTTP :8080) |
| `bash scripts/gen-ts.sh ../frontend/packages/api-client` | regenerate the committed TS client |
| `./gradlew japicmp` | API-compat gate (standalone; wire into CI post-graduation — see README) |
| `docker build -t starter/bookshelf-server:dev -f Dockerfile .` | the deployable JVM image (multi-stage → UBI9 JRE 21, non-root uid 185). Runs **no tests** by design — `backend-ci` owns those; an image build that looked like a test gate but ran zero tests is the worse failure |
| `docker run --rm -p 8080:8080 -p 8081:8081 -p 50051:50051 -e QUARKUS_DATASOURCE_JDBC_URL=… -e QUARKUS_DATASOURCE_USERNAME=… -e QUARKUS_DATASOURCE_PASSWORD=… starter/bookshelf-server:dev` | run that image against an **external** Postgres (the image bundles no DB). Probe it at `/q/health/live` + `/q/health/ready` — same paths `k8s/deployment.yaml` uses |

## Verification recipes (with negative probes)

Every gate here is *live* — prove it by making it fail, then reverting:

- **api-client freshness.** `cd backend && bash scripts/gen-ts.sh ../frontend/packages/api-client`
  then `git diff --exit-code -- frontend/packages/api-client` → clean. Negative probe: change one
  character in a `frontend/packages/api-client/src/*.ts` file → `git diff` is non-empty (gate red) →
  `git checkout` it → clean again. (The generator normalizes out timestamps + validation decorators
  so a clean regenerate is deterministic.)
- **ArchUnit fitness laws (backend).** `./gradlew :fitness-tests:test` is green. Negative probe:
  change `Integer priceCents` → `double price` in `BookDetail` → R1 (boxed) + R2 (no float money)
  go red → revert.
- **Dependency boundaries (frontend).** `pnpm depcruise` is green. Negative probe: import
  `@krpc-starter/api-client` (or a bare `fetch`/`axios`) from a screen in `packages/app` → the
  `data-access-only-in-packages-api` rule fails → revert.
- **DS drift.** `pnpm ds:check` is green; change a hex in `packages/app/src/features/theme.ts`
  without the tailwind token → red.
- **No arbitrary Tailwind values.** `pnpm lint` is green. Negative probe: add
  `className="text-[13px]"` to any component → `no-restricted-syntax` fails → revert. Fix
  pattern: extend a token (`tailwind.config.cjs`, mirror in `theme.ts`), never inline a value.
- **Assertion strength (mutation).** `cd frontend && pnpm mutation` → green (~5s; 130 mutants over
  `packages/core` + the `packages/api` envelope; `rpc.ts`/`trace.ts` are untested today and
  excluded — no other gate stands behind them either, so they are inclusion candidates the day
  they get tests). Coverage says a line RAN; this says an assertion would NOTICE if it changed —
  the failure mode that dominates machine-written tests (80.2% of agent test patches are weak- or
  no-oracle, arXiv:2606.18168), and the honest signal for a perpetually-green suite. The break
  condition is a **per-file, zero-slack ratchet on the undetected-mutant COUNT**
  (`frontend/scripts/check-mutation-floors.mjs`): the project-wide percentage moves only ~1.5
  points when a real assertion dies, so it would stay green. Every status other than
  `Killed`/`Timeout` counts as undetected — `// Stryker disable` cannot buy silence. Negative
  probes (ran 2026-07-29): (①) delete `it('keeps the sign for negatives')` from
  `packages/core/src/money.test.ts` → `money.ts` 0 → 2 undetected → red → revert → green;
  weakening that one `expect(...).toBe('-1.50')` to `.toBeTruthy()` does the same. (②) add
  `// Stryker disable next-line all` in `money.ts` → 7 Ignored mutants counted as undetected → red.
  (③) drop the `!packages/api/src/trace.ts` exclusion → the now-mutated file is unregistered → red.
  When a survivor is real, fix the test; raising a recorded count is a REQUIRE-APPROVAL change
  (this file's Protected paths). `.stryker-tmp/reports/mutation.html` shows exactly which mutant
  lived (CI uploads it on failure).
- **Deploy path (container + k8s probes).** The claim this gate defends is narrow and worth stating:
  *liveness and readiness are not the same signal, and the manifests say what the image does.*
  ```bash
  cd backend && docker build -t starter/bookshelf-server:dev -f Dockerfile .     # → 425MB image
  docker run -d --name bookshelf-app --read-only --tmpfs /tmp -p 18080:8080 -p 18081:8081 \
    -e QUARKUS_DATASOURCE_JDBC_URL='jdbc:postgresql://host.docker.internal:5435/bookshelf' \
    -e QUARKUS_DATASOURCE_USERNAME=bookshelf -e QUARKUS_DATASOURCE_PASSWORD=bookshelf_dev \
    starter/bookshelf-server:dev
  curl -fsS http://127.0.0.1:18081/q/health/live    # → {"status":"UP"}
  curl -fsS http://127.0.0.1:18081/q/health/ready   # → UP + "Database connections health check"
  ```
  Note the ports: probes are on **8081** (Quarkus), the krpc gateway is on **8080** — see the
  "HTTP port split" block in `application.properties` for why they cannot share.
  `--read-only --tmpfs /tmp` mirrors `readOnlyRootFilesystem: true` in the Deployment, so the
  manifest's security context is exercised locally rather than discovered in a cluster.
  **Negative probe (ran 2026-07-29, against a throwaway Postgres so no shared dev DB was harmed):**
  `docker stop <pg>` → within ~6s `/q/health/ready` returns **503** `DOWN`
  (`validation check failed for the default DataSource`) while `/q/health/live` stays **200** and
  the container keeps `running=true restarts=0`; `docker start <pg>` → readiness back to 200. That
  asymmetry IS the gate: if the datasource check ever leaks into liveness, a single Postgres blip
  turns into a cluster-wide restart storm, and this probe is what catches it. (Second probe, on the
  manifests: change `readinessProbe:` to `readinessProbes:` → kubeconform reports
  `additional properties 'readinessProbes' not allowed` → revert.)
  Manifest validation — `kubectl apply --dry-run=client -f k8s/` needs a reachable API server even
  for a *client* dry-run (it resolves kind→resource via discovery), so it is not an offline gate.
  The offline equivalent, no cluster and nothing installed on the host:
  ```bash
  docker run --rm -v "$PWD/k8s:/manifests:ro" ghcr.io/yannh/kubeconform:latest \
    -strict -summary -kubernetes-version 1.31.0 /manifests    # → Valid: 2, Invalid: 0
  ```
- **Secrets.** `gitleaks git --config .gitleaks.toml .` over full history → clean.
- **Selfcheck push gates.** `bash .githooks/pre-push --range origin/main..HEAD` → clean on a
  clean branch. Negative probes: (①) edit one char in `frontend/packages/api-client/src/*.ts`,
  commit → BLOCKED; (③) add `db/migration/V1__probe.sql` (V1 exists on baseline), commit →
  BLOCKED; (④) commit a file with >1500 added lines → BLOCKED; revert all. (②)
  contract-without-regen prints a WARN only — the api-client-freshness gate is the arbiter.
- **Egress firewall (inside the dev container).** `curl -m 5 https://example.com` → must fail;
  `curl -m 5 https://api.github.com` → must succeed (positive control).

## Generated & protected paths

Explicit path classes, so an agent never has to guess what it may touch. (The
AGENTS.md spec has no section for this yet; this repo declares it anyway.)

| Class | Paths | Rule |
| --- | --- | --- |
| **Generated** | `frontend/packages/api-client/**` | Read to review; never hand-edit — regenerate (`gen-ts.sh`). Hook ① + freshness CI enforce. |
| **Machine-managed** | `frontend/pnpm-lock.yaml` | Never edit or read into context (~100k+ tokens of noise); `.claude/settings.json` denies reads. Change it only via `pnpm`. |
| **Protected** | `.githooks/**`, `.github/workflows/**`, `.devcontainer/init-firewall.sh`, `frontend/stryker.config.mjs`, `frontend/vitest.mutation.config.ts`, `frontend/scripts/check-mutation-floors.mjs` | Changes require explicit human approval in the PR description. These are gate *control planes* — an agent can turn a gate off by editing the thing that runs it (narrowing a `mutate` glob, raising a recorded undetected count, deleting a CI step) far more easily than by fixing the code. Weakening a gate is a REQUIRE-APPROVAL change; say in the PR which gate moved and why. Local hooks are agent-writable by nature — that is WHY the `selfcheck` CI re-runs the same script server-side. |

## Generated-artifact guardrails

- **`frontend/packages/api-client/` is generated. Never hand-edit it.** To change the client, edit
  the contract (`backend/bookshelf-api/**`) and rerun `gen-ts.sh`. The freshness CI gate will fail a
  hand-edit or a stale client.
- The generator output is **deterministic** by design: `gen-ts.sh` strips the per-run timestamp
  headers and the class-validator validation decorators (a TS client needs neither — the field shape
  is the contract; validation is the server's job). If you change what the generator emits, keep it
  deterministic or the freshness gate flaps.
- **Contract changes are the high-risk axis.** Editing a `*-api` interface / DTO changes the
  whole-stack shape at once (server impl + generated client + every consuming screen). After such a
  change: regenerate the client, rebuild the backend, and re-run the frontend typecheck — all three.
- The frontend backend-access boundary is enforced: business code (screens, apps) imports
  `@krpc-starter/api` only, never `@krpc-starter/api-client` or a raw HTTP client. `packages/api`
  owns the transports (`bookshelf.ts` → local backend agent gateway; `rpc.ts`/`transport.ts` → the
  Hello MCP demo).

## The five krpc rules (that bite first)

Applied in context in `BookshelfService` / `BookshelfServiceImpl` javadoc. The tool-agnostic
handbook is the krpc `SPEC.md`; this is the trigger list.

1. **Method signature** — every method is `RpcResult<Dto> m(OneDto)` or `m()`: the return type is
   always `RpcResult<…>` and there is at most one parameter. Break either and krpc *silently drops*
   the method (no startup error). Merge multiple inputs into one request DTO.
2. **RpcResult envelope** — `code` 0 = OK, `>0` = business error (never negative); `data` is present
   only when `code==0`. Build with `RpcResult.ok(data)` / `RpcResult.error(code,msg)`.
3. **Soft vs hard errors** — business failures *return* `RpcResult.error(...)` (see `getBook`: bad id
   → INVALID_ARGUMENT, missing → NOT_FOUND). Only system/validation/unexpected errors *throw*.
4. **Boxed DTO fields** — scalar DTO fields are boxed (`Integer`/`Long`/`Boolean`), never primitives:
   JSON is serialized NON_NULL, so a primitive can't distinguish "absent" from its zero value. Money
   is integer minor units — `Integer priceCents`, never a float (ArchUnit R2 enforces it).
5. **@UnsafeWeb** — TYPE-level `@UnsafeWeb` makes a service browser/frontend-reachable over the HTTP
   gateway; without it it stays server-to-server. Method-level `@UnsafeWeb.AgentTool` marks the MCP
   tool subset (here `getBook` + `listBooks`, not `countBooks`) exposed at `POST /mcp` when the
   server runs with `KRPC_MCP=true`.
