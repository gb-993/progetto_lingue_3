# PCM-Hub — Technical documentation

Reference documentation for developers and maintainers. For end-user usage of the site (linguists/admins) see [user_manual_en.md](user_manual_en.md).

---

## Table of contents

1. [Overview](#1-overview)
2. [Technology stack](#2-technology-stack)
3. [Architecture](#3-architecture)
4. [Development environment setup](#4-development-environment-setup)
5. [Repository layout](#5-repository-layout)
6. [Data model](#6-data-model)
7. [Authentication and authorization](#7-authentication-and-authorization)
8. [API reference](#8-api-reference)
9. [Language compilation workflow](#9-language-compilation-workflow)
10. [Key features](#10-key-features)
11. [Background services and processes](#11-background-services-and-processes)
12. [Frontend SPA](#12-frontend-spa)
13. [Deploy](#13-deploy)
14. [Testing](#14-testing)
15. [Known technical debt](#15-known-technical-debt)

---

## 1. Overview

PCM-Hub is the web application of the **Parametric Comparison Method** (PCM, Longobardi & Guardiano 2009): it collects, organizes and compares syntactic data of natural languages through a set of **universal parameters**. Each language is "compiled" (an assigned linguist answers a set of questions for every parameter) and the app automatically produces comparative matrices, inter-language distances, dendrograms, geographic maps and other analytical outputs.

Three user categories:

- **Public** (anonymous): sees the home page with the interactive language map and the citation guidelines.
- **User** (linguist): compiles the languages they have been assigned to, accesses glossary, instructions, language list.
- **Admin**: manages parameters, questions, motivations, taxonomy, accounts, backups, mass exports, TableA, cross-language analytical queries.

The production instance is hosted at `hub.parametricomparison.unimore.it` on a VM managed via Portainer.

---

## 2. Technology stack

| Layer | Technology | Notes |
|---|---|---|
| Backend | **FastAPI** + Uvicorn | Python 3.12, [backend/main.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/main.py) |
| ORM | **SQLAlchemy 2.x** | [backend/models.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/models.py) |
| DB | **PostgreSQL 16** | Postgres on Alpine, schema managed by Alembic |
| Migrations | **Alembic** | [backend/alembic/](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/alembic/) |
| Auth | JWT (python-jose) + bcrypt | Bearer token in header, no cookie |
| Rate limiting | **slowapi** | login and password-reset requests 5/min/IP |
| Frontend | **React 19 + Vite** | [frontend/src/](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/) |
| SPA routing | **react-router-dom v7** | `createBrowserRouter` |
| Maps | **OpenLayers** | OSM tiles |
| WYSIWYG editor | **TinyMCE** | lazy-loaded, admin only |
| Charts/analytics | scipy, numpy, matplotlib, plotly | server-side rendering for exports |
| Reverse proxy + HTTPS | **Caddy 2** | [caddy/Caddyfile](https://github.com/gb-993/progetto_lingue_3/blob/main/caddy/Caddyfile) |
| Container | Docker Compose | dev: [docker-compose.yml](https://github.com/gb-993/progetto_lingue_3/blob/main/docker-compose.yml); prod: [docker-compose.prod.yml](https://github.com/gb-993/progetto_lingue_3/blob/main/docker-compose.prod.yml) |

---

## 3. Architecture

### Runtime view (production)

```
                      Internet
                           │
                  ┌────────┴────────┐
                  │     Caddy 2     │  HTTPS (Let's Encrypt), gzip, security headers
                  │    80 / 443     │  frontend/dist
                  └────────┬────────┘
          /api/*, /auth/*, │ /healthz
                  ┌────────▼────────┐
                  │ FastAPI backend │
                  └────────┬────────┘
                  ┌────────▼────────┐      ┌─────────────┐
                  │  PostgreSQL 16  │◄─────┤   backup    │  weekly pg_dump
                  └─────────────────┘      └─────────────┘

                  cleaner  daily cleanup of dangling images and build cache
```

The SPA is not built on the VM: `frontend/dist/` is committed and copied into the Caddy image ([caddy/Dockerfile](https://github.com/gb-993/progetto_lingue_3/blob/main/caddy/Dockerfile)). Named volumes: `postgres_data`, `caddy_data`, `caddy_config`, `pcm_backups`, `legal_archive`, `app_logs`.

### Logical view (backend components)

```
backend/
├── main.py              ← FastAPI app, CORS, rate limiter, lifespan, router include
├── config.py            ← env vars, fail-fast in prod
├── auth.py              ← bcrypt + JWT helpers
├── dependencies.py      ← get_db, get_current_user, require_admin, require_super_admin
├── consent_enforcement.py ← 403 until the current legal documents are accepted
├── database.py          ← create_engine, SessionLocal
├── models.py            ← ALL SQLAlchemy models
├── time_utils.py        ← utc_now() naive UTC
├── rate_limit.py        ← shared slowapi limiter
├── routers/             ← one file per functional area (see §8)
└── services/            ← complex logic outside routers (DAG, export, etc.)
```

The **routers** delegate business logic to [backend/services/](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/) to keep endpoints thin. Examples:

- `services/dag_eval.py` — runs the implicational DAG of parameters for a language
- `services/recompute.py` — recomputes `value_orig`/`value_eval` of a parameter across all languages
- `services/excel_import.py`, `services/excel_export.py` — Excel round-trip
- `services/backup_service.py`, `services/parameter_backup_service.py` — language and parameter snapshots
- `services/versioning.py` — records `EntityVersion` for audit
- `services/taxonomy_sync.py` — realigns languages after taxonomy changes

---

## 4. Development environment setup

### Prerequisites

- Docker Desktop (with Compose v2)
- Git
- For code editing: any editor (VS Code recommended)

### First start

```powershell
git clone <repo-url> pcm-hub
cd pcm-hub
copy .env.example .env
# Edit .env if needed (defaults work for dev)
docker compose up -d
docker compose exec backend alembic upgrade head
```

On first boot, [services/admin_bootstrap.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/admin_bootstrap.py) automatically creates an admin account with `ADMIN_EMAIL`/`ADMIN_PASSWORD` (dev defaults: `admin@local`/`admin`).

URLs:

- Vite dev frontend: <http://localhost:5173>
- FastAPI backend: <http://localhost:8000>
- Swagger UI (dev only): <http://localhost:8000/docs>
- Postgres DB from host: `127.0.0.1:5433` (user/password from `.env`)

### Hot reload

- Backend: `uvicorn --reload` restarts on Python file change (volume bind-mount `./backend:/app`).
- Frontend: Vite HMR.

### Common pitfall (`node_modules` out of sync)

The `pcm_frontend` container has an anonymous volume that masks `/app/node_modules`. If you add a dependency to `package.json` you won't find it inside the container the first time. Fix:

```powershell
docker compose exec frontend npm ci
```

In **prod** this does not happen: the SPA is served already built.

### Environment variables (see [backend/config.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/config.py))

| Var | Dev default | Prod | Notes |
|---|---|---|---|
| `ENV` | `dev` | `prod` | enables fail-fast |
| `SECRET_KEY` | `dev-insecure-change-me` | required | JWT signing |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | `30` | token expiration |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@local` / `admin` | required | first-admin bootstrap |
| `POSTGRES_*` | `pcm_user`/`pcm_password`/`pcm_hub` | required | DB credentials |
| `DATABASE_URL` | derived | explicit | full URL override |
| `CORS_ORIGINS` | `http://localhost:5173,...` | prod domain | CORS whitelist, no wildcard |
| `SITE_URL` | `http://localhost:5173` | required | links in emails |
| `SMTP_*` | optional | required | welcome and password reset emails |
| `LEGAL_DOCUMENTS_DIR` | `./legal_documents_local` | `/srv/legal_documents` | uploaded legal PDFs |
| `LOG_DIR` | `./logs_local` | `/srv/logs` | application logs |
| `BACKUP_AGE_RECIPIENT` | unused | optional | encrypts the weekly dump |

In prod `SECRET_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SITE_URL`, the `SMTP_*` settings and the database credentials are mandatory: without them the app **does not start** (see [config.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/config.py)).

---

## 5. Repository layout

```
pcm-hub/
├── backend/                 ← FastAPI + SQLAlchemy + Alembic
│   ├── alembic/             ← versioned migrations
│   ├── routers/             ← endpoints by functional area (see §8)
│   ├── services/            ← complex logic (DAG, export, backup, etc.)
│   ├── tests/               ← pytest + in-memory SQLite
│   ├── main.py
│   ├── config.py
│   ├── auth.py
│   ├── dependencies.py
│   ├── database.py
│   ├── models.py
│   ├── rate_limit.py
│   ├── time_utils.py
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/                ← React 19 + Vite
│   ├── src/
│   │   ├── api.js           ← centralized axios client
│   │   ├── App.jsx          ← createBrowserRouter
│   │   ├── main.jsx
│   │   ├── context/
│   │   │   └── AuthContext.jsx
│   │   ├── components/      ← Layout, AdminRoute, Drawer, etc.
│   │   ├── features/        ← one subdir per functional area
│   │   │   ├── auth/
│   │   │   ├── public/
│   │   │   ├── dashboard/
│   │   │   ├── languages/
│   │   │   ├── compilation/
│   │   │   ├── parameters/
│   │   │   ├── questions/
│   │   │   ├── motivations/
│   │   │   ├── glossary/
│   │   │   ├── instructions/
│   │   │   ├── tablea/
│   │   │   ├── queries/
│   │   │   ├── accounts/
│   │   │   ├── taxonomy/
│   │   │   ├── history/
│   │   │   ├── backups/
│   │   │   ├── manual/
│   │   │   └── admin/       ← BackupRestore, WhatsNew, LegalDocuments
│   │   └── utils/           ← shared helpers (search, dateFormat, etc.)
│   ├── public/              ← favicon, info PDFs, static assets
│   ├── package.json
│   └── Dockerfile
├── caddy/
│   └── Caddyfile            ← reverse proxy + Let's Encrypt HTTPS
├── docker-compose.yml       ← dev stack
├── docker-compose.prod.yml  ← prod stack (Portainer)
├── tools/manual/            ← manual PDFs (build.mjs) and screenshots (screenshots.mjs)
├── .env.example             ← env template
└── docs/                    ← (this folder)
    ├── documentation_it.md
    ├── documentation_en.md  ← (this file)
    ├── manuale_utente_it.md
    ├── user_manual_en.md
    └── index.md             ← home of the documentation site (mkdocs.yml)
```

---

## 6. Data model

> The **source of truth** for the models is always [backend/models.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/models.py). This chapter is a map to navigate the schema, not a field-by-field reference that would inevitably go out-of-sync. The Alembic migrations in [backend/alembic/versions/](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/alembic/versions/) freeze the DDL actually applied.

### 6.1 Family map

The models fall into 7 logical families:

| Family | Scope | Models |
|---|---|---|
| **Auth & Users** | Identity, roles, assignments | `User`, `PasswordResetToken`, `UserParameterAssignment`, `LegalDocument`, `Consent`, `EditingSession` |
| **Languages & Taxonomy** | Languages + hierarchy (top-family > family > group) | `Language`, `TopFamily`, `Family`, `Group` |
| **Parameters & Questions** | Parameter definition, implicational conditions, per-language evaluation | `ParameterDef`, `Question`, `ParamSchema`, `ParamType`, `ParamLevelOfComparison`, `LanguageParameter`, `LanguageParameterEval`, `LanguageParameterStatus`, `ModifiedQuestionMark`, `ParameterChangeLog`, `ParameterAlias`, `QuestionAlias`, `LanguageAlias` |
| **Answers & Examples** | A linguist's compilation for a language | `Answer`, `Example`, `Motivation`, `QuestionAllowedMotivation`, `AnswerMotivation` |
| **Backup & Submission** | Snapshots of languages (data) and parameters (definitions) | `Submission`, `SubmissionAnswer`, `SubmissionExample`, `SubmissionAnswerMotivation`, `SubmissionParam`, `ParameterSubmission`, `ParameterSubmissionQuestion`, `ParameterSubmissionAllowedMotivation` |
| **Question Archive** | "Retired" questions + frozen related data | `ArchivedQuestion`, `ArchivedQuestionMotivation`, `ArchivedAnswer`, `ArchivedExample`, `ArchivedAnswerMotivation` |
| **History & Site Content** | Audit/diff + dynamic content + glossary | `EntityVersion`, `SiteContent`, `Glossary`, `WhatsNewView`, `WhatsNewImage` |

### 6.2 ER diagrams by family

#### Auth & Users

```mermaid
erDiagram
    User ||--o{ Language : "assigned_user"
    User {
        int id PK
        string email UK
        string hashed_password
        string name
        string surname
        enum role "admin|user|public"
        bool is_active
        datetime date_joined
    }
```

#### Languages & Taxonomy

```mermaid
erDiagram
    TopFamily ||--o{ Family : "contains"
    Family ||--o{ Group : "contains"
    TopFamily ||--o{ Language : "FK top_family_id"
    Family ||--o{ Language : "FK family_id"
    Group ||--o{ Language : "FK group_id"
    User ||..o{ Language : "assigned_user_id"

    Language {
        string id PK "10 char"
        string name_full
        int position
        string family "denormalized"
        string top_level_family "denormalized"
        string grp "denormalized"
        int top_family_id FK
        int family_id FK
        int group_id FK
        decimal latitude
        decimal longitude
        bool historical_language
        string isocode
        string glottocode
        string informant
        string supervisor
        text source
        string location
        int assigned_user_id FK
        enum status "draft|submitted|validated"
        enum completion_override "empty|incomplete|complete"
        text rejection_note
        datetime submitted_at
        datetime reviewed_at
        datetime updated_at
    }
```

#### Parameters & Questions

```mermaid
erDiagram
    ParameterDef ||--o{ Question : "has"
    ParameterDef ||--o{ LanguageParameter : "evaluated as"
    ParameterDef ||--o{ LanguageParameterStatus : "tracks completion"
    ParameterDef ||--o{ ParameterChangeLog : "audit"
    Language ||--o{ LanguageParameter : "for"
    Language ||--o{ LanguageParameterStatus : "for"
    LanguageParameter ||--|| LanguageParameterEval : "1-1 evaluated value"
    User ||..o{ ParameterChangeLog : "by"

    ParameterDef {
        string id PK "10 char"
        string name
        text short_description
        text long_description
        string implicational_condition "e.g. +SPK & -DEM"
        text description_of_the_implicational_condition
        text admin_remarks
        json needs_work
        bool is_active
        int position
        string schema
        string param_type
        string level_of_comparison
    }
    Question {
        string id PK "40 char"
        string parameter_id FK
        text text
        string template_type
        text instruction
        text instruction_yes
        text instruction_no
        text example_yes
        text help_info
        bool is_stop_question
        bool is_active
    }
    LanguageParameter {
        int id PK
        string language_id FK
        string parameter_id FK
        enum value_orig "+|-|0|?"
        bool warning_orig
    }
    LanguageParameterEval {
        int id PK
        int language_parameter_id FK,UK
        enum value_eval "+|-|0|?"
        bool warning_eval
    }
    LanguageParameterStatus {
        int id PK
        string language_id FK
        string parameter_id FK
        text admin_note "admin only"
        bool needs_review
    }
```

`ParamSchema`, `ParamType`, `ParamLevelOfComparison` are lookup tables (id+label) used to populate the dropdowns of ParameterForm; the "winning" value is the string saved to `ParameterDef.schema/param_type/level_of_comparison`.

#### Answers & Examples (compilation)

```mermaid
erDiagram
    Language ||--o{ Answer : "compiled"
    Question ||--o{ Answer : "answered"
    Answer ||--o{ Example : "supports"
    Answer ||--o{ AnswerMotivation : "uses"
    Question ||--o{ QuestionAllowedMotivation : "allows"
    Motivation ||--o{ QuestionAllowedMotivation : "allowed in"
    Motivation ||--o{ AnswerMotivation : "used in"

    Answer {
        int id PK
        string language_id FK
        string question_id FK
        enum status
        enum response_text "yes|no|unsure|missing"
        bool internal_variation
        text comments
        datetime updated_at
    }
    Example {
        int id PK
        int answer_id FK
        string number
        text textarea
        text transliteration
        text gloss
        text translation
        text reference
        bool is_test
    }
    Motivation {
        int id PK
        string code
        text label
    }
```

`Answer` has `UniqueConstraint(language_id, question_id)` → exactly one Answer per (language, question).

#### Backup & Submission (snapshots)

```mermaid
erDiagram
    Submission ||--o{ SubmissionAnswer : ""
    Submission ||--o{ SubmissionExample : ""
    Submission ||--o{ SubmissionAnswerMotivation : ""
    Submission ||--o{ SubmissionParam : ""
    Language ||..o{ Submission : "snapshot of"
    User ||..o{ Submission : "by"

    ParameterSubmission ||--o{ ParameterSubmissionQuestion : ""
    ParameterSubmissionQuestion ||--o{ ParameterSubmissionAllowedMotivation : ""
    User ||..o{ ParameterSubmission : "by"

    Submission {
        int id PK
        string language_id FK
        int submitted_by_id FK
        datetime submitted_at
        text note
    }
    ParameterSubmission {
        int id PK
        string parameter_id "no FK, snapshot"
        string parameter_name
        int submitted_by_id FK
        datetime submitted_at
        text note
        text short_description
        text long_description
        string implicational_condition
        bool is_active
        int position
        string schema
        string param_type
        string level_of_comparison
    }
```

The `Submission*` tables freeze the state of a language at a point in time (for restore), while `ParameterSubmission*` freeze a parameter definition. **In both cases** references to `Language`/`Question`/`Motivation` are stored as strings (no rigid FKs), so a snapshot remains readable even if the original entity was later renamed or deleted. Denormalized pattern by design.

#### Question Archive

```mermaid
erDiagram
    ArchivedQuestion ||--o{ ArchivedQuestionMotivation : ""
    ArchivedQuestion ||--o{ ArchivedAnswer : ""
    ArchivedAnswer ||--o{ ArchivedExample : ""
    ArchivedAnswer ||--o{ ArchivedAnswerMotivation : ""
    User ||..o{ ArchivedQuestion : "archived_by"

    ArchivedQuestion {
        int id PK
        string original_question_id "string, no FK"
        string parameter_id "string, no FK"
        string parameter_name
        text text
        bool is_stop_question
        bool is_active
        datetime archived_at
        int archived_by_id FK
        text archive_note
        int answers_count
        int examples_count
    }
```

When a `Question` is modified in a way that is incompatible with the data already collected, the related `Answer`/`Example`/`AnswerMotivation` rows are moved here together with a snapshot of the Question itself. Here too motivations and languages are denormalized (code/label/name as strings).

#### History & Site Content

```mermaid
erDiagram
    User ||..o{ EntityVersion : "by"
    User ||..o{ SiteContent : "updated_by"

    EntityVersion {
        int id PK
        string entity_type "parameter|question|motivation|language|answer"
        string entity_id
        json snapshot "state after the change"
        string operation "create|update|delete"
        string source "manual|excel_import|system"
        text note
        int user_id FK
        datetime created_at
    }
    SiteContent {
        string key PK "e.g. instr_body"
        text content "HTML editor"
        string page
        datetime updated_at
        int updated_by_id FK
    }
    Glossary {
        int id PK
        string word UK
        text description
    }
```

`EntityVersion` is the generic table used for audit/diff: every Parameter/Question/Motivation/Language/Answer change generates a row containing the full snapshot; the History UI shows the "before/after" by comparing with the previous version. See [services/versioning.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/versioning.py).

### 6.3 Key models (detail)

The 5 most central entities have **invariants** that the diagrams above don't show:

#### `User`

- `email` is `UNIQUE`. The code always lowercases it before save/lookup (see [routers/users.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/users.py)).
- `role` is a Postgres Enum with values `admin|user|public`. Modifying it requires a dedicated Alembic migration (Alembic doesn't natively handle enum evolution; it has to be done manually with `ALTER TYPE`).
- Legal consents live in `Consent` + `LegalDocument`; `terms_accepted*` are legacy fields.
- `is_active=False` blocks login and invalidates tokens.
- Deleting a User who has assigned languages does **not** cascade-delete the language: `assigned_user_id` is set to NULL ([routers/users.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/users.py) `delete_account`).

#### `Language`

- `id` is a **string** of max 10 chars (e.g. `ITA`, `LATC`), case-insensitive in queries (see the `func.lower(Language.id) == lang_id.lower()` pattern in [compilation.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/compilation.py)).
- The three fields `top_level_family`, `family`, `grp` are **denormalized strings**, parallel to the FKs `top_family_id`/`family_id`/`group_id`. Kept in sync when a language is saved ([LanguageForm.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/features/languages/LanguageForm.jsx) → `resolve_taxonomy` in [languages.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/languages.py)) and by the Taxonomy page: creating, renaming or moving an item realigns the strings and FKs of the affected languages through [services/taxonomy_sync.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/taxonomy_sync.py), with one `EntityVersion` row per language whose names change. Strings remain the source of truth for filters and exports, FKs feed the dropdowns of the language form.
- `status` is a review label (`draft` / `submitted` / `validated`) and never locks writing. See §9. Completion is computed from the parameter colours ([services/param_state.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/param_state.py)); `completion_override` (super-admin) forces it.
- `updated_at` is automatically bumped by SQLAlchemy on every UPDATE of the `Language` row. **Changes to answers do NOT update this field.**

#### `ParameterDef`

- `id` is a string, max 10 chars (e.g. `FGM`, `SPK`).
- `implicational_condition`: a string with syntax like `+SPK & -DEM` (grammar in §9), parsed by [services/logic_parser.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/logic_parser.py) (pyparsing). Validated at save time in [routers/parameters.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/parameters.py).
- `is_active=False` removes the parameter from compilation, the DAG, TableA and exports. Preserving historical answers is handled by the archive (see below and §10).
- `position` is the display order (drag & drop in ParameterList). Reordering hits `PATCH /api/admin/parameters/reorder` which reassigns the `position` of all parameters.
- Deleting a `ParameterDef` cascade-deletes its `Question`s (SQLAlchemy cascade `all, delete-orphan`).

#### `Question`

- `id` is a string, max 40 chars (convention: `<param_id>_<NN>`, e.g. `FGM_01`).
- `is_stop_question=True` marks "closing questions" of the parameter block.
- `instruction`, `instruction_yes`, `instruction_no`, `example_yes`, `help_info` are free text shown contextually by the compilation UI based on the linguist's chosen answer (see [QuestionRow.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/features/compilation/QuestionRow.jsx)).
- `is_active=False`: the question is not offered for compilation; answers are kept.
- Only permanent deletion (possible on deactivated questions) moves answers and examples to the archive ([services/question_delete.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/question_delete.py), [services/archive_service.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/archive_service.py)). An edit flags already-compiled languages for re-check (`ModifiedQuestionMark`), except with "Minor change".

#### `Answer`

- `UniqueConstraint(language_id, question_id)`: **exactly one Answer per (language, question)**.
- `response_text` is a nullable Enum `yes|no|unsure|missing`. An empty string in the payload becomes `None`. `internal_variation` is allowed only with `yes`/`no`.
- Application-level constraint (not enforced by DB): if `response_text in ('yes','unsure')`, **at least 2 non-empty examples** must be present. Validated in `save_parameter_block` with `HTTPException(400, code="missing_examples")`. The frontend uses the structured payload to scroll to the offending card and apply a red highlight.
- `updated_at` is bumped on every UPDATE: used as a **fingerprint** for the optimistic concurrency check at save time (see §9).

---

## 7. Authentication and authorization

### Login

Endpoint: `POST /auth/login` ([routers/auth.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/auth.py)).

- Rate-limit: 5 attempts/minute per IP (slowapi). Once exceeded → HTTP 429.
- Password verification with `bcrypt.checkpw` ([auth.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/auth.py)).
- Response: `{ access_token, token_type: "bearer", role, name }`.

### JWT

- Algorithm: HS256 (configurable via `JWT_ALGORITHM`).
- Payload: `{ sub: <user id>, role, pv, exp }`. `pv` is a fingerprint of the password: changing it invalidates earlier tokens.
- Expiry: `ACCESS_TOKEN_EXPIRE_MINUTES` (default 30).
- No refresh token.

### Client-side storage

The frontend stores the token in **localStorage**. Consequences:

- The request interceptor in [api.js](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/api.js) attaches `Authorization: Bearer <token>` to every call.
- The response interceptor handles 401: removes the token and (if not on `/`, `/login`, `/how-to-cite`) redirects to `/login`.
- Vulnerable to XSS: migrating to HttpOnly cookies is a known debt (§15).

### Server-side dependencies ([dependencies.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/dependencies.py))

- `get_db()`: yields a `Session`, closed on return.
- `get_current_user()`: decodes the JWT, fetches the `User` from the DB. 401 if token missing/expired/invalid signature.
- `require_admin()`: checks `role == "admin"`, otherwise 403.
- `require_super_admin()`: the admin whose email matches `ADMIN_EMAIL`.
- [services/permissions.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/permissions.py): non-admin access to assigned languages and parameters.
- `ConsentEnforcementMiddleware`: 403 with `required_acceptance` until the current documents are accepted.

### Endpoint authorization map

| Area | Required auth | Notes |
|---|---|---|
| `/auth/login` | none | rate-limited |
| `/healthz` | none | Docker health check |
| `/api/public/*` | none | map, site content, language list |
| `/api/glossary`, `/api/legal-documents/current` | none | read-only |
| `/api/me`, `/api/me/password` | `get_current_user` | personal profile |
| `/api/languages/*` (compilation) | `get_current_user` | non-admins: assigned language or assigned parameter only (see §9) |
| `/api/admin/*` | `require_admin` | parameters, motivations, taxonomy, accounts, backups, history, etc. |
| `/api/tablea/options` | `get_current_user` | also used by LanguageList filters |
| `/api/tablea/matrix`, `/api/tablea/export/*` | `require_admin` | TableA matrix + exports |
| `/api/queries/*` | `require_admin` | analytics dashboard Q1-Q13 |

### Frontend: `<AdminRoute>`

[components/AdminRoute.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/components/AdminRoute.jsx) protects admin-only SPA routes by reading `useAuth().user.role` (NOT `localStorage`, to prevent DevTools bypass). It is UX-only: the real defense is server-side.

---

## 8. API reference

For each router: prefix, scope and main endpoints. For Pydantic payload details see the linked file.

### `/auth` ([routers/auth.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/auth.py))

| Endpoint | Auth | Notes |
|---|---|---|
| `POST /auth/login` | none | rate-limited 5/min/IP |
| `POST /auth/forgot-password` | none | sends the reset link (valid 30 minutes), rate-limited 5/min/IP |
| `POST /auth/reset-password` | none | sets the password from the link, rate-limited 10/min/IP |

### `/api/me` ([routers/users.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/users.py))

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /api/me` | user | profile |
| `PUT /api/me` | user | update name/surname/email (changing the email requires the current password) |
| `PUT /api/me/password` | user | change password (requires `old_password` + min 8 chars) |

### `/api/admin/accounts` ([routers/users.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/users.py))

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /api/admin/accounts` | admin | user list + assigned languages |
| `GET /api/admin/accounts/{user_id}` | admin | user detail |
| `POST /api/admin/accounts` | admin | create user (email + password validation) |
| `PUT /api/admin/accounts/{user_id}/languages` | admin | replaces the assigned languages |
| `PUT /api/admin/accounts/{user_id}/parameters` | admin | replaces the assigned parameters |
| `DELETE /api/admin/accounts/{user_id}` | admin | safeguards: cannot delete yourself, the last admin or the super-admin |

### `/api/languages` (compilation) ([routers/compilation.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/compilation.py))

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /api/languages/{lang_id}/compilation` | user | data bundle for compilation page (all active parameters + answers + admin_note for admins only) |
| `POST /api/languages/{lang_id}/parameters/{param_id}/save_block` | user | saves a parameter block: optimistic concurrency check, `≥2 examples on yes/unsure` validation, recompute of `LanguageParameter`, DAG run as `BackgroundTask` |
| `GET /api/languages/{lang_id}/debug` | admin | debug page (init/eval values for all parameters + conditions) |
| `GET /api/languages/{lang_id}/parameters/{param_id}/block` | user | single block (used to merge conflicts) |
| `POST /api/languages/{lang_id}/workflow/submit` | assigned user | `draft → submitted` |
| `POST /api/languages/{lang_id}/workflow/validate` | admin | `submitted → validated` |
| `POST /api/languages/{lang_id}/workflow/send_back` | admin | `submitted → draft`, with a note |
| `PUT /api/languages/{lang_id}/completion-override` | super-admin | forces or resets completion |
| `POST /api/languages/{lang_id}/workflow/run_dag` | admin | runs the DAG on the language |
| `GET /api/languages/examples/search` | user | example search for the import selector in compilation (same-language priority) |

### `/api/admin/languages` ([routers/languages.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/languages.py))

Language CRUD (list, get, create, update, delete, duplicate). See file for details.

### `/api/admin/parameters` ([routers/parameters.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/parameters.py))

Parameter CRUD + reorder + deactivate (with password confirmation). PDF export endpoints for a single parameter or all of them.

### `/api/admin/parameters/graph` ([routers/parameters_graph.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/parameters_graph.py))

Implicational DAG graph viewable in [ParameterGraph.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/features/parameters/ParameterGraph.jsx).

### `/api/admin/questions` ([routers/questions.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/questions.py))

Question CRUD, activate/deactivate, copy of examples. Deletion requires a deactivated question and archives the linked data.

### `/api/admin/motivations` ([routers/motivations.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/motivations.py))

Motivation CRUD + linkage to `QuestionAllowedMotivation`.

### `/api/admin/taxonomy` ([routers/taxonomy.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/taxonomy.py))

CRUD of the top-family > family > group hierarchy. Drag & drop in [Taxonomy.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/features/taxonomy/Taxonomy.jsx). Creating, renaming and moving realign the languages ([services/taxonomy_sync.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/taxonomy_sync.py)); `GET /tree` also returns the languages of every item and the "To assign" names.

### `/api/glossary` + `/api/admin/glossary` ([routers/glossary.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/glossary.py))

`/api/glossary` (no auth) read-only, `/api/admin/glossary` admin CRUD.

### `/api/content/{key}` ([routers/instructions.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/instructions.py))

Editable HTML blocks for signed-in users: `GET` (any user), `PUT` (admin).

### `/api/public/site-content`, `/api/public/map-data`, `/api/admin/site-content/{key}` ([routers/site_content.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/site_content.py))

Public content for the home and How to cite pages, plus its admin editing.

### `/api/tablea` ([routers/tablea.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/tablea.py))

| Endpoint | Auth | Output |
|---|---|---|
| `GET /api/tablea/options` | user | filter dropdowns (top family, family, group, schema, type, level, template, languages) |
| `POST /api/tablea/matrix` | admin | cross-language matrix (params or questions in rows) |
| `POST /api/tablea/export/xlsx` | admin | XLSX with citation header |
| `POST /api/tablea/export/csv` | admin | transposed CSV |
| `POST /api/tablea/export/distances` | admin | Hamming/Jaccard matrices in `.txt` |
| `POST /api/tablea/export/geo_distances` | admin | km GCD matrices |
| `POST /api/tablea/export/dendrograms` | admin | UPGMA dendrograms in PNG |
| `POST /api/tablea/export/cluster_map` | admin | interactive HTML map of UPGMA clusters |
| `POST /api/tablea/export/pca` | admin | PCA analysis in PNG |
| `POST /api/tablea/export/mantel` | admin | Mantel test on subset of {GCD, Hamming, Jaccard+} |

### `/api/queries` ([routers/queries.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/queries.py))

Analytic queries Q1-Q13 (Q4-Q6, Q8-Q9 and Q12-Q13 share endpoints). See [QueriesDashboard.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/features/queries/QueriesDashboard.jsx). All admin-only.

### `/api/admin/dashboard`, `/api/user/dashboard` ([routers/dashboard.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/dashboard.py))

Aggregates for the Dashboard widget (admin: things to fix, languages awaiting review, languages by status, latest changes; user: assigned languages and parameters).

### `/api/admin/backups`, `/api/admin/backups/parameters` ([routers/backup.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/backup.py), [routers/parameters_backup.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/parameters_backup.py))

Snapshots via Submission/ParameterSubmission, listing per timestamp.

### `/api/admin/backup-restore` ([routers/backup_restore.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/backup_restore.py))

Restore of a previous backup from a ZIP bundle (super-admin only, background job).

### `/api/admin/import` ([routers/import_excel.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/import_excel.py))

Super-admin-only Excel import, kept as an emergency tool (data entry from Excel is closed): structured import with a 50 MB cap, [services/excel_import.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/excel_import.py).

### `/api/export`, `/api/admin/export` ([routers/export.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/export.py))

Single-language XLSX and PDF under `/api/export/language/{lang_id}`. Under `/api/admin/export`: languages ZIP and full-backup ZIP (background jobs), GCD txt, language list and schema XLSX.

### `/api/admin/recompute` ([routers/recompute.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/recompute.py))

Async "recompute final values for all languages" job: reruns DAG + consolidate on every language. Status polling like the ZIP export.

### `/api/admin/versions`, `/api/admin/archived-questions` ([routers/history.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/history.py), [routers/archived_questions.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/archived_questions.py))

`EntityVersion` filterable history + access to the archive of questions/answers.

### Other routers

| Prefix | Scope |
|---|---|
| `/api/consents`, `/api/legal-documents`, `/api/admin/legal-documents` | consents and legal document versions |
| `/api/presence` | who is editing what (ephemeral) |
| `/api/whats-new`, `/api/admin/whats-new` | slide announcement; publishing is super-admin only |
| `/api/admin/email` | SMTP status and test message |

---

## 9. Language compilation workflow

### States

```
             submit                validate
   draft ─────────────► submitted ─────────► validated
     ▲                      │                    │
     └──── send_back ───────┘                    │
     └──── an answer changes ────────────────────┘
```

### Permissions

- `submit` (Confirm button): the assigned user only.
- `validate` / `send_back`: admins only, from `submitted`.

### Who can write

The status **never locks** writing. `ensure_can_edit_block` ([services/permissions.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/permissions.py)): admin, the user assigned to the language or to that parameter; otherwise 403.

### `save_parameter_block` (the heart of the application)

Endpoint: `POST /api/languages/{lang_id}/parameters/{param_id}/save_block` ([compilation.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/compilation.py)).

Sequence:

1. **Pessimistic lock** on `Language` (`SELECT ... FOR UPDATE`) to serialize two concurrent saves on the same language.
2. **`ensure_can_edit_block`** (see above).
3. **Optimistic concurrency check**: the client sends `expected_last_modified` (the MAX(updated_at) of the parameter's Answers at fetch time; `null` if the block was empty, and the check applies in that case too). If the current value in the DB differs → 409 with `error: stale_block`; the frontend downloads the current block (GET `/block`) and runs a three-way comparison per question and per part (start / mine / current, examples compared by content): if the changed parts do not overlap and the result respects the save rules, it saves again on its own once; otherwise it shows the Keep my changes / Discard changes window with only the parts in common. The answer's `updated_at` also moves when only examples or motivations change.
4. **Upsert `LanguageParameterStatus`**: clear the ✎ marks set before `opened_at` (when the client opened the block; marks set later stay) and recompute `needs_review` and save `admin_note` if admin.
5. **For each Answer in the payload**:
   - normalize `response_text` (`""` → `None`);
   - if `response_text in ('yes', 'unsure')` validate ≥2 non-empty examples, otherwise `400 missing_examples` with the offending `question_id` (frontend uses this to scroll and flash the card);
   - upsert the `Answer`, recreate `AnswerMotivation` (if `no`) and `Example` (for any given answer: `yes`/`no`/`unsure`/`missing`);
   - append to the `touched` list.
6. **Versioning**: every Answer that really changed (snapshot diff) gets an `EntityVersion`; a `validated` language goes back to `draft`.
7. `db.commit()`.
8. **Recompute consolidate** for the parameter on the language (`recompute_and_persist_language_parameter`): recomputes `LanguageParameter.value_orig` and `warning_orig` aggregating the Answers. `warning_orig=True` = conflict: a normal question and a stop question are both answered `yes` (red **!** badge on the parameter's square).
9. `db.commit()`.
10. **DAG** (`run_dag_for_language`) scheduled as a `BackgroundTask`: runs after the response has been sent to the client. Updates `LanguageParameterEval.value_eval/warning_eval` for all parameters of the language, propagating the implicational conditions.

Return: `{ detail, last_modified }` — the client uses `last_modified` as the new fingerprint for the next save.

### The implicational DAG

See [services/dag_eval.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/dag_eval.py).

- For every `ParameterDef.implicational_condition` (e.g. `+SPK & -DEM`), the cited "ref" parameters are extracted.
- A `ref → target` graph is built (a target parameter depends on its refs).
- Topological sort.
- Before the loop, parameters with `warning_orig=True` (answer conflict) enter the set of **uncertain** parameters.
- In order, for each target parameter (refs come earlier in the order, so the condition uses their already computed `value_eval`):
    - **unusable condition** (wrong syntax, missing or deactivated ref, circular dependency) → `?` with `warning_eval=True`; it goes into `formula_errors`, shown at the top of the Debug page;
    - **no condition** → `value_eval = value_orig`; `?` if `value_orig` is empty or the parameter is uncertain;
    - **a ref is uncertain** → `?` with `warning_eval=True`, without evaluating the condition;
    - **condition not satisfied** → `0` (neutralized) with `warning_eval=False`: the parameter leaves the uncertain set, even if it had an answer conflict;
    - **condition satisfied** → `value_eval = value_orig`; `?` if `value_orig` is empty or the parameter is uncertain.
- Every `?` makes the parameter uncertain, so warnings propagate to all descendants until they meet an unsatisfied condition (the `0` stops the propagation).
- `value_eval = '?'` if and only if `warning_eval = True`.

The idea: a parameter is "comparable" only when its linguistic preconditions are met; otherwise the original value is masked as `0`.

`logic_parser.py` uses **pyparsing** (locked at version `3.1.2`) to support the grammar `+P`, `-P`, `0P`, `&` (or `and`), `|` (or `or`), `not`, parentheses.

---

## 10. Key features

### TableA ([routers/tablea.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/tablea.py), [features/tablea/TableA.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/features/tablea/TableA.jsx))

**Languages × parameters** (or languages × questions) matrix. Filters: top-family/family/group, specific languages (checkboxes), parameter schema/type/level, question template/stop. Manual row selection.

Exports: XLSX, transposed CSV, Hamming/Jaccard distance matrices (.txt zip), geographic GCD distances (km), dendrograms PNG, interactive HTML cluster map, PCA, Mantel test.

### Queries Dashboard (Q1-Q13) ([routers/queries.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/queries.py), [features/queries/QueriesDashboard.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/features/queries/QueriesDashboard.jsx))

DB query dashboard with 13 predefined views:

- Q1: implicational conditions per parameter
- Q2: parameter values across all languages
- Q3: why a parameter is neutralized for a language
- Q4-Q6: parameters with value +/-/0 per language
- Q7: comparable parameters between two languages
- Q8, Q9, Q12, Q13: questions answered yes/no/unsure/missing per language
- Q11: unanswered questions per language
- Q10: answers and examples per question

Q3 (`BlameTable`) is worth a note: it reconstructs **why** a parameter was forced to 0 by showing which condition failed and what the value of each cited ref was.

### History & Backups ([features/history/](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/features/history/))

3 tabs:

- **Changes** — `EntityVersion` feed grouped by day, one sentence per version with the changed fields (`changed_fields` from `GET /api/admin/versions`). Search (ID, note, author) and the From/To dates are always visible and run automatically; the other filters (entity_type, user, operation, source) sit behind "More filters". Drawer with before/after diff for each version.
- **Full backups** — Submission and ParameterSubmission listed per timestamp, drawer detail.
- **Old questions archive** — archived questions with their historical answers.

### Backup

- **ZIP bundle** downloadable/uploadable from [BackupRestore.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/features/admin/BackupRestore.jsx). 200 MB cap, validation against path-traversal and zip-bomb.
- **Weekly pg_dump** from the `backup` sidecar ([docker-compose.prod.yml](https://github.com/gb-993/progetto_lingue_3/blob/main/docker-compose.prod.yml)). Volume `pcm_backups`, KEEP=3, encrypted with age if `BACKUP_AGE_RECIPIENT` is set.
- **Excel import/export**: structured round-trip in [services/excel_import.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/excel_import.py) and [services/excel_export.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/excel_export.py). 50 MB file cap.

---

## 11. Background services and processes

### FastAPI `BackgroundTasks`

- `_run_dag_in_background` ([compilation.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/compilation.py)): post-`save_block`, runs the DAG on a dedicated DB session. Errors logged, never propagated.

### Async jobs with polling

Pattern used for the ZIP exports (`/api/admin/export/*/zip`), mass recompute (`/api/admin/recompute/all`) and backup restore (`/api/admin/backup-restore`):

1. `POST` on the endpoint → returns `{ job_id }`; progress is kept in memory by `services/migration_progress.py`.
2. Frontend polls `GET /status/{job_id}` every 1.5s reading `{ phase, phase_label, current, total, finished, error }`.
3. When `finished:true` and no `error`: `GET /download/{job_id}` to fetch the file (or success notification for recompute).

Cleanup: 1h TTL on completed jobs, no server-side cancel (cancel = closes the toast; the job continues to run).

### Production sidecars

- `backup`: `pg_dump` every 7 days, keeps the last 3.
- `cleaner`: daily removal of dangling images and orphan build cache; never containers or volumes.

---

## 12. Frontend SPA

### Routing ([App.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/App.jsx))

`createBrowserRouter` with three route layers:

- **public**: `/`, `/how-to-cite`, `/login`, `/forgot-password`, `/reset-password`;
- **authenticated**: `/dashboard`, `/me`, `/languages`, `/languages/:id/data`, `/parameters`, `/parameters/:id/data`, `/glossary`, `/instructions`, `/manual`;
- **admin** (`<AdminRoute>`): `/admin/*`, `/languages/add`, `/languages/:id/edit|debug`, `/tablea`, `/queries`; `requireSuperAdmin` for Backup Restore and What's New.

`Layout` has a collapsible sidebar, topbar with breadcrumb, theme switch, `BackToTop` and footer.

### Context

[AuthContext.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/context/AuthContext.jsx): single provider for `user`, `loading`, `login(token)`, `logout(redirectTo='/login')`, `isAdmin`. Loaded inside `RouterProvider` so consumers can use router hooks.

### Centralized `axios` client ([api.js](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/api.js))

- `baseURL`: `http://localhost:8000` in dev, `''` in prod (relative paths served by Caddy).
- Request interceptor: adds `Authorization: Bearer <token>` if present.
- Response interceptor: on 401 removes the token and redirects to `/login` (except when already on public routes `/`, `/login`, `/how-to-cite`). On 403 with `required_acceptance` it reopens the consent window.

### Form dirty-tracking pattern

The most complex forms (e.g. language compilation) use:

- `useFormDraft` ([utils/useFormDraft.js](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/utils/useFormDraft.js)): autosave of the draft to localStorage with namespacing to avoid clashes between different entities; it stores only the fields changed from the loaded values (`baseline`), so reopening the form does not put outdated values back into the other fields; the draft also remembers the form `fingerprint` it started from and, if it changed by the time the form is reopened, shows the same Keep my changes / Discard changes window as the save;
- Edit Parameter / Question / Language forms: the GET returns a `fingerprint` of the form fields, the PUT sends it back as `expected_fingerprint`; if someone saved in the meantime → 409 `error: stale_entity` ; the form merges the fields not in common on its own (`saveWithMerge` in staleEditDialog.jsx, `mergeFields` in utils/changedFields.js) and shows the Keep my changes / Discard changes window only for fields changed by both ([components/staleEditDialog.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/components/staleEditDialog.jsx), [services/edit_conflicts.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/services/edit_conflicts.py));
- presence ([utils/usePresence.js](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/utils/usePresence.js), [routers/presence.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/routers/presence.py), [components/Presence.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/components/Presence.jsx)): heartbeat every 15 s when alone, 3 s when others are there; the browser also sends the `section` (nearest `data-presence-section` attribute or, failing that, the field's `name`, inside the page's `data-presence-root` container) and `typing` while typing in a text field; the server stores `section`/`typing_at` in `editing_sessions` and replies with `people` and `sections` (first and last name of who is there, per section with `typing`); "is typing" lasts 6 s;
- `useUnsavedChangesGuard` ([utils/useUnsavedChangesGuard.js](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/utils/useUnsavedChangesGuard.js)): combines `beforeunload` (tab close/refresh) + react-router's `useBlocker` (in-app navigation, breadcrumb, back).

See [LanguageData.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/features/compilation/LanguageData.jsx) for the full pattern.

### Example clipboard ([utils/exampleClipboard.js](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/utils/exampleClipboard.js))

In-app clipboard (localStorage) for copying an example from one question to another **within the same language**. Persists cross-tab. Auto-cleared when entering a language different from the source, to avoid dragging an "orphan" example around.

---

## 13. Deploy

Manual: commit (a local pre-commit hook rebuilds `frontend/dist/`), push, redeploy the stack from Portainer. Services: `db`, `backend`, `caddy`, `backup`, `cleaner`, each with a `mem_limit`. The backend runs `alembic upgrade head` at startup.

---

## 14. Testing

### Backend

pytest suite in [backend/tests/](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/tests/), SQLite in-memory ([conftest.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/tests/conftest.py)); permissions are tested over HTTP in `test_http_permissions.py`.

PowerShell in `backend/`:

```powershell
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest tests -q
```

### Frontend

No test suite. `npm run lint` reports pre-existing errors.

---

## 15. Known technical debt

- **Token in localStorage**: an XSS could read it; the alternative is an HttpOnly cookie.
- **Lazy loading**: almost all admin routes are imported statically in [App.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/App.jsx).
- **`Language.updated_at`** does not change when answers change.
- **Naive UTC datetimes** ([time_utils.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/time_utils.py)) instead of `TIMESTAMPTZ`.
- **Duplicated taxonomy**: the `family`/`top_level_family`/`grp` strings and the matching FKs must be kept aligned.

---

*If in doubt about the code, always start from [backend/main.py](https://github.com/gb-993/progetto_lingue_3/blob/main/backend/main.py) (backend entrypoint) and [frontend/src/App.jsx](https://github.com/gb-993/progetto_lingue_3/blob/main/frontend/src/App.jsx) (SPA entrypoint): from there everything else is reachable via imports.*
