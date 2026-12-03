# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

My Voice is a multi-brand copy generation engine: a React SPA at the repo root and an
Express + Prisma + PostgreSQL API under `server/`. It takes a brand DNA profile (brief) and
produces channel-specific ad copy across 16 channels (Meta Ads since 2026-11-23, Google Recursos since 2026-11-25), then routes it through an internal
library and a client approval portal.

Codebase language: **code and comments are in Spanish** (user-facing strings, error messages,
and most comments). Match that when editing.

**The platform is for Colombia: no rioplatense voseo, ever.** Every text the team reads — screens,
buttons, notices, emails, errors, `novedades.ts`, the Guía, the `.pen` frames — and every instruction to the
models addresses the user as **tú** («Revisa la sábana», «Elige los medios», «¿Puedes…?»), never «Revisá»,
«Elegí», «podés» or «Decilo» (Gerardo, 2026-11-17). The brand's `VOS` treatment stays, as **paisa voseo**: it is
what a brand may choose for its copy, not the platform's language.

## Commands

Two separate npm projects. Root = frontend, `server/` = API.

```bash
# Frontend (root)
npm run mapa           # code map (Graphify, local, no AI) → docs/ecosistema/tecnico/dependencias-entre-modulos.md; run before each session log
npm run dev            # Vite on :3000, proxies /api → localhost:3001
npm run build          # Vite production build — does NOT typecheck
npm run preview

# Backend (server/)
npm run dev            # tsx watch on :3001
npm run build          # tsc → server/dist
npm run prisma:generate
npm run prisma:migrate
npm run seed           # base workspace + admin; requires SEED_ADMIN_PASSWORD
npm run seed:lobueno   # full LoBueno mock brand (fixture in shared/lobuenoBrand.ts)
npm run seed:capacitacion  # resets the «LoBueno · Capacitación» workspace; needs CAPACITACION_PASSWORD
npm run smoke          # one real generation against the live provider — costs money
npm run backfill:tenancy      # dry-run; `-- --apply` to write
npm run backfill:telemetria   # fills cost/tokens on historical rows from outputJson
npm run backfill:slots        # infers slot/slotLabel on saved copy (heuristic)
npm run backfill:adn          # brand DNA columns → SeccionAdn + version 1; lists what changes for each submarca
npm run recrypt:keys          # encrypts any aiApiKey still stored in plaintext
npm run superadmin            # lists super admins; `-- <email> [--quitar] --apply` names one (decision 27)
npm run cdm:canales           # loads the 14 My Voice channels into a workspace's CDM library, each in its class's medium (decision 29); `-- <slug> --apply`
#                              in production: `[APLICAR=1] bash deploy/cdm-canales.sh <slug>…` (disposable Node on the backend's network)
npm run cdm:importar          # loads a medium's spec sheet (JSON) into a workspace's CDM library; `-- <slug> <json> --apply`
#                              in production: `[APLICAR=1] bash deploy/cdm-importar.sh <json in the repo> <slug>…`
npm run plataforma            # lists workspaces; `-- <slug> --encender|--apagar --apply` flips the process frame (F0)
npm run verify:isolation      # cross-tenant isolation suite; needs the API running
npm run verify:resiliencia    # retry/backoff/timeout against a fake client; spends no API credit
npm run verify:adn            # layered DNA end to end against a throwaway DATABASE_URL (CI runs it)
npm run verify:calidad        # copy quality vs the writing manual, judged per rule — SPENDS CREDIT; `-- --plan` doesn't
npm run calidad:caso -- <dnaProfileId>   # exports a real case to server/.calidad/ (gitignored: client data)
```

The writing scripts (`backfill:*`, `recrypt:keys`, `plataforma`, `superadmin`, `cdm:importar`, `cdm:canales`) are **dry-run by default** and only
write with `-- --apply`, inside a single transaction.

**Typechecking is the only gate, and it takes three commands.** `npm run build` uses esbuild
and strips types without checking them, so type errors ship silently. Each project is checked
with the config it actually compiles with — the root tsconfig `exclude`s `server/`, because it
used to check the server with `moduleResolution: bundler` while the server emits NodeNext/CJS:

```bash
npx tsc --noEmit                                  # frontend
cd server && npx tsc --noEmit                     # server/src (strict)
cd server && npx tsc --noEmit -p tsconfig.scripts.json   # + scripts/ and prisma/ (strict)
```

Run the three before considering any change done. The root config is **not** `strict` yet:
React types are installed so the component tree is really checked, but turning on `strict`
raises far more errors than one sitting can pay, and has its own ticket (roadmap E2).
A gate that certifies green over code it does not read is worse than no gate — if you touch
the tsconfigs, verify with a probe file containing deliberate errors that the files you expect
are actually being read (`npx tsc --noEmit --listFiles`).

There are **no unit tests**, but there is CI: `.github/workflows/ci.yml` runs four jobs on every
push — the three type gates plus both builds (with a deliberate-error probe that fails if the
frontend gate stops reading files) and the module-boundary rule (`npm run fronteras`: the common
part must not import a module, nor a module another — Producción is its own module since F0c and may read
My Voice's channel specs only as counted contract debt, never the reverse — files are assigned in `scripts/mapa/modulos.json`,
see `docs/ecosistema/tecnico/spec-plataforma.md` § 2.1), `verify:resiliencia`, and `verify:isolation` against a
Postgres service container plus a `migrate diff` drift check. A fourth job checks that the
links between `CLAUDE.md` and `docs/*.md` resolve. Nothing in CI touches production or spends
AI credit. `verify:isolation` is the closest thing to an integration suite; run locally it
needs a running API and a throwaway database.

## Architecture

### Generation pipeline (`server/src/services/openaiService.ts`)

One request fans out through five LLM stages. Understanding this file plus `channels/` is the
fastest way to understand the product.

```
directorService   → CampaignSpine (concept, key message, angles) — one call per generation
  ↓ buildBrief()
per channel, concurrency-capped at 5 by an in-file semaphore:
  writer          → raw JSON variations (channel spec drives slots and budgets)
  validators.ts   → deterministic checks: char/word budgets, prohibitions, voseo
  criticService   → editorFlags per variation
  fixerService    → rewrites only flagged variations, then re-validates; a second pass
                    (acortarLosLargos) asks for 3 shorter versions of whatever is still
                    over its max and keeps the first one that fits — counted by code
  ↓
superCritic       → CoherenceReport across all channels
```

**The form of address is the brand's choice** (`server/src/comun/adn/tratamiento.ts`,
`Client.tratamiento`: TU | VOS | USTED, a submarca without one takes its confirmed mother's). It
reaches the writer, the director's locale block, the deterministic check (`tuteoHits`, now «wrong form
of address»), the critic's `tuteo-violation` and the fixer's conversion table. Until 2026-11-05 voseo
was guessed from words like «Medellín» or «tutear» in the DNA and the critic flagged every «tú» as an
error, so a brand asking for «tú» got «vos». With no choice, the country default rules (usted in
Colombia) and nothing is flagged.

**The writing manual is universal** (`services/oficio.ts`, from Buentipo's feedback of 2026-10-26): it
enters the writer and director prompts (cacheable prefix, identical for every brand), its regex-checkable
rules run in `validators.ts` (`oficioHits`: «¿sabías que…?», «de inmediato», the brand repeated in the
headline of a piece that carries the logo…), and the critic has six craft flags. The fixer rewrites hard
violations **and** craft flags, including `generic` — before 2026-10-27 «generic» was only displayed. Brand
specifics (voice, prohibitions) stack on top of the manual, never replace it. `verify:calidad` measures it.
**The AI suggests, the team decides**: the engine must not add strategic decisions of its own (a semantic
field, a concept, a tone). Those become brief fields the team fills, with an optional «Sugerir» — see
`docs/v2/prd-proceso-de-campana.md`. Today's spine still invents concept (when empty), key message, tone,
hero CTA and angles: that is the debt v2 pays.

**Who may generate** (2026-11-23): OWNER/ADMIN or the `COPY` team function for the brand — `buildGenerationContext`
calls `exigirPaso(tenant, 'COPY', clientId)`, strict (no observe mode), because generating spends credit. **Every copy answers a request**
(decision 36, 2026-11-30): with `plataformaPorProcesos` on there is no «Generar suelto» — `exigirPedido` makes
`generate`/`generate-stream`/`regenerate-channel` require `params.lineaDePlanningId` (an approved sábana line of the brief's
campaign, same channel), and the `generator` screen is `soloSinProcesos`. The old frame keeps Generar.

`generateCopyWithOpenAI` and `streamGenerateCopyWithOpenAI` are two wrappers over the same
`runGeneration`; the streaming one emits SSE `StreamEvent`s and is what the UI uses. A channel
that exhausts its retries emits `channel-error` (with `terminal`/`codigo`/`intentos`) and is
dropped from the result; `components/FailedChannelsPanel.tsx` offers to regenerate just those.
Retry, backoff and timeouts live in `aiClient.ts` — see below.

### Channel specs (`server/src/channels/`)

`specs/*.ts` are the source of truth for what each channel produces: `SlotSpec` defines slot
id, label, **`porPieza`** (how many texts of that slot ONE piece carries — 1 almost always, 10 short
titles in a Google Ads ad), **`zona`** (`pieza` | `copyOut` | `indicacion`) and the char/word budget.
`registry.ts` maps the `Platform` enum value (e.g. `"Instagram Post"`) to its spec;
`specParaGeneracion` drops `legado` slots (kept only to label old saved copy) and, for the carousel,
keeps `slide1`…`slideN`. `promptBuilder.ts` turns a spec + brief into the system/user prompts.
Changing a char limit means editing the spec, not a prompt. The one exception is a CDM request (F4): its line sends
`textosDelPedido` (which slots the piece carries and their max, from the placements chosen in CDM), and
`specParaGeneracion` narrows the spec with it — so prompt, validators and fixer all see the request's lengths. Meta Ads'
six master pieces come from the Meta sheet (`cargarPlanilla` sets `canal: 'Meta Ads'`), not from `cdm:canales`.
Google's 24 and DV360's 27 (2026-11-25, `docs/ecosistema/cdm/biblioteca/google.md`) come from the format validation sheet via
`scripts/cdm-desde-validacion.cjs`: the sheet carries an explicit `Pieza`, an `En la pieza` column (in-art texts, an assumption) and a `Textos` column with counts
(«Título (3-15): 30» → `repeticiones`), and its `canal` is `Google Recursos` — one **mixed** channel (`ChannelSpec.mixto`:
the format decides whether there is a design piece) whose slots a request narrows in length *and* count
(`textosDelPedido.porPieza`; `soloSiSePide` slots only appear when requested). Search with extensions (2026-11-30): «Anuncio de búsqueda» (channel `Google Ads`, set per row with the sheet's `Canal`
column) has one placement per extension, and the extensions are `soloSiSePide` slots of `googleAds.ts`, so a line asks
only for the ones Planning picked. Nothing in that sheet was validated: the team
validates each placement in the Biblioteca (`Ubicacion.revision` VALIDADA | CON_OBSERVACION with a note, `PUT /cdm/biblioteca/ubicaciones/:id/revision`,
Planning or admin); a new version inherits the review of every placement that did not change. **Placements are chosen explicitly**
(2026-12-02): a sábana line whose format has several placements cannot be sent (`enviarPlanning` 409) until it picks them; each
placement shows its lengths and the request says which one sets each max (`quienFijaElLargo`, the shortest wins). Old sent or approved
lines with an empty list still mean «all». A text in zona PLATAFORMA (`copyOut`) is the **caption** — what goes in the post, not in the
art — and every screen groups it apart from the art with `zonaPlataforma(social)` (`constants.ts`): «Caption · va en la publicación»
for social media, «Va en la plataforma, no en el arte» elsewhere (Google, Meta Ads), keeping each platform's own name for each text.

**A generation is one medium and a number of pieces** (`docs/plan-piezas-por-medio.md`, since
2026-11-05): «5 carruseles de 6 slides». The director makes one angle per piece; `runGeneration`
splits the pieces into batches of ≤45 texts per writer call; each text carries `piezaIndex` and a
`conjuntoId` shared by its piece, which `SavedVariation` persists. Copy groups and approves by
`conjuntoId`, Producción proposes one piece per `conjuntoId` with its texts in order, and the audit
skips the copy out (it is not in the image). Before that, `count` meant «how many alternatives», and
the carousel treated its slides as alternatives of one «Slides 2-6» slot.

Four channels emit production-instruction slots rather than publishable copy
(`visualBrief`, `animationBrief`, `structure`, `production`).

### Provider abstraction (`server/src/services/aiClient.ts`)

All four providers (openrouter/openai/anthropic/gemini) are driven through the OpenAI SDK by
swapping `baseURL`. Per-provider quirks are centralized here and detected from the client's
`baseURL`, so call sites stay clean: Anthropic rejects `response_format: json_object`, needs
an explicit `cache_control` breakpoint for prompt caching and an `anthropic-version` header,
and newer Claude models reject sampling params. `DEFAULT_MODELS` / `MINI_MODELS` set
production cost — the file documents why they must not be changed casually.

This file also owns resilience: `chatCompletionConRetry` is the **only** call site of
`chat.completions.create` in `server/src` (keep it that way), with exponential backoff +
equal jitter, honoring the provider's `retry-after`, a per-call timeout and per-channel /
per-generation time budgets (`TIEMPOS`, `REINTENTOS`, overridable by env). `clasificarError`
checks the terminal error *code* before the HTTP status, so `insufficient_quota` (a 429 on
OpenAI, a 402 on OpenRouter) is not retried; an unknown error is treated as terminal.
The SDK's own `maxRetries` is pinned to 0 so the two retry layers don't multiply.
Models that reason (Claude Opus/Sonnet/Fable 5 via OpenRouter) cannot turn reasoning off and spend the whole
`max_tokens` on it: `chatCompletionConRetry` gives them `reasoning.effort` per stage, a 6 000-token margin and
twice the per-call timeout — without it Google Ads came back empty (2026-11-12). Production models are set by
`AI_MODEL` / `AI_MODEL_MINI` in the server env (Sonnet 5.5 + Haiku 5.5 since 2026-11-12); `AI_MODEL_DIRECTOR`
can give the director its own model, and `verify:calidad` takes a fixed judge with `AI_MODEL_JUEZ`.

Config resolution: a workspace's own `aiProvider`/`aiApiKey` wins; otherwise `serverAIConfig()`
from env. `pricing.ts` computes real per-stage cost, which is returned to the client **and** persisted
as queryable columns on `GenerationLog` (`costUsd`, `cachedTokens`, `model`, `provider`,
`stageBreakdown`, …). `GET /control/gasto` (super admin only) reads them; `services/usageService.ts` turns
them into a per-period quota over `UsagePeriod`, gated by `QUOTA_ENFORCE` (default `false`
= observe and warn, don't block).

### Tenancy (`server/src/lib/tenancy.ts`, `server/src/middleware/auth.ts`)

A **workspace is a company**. Access comes from exactly one place: a `Membership(userId,
workspaceId, role)` row, with roles `OWNER` / `ADMIN` / `MEMBER` scoped to that workspace. A
user may have memberships in several workspaces (an agency admin invited into a client's
workspace). All members of a workspace see all brands (`Client`) in it.

Three middleware levels, composed in `routes/index.ts`:

- `authenticateToken` — valid JWT, sets `req.auth`. Only for routes touching the user's own session.
- `requireWorkspace` — **queries `Membership` on every request** and sets `req.tenant`. The
  token's `workspaceId` is a preference, never a permission: revoking a membership takes
  effect immediately instead of waiting out the 24 h token.
- `requireManager` — OWNER or ADMIN of the active workspace.
- `comun/permisos.ts` (F1, decision 22) — who may ACT in each process step: OWNER/ADMIN or the step's
  function (`MiembroFuncion`, per brand or all). Called as `assertPuedeActuar` after the tenancy guard (403).
  It only logs unless `PERMISOS_POR_FUNCION=aplicar` **and** the workspace has `plataformaPorProcesos` on.
  Seeing is never restricted.
- `requireSuperAdmin` — `User.superAdmin`, read from the database on each request (decision 27). It sits
  **above** workspaces: the `/control/*` routes skip `requireWorkspace` and see every company. Only the
  `superadmin` script grants it.

**AI costs are the super admin's alone** (decision 27). They are still computed and stored (`GenerationLog`,
`PiezaVersion.costoUsd`, `UsagePeriod`), but nothing below him receives them: the stream drops the `usage`
event, history strips `costUsd` and `outputJson.usage`, the piece report drops `costoUsd`, the quota message
says no amounts, and `GET /analytics/usage` became `GET /control/gasto?workspaceId=`. Don't add a cost to any
other response.

**Every handler that touches a resource by `id` must call a guard from `lib/tenancy.ts` first**
(`assertClientInWorkspace`, `assertVariationInWorkspace`, …). This is deliberately not a
generic middleware — the resource differs per endpoint, so the guard is visible in the diff.
Cross-tenant resources return **404, not 403**: a 403 confirms the id exists and turns the
endpoint into an existence oracle. Updates use `pickFields()` allow-lists so a body cannot
reassign `clientId` or `workspaceId`.

`User.role` and `User.clientId` are legacy columns kept only for the backfill; they authorize
nothing. `User.workspaceId` is the *active* workspace pointer, not a membership.

### Review portal

`ReviewSession` carries a `token` served at `GET /review/public/:token` with **no auth**. Any
data reachable from a review session is effectively public, so anything that adds items to a
session must be workspace-filtered.

**Approval is per campaign and always has an owner** (`services/aprobacion.ts`, see
`docs/plan-aprobacion-por-campana.md`). A `Project` (campaign) is tied 1:1 to its brief
(`dnaProfileId`) — **and since 2026-11-24 they are one thing**: `saveDNAProfile` creates the campaign in the same
transaction (or, with `campanaId`, completes a campaign that had no brief), renaming the brief renames the campaign, and
migration `20261125000002_campana_es_su_brief` backfilled the rest. Before, the campaign was born lazily the first time
someone generated copy, so Marca (briefs) and the header selector / «Nuevo planning» (campaigns) listed different things.
Campaigns are created from **Marca › Campañas** (`campanas` screen, the same `ClientManager` with `soloCampanasDe`) or
from «+ Nueva campaña» in the header selector and carries `modoAprobacion` (`INTERNA` | `CLIENTE`) and `responsableId`. **Since decision 30
(2026-11-20, changed 2026-11-23) approvers come from Equipo**: the responsable plus everyone with the `APROBACION`
function for the campaign's brand (or all brands) decides sábana, copy and pieces; the first one wins. Permissions are
managed in Equipo, not per campaign (`AprobadorDeCampana` is unused). Ask `server/src/comun/aprobadores.ts` (`apruebaLaCampana`, `quienesAprueban`,
`SELECT_APROBADORES`) — never compare `responsableId` by hand. `GET /por-aprobar` (`server/src/plataforma/porAprobar.ts`)
feeds the always-visible «Por aprobar · N» header button. **Mi cola común** (2026-12-02, `plataforma/miColaComun.ts`, `GET /mi-cola`,
`src/plataforma/MiColaComun.tsx`, «Mi cola · N» in the frame) lists what is yours across the five steps — DNA, sábanas and
destinations, requests and copy, pieces, ads — asking each module for its part on read (no tables), by launch date, one button per
row, with the notices panel; a function's work falls to the admins when nobody has it, approving never does. **F4 copy requests** (`GET /copywriting/pedidos`,
`server/src/plataforma/pedidosDeCopy.ts`): each line of an approved CDM sábana is a request; its state (por escribir →
en aprobación → listo) is computed on read from `SavedVariation.lineaDePlanningId`, never stored. Only people with the `APROBACION` team function can be
chosen as responsable or added approver (`elegiblesPara`; anyone, while nobody in the workspace has it). **MV2 · approve by groups**
(2026-11-30, `plataforma/gruposDeCopy.ts` + `myvoice/aprobarPorGrupos.ts`, `GET/POST /campanas/:id/grupos-de-copy`): a
sábana's pending copy grouped by stage and format — Copy's «Por grupos» view with a campaign chosen, in three blocks (something to
look at · ready · approved) — with a 3-piece sample of clean pieces chosen to differ; «Aprobar el grupo» sends only
the group key and the server approves, through `decidirAprobacion`, every piece with **no marks** — the no-AI checks are
recomputed with the engine's validators and the request's lengths, and the critic's flags are the ones saved with the
text (`SavedVariation.marcasDelRevisor`, cleared on edit).
`isApproved` is **not** in the `PUT /saved/:id` allow-list: internal approval goes through
`POST /saved/aprobacion` and only the campaign's responsable may decide; client approval comes only
from `submitReview`, which now ignores ids outside its own session and **un-approves** rejected copy. Since
2026-11-23 a session may carry copy the *team* approved (`incluirAprobadoPorEquipo`, only `aprobadoVia = INTERNA`,
never copy already in a piece): it is reset to pending in the same transaction that creates the session.
Editing an approved text or moving it to another campaign resets it to pending. Production requires
`isApproved` plus a campaign with a responsable. A copy's `etapa` (por aprobar → con el cliente →
aprobado → en producción, or — since 2026-11-24 — straight to `EN_IMPLEMENTACION` when it carries no art) is computed on
read, never stored. The «no art» rule is Implementación's (`directosAImplementacion`); My Voice gets it registered by the
platform at boot (`registrarDirectosAImplementacion`), as with `lineaDePedido`, and only for brands with the module.
Loose approved copy from before pieces (no `conjuntoId`) of a no-art channel is grouped by hand with
`POST /saved/juntar` («Juntar en un anuncio»: same channel and campaign, approved, by whoever approves the campaign).

**And filtered by brand.** A session is one `Client` and the server rejects a mixed one
(`createReviewSession`). Workspace filtering is not enough here: inside one workspace an agency
has several clients, and a link mixing two brands shows one client the other's content — with no
password in between. `verify:isolation` covers it.

A session is also **homogeneous in `ronda`**: `COPY` carries `savedVariationId` items, `PIEZA`
carries `piezaId` ones and, since F3b (2026-11-20), `SABANA` carries one `planningId` (the client approves a
CDM sábana: `CON_EL_CLIENTE` → `APROBADO`/`DEVUELTO`, in `cdm/planning/planningService.ts`) and, since
2026-11-24, `IMPLEMENTACION` carries `anuncioId` ones. A `CHECK` in the
migration holds «exactly one of the four» (`num_nonnulls`), which Prisma cannot
express, because this is content published behind an unauthenticated token and an application
validation is the wrong last line of defence.

**The client approves once, before implementing** (decision 32, 2026-11-24). The `PIEZA` round is retired:
`createReviewSession` answers 410 to `piezaIds`, Producción ends in `LISTA` even in a `CLIENTE` campaign, and
the portal only still renders old piece sessions (`services/revisionDePiezas.ts`). Every `Anuncio` starts
`POR_APROBAR` and nothing is mounted, reopened or sent back before it leaves that state
(`implementacion/anuncios.ts`): in a `CLIENTE` campaign `enlaceParaElCliente` puts everything ready (destination
and date) in one `IMPLEMENTACION` session — art, texts by `zona`, destination and dates per ad, nothing internal —
and the client's answer moves each ad to `POR_MONTAR` or back to `POR_APROBAR` with the comment as `novedad`; in an
`INTERNA` campaign whoever approves it (`apruebaLaCampana`) calls `autorizar`. **A change after approval sends it back**
(2026-11-30): authorizing, sending to the client and mounting store `Anuncio.huella` (a hash per part: texts, piece
version, destination+UTM, dates); `armar` compares it on every read and moves a changed ad to `POR_APROBAR` (event
`CAMBIO`, notice `ANUNCIO_CAMBIO` to whoever mounts and approves), keeping platform and ID. It is detected on read on
purpose — no hook in My Voice, Producción or CDM to forget — and Control's read (`detectar: false`) never writes.

**Pieces follow the same owner rule as copy** (`services/permisosPieza.ts`, see
`docs/plan-produccion-con-responsable.md`). That file is the single place that decides who may act
on a piece; the board receives it precomputed as `puedo` / `quienDecide` / `aprobador` (who
approves, with name and email — `components/QuienAprueba.tsx` shows it on every card, in the work
order and on pending rows in Copy). Accept, return and deciding audit findings belong to the
campaign's responsable, **never to whoever uploaded the current version**; when the uploader *is* the
responsable, any OWNER/ADMIN other than the uploader decides (2026-11-05: until then the piece just
stuck). Creating pieces is manager-only, and so is **cancelling** one (`Pieza.canceladaEn`): it leaves
the board, «Lo mío» and the client portal, stays in the history, frees its copy and its `huella`. A graphic upload stays `EN_DISENO` while the
audit runs and moves to `POR_REVISAR` (and notifies) only when it ends; `rescatarAuditoriasTrabadas`
at boot closes audits cut by a restart. `Project.pideAprobacionDeCliente` is legacy and unused.

### Frontend

No router. `App.tsx` (~1000 lines, the god component holding nearly all state) switches on
query params: `?review=<token>` renders `ReviewPortal` — which delegates to `RevisionDeCopy` (`COPY`: by medium and
by piece, decided per piece; internal `indicacion` texts are hidden but carry the piece's decision), `RevisionDePiezas`
(`PIEZA`, old sessions only), `RevisionDeSabana` (`SABANA`) or `src/implementacion/RevisionDeImplementacion.tsx`
(`IMPLEMENTACION`) — `?invite=<token>` is picked up by the login components,
and `?pieza=<id>&marca=<clientId>` is where the notification emails land (the URL is cleaned
after reading, so a refresh does not reopen an old piece).

**The active brand is one, app-wide**: `activeClientId` in `App.tsx`, chosen in the header and
persisted in `localStorage` (`vt_marca_activa`). Copy, Revisiones, Producción («Por marca»),
Generar and Historial read it instead of keeping their own selector; only «Lo mío» (Producción) crosses brands.

**Two frames, one set of screens** (F0, `docs/plan-plataforma-por-procesos.md`): with
`Workspace.plataformaPorProcesos` on (it travels in the session), `App.tsx` mounts the same `contenido` inside
`src/plataforma/Marco.tsx` — a two-row header with the campaign and the steps (② CDM only for brands with
`ModuloDeMarca` CDM, switched on per brand in Control) (state from
`GET /clients/:id/proceso`, `server/src/plataforma/proceso.ts`, which composes each module's own step) and a menu per step — and the screen and campaign
live in the path (`src/plataforma/rutas.ts`: `/campana/:id/myvoice/copy`). With a campaign chosen, the frame shows an
**«Ahora»** strip (2026-11-24): the step in progress, what is missing and every person who can unblock it (`Paso.quienes`:
the campaign's approvers, or whoever mounts — the workspace admins when nobody has the function), with a button to go
there; it re-reads after any non-GET call (`vt:cambio`, dispatched by `services/api.ts`). Off, the sidebar of `NAV_STAGES`
and no routes, as before. Never build a second version of a screen for the new frame.

**Implementación (F5, `server/src/implementacion/` + `src/implementacion/`, its own module and schema file)**: an
`Anuncio` is a piece in «Lista» or — for channels with no design piece (Google search ads, WhatsApp, push) — the
approved copy of a `conjuntoId` (key `pieza:<id>` / `copy:<conjunto>`, CHECK exactly one); `implementacion/anuncios.ts` alone decides what is ready (approved piece +
destination + launch date if it comes from a sábana; a missing UTM only warns when there is a destination; an ad
with no URL — an organic post, a push — needs the explicit `sinDestino` mark, on the sábana line or on the `Anuncio`) and reads piece, copy and line by
contract. **The format decides the path**: with a sábana line, a `TEXTO` format goes straight to Implementación and
a file format waits for its piece; without a line, the channel spec decides (`producePieza`). Control › Marcas shows
formats whose type disagrees with their channel (`GET /control/formatos`). **The class decides who** (decision 29):
`REDES_SOCIALES` is published by `COMMUNITY`, the rest mounted by `TRAFFICKER`; each sees only theirs (admins see
all). Destination/UTM live on the sábana line (Planning pastes them, no new version) or, without a sábana, on the
`Anuncio`. Step ⑤ shows on brands with
the `IMPLEMENTACION` module. **«Mi cola»** (`miCola`, `GET /implementacion/mi-cola`, 2026-11-25) is the step's first screen:
what the viewer must mount, publish, authorize or fix across every brand with the module, by launch date, opened with
the same `Detalle` as Anuncios; since 2026-12-02 every row says who the next step depends on (`depende`: you, Planning, the approvers,
the client — falling back to the admins, like «Ahora»), what waits on others is listed apart, and «Marcar montado y seguir» opens the next. **The report (T5)** is `plataforma/reporteImplementacion.ts` (`GET /campanas/:id/reporte-implementacion`):
it asks each module for its part (`sabanaParaReporte`, `aprobacionesDeCopyDeCampana`, `decisionesDePiezasDeCampana`,
`anunciosParaReporte`) and returns planned vs mounted per sábana line, its deviations, and one approval history merged
on read (no migration); the front delivers it as Excel or a printable page. Internal copy approvals are logged in
`EventoDeCopy` (approve, revoke, back to pending on edit or on sending to the client; `eventosDeCopy` in
`services/aprobacion.ts`) because `SavedVariation` only keeps the current one. **Control › Eficiencia**
(`plataforma/eficiencia.ts`, `GET /control/eficiencia`, super admin only) measures each campaign's phases
(planning, copy, production, final approval, mounting), the client's and the team's adjustments, and its AI cost,
again asking each module (`eficienciaDe*`) and computing on read. **Since 2026-11-26 it is the baseline's measurement**
(`docs/ecosistema/datos/medicion.md` fixes every definition): a phase ends when *everything expected* is done (what the
sábana asked or, without one, what exists — every ad Implementación lists, not just rows someone touched), in business
hours (`plataforma/horasHabiles.ts`: Mon–Fri 8–18 Bogotá, Colombian holidays) and wall-clock; only campaigns with
activity in workspaces with `cuentaEnMetricas` count. **Control › Uso** (`plataforma/uso.ts`) reads `UsoDiario`, which
`requireWorkspace` feeds per person, Bogotá day and area (`comun/usoDiario.ts`, in memory, flushed each minute; the
one-minute polls don't count, super admins are excluded). Refine and failed generations now land in `ConsumoIa` with
the campaign's `projectId`.

**`screens.ts` is the single source of screen names and of the stage order**, and the stages are
the process: Preparar · Escribir · Aprobar · Producir · Medir · Administrar. They were reordered
on 2026-09-26 because they weren't: «Revisiones» sat in stage 4 and happens *before* Producción,
which was stage 3. Numbering the stages is a good decision only while the numbers match what
happens. Screen names are read with `screenName(id)` rather than written by hand — the rename of
«Biblioteca» to «Copy aprobado» (and on 2026-10-13 to «Copy») had to chase eleven hardcoded copies through the UI. `isAdmin` derives from `canManageWorkspace(currentUser.role)` — the role in
the *active* workspace, refreshed via `authApi.me()` on mount and swapped by
`POST /auth/switch-workspace`.

**Related brands** (`Client.marcaMadreId`, one level). Since 2026-11-04 a submarca **inherits the
brand DNA** (decision 16): `server/src/comun/adn/` holds the sections (`secciones.ts`: prohibitions and
keywords always add up, voice / value proposition / guidelines inherit when empty), the single resolver
(`resolverAdn`, which the engine reads through `parametrosDeGeneracion`) and `guardarAdnDesdeColumnas`,
which every write of the DNA columns calls inside its transaction (create, update, PDF, delete, merge)
to mirror them into `SeccionAdn` and save an `AdnVersion` — cascading one to each submarca when a
mother changes. The v1 screen still edits the columns; a brand without sections (before
`backfill:adn`) resolves from its columns with no inheritance. `Project.adnVersion` is NULL in v1
(follows the current version); `GenerationLog.adnVersion` records which one was used. Campaigns,
approvals and quota are still per brand. **DNA 2.0** (`docs/plan-adn-2.md`, F1 since 2026-11-05): ten
sections in three groups (`secciones.ts`: what to say · how it sounds · what is not touched), audiences
in `AudienciaDeMarca` (a brand list a submarca inherits or replaces), one section written at a time by
`guardarSeccion`, AI proposals waiting in `SeccionAdn.propuesta` until someone confirms them, and
`completitudAdn.ts` (75 % plus every ★ section) computed on read over the resolved DNA. Since F2/F3
(2026-11-12) it is a tab of the brand in Marcas (`components/adn/`): ring, three groups, one card per section with its
«Está bien» (any section, `/revisada`), the submarca's «= madre / Propia» and the IA proposal review; `GET /clients`
carries `adn` (percent, apta, what is missing) for the Marcas chip and the non-blocking warning in Generar.
Since F4 the engine reads them (`parametrosDeGeneracion`): «what is not touched» is checked without AI in
`comun/adn/estilo.ts` (exact phrases, emojis, ¡¿, price format, sustained caps → `adnHits`, fixed like `oficioHits`);
products are a limit for the critic and fixer only — in the writer's prompt they turned the copy into a feature list
(`verify:calidad -- --adn2`, 2026-11-12); curated «así suena» examples replace the last 5 approved. A brand without these
sections gets byte-identical prompts. **Since 2026-11-25 the ★ sections are mandatory and the AI proposes** (`comun/adn/propuestas.ts`): `buildGenerationContext`
answers 409 while any ★ section is incomplete (`esencialesQueFaltan`; `GET /clients` carries `adn.esenciales`); «Completar con IA»
(`/clients/:id/adn/asistente`) asks one question per missing section and the AI drafts only the answered ones; the PDF manual now leaves
proposals too instead of writing the DNA. Since 2026-12-02 «Completar con IA» is always visible with four sources: the PDF, the brand's
approved copy (≥ 8 texts → only voice, style rules and treatment), its website (`comun/adn/fuenteWeb.ts`: http/https on 80/443,
every resolved IP public, the connection pinned to the validated IP, ≤ 3 redirects each re-validated, 10 s, 1.5 MB; the URL is kept in
`Client.sitioWeb`) and the interview, now one question at a time. Everything lands in `SeccionAdn.propuesta` / IA_PROPUESTA audiences and only counts once
someone approves it. **Archetypes** (2026-12-03): «Cómo suena» has an optional `arquetipos` section — up to 3 of the 12 classic
archetypes (`server/src/contrato/arquetipos.ts`, read by both sides) with weights that add up to 100, by order (50 · 30 · 20) or by
percentage; weight 0 in completeness, so no brand's percentage moves. The director (tone, each angle's register) and the writer get them as «principal + de apoyo» with their
weight, and when a brand chose them the voice fingerprint's guessed archetype is left out of the prompt. They nudge the copy but don't
override a written voice that contradicts them (`verify:calidad -- --arquetipos`, LoBueno), so `choquesConLaVoz` (same contract file, a
word list, no AI) flags the voice and style notes that pull against any archetype of weight ≥ 25: `aviso` on the Voz and Arquetipos cards
and live in the selector. Their cost goes to `ConsumoIa` (`comun/consumoIa.ts`), which Control adds to the spend. **Where each text
comes from** (phase 2): `src/myvoice/trazasDelAdn.ts` maps every hit and critic flag to its DNA section; `ResultadosPorPieza` shows
«De dónde sale» (the sections that guided the writer, with their state) and each alert with its section, and «¿No suena a la
marca?» (`POST /clients/:id/adn/mejora`, `proponerMejora`) has the AI propose that section corrected from the rejected text — again
a proposal to approve, plus the usual negative example.
**A submarca inherits only once its mother's DNA is
confirmed** (`Client.adnConfirmadoEn`, `docs/plan-revision-adn.md`): `comun/adn/revisionAdn.ts` drives
the review (each of the 5 sections «está bien» or corrected — a correction writes the column — then
confirm), Marcas shows an amber banner and a chip on the mother, and OWNER/ADMIN get one
`ADN_POR_REVISAR` notice per mother (created at boot and when a brand gets its first submarca) that the
Bandeja routes to Marcas instead of Producción.
`marcas.ts` groups families and writes «Terpel CRM · de Terpel»; `components/SelectorDeMarca.tsx`
replaced the header's native `<select>`. `GET /clients` computes `nombreRepetidoCon` (normalized
name, same workspace only) and `conteos` on read; the normalizer lives in
`server/src/lib/nombreDeMarca.ts` with a copy in `marcas.ts` — the API cannot import `shared/`.
The screen says **«submarca»** and **«Fusionar»** while the code keeps `complementaria` and `unir`
(2026-10-26): «unir la submarca con Terpel» read as the irreversible merge. Marcas shows each family
as a block with «Agregar submarca», and a brand's detail has a «Familia» card, apart from the ADN.

**`novedades.ts` is the changelog users see**, and the only place it is written. Every change a
user would notice gets an entry (date = the day it reaches production; internal work does not).
Entries with `aviso` also open a modal once per person at login — only for users created before
that date, and «seen» lives in `User.novedadesVistas` on the server, because the browser's
storage is wiped on every expired session. The «Novedades» screen is reachable only from a small
link in the sidebar footer: it is deliberately not a stage of the process. An entry's `id` never
changes once published.

`services/api.ts` wraps every call; a 401 clears localStorage and dispatches a
`vt:session-expired` event rather than hard-reloading.

`shared/lobuenoBrand.ts` is imported by both projects and must stay import-free — the two
tsconfigs differ. The generation contract (`server/src/contrato/generacion.ts`: `Platform`,
`FunnelStage`, `CopyParameters`, `CopyVariation`, `GenerationResponse`…) is the single definition for
both sides — the root `types.ts` and `server/src/types.ts` re-export it. It lives under `server/src`
because the server image only copies `server/`; it must stay import-free too, and CI checks it.

## Gotchas

- **The server compiles to CommonJS.** `server/tsconfig.json` uses `module: NodeNext` and
  `server/package.json` has no `"type": "module"`, so despite the `.js` import specifiers the
  output is CJS and `require` order is preserved. `src/index.ts` depends on this: it runs
  `dotenv.config()` and a fatal env check *before* importing routes. Adding `"type": "module"`
  would hoist those imports and break the env check.
- `JWT_SECRET` and `ENCRYPTION_KEY` are mandatory; the process exits at boot without either,
  and `middleware/auth.ts` throws at module load. `ENCRYPTION_KEY` decrypts
  `Workspace.aiApiKey` (AES-256-GCM, `v1:iv:tag:ciphertext`): losing it means every tenant
  re-enters its own AI key. `lib/workspaceSecret.ts` is the single decryption point.
- Prisma client is a singleton in `server/src/lib/prisma.ts` — import it, don't construct one.
- **The schema is a folder, one file per module** (`server/prisma/schema/`: `base`, `comun`, `myvoice`, `portal`,
  `produccion`; decision 28, `prismaSchemaFolder` preview, Prisma ≥ 5.22). `server/package.json` points the CLI
  at it, so `prisma generate`/`migrate` need no `--schema`; migrations stay in `server/prisma/migrations`. A new
  table goes in its owner module's file.
- `SavedVariation` now persists `slot`, `slotLabel`, `variationIndex` and `slotInferred`.
  `slotInferred = true` means the heuristic backfill guessed the slot from unit counts, not
  that the writer reported it — don't treat those rows as ground truth. `slotLabel` comes
  from `channels/registry.ts` (`resolveSlotLabel`), never from the request body.
- Uploads are written to the container's local disk (`server/uploads`), served via
  `express.static`. A disk-full incident already caused one production outage.
- Migrations must run in order with a data step between them:
  `20260826000000_workspace_memberships` → `npm run backfill:tenancy -- --apply` →
  `20260826000001_workspace_required` → `20260827000000_cost_quota_slot` → the two backfills
  (`backfill:telemetria`, `backfill:slots`). The `_workspace_required` one fails on purpose
  if orphan rows remain. Later, `20261104000000_adn_por_capas` (additive) → `npm run backfill:adn`
  → `20261104000001_revision_adn` → `20261105000002_adn_2_secciones` (additive; renames the `guias` section to
  `reglasDeEstilo`). Inheritance no longer starts with the backfill: it starts when
  someone confirms the mother's DNA in Marcas. See `docs/runbook-tenancy.md` and `docs/runbook-mejoras-h1.md`.
- `GenerationLog.workspaceId` is nullable **for now**: the migration backfills every existing
  row but defers `SET NOT NULL` to a later one. A `NULL` there means "written by old code",
  not "no workspace".

## Deployment

EC2 + Docker Compose behind a two-layer nginx (host terminates SSL, container serves the SPA).
`docker-compose.prod.yaml` at the root; `deploy/deploy.sh` runs on the server from
`/opt/myvoice` and does pull → rebuild → **wait for the backend to report healthy** → image
prune. That wait is the whole safety of the script: the container runs `prisma migrate deploy`
before `node dist/index.js` (see `server/Dockerfile`), so "started" is not "ready", and without
it the script declared success over a backend that was crash-looping. It exits non-zero with
the last 40 log lines if the backend never turns healthy.

**The script creates no business data.** It used to upsert four fixed workspaces on every
deploy; that was removed on 2026-09-23 because it invented companies nobody asked for and made
them impossible to clean up — the next deploy resurrected them. A workspace is created from the
app (`POST /workspaces`); the first one on a new server comes from `npm run seed`.

Production is myvoice.lobueno.co. `aws_deployment_plan.md` has the server setup and incident
history.

## Planning docs

`docs/ROADMAP.md` is the living roadmap (three horizons plus cross-cutting enablers) and the
place to update status. `docs/plan-h1-multitenant-motor.md` is the detailed plan for the
current horizon, with file:line references for known open issues.
`docs/plan-produccion-con-responsable.md` (2026-10-13): the production UX review — every piece
step has a named owner, a `CON_EL_CLIENTE` column, audit before review, copy fixed inside the piece.
`docs/plan-aprobacion-por-campana.md` is the UX audit follow-up (2026-10-13): one brand context,
one meaning of «campaña», mandatory approval with a named owner, and the Copy screen's stage lane.
`docs/bitacora-2026-09-26.md` records the first day the product was actually used: five findings,
four of them from a person walking through the tool rather than from reading code — including a
review link that could mix two brands and show one client the other's copy.
`docs/bitacora-2026-09-24.md` records the two days that deployed H3.D and started H2.E: the two
`deploy.sh` bugs that only showed up by using it, what production looked like from the inside
(15 ADMINs, two brands both named «Terpel», email never switched on), and the three things the
code decided that the plan had not.
`docs/bitacora-2026-09-22.md` records the day the H2 went from plan to screen: the four PRs left
open, the decisions (E6, D2, D3, D7), what the uniqueness rule got wrong about the A/B, and the
six corrections that came from looking at the screen working.
`docs/bitacora-2026-08-28.md` records the H1 + E1 deploy day: what shipped, what the rehearsal
against the real dump caught before it hit production, and the pending items with owners.
`docs/capacitacion-lobueno.md` is the training script: what `seed:capacitacion` leaves in each
stage, and the order to walk it live — it resets its own workspace on every run.
`docs/despliegue-h2.md` is the single sheet for the H2 deploy (production board + piece audit):
the bucket lifecycle rule goes **before** the deploy, the migrations are additive so `deploy.sh`
can go first, and the audit spend does not count toward the quota yet.
`docs/despliegue-h1.md` is the single sheet for the H1 deploy — the whole ordered sequence,
including the three steps that surprise an operator. `docs/runbook-tenancy.md` and
`docs/runbook-mejoras-h1.md` remain the detail behind each step.
`docs/v2/prd-proceso-de-campana.md` and `docs/v2/spec-proceso-de-campana.md` (2026-10-26): the campaign
process (v2), a separate flow behind `Workspace.procesoCampana` — root texts, toolkit, media planning and a
data-driven catalog of 60+ media formats. All schema changes additive; v1 keeps working untouched.
`docs/ecosistema/` (2026-10-28): CDM (Planning: media library, materials grid, piece approval) and My
Voice working together and apart — the shared glossary, who owns which data, the cross-tool flow with
approvals and notifications, the CDM ↔ My Voice contract and the screen inventory. It wins over `docs/v2`
where they disagree; the two are built alternately.
`docs/v2/mapa-del-proceso.md` (2026-10-27): who does what at each stage — the seven users (Planning, Copy,
responsable, Marca, Planner, IA, Diseño), the numbered path, what runs in parallel and the rules across it.
`docs/plan-textos-raiz.md` (2026-10-26): Buentipo's feedback — the engine proposes 5–10 root texts,
the team and then the brand approve them (the campaign toolkit), and each medium only adapts them, one
medium and a requested quantity at a time. Phase 1 puts the universal writing craft into the engine first.
`docs/plan-marcas-relacionadas.md` (2026-10-13): a brand can be declared part of another (one level,
ordering only, nothing inherited) and two brands with the same normalized name are flagged until
one is renamed or merged; two deliveries, «Unir» is the second.
`docs/plan-respuestas-pqrs.md` (2026-11-12, proposal): customer-service replies (PQRS) as an area of My Voice
switched on per brand (`ModuloDeMarca`) — not a channel: a case, human-verified facts, a draft in the brand's voice that
may only commit what the facts say, approval, copy-out. Agency team only (`ATENCION` function); legal review suggested,
done outside. Decisions 37–44.
`docs/plan-h2-produccion-auditoria.md` is the next phase (approved copy → assigned piece → AI
audit); it is design-first and shares no code with the H1 deploy.
`docs/plan-feedback-pruebas.md` (2026-11-05): the 8 points from the first user test, the cause of
each in the code and the three batches that answer them (batch 1 shipped).
`docs/plan-adn-2.md` (2026-11-05): DNA 2.0 and the new campaign (decision 17) — ten sections in three
groups by what each does for the output, completeness with a 75 % minimum (blocks in v2, warns in v1),
audiences as a brand list, the campaign pinning its DNA version; six phases, design in the `.pen`.
`docs/plan-plataforma-por-procesos.md` (2026-11-17): the platform as a process — the header ① Marca ›
② CDM › ③ Copywriting (the step; My Voice stays the product name, decision 31) › ④ Implementación, each function in its own environment with the rest read-only
(decision 22), CDM planning and sábana, copy requests in My Voice and the trafficker; six deliveries, F0–F5.
`docs/ecosistema/datos/arquitectura-de-datos.md` (2026-11-19, decision 28): the data model for F1–F5 — one base,
tables owned by five modules, what each module reads from the others, and the migration order. Read it
before adding a table.
`docs/diseno-sistema.md` holds the design decisions — screen names live in `screens.ts`, colors
in `tailwind.config.js`; the `.pen` source file is local-only and gitignored.
