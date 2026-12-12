# PCM-Hub — Documentazione tecnica

Documentazione di riferimento per sviluppatori e manutentori. Per l'utilizzo del sito da parte di linguisti/admin vedi [manuale_utente_it.md](manuale_utente_it.md).

---

## Indice

1. [Panoramica](#1-panoramica)
2. [Stack tecnologico](#2-stack-tecnologico)
3. [Architettura](#3-architettura)
4. [Setup dell'ambiente di sviluppo](#4-setup-dellambiente-di-sviluppo)
5. [Struttura del repository](#5-struttura-del-repository)
6. [Modello dei dati](#6-modello-dei-dati)
7. [Autenticazione e autorizzazione](#7-autenticazione-e-autorizzazione)
8. [API reference](#8-api-reference)
9. [Workflow di compilazione di una lingua](#9-workflow-di-compilazione-di-una-lingua)
10. [Funzionalità chiave](#10-funzionalità-chiave)
11. [Servizi e processi in background](#11-servizi-e-processi-in-background)
12. [Frontend SPA](#12-frontend-spa)
13. [Deploy](#13-deploy)
14. [Testing](#14-testing)
15. [Debt tecnico noto](#15-debt-tecnico-noto)

---

## 1. Panoramica

PCM-Hub è la web app del **Parametric Comparison Method** (PCM, Longobardi & Guardiano 2009): raccoglie, organizza e confronta dati sintattici di lingue naturali tramite un set di **parametri universali**. Ogni lingua viene "compilata" (un linguista assegnato risponde a un set di domande per ogni parametro) e l'app produce in automatico le matrici comparative, le distanze inter-lingua, dendrogrammi, mappe geografiche e altri output di analisi.

Tre categorie di utenti:

- **Public** (anonimo): vede la home con la mappa interattiva delle lingue e le citation guidelines.
- **User** (linguista): compila le lingue che gli sono state assegnate, accede a glossario, istruzioni, lista lingue.
- **Admin**: gestisce parametri, domande, motivazioni, tassonomia, account, backup, export massivi, TableA, query analitiche cross-lingua.

L'istanza di produzione è ospitata sul dominio `hub.parametricomparison.unimore.it` su una VM gestita via Portainer.

---

## 2. Stack tecnologico

| Layer | Tecnologia | Note |
|---|---|---|
| Backend | **FastAPI** + Uvicorn | Python 3.x, [backend/main.py](backend/main.py) |
| ORM | **SQLAlchemy 2.x** | [backend/models.py](backend/models.py) |
| DB | **PostgreSQL 16** | Postgres in Alpine, schema gestito da Alembic |
| Migrations | **Alembic** | [backend/alembic/](backend/alembic/) |
| Auth | JWT (python-jose) + bcrypt | Token Bearer in header, no cookie |
| Rate limiting | **slowapi** | login 5 tentativi/min/IP |
| Frontend | **React 19 + Vite** | [frontend/src/](frontend/src/) |
| Routing SPA | **react-router-dom v7** | `createBrowserRouter` |
| Mappe | **OpenLayers** | OSM tiles |
| Editor WYSIWYG | **TinyMCE** | lazy-loaded, solo admin |
| Charts/analitica | scipy, numpy, matplotlib, plotly | server-side rendering per export |
| Reverse proxy + HTTPS | **Caddy 2** | [caddy/Caddyfile](caddy/Caddyfile) |
| Container | Docker Compose | dev: [docker-compose.yml](docker-compose.yml); prod: [docker-compose.prod.yml](docker-compose.prod.yml) |

---

## 3. Architettura

### Vista a runtime (produzione)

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
                  │  PostgreSQL 16  │◄─────┤   backup    │  pg_dump settimanale
                  └─────────────────┘      └─────────────┘

                  cleaner  pulizia giornaliera di immagini orfane e build cache
```

La SPA non viene compilata sulla VM: `frontend/dist/` è committata e copiata nell'immagine di Caddy ([caddy/Dockerfile](caddy/Dockerfile)). Volumi nominati: `postgres_data`, `caddy_data`, `caddy_config`, `pcm_backups`, `legal_archive`, `app_logs`.

### Vista logica (componenti backend)

```
backend/
├── main.py              ← FastAPI app, CORS, rate limiter, lifespan, router include
├── config.py            ← env vars, fail-fast in prod
├── auth.py              ← bcrypt + JWT helpers
├── dependencies.py      ← get_db, get_current_user, require_admin, require_super_admin
├── consent_enforcement.py ← 403 finché non si accettano i documenti legali correnti
├── database.py          ← create_engine, SessionLocal
├── models.py            ← TUTTI i modelli SQLAlchemy
├── time_utils.py        ← utc_now() naive UTC
├── rate_limit.py        ← limiter slowapi condiviso
├── routers/             ← un file per area funzionale (vedi §8)
└── services/            ← logica complessa fuori dai router (DAG, export, ecc.)
```

I **router** delegano alla logica di business presente in [backend/services/](backend/services/) per mantenere gli endpoint sottili. Esempi:

- `services/dag_eval.py` — esegue il DAG implicazionale dei parametri per una lingua
- `services/recompute.py` — ricalcola i `value_orig`/`value_eval` di un parametro su tutte le lingue
- `services/excel_import.py`, `services/excel_export.py` — round-trip Excel
- `services/backup_service.py`, `services/parameter_backup_service.py` — snapshot di lingue e parametri
- `services/versioning.py` — registra `EntityVersion` per audit
- `services/taxonomy_sync.py` — riallinea le lingue dopo modifiche alla tassonomia

---

## 4. Setup dell'ambiente di sviluppo

### Prerequisiti

- Docker Desktop (con Compose v2)
- Git
- Per lavorare sul codice: editor a piacere (consigliato VS Code)

### Primo avvio

```powershell
git clone <repo-url> pcm-hub
cd pcm-hub
copy .env.example .env
# Modifica .env se vuoi (default funzionano per dev)
docker compose up -d
docker compose exec backend alembic upgrade head
```

Al primo avvio [services/admin_bootstrap.py](backend/services/admin_bootstrap.py) crea automaticamente un admin con le credenziali di `ADMIN_EMAIL`/`ADMIN_PASSWORD` (default dev: `admin@local`/`admin`).

URL:

- Frontend Vite dev: <http://localhost:5173>
- Backend FastAPI: <http://localhost:8000>
- Swagger UI (solo dev): <http://localhost:8000/docs>
- DB Postgres dall'host: `127.0.0.1:5433` (utente/password da `.env`)

### Hot reload

- Backend: `uvicorn --reload` riavvia su modifica di file Python (volume bind-mount `./backend:/app`).
- Frontend: Vite HMR.

### Trappola comune (`node_modules` disallineato)

Il container `pcm_frontend` ha un volume anonimo che maschera `/app/node_modules`. Se aggiungi una dipendenza in `package.json` la prima volta non la troverai dentro al container. Soluzione:

```powershell
docker compose exec frontend npm ci
```

In **prod** non succede: la SPA è servita già compilata.

### Variabili d'ambiente (vedi [backend/config.py](backend/config.py))

| Var | Dev default | Prod | Note |
|---|---|---|---|
| `ENV` | `dev` | `prod` | abilita fail-fast |
| `SECRET_KEY` | `dev-insecure-change-me` | obbligatoria | JWT signing |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | `30` | scadenza token |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@local` / `admin` | obbligatorie | bootstrap primo admin |
| `POSTGRES_*` | `pcm_user`/`pcm_password`/`pcm_hub` | obbligatorie | credenziali DB |
| `DATABASE_URL` | costruito | esplicito | override URL completo |
| `CORS_ORIGINS` | `http://localhost:5173,...` | dominio prod | whitelist CORS, no wildcard |
| `SITE_URL` | `http://localhost:5173` | obbligatoria | link nelle mail |
| `SMTP_*` | facoltative | obbligatorie | mail di benvenuto e reset password |

In prod: SECRET_KEY, ADMIN_EMAIL, ADMIN_PASSWORD obbligatorie. Senza, l'app **non parte** (vedi [config.py](backend/config.py) §Auth/JWT, §Bootstrap admin).

---

## 5. Struttura del repository

```
pcm-hub/
├── backend/                 ← FastAPI + SQLAlchemy + Alembic
│   ├── alembic/             ← migrations versionate
│   ├── routers/             ← endpoint per area funzionale (vedi §8)
│   ├── services/            ← logica complessa (DAG, export, backup, ecc.)
│   ├── tests/               ← pytest + sqlite in-memory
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
│   │   ├── api.js           ← axios client centralizzato
│   │   ├── App.jsx          ← createBrowserRouter
│   │   ├── main.jsx
│   │   ├── context/
│   │   │   └── AuthContext.jsx
│   │   ├── components/      ← Layout, AdminRoute, Drawer, ecc.
│   │   ├── features/        ← un sottodir per area funzionale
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
│   │   └── utils/           ← helper condivisi (search, dateFormat, ecc.)
│   ├── public/              ← favicon, PDF informative, asset statici
│   ├── package.json
│   └── Dockerfile
├── caddy/
│   └── Caddyfile            ← reverse proxy + HTTPS Let's Encrypt
├── docker-compose.yml       ← stack dev
├── docker-compose.prod.yml  ← stack prod (Portainer)
├── tools/manual/            ← PDF dei manuali (build.mjs) e screenshot (screenshots.mjs)
├── .env.example             ← template env
└── docs/                    ← (questa cartella)
    ├── documentation_it.md  ← (questo file)
    ├── documentation_en.md
    ├── manuale_utente_it.md
    └── user_manual_en.md
```

---

## 6. Modello dei dati

> ⚠ La **fonte di verità** sui modelli è sempre [backend/models.py](backend/models.py). Questo capitolo è una mappa per orientarsi, non un riferimento campo-per-campo che andrà fatalmente out-of-sync. Le migrazioni Alembic in [backend/alembic/versions/](backend/alembic/versions/) congelano il DDL effettivo applicato.

### 6.1 Mappa delle famiglie

I modelli si raggruppano in 7 famiglie logiche:

| Famiglia | Scope | Modelli |
|---|---|---|
| **Auth & Users** | Identità, ruoli, assegnazioni | `User`, `PasswordResetToken`, `UserParameterAssignment`, `LegalDocument`, `Consent`, `EditingSession` |
| **Lingue & Tassonomia** | Lingue + gerarchia (top-family > family > group) | `Language`, `TopFamily`, `Family`, `Group` |
| **Parametri & Domande** | Definizione parametri, condizioni implicazionali, valutazione per lingua | `ParameterDef`, `Question`, `ParamSchema`, `ParamType`, `ParamLevelOfComparison`, `LanguageParameter`, `LanguageParameterEval`, `LanguageParameterStatus`, `ModifiedQuestionMark`, `ParameterChangeLog`, `ParameterAlias`, `QuestionAlias`, `LanguageAlias` |
| **Risposte & Esempi** | Compilazione di un linguista per una lingua | `Answer`, `Example`, `Motivation`, `QuestionAllowedMotivation`, `AnswerMotivation` |
| **Backup & Submission** | Snapshot di lingue (dati) e parametri (definizioni) | `Submission`, `SubmissionAnswer`, `SubmissionExample`, `SubmissionAnswerMotivation`, `SubmissionParam`, `ParameterSubmission`, `ParameterSubmissionQuestion`, `ParameterSubmissionAllowedMotivation` |
| **Archivio Domande** | Domande "ritirate" + dati ad esse collegati, freezati | `ArchivedQuestion`, `ArchivedQuestionMotivation`, `ArchivedAnswer`, `ArchivedExample`, `ArchivedAnswerMotivation` |
| **Cronologia & Site Content** | Audit/diff + contenuti dinamici + glossario | `EntityVersion`, `SiteContent`, `Glossary`, `WhatsNewView`, `WhatsNewImage` |

### 6.2 Diagrammi ER per famiglia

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

#### Lingue & Tassonomia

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
        int assigned_user_id FK
        enum status "draft|submitted|validated"
        enum completion_override "empty|incomplete|complete"
        text rejection_note
        datetime submitted_at
        datetime reviewed_at
        datetime updated_at
    }
```

#### Parametri & Domande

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
        string implicational_condition "es. +SPK & -DEM"
        text description_of_condition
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

`ParamSchema`, `ParamType`, `ParamLevelOfComparison` sono tabelle di lookup (id+label) usate per popolare le tendine di ParameterForm; il valore "vincente" resta la stringa salvata su `ParameterDef.schema/param_type/level_of_comparison`.

#### Risposte & Esempi (compilazione)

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

`Answer` ha `UniqueConstraint(language_id, question_id)` → una sola Answer per (lingua, domanda).

#### Backup & Submission (snapshot)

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

Le `Submission*` congelano lo stato di una lingua nel tempo (per il restore), le `ParameterSubmission*` congelano la definizione di un parametro. **In entrambi i casi** i riferimenti verso `Language`/`Question`/`Motivation` sono salvati come stringhe (no FK rigide), così uno snapshot resta leggibile anche se l'entità originale è stata cancellata o rinominata. Pattern denormalizzato voluto.

#### Archivio Domande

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

Quando una `Question` viene modificata in modo non compatibile con i dati raccolti, le `Answer`/`Example`/`AnswerMotivation` collegate vengono spostate qui insieme a uno snapshot della Question stessa. Anche qui le motivations e le lingue sono denormalizzate (code/label/name come stringhe).

#### Cronologia & Site Content

```mermaid
erDiagram
    User ||..o{ EntityVersion : "by"
    User ||..o{ SiteContent : "updated_by"

    EntityVersion {
        int id PK
        string entity_type "parameter|question|motivation|language|answer"
        string entity_id
        json snapshot "stato dopo la modifica"
        string operation "create|update|delete"
        string source "manual|excel_import|system"
        text note
        int user_id FK
        datetime created_at
    }
    SiteContent {
        string key PK "es. instr_body"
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

`EntityVersion` è la tabella generica usata per audit/diff: ogni modifica di Parameter/Question/Motivation/Language/Answer ne genera una riga con lo snapshot completo, e nella UI History si visualizza il "prima/dopo" confrontando con la versione precedente. Vedi [services/versioning.py](backend/services/versioning.py).

### 6.3 Modelli chiave (dettaglio)

Per le 5 entità più centrali ecco le **invarianti** importanti, che le tabelle di sopra non mostrano:

#### `User`

- `email` `UNIQUE`. Nel codice viene sempre `email.lower()` prima di salvare/cercare (vedi [routers/users.py](backend/routers/users.py)).
- `role` è un Enum Postgres con valori `admin|user|public`. Modificarlo richiede una migrazione Alembic dedicata (Alembic non gestisce nativamente l'evoluzione degli enum, va fatto a mano con `ALTER TYPE`).
- I consensi legali stanno in `Consent` + `LegalDocument`; `terms_accepted*` sono campi storici.
- `is_active=False` blocca il login e invalida i token.
- L'eliminazione di un User che ha lingue assegnate non cascade-elimina la lingua: `assigned_user_id` viene messo a NULL ([routers/users.py](backend/routers/users.py) `delete_account`).

#### `Language`

- `id` è una **stringa** di max 10 caratteri (es. `ITA`, `LATC`), case-insensitive nelle query (vedi pattern `func.lower(Language.id) == lang_id.lower()` in [compilation.py](backend/routers/compilation.py)).
- I tre campi `top_level_family`, `family`, `grp` sono **stringhe denormalizzate**, parallele alle FK `top_family_id`/`family_id`/`group_id`. Tenute sincronizzate al save della lingua ([LanguageForm.jsx](frontend/src/features/languages/LanguageForm.jsx) → `resolve_taxonomy` in [languages.py](backend/routers/languages.py)) e dalla pagina Taxonomy: creazione, rinomina e spostamento di una voce riallineano stringhe e FK delle lingue interessate tramite [services/taxonomy_sync.py](backend/services/taxonomy_sync.py), con una riga `EntityVersion` per ogni lingua il cui nome cambia. Le stringhe restano la fonte di verità per filtri e export, le FK servono alle tendine della scheda lingua.
- `status` è un'etichetta di revisione (`draft` / `submitted` / `validated`) e non blocca la scrittura. Vedi §9. Il completamento è calcolato dai colori dei parametri ([services/param_state.py](backend/services/param_state.py)); `completion_override` (super-admin) lo forza.
- `updated_at` è bumpato automaticamente da SQLAlchemy a ogni UPDATE della riga `Language`. **Cambi alle answers non aggiornano questo campo.**

#### `ParameterDef`

- `id` stringa, max 10 caratteri (es. `FGM`, `SPK`).
- `implicational_condition`: stringa con sintassi tipo `+SPK & -DEM`, parsata da [services/logic_parser.py](backend/services/logic_parser.py) (pyparsing). Validata al save in [routers/parameters.py](backend/routers/parameters.py).
- `is_active=False` esclude il parametro dalla compilazione, dal DAG, da TableA, dagli export. Mantenere lo storico delle risposte è gestito dall'archivio (vedi sotto e §10).
- `position` è l'ordine di visualizzazione (drag & drop in ParameterList). Riordinare invoca `POST /api/admin/parameters/reorder` che riassegna le `position` di tutti i parametri.
- Cancellare un `ParameterDef` cascade-cancella le `Question` (cascade SQLAlchemy `all, delete-orphan`).

#### `Question`

- `id` stringa, max 40 caratteri (convenzione: `<param_id>_<NN>`, es. `FGM_01`).
- `is_stop_question=True` segna le "domande di chiusura" del blocco parametro.
- `instruction`, `instruction_yes`, `instruction_no`, `example_yes`, `help_info` sono testo libero che la UI di compilazione mostra contestualmente alla risposta scelta dal linguista (vedi [QuestionRow.jsx](frontend/src/features/compilation/QuestionRow.jsx)).
- `is_active=False`: la domanda non viene proposta in compilazione; le risposte restano.
- Solo l'eliminazione definitiva (possibile su domande disattivate) sposta risposte ed esempi nell'archivio ([services/question_delete.py](backend/services/question_delete.py), [services/archive_service.py](backend/services/archive_service.py)). Una modifica segna le lingue già compilate come da ricontrollare (`ModifiedQuestionMark`), tranne con "Minor change".

#### `Answer`

- `UniqueConstraint(language_id, question_id)`: **una sola Answer per (lingua, domanda)**.
- `response_text` è un Enum nullable `yes|no|unsure|missing`. La stringa vuota nel payload diventa `None`. `internal_variation` è ammessa solo con `yes`/`no`.
- Vincolo applicativo (non DB): se `response_text in ('yes','unsure')`, **almeno 2 esempi non vuoti** devono essere presenti. Validato in `save_parameter_block` con `HTTPException(400, code="missing_examples")`. Il frontend usa il payload strutturato per scrollare alla card incriminata e applicarle un highlight rosso.
- `updated_at` bumpato a ogni UPDATE: usato come **fingerprint** per l'optimistic concurrency check del save (vedi §9).

---

## 7. Autenticazione e autorizzazione

### Login

Endpoint: `POST /auth/login` ([routers/auth.py](backend/routers/auth.py)).

- Rate-limit: 5 tentativi/minuto per IP (slowapi). Quando superato → HTTP 429.
- Verifica password con `bcrypt.checkpw` ([auth.py](backend/auth.py)).
- Risposta: `{ access_token, token_type: "bearer", role, name }`.

### JWT

- Algoritmo: HS256 (configurabile via `JWT_ALGORITHM`).
- Payload: `{ sub: <user id>, role, pv, exp }`. `pv` è un'impronta della password: cambiandola i token precedenti smettono di valere.
- Scadenza: `ACCESS_TOKEN_EXPIRE_MINUTES` (default 30).
- Niente refresh token.

### Storage lato client

Il frontend salva il token in **localStorage**. Conseguenze:

- L'interceptor di request in [api.js](frontend/src/api.js) aggiunge `Authorization: Bearer <token>` a ogni chiamata.
- L'interceptor di response gestisce 401: rimuove il token e (se non si è su `/`, `/login`, `/how-to-cite`) ridireziona a `/login`.
- Suscettibile a XSS: la migrazione a cookie HttpOnly è un debt noto (§15).

### Dipendenze server-side ([dependencies.py](backend/dependencies.py))

- `get_db()`: yields a `Session`, chiusa al return.
- `get_current_user()`: decodifica il JWT, recupera lo `User` dal DB. 401 se token mancante/scaduto/firma non valida.
- `require_admin()`: controlla `role == "admin"`, altrimenti 403.
- `require_super_admin()`: l'admin la cui email coincide con `ADMIN_EMAIL`.
- [services/permissions.py](backend/services/permissions.py): accesso del non-admin a lingue e parametri assegnati.
- `ConsentEnforcementMiddleware`: 403 con `required_acceptance` finché non si accettano i documenti correnti.

### Mappa autorizzazioni endpoint

| Area | Auth richiesta | Note |
|---|---|---|
| `/auth/login` | nessuna | rate-limited |
| `/healthz` | nessuna | health check Docker |
| `/api/public/*` | nessuna | mappa, site-content, glossario read-only |
| `/api/me`, `/api/me/password` | `get_current_user` | profilo personale |
| `/api/languages/*` (compilazione) | `get_current_user` | non-admin: solo lingua assegnata o parametro assegnato (vedi §9) |
| `/api/admin/*` | `require_admin` | parametri, motivations, taxonomy, accounts, backups, history, ecc. |
| `/api/tablea/options` | `get_current_user` | usato anche dai filtri di LanguageList |
| `/api/tablea/matrix`, `/api/tablea/export/*` | `require_admin` | TableA matrice + export |
| `/api/queries/*` | `require_admin` | dashboard analitica Q1-Q13 |

### Frontend: `<AdminRoute>`

[components/AdminRoute.jsx](frontend/src/components/AdminRoute.jsx) protegge le rotte SPA admin-only leggendo `useAuth().user.role` (NON da `localStorage`, per evitare bypass via DevTools). È solo UX: la difesa vera è server-side.

---

## 8. API reference

Per ogni router elenco prefisso, scope e endpoint principali. Per il dettaglio dei payload Pydantic vedere il file linkato.

### `/auth` ([routers/auth.py](backend/routers/auth.py))

| Endpoint | Auth | Note |
|---|---|---|
| `POST /auth/login` | nessuna | rate-limited 5/min/IP |
| `POST /auth/forgot-password` | nessuna | invia il link di reset |
| `POST /auth/reset-password` | nessuna | imposta la password dal link |

### `/api/me` ([routers/users.py](backend/routers/users.py))

| Endpoint | Auth | Note |
|---|---|---|
| `GET /api/me` | utente | profilo |
| `PUT /api/me` | utente | aggiorna name/surname/email (con validazione formato email) |
| `PUT /api/me/password` | utente | cambia password (richiede `old_password` + min 8 char) |

### `/api/admin/accounts` ([routers/users.py](backend/routers/users.py))

| Endpoint | Auth | Note |
|---|---|---|
| `GET /api/admin/accounts` | admin | lista utenti + lingue assegnate |
| `GET /api/admin/accounts/{user_id}` | admin | dettaglio utente |
| `POST /api/admin/accounts` | admin | crea utente (validazione email + password) |
| `PUT /api/admin/accounts/{user_id}/languages` | admin | sostituisce le lingue assegnate |
| `PUT /api/admin/accounts/{user_id}/parameters` | admin | sostituisce i parametri assegnati |
| `DELETE /api/admin/accounts/{user_id}` | admin | safeguard: non elimina te stesso, non l'ultimo admin |

### `/api/languages` (compilation) ([routers/compilation.py](backend/routers/compilation.py))

| Endpoint | Auth | Note |
|---|---|---|
| `GET /api/languages/{lang_id}/compilation` | utente | bundle dati per la pagina di compilazione (tutti i parametri attivi + answers + admin_note solo per admin) |
| `POST /api/languages/{lang_id}/parameters/{param_id}/save_block` | utente | salva un blocco parametro: optimistic concurrency check, validazione `≥2 esempi su yes/unsure`, ricalcolo `LanguageParameter`, DAG eseguito in `BackgroundTask` |
| `GET /api/languages/{lang_id}/debug` | admin | debug page (valori init/eval per tutti i parametri + condizioni) |
| `GET /api/languages/{lang_id}/parameters/{param_id}/block` | utente | blocco singolo (usato per l'unione dei conflitti) |
| `POST /api/languages/{lang_id}/workflow/submit` | utente assegnato | `draft → submitted` |
| `POST /api/languages/{lang_id}/workflow/validate` | admin | `submitted → validated` |
| `POST /api/languages/{lang_id}/workflow/send_back` | admin | `submitted → draft`, con nota |
| `PUT /api/languages/{lang_id}/completion-override` | super-admin | forza o azzera il completamento |
| `POST /api/languages/{lang_id}/workflow/run_dag` | admin | esegue il DAG sulla lingua |
| `GET /api/languages/examples/search` | utente | ricerca esempi per il selettore di import in compilazione (priorità stessa-lingua) |

### `/api/admin/languages` ([routers/languages.py](backend/routers/languages.py))

CRUD lingue (list, get, create, update, delete, duplicate). Vedi file per il dettaglio.

### `/api/admin/parameters` ([routers/parameters.py](backend/routers/parameters.py))

CRUD parametri + reorder + deactivate (con conferma password). Endpoint export PDF di un parametro o di tutti.

### `/api/admin/parameters_graph` ([routers/parameters_graph.py](backend/routers/parameters_graph.py))

Grafo del DAG implicazionale visualizzabile in [ParameterGraph.jsx](frontend/src/features/parameters/ParameterGraph.jsx).

### `/api/admin/questions` ([routers/questions.py](backend/routers/questions.py))

CRUD domande, attiva/disattiva, copia degli esempi. L'eliminazione richiede la domanda disattivata e archivia i dati collegati.

### `/api/admin/motivations` ([routers/motivations.py](backend/routers/motivations.py))

CRUD motivations + collegamento a `QuestionAllowedMotivation`.

### `/api/admin/taxonomy` ([routers/taxonomy.py](backend/routers/taxonomy.py))

CRUD gerarchia top-family > family > group. Drag & drop in [Taxonomy.jsx](frontend/src/features/taxonomy/Taxonomy.jsx). Creazione, rinomina e spostamento riallineano le lingue ([services/taxonomy_sync.py](backend/services/taxonomy_sync.py)); `GET /tree` restituisce anche le lingue di ogni voce e i nomi "To assign".

### `/api/glossary` + `/api/admin/glossary` ([routers/glossary.py](backend/routers/glossary.py))

`/api/glossary` (no auth) read-only, `/api/admin/glossary` CRUD admin.

### `/api/content/{key}`, `/api/admin/site-content/{key}`, `/api/public/site-content`, `/api/public/map-data` ([routers/site_content.py](backend/routers/site_content.py))

CMS minimo per i blocchi HTML editabili (Instructions, How to cite). Public endpoints per home e how-to-cite.

### `/api/instructions` ([routers/instructions.py](backend/routers/instructions.py))

Helper specifici per la pagina Instructions.

### `/api/tablea` ([routers/tablea.py](backend/routers/tablea.py))

| Endpoint | Auth | Output |
|---|---|---|
| `GET /api/tablea/options` | utente | tendine filtri (top family, family, group, schema, type, level, template, lingue) |
| `POST /api/tablea/matrix` | admin | matrice cross-language (params o questions in righe) |
| `POST /api/tablea/export/xlsx` | admin | XLSX con header citazione |
| `POST /api/tablea/export/csv` | admin | CSV trasposto |
| `POST /api/tablea/export/distances` | admin | matrici Hamming/Jaccard in `.txt` |
| `POST /api/tablea/export/geo_distances` | admin | matrici GCD in km |
| `POST /api/tablea/export/dendrograms` | admin | dendrogrammi UPGMA in PNG |
| `POST /api/tablea/export/cluster_map` | admin | mappa interattiva HTML cluster UPGMA |
| `POST /api/tablea/export/pca` | admin | analisi PCA in PNG |
| `POST /api/tablea/export/mantel` | admin | Mantel test su sottoinsieme di {GCD, Hamming, Jaccard+} |

### `/api/queries` ([routers/queries.py](backend/routers/queries.py))

Query analitiche Q1-Q13 (Q4-Q6, Q8-Q9 e Q12-Q13 condividono endpoint). Vedi [QueriesDashboard.jsx](frontend/src/features/queries/QueriesDashboard.jsx). Tutti admin-only.

### `/api/admin/dashboard`, `/api/user/dashboard` ([routers/dashboard.py](backend/routers/dashboard.py))

Aggregati per il widget Dashboard (admin: cose da sistemare, lingue da revisionare, lingue per stato, ultime modifiche; user: lingue e parametri assegnati).

### `/api/admin/backups`, `/api/admin/backups/parameters` ([routers/backup.py](backend/routers/backup.py), [routers/parameters_backup.py](backend/routers/parameters_backup.py))

Snapshot via Submission/ParameterSubmission, listing per timestamp.

### `/api/admin/backup_restore` ([routers/backup_restore.py](backend/routers/backup_restore.py))

Restore di un backup pregresso da bundle ZIP.

### `/api/admin/import-excel` ([routers/import_excel.py](backend/routers/import_excel.py))

Import Excel solo super-admin, tenuto come strumento di emergenza (la compilazione da Excel è chiusa): import strutturato cap 50 MB, [services/excel_import.py](backend/services/excel_import.py).

### `/api/export` ([routers/export.py](backend/routers/export.py))

Export bundle ZIP di lingue (job asincrono con polling status), export GCD txt, export metadata XLSX.

### `/api/admin/recompute` ([routers/recompute.py](backend/routers/recompute.py))

Job asincrono di "recompute final values for all languages": rilancia DAG + consolidate su tutte le lingue. Polling status simile all'export ZIP.

### `/api/admin/versions`, `/api/admin/archived-questions` ([routers/history.py](backend/routers/history.py), [routers/archived_questions.py](backend/routers/archived_questions.py))

Filtraggio cronologia `EntityVersion` + accesso all'archivio domande/risposte.

### Altri router

| Prefisso | Scope |
|---|---|
| `/api/consents`, `/api/admin/legal-documents` | consensi e versioni dei documenti legali |
| `/api/presence` | chi sta modificando cosa (effimero) |
| `/api/whats-new`, `/api/admin/whats-new` | annuncio con slide; pubblicazione solo super-admin |


---

## 9. Workflow di compilazione di una lingua

### Stati

```
             submit                validate
   draft ─────────────► submitted ─────────► validated
     ▲                      │                    │
     └──── send_back ───────┘                    │
     └──── una risposta cambia ──────────────────┘
```

### Permessi

- `submit` (pulsante Confirm): solo l'utente assegnato.
- `validate` / `send_back`: solo admin, da `submitted`.

### Chi può scrivere

Lo stato **non blocca mai** la scrittura. `ensure_can_edit_block` ([services/permissions.py](backend/services/permissions.py)): admin, utente assegnato alla lingua oppure assegnato a quel parametro; altrimenti 403.

### `save_parameter_block` (cuore dell'applicazione)

Endpoint: `POST /api/languages/{lang_id}/parameters/{param_id}/save_block` ([compilation.py](backend/routers/compilation.py)).

Sequenza:

1. **Lock pessimistico** sulla `Language` (`SELECT ... FOR UPDATE`) per serializzare due save concorrenti sulla stessa lingua.
2. **`ensure_can_edit_block`** (vedi sopra).
3. **Optimistic concurrency check**: il client manda `expected_last_modified` (il MAX(updated_at) delle Answer del parametro al momento del fetch; `null` se il blocco era vuoto, e anche in quel caso il controllo vale). Se il valore corrente nel DB è diverso → 409 con `error: stale_block`; il frontend scarica il blocco attuale (GET `/block`) e fa un confronto a tre per domanda e per parte (partenza / mia / attuale, esempi confrontati per contenuto): se le parti cambiate non si sovrappongono e il risultato rispetta le regole del salvataggio, risalva da solo una volta; altrimenti mostra la finestra Keep my changes / Discard changes con le sole parti in comune. `updated_at` della risposta si aggiorna anche quando cambiano solo esempi o motivazioni.
4. **Upsert `LanguageParameterStatus`**: spegne i ✎ accesi prima di `opened_at` (l'ora in cui il client ha aperto il blocco; quelli accesi dopo restano) e ricalcola `needs_review` e salva `admin_note` se admin.
5. **Per ogni Answer in payload**:
   - normalizza `response_text` (`""` → `None`);
   - se `response_text in ('yes', 'unsure')` valida ≥2 esempi non vuoti, altrimenti `400 missing_examples` con `question_id` dell'incriminata (frontend usa il campo per scrollare e flashare la card);
   - upsert dell'`Answer`, ricrea `AnswerMotivation` (se `no`) e `Example` (per ogni risposta data: `yes`/`no`/`unsure`/`missing`);
   - aggiungi alla lista `touched`.
6. **Versioning**: per ogni Answer cambiata davvero (snapshot diff) registra una `EntityVersion`; se la lingua era `validated` torna `draft`.
7. `db.commit()`.
8. **Recompute consolidate** del parametro per la lingua (`recompute_and_persist_language_parameter`): ricalcola `LanguageParameter.value_orig` e `warning_orig` aggregando le Answer. `warning_orig=True` = conflitto: una domanda normale e una stop question hanno entrambe `yes` (badge **!** rosso sul quadratino del parametro).
9. `db.commit()`.
10. **DAG** (`run_dag_for_language`) schedulato come `BackgroundTask`: parte dopo l'invio della response al client. Aggiorna `LanguageParameterEval.value_eval/warning_eval` per tutti i parametri della lingua, propagando le condizioni implicazionali.

Ritorno: `{ detail, last_modified }` — il client usa `last_modified` come nuovo fingerprint per il prossimo save.

### Il DAG implicazionale

Vedi [services/dag_eval.py](backend/services/dag_eval.py).

- Per ogni `ParameterDef.implicational_condition` (es. `+SPK & -DEM`), si estraggono i parametri "ref" citati.
- Si costruisce il grafo `ref → target` (un parametro target dipende dai suoi ref).
- Topological sort.
- Prima del giro, i parametri con `warning_orig=True` (conflitto sulle risposte) entrano nell'insieme dei parametri **incerti**.
- In ordine, per ogni parametro target (i ref vengono prima nell'ordine, quindi la condizione usa i loro `value_eval` già calcolati):
    - **condizione inutilizzabile** (sintassi errata, ref inesistente o disattivato, dipendenza circolare) → `?` con `warning_eval=True`; finisce in `formula_errors`, mostrati in testa alla pagina Debug;
    - **nessuna condizione** → `value_eval = value_orig`; `?` se `value_orig` è vuoto o se il parametro è incerto;
    - **un ref è incerto** → `?` con `warning_eval=True`, senza valutare la condizione;
    - **condizione non soddisfatta** → `0` (neutralizzato) con `warning_eval=False`: il parametro esce dagli incerti, anche se aveva un conflitto sulle risposte;
    - **condizione soddisfatta** → `value_eval = value_orig`; `?` se `value_orig` è vuoto o se il parametro è incerto.
- Ogni `?` rende incerto il parametro, quindi le warning si propagano a tutti i discendenti finché non incontrano una condizione non soddisfatta (lo `0` ferma la propagazione).
- `value_eval = '?'` se e solo se `warning_eval = True`.

L'idea: un parametro è "comparabile" solo se le sue precondizioni linguistiche sono soddisfatte; altrimenti il valore originale è mascherato da uno `0`.

`logic_parser.py` usa **pyparsing** (versione lock-ata `3.1.2`) per supportare grammatica `+P`, `-P`, `0P`, `&`, `|`, parentesi, `~` (not).

---

## 10. Funzionalità chiave

### TableA ([routers/tablea.py](backend/routers/tablea.py), [features/tablea/TableA.jsx](frontend/src/features/tablea/TableA.jsx))

Matrice **lingue × parametri** (o lingue × domande). Filtri: top-family/family/group, lingue specifiche (checkbox), schema/type/level del parametro, template/stop della domanda. Selezione manuale righe.

Export: XLSX, CSV trasposto, matrici di distanza Hamming/Jaccard (.txt zip), distanze geografiche GCD (km), dendrogrammi PNG, cluster map HTML interattiva, PCA, Mantel test.

### Queries Dashboard (Q1-Q13) ([routers/queries.py](backend/routers/queries.py), [features/queries/QueriesDashboard.jsx](frontend/src/features/queries/QueriesDashboard.jsx))

Dashboard di interrogazione del DB con 13 viste pre-definite:

- Q1: condizioni implicazionali per parametro
- Q2: valori del parametro su tutte le lingue
- Q3: perché un parametro è neutralizzato per una lingua
- Q4-Q6: parametri con valore +/-/0 per lingua
- Q7: parametri comparabili tra due lingue
- Q8, Q9, Q12, Q13: domande con yes/no/unsure/missing per lingua
- Q11: domande senza risposta per lingua
- Q10: risposte ed esempi per domanda

Q3 (`BlameTable`) merita una nota: ricostruisce il "perché" un parametro è stato forzato a 0 mostrando quale condizione è fallita e qual è il valore di ogni ref citato.

### History & Backups ([features/history/](frontend/src/features/history/))

3 tab:

- **Changes** — feed di `EntityVersion` raggruppato per giorno, una frase per versione con i campi cambiati (`changed_fields` da `GET /api/admin/versions`). Ricerca (ID, nota, autore) e date From/To sono sempre visibili e partono da sole; gli altri filtri (entity_type, user, operation, source) stanno dietro "More filters". Drawer con diff prima/dopo per ogni versione.
- **Full backups** — Submission e ParameterSubmission listate per timestamp, dettaglio drawer.
- **Old questions archive** — domande archiviate con le risposte storicizzate.

### Backup

- **Bundle ZIP** scaricabile/uploadabile da [BackupRestore.jsx](frontend/src/features/admin/BackupRestore.jsx). Cap 200 MB, validation contro path-traversal e zip-bomb.
- **pg_dump settimanale** dal sidecar `backup` ([docker-compose.prod.yml](docker-compose.prod.yml)). Volume `pcm_backups`, KEEP=3, cifrato con age se è impostata `BACKUP_AGE_RECIPIENT`.
- **Excel import/export**: round-trip strutturato in [services/excel_import.py](backend/services/excel_import.py) e [services/excel_export.py](backend/services/excel_export.py). Cap 50 MB sul file.

---

## 11. Servizi e processi in background

### `BackgroundTasks` di FastAPI

- `_run_dag_in_background` ([compilation.py](backend/routers/compilation.py)): post-`save_block`, gira il DAG su una sessione DB dedicata. Errori loggati ma mai propagati.

### Job asincroni con polling

Pattern usato per export ZIP (`/api/export/languages/zip/*`) e recompute massivo (`/api/admin/recompute/all`):

1. `POST /start` → restituisce `{ job_id }`, lavoro accodato in `services/migration_progress.py`.
2. Frontend polla `GET /status/{job_id}` ogni 1.5s leggendo `{ phase, phase_label, current, total, finished, error }`.
3. Quando `finished:true` e niente `error`: `GET /download/{job_id}` per scaricare il file (oppure messaggio di successo per recompute).

Cleanup: TTL 1h sui job completati, no cancel server-side (cancel = chiudo solo il toast, il job continua).

### Sidecar di prod

- `backup`: `pg_dump` ogni 7 giorni, conserva gli ultimi 3.
- `cleaner`: ogni giorno rimuove immagini dangling e build cache orfana; mai container o volumi.

---

## 12. Frontend SPA

### Routing ([App.jsx](frontend/src/App.jsx))

`createBrowserRouter` con tre livelli di rotta:

- **pubbliche**: `/`, `/how-to-cite`, `/login`, `/forgot-password`, `/reset-password`;
- **autenticate**: `/dashboard`, `/me`, `/languages`, `/languages/:id/data`, `/parameters`, `/parameters/:id/data`, `/glossary`, `/instructions`, `/manual`;
- **admin** (`<AdminRoute>`): `/admin/*`, `/languages/add`, `/languages/:id/edit|debug`, `/tablea`, `/queries`; `requireSuperAdmin` per Backup Restore e What's New.

Il `Layout` ha sidebar collassabile, topbar con breadcrumb, interruttore tema, `BackToTop` e footer.

### Context

[AuthContext.jsx](frontend/src/context/AuthContext.jsx): provider unico per `user`, `loading`, `login(token)`, `logout(redirectTo='/login')`, `isAdmin`. Caricato dentro il `RouterProvider` per consentire ai consumer di usare hooks del router.

### `axios` client centralizzato ([api.js](frontend/src/api.js))

- `baseURL`: in dev `http://localhost:8000`, in prod `''` (path relativi serviti da Caddy).
- Interceptor request: aggiunge `Authorization: Bearer <token>` se presente.
- Interceptor response: su 401 rimuove il token e ridireziona a `/login` (eccetto se si è già su rotte pubbliche `/`, `/login`, `/how-to-cite`).

### Pattern di dirty tracking nei form

I form più complessi (es. compilazione lingua) usano:

- `useFormDraft` ([utils/useFormDraft.js](frontend/src/utils/useFormDraft.js)): autosave del draft in localStorage con namespace per evitare clash tra entità diverse; salva solo i campi cambiati rispetto ai valori caricati (`baseline`), così riaprendo il form non rimette valori superati negli altri campi; la bozza ricorda anche il `fingerprint` del form da cui è nata e, se alla riapertura è cambiato, mostra la stessa finestra Keep my changes / Discard changes del salvataggio;
- form Edit Parameter / Question / Language: il GET restituisce un `fingerprint` dei campi del form, il PUT lo rimanda come `expected_fingerprint`; se nel frattempo qualcuno ha salvato → 409 `error: stale_entity` ; il form unisce da solo i campi non in comune (`saveWithMerge` in staleEditDialog.jsx, `mergeFields` in utils/changedFields.js) e mostra la finestra Keep my changes / Discard changes solo per i campi cambiati da entrambi ([components/staleEditDialog.jsx](frontend/src/components/staleEditDialog.jsx), [services/edit_conflicts.py](backend/services/edit_conflicts.py));
- presence ([utils/usePresence.js](frontend/src/utils/usePresence.js), [routers/presence.py](backend/routers/presence.py), [components/Presence.jsx](frontend/src/components/Presence.jsx)): battito ogni 15 s da soli, 3 s in compagnia; il browser manda anche la `section` (attributo `data-presence-section` più vicino o, in mancanza, il `name` del campo, dentro il contenitore `data-presence-root` della pagina) e `typing` mentre si scrive in un campo di testo; il server salva `section`/`typing_at` in `editing_sessions` e risponde con `people` e `sections` (nome e cognome di chi c'è, per sezione con `typing`); "is typing" vale per 6 s;
- `useUnsavedChangesGuard` ([utils/useUnsavedChangesGuard.js](frontend/src/utils/useUnsavedChangesGuard.js)): unisce `beforeunload` (chiusura tab/refresh) + `useBlocker` di react-router (navigazione interna, breadcrumb, back).

Vedi [LanguageData.jsx](frontend/src/features/compilation/LanguageData.jsx) per il pattern completo.

### Esempio clipboard ([utils/exampleClipboard.js](frontend/src/utils/exampleClipboard.js))

Clipboard interna (localStorage) per copiare un esempio da una question all'altra **della stessa lingua**. Persistente cross-tab. Si svuota automaticamente quando si entra in una lingua diversa da quella di origine, per evitare di "trascinare" un esempio orfano.

---

## 13. Deploy

Manuale: commit (un hook pre-commit locale ricompila `frontend/dist/`), push, redeploy dello stack da Portainer. Servizi: `db`, `backend`, `caddy`, `backup`, `cleaner`, con `mem_limit` su ciascuno. Il backend esegue `alembic upgrade head` all'avvio.

---

## 14. Testing

### Backend

Suite pytest in [backend/tests/](backend/tests/), SQLite in-memory ([conftest.py](backend/tests/conftest.py)); i permessi sono provati via HTTP in `test_http_permissions.py`.

PowerShell in `backend/`:

```powershell
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest tests -q
```

### Frontend

Nessuna suite di test. `npm run lint` segnala errori pre-esistenti.

---

## 15. Debt tecnico noto

- **Token in localStorage**: un XSS potrebbe leggerlo; l'alternativa è un cookie HttpOnly.
- **Lazy-loading**: quasi tutte le rotte admin sono importate staticamente in [App.jsx](frontend/src/App.jsx).
- **`updated_at` di `Language`** non cambia quando cambiano le risposte.
- **Date naive in UTC** ([time_utils.py](backend/time_utils.py)) invece di `TIMESTAMPTZ`.
- **Tassonomia duplicata**: stringhe `family`/`top_level_family`/`grp` e FK corrispondenti vanno tenute allineate.

---

*Per dubbi sul codice partire sempre da [backend/main.py](backend/main.py) (entrypoint backend) e [frontend/src/App.jsx](frontend/src/App.jsx) (entrypoint SPA): da lì tutto il resto è raggiungibile via import.*
