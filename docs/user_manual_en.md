# PCM-Hub — User manual

Practical guide to using the **PCM-Hub** website (`hub.parametricomparison.unimore.it`). This manual is for daily users: linguists who compile their assigned languages, and administrators who manage parameters, questions, accounts and cross-language analyses.

Linguists need sections 1-7; administrators also need sections 8-15.

---

## Table of contents

1. [What is PCM-Hub](#1-what-is-pcm-hub)
2. [Logging in](#2-logging-in)
3. [Getting around: sidebar, topbar, breadcrumb](#3-getting-around-sidebar-topbar-breadcrumb)
4. [The Dashboard](#4-the-dashboard)
5. [Shared pages: Glossary, Instructions, How to cite, Manual, My Account](#5-shared-pages)
6. [The Languages page](#6-the-languages-page)
7. [Compiling a language (linguist or admin)](#7-compiling-a-language)
8. [ADMIN ONLY — Parameters](#8-admin-only--parameters)
9. [ADMIN ONLY — Questions](#9-admin-only--questions)
10. [ADMIN ONLY — Motivations](#10-admin-only--motivations)
11. [ADMIN ONLY — Taxonomy](#11-admin-only--taxonomy)
12. [ADMIN ONLY — Accounts](#12-admin-only--accounts)
13. [ADMIN ONLY — Table A](#13-admin-only--table-a)
14. [ADMIN ONLY — Filters (Queries Q1–Q13)](#14-admin-only--filters-queries-q1q13)
15. [ADMIN ONLY — History, Backups, Backup Restore, Recompute](#15-admin-only--history-backups-backup-restore-recompute)
16. [Common errors and what to do](#16-common-errors-and-what-to-do)
17. [Quick interface glossary](#17-quick-interface-glossary)

---

## 1. What is PCM-Hub

The **Parametric Comparison Method** (PCM, Longobardi & Guardiano 2009) compares different languages using a set of **universal syntactic parameters**. Every language is "compiled" by a linguist who, for each parameter, answers a set of questions (mostly yes/no) and provides linguistic examples to support the answers.

From the data collected, the website automatically produces:

- consolidated parameter values for each language (`+`, `−`, `0`, `?`);
- comparative matrices across languages;
- Hamming, Jaccard and geographic distances;
- dendrograms and cluster maps;
- PCA analyses, Mantel tests.

This makes it possible to study phylogenetic relationships, divergences and convergences across languages from different families.

### The three roles

| Role | What they can do |
|---|---|
| **Public** | a visitor who is not logged in sees the home page with the interactive map and the How to cite page; an account with the public role sees only Dashboard and How to cite |
| **User** (linguist) | compiles the languages and parameters assigned to them, sees glossary, instructions and a personal dashboard |
| **Admin** | everything a User does, on all languages, plus: parameters/questions/motivations/taxonomy, account creation, Table A, Filters, History & Backups |

---

## 2. Logging in

### First access

The administrator who created your account will give you:

- the **email** of your account;
- a **temporary password** (at least 8 characters).

Go to the site URL → click **Login** from the home page (or go straight to `/login`) → enter the credentials → **Log in**.

![Login form with Email and Password fields and the Log in button](img/manuale/login.png)

When your account is created you also get a welcome email with a link to set your password. If you use the temporary one, **we recommend changing it** at first login: top-right click **MyAccount** → **Change Password**.

---

### Accepting the Terms of Use and Privacy Notice

The first time you log in — and again whenever a new version of the legal documents is published — a modal pops up asking you to **review and accept the Terms of Use and the Privacy Notice** (with a separate checkbox for the "vexatious clauses", where the law requires it). Until you tick the box(es) and click **Accept**, the only alternative is **Logout**: acceptance is mandatory to use the site. The documents are linked inside the modal so you can read them before accepting.

---

### Changing the password

On the **My Account** page you find:

- **Profile**: name, surname, email (changing the email requires your current password; the new email becomes your login);
- **Appearance**: light or dark theme;
- **Change Password**: current password + new one twice. At least 8 characters.

---

### Forgot the password?

**Email reset is now active.** On the login page click **Forgot password?** → enter your account email → you'll receive an email with a reset link (valid for 30 minutes). Open it, set a new password, and log in. For privacy, if the address isn't registered the site replies the same way ("if the address exists you'll receive an email"), so it never reveals which addresses exist.

If the email doesn't arrive (check your spam folder) or the link has expired, request a new one or contact an administrator.

---

### Session expired

The session stays valid for a long time, so in day-to-day use you won't be logged out. If it does expire, protected pages automatically send you back to the login. Nothing is broken — just log in again.

---

### Failed-login limit

For security: **after 5 failed login attempts from the same connection within 1 minute**, the system replies with a "Too Many Requests" error. Wait a minute and retry.

---

## 3. Getting around: sidebar, topbar, breadcrumb

Once logged in, the interface has 3 fixed elements:

### Sidebar (left)

All the main pages. The visible items depend on your role:

| Item | User | Admin |
|---|---|---|
| Dashboard | ✓ | ✓ |
| Citation Guidelines / How to cite | ✓ | ✓ |
| Languages | ✓ | ✓ |
| Parameters | ✓ (assigned ones) | ✓ |
| Parameters Graph | — | ✓ |
| Questions | — | ✓ |
| Motivations | — | ✓ |
| Taxonomy | — | ✓ |
| Table A | — | ✓ |
| Filters | — | ✓ |
| Accounts | — | ✓ |
| History & Backups | — | ✓ |
| Legal Documents | — | ✓ |
| Backup Restore | — | super-admin only |
| What's New | — | super-admin only |
| Instructions | ✓ | ✓ |
| Manual | ✓ | ✓ |
| Glossary | ✓ | ✓ |

> **Super-admin**: **Backup Restore**, **What's New** and forcing the completion of a language are reserved to the super-admin. A regular admin does not see them.

The **button at the top of the sidebar** collapses/expands it (useful to gain horizontal space, especially in TableA). The preference is remembered.

---

### Topbar (top)

- **Breadcrumb** on the left: shows the page path (e.g. `Dashboard / Languages / Italian / Data`). Linked items are clickable; the others (e.g. IDs) are informational only.
- **MyAccount** on the right: shortcut to the profile page.
- **Theme switch (Light/Dark)**: switches the visual theme. The preference is remembered too.
- **Logout**: ends the session and brings you back to the public home.

---

### Footer

At the bottom of every page:

- PCM-Hub citation (CC BY 4.0);
- links to Privacy Policy, Disclaimer, lab contact (`pcm_lab@unimore.it`) and support (`support_pcm@unimore.it`);
- link to the institutional PCM Unimore project website;
- the site version.

---

## 4. The Dashboard

It is the first page you see after logging in.

### User dashboard

Shows the **languages** and **parameters** assigned to you, each with a progress bar. For languages you also see the status (`Draft`, `Under review`, `Validated`). Click a row to open it.

If an admin sent a language back to you, their note (**Admin feedback**) appears under the row.

A **What's New** window may appear after login to present new features: you see it only once.

---

### Admin dashboard

![Admin dashboard with its summary panels](img/manuale/dashboard-admin.png)

The dashboard is made of **panels**: things to fix (**To fix**), the items you worked on last, team activity, languages awaiting review, languages by status, progress of languages and parameters, latest changes. **Customize dashboard** lets you choose which panels to show and drag them into place. Almost every entry links to the item itself.

---

## 5. Shared pages

### Glossary (`/glossary`)

![Glossary page: search field, Add term button and table of terms with Edit/Delete](img/manuale/glossary.png)

Alphabetical list of technical terms used in the project, with descriptions.

- All users can **search** (search field at the top).
- Admin only: **Add Term**, **Edit** and **Delete** buttons on rows.

---

### Instructions (`/instructions`)

![Instructions page: title, Edit (admin) button at top right and document content](img/manuale/instructions.png)

Editable HTML document (powered by TinyMCE) with the compilation guidelines. The default version includes:

- general rules for entering data;
- specific instructions for **linguistic glosses** with a symbol table (ACC, NOM, GEN, etc.);
- glossing examples.

Admin only: **Edit** button at top right → a visual editor (you see the result as you type) with formatting, tables, and raw HTML if needed. **Save** persists the document for everyone.

---

### How to cite (`/how-to-cite`)

![How to cite page: two side-by-side cards with the citation text and the Copy button at top right](img/manuale/how-to-cite.png)

Two cards:

- **Parameters & Manifestations**: how to cite the parameters and questions of the PCM Hub;
- **Updated language list & map, analyses, graphs and scripts**: how to cite everything else.

**Copy** copies the full citation. Admin only: **Edit reference** to change the text.

---

### My Account (`/me`)

![My Account page: Profile card with Save Profile and Change Password card with Update Password](img/manuale/my-account.png)

- **Profile**: name, surname, email (**Save Profile**). Changing the email requires your current password.
- **Appearance**: light or dark theme.
- **Change password**: old password + new one twice. Minimum 8 characters. If the two new copies don't match, the system rejects.

If you change the email, the **new email becomes your login credential**. Memorize it well (or use a password manager).

---

### Manual (`/manual`)

The page where you download the PDF manuals of PCM-Hub. The list adapts to your role: linguists see the **User manual**, administrators see the **Complete manual** (linguists + administrators), each in **English and Italian**. Every entry has a download button — or a "coming soon" label until that PDF has been published.

---

## 6. The Languages page

The list of languages: admins see all of them, a User only those assigned to them. Above the table there is an **interactive map** (OpenStreetMap) with a pin for every georeferenced language.

### Filters (admin)

![Filters and action buttons of the Languages page](img/manuale/languages-toolbar.png)

- **Search**: by ID or name.
- **Top Family / Subfamily / Group**: hierarchical multiple choice.
- **Historical**: historical and/or non-historical languages.
- **Completion**: Empty / Incomplete / Complete.
- **Compilation**: Draft / Under review / Validated.

Next to the filters are the language counter and these buttons:

- **Reset filters**;
- **Clear exclusions** (shown if you excluded languages by hand);
- **Download ▾**: exports the data of the **filtered, non-excluded** languages (metadata in Excel, .zip backup with answers and examples, map as an image, geographic distances). Heavy exports run in the background, with a notice showing progress;
- **Maintenance ▾**: **Recompute final values** and **Full Languages Backup**, on all languages;
- **Add Language**: creates a new language.

---

### The table

![Language table with completion, status and row buttons](img/manuale/languages-table.png)

- The checkbox of each row includes or excludes the language from map, distances and exports.
- **Completion** tells how far the language is compiled (computed from the parameter squares; the super-admin can force it). **Compilation** is the review status.
- Actions:
    - **Data**: opens the compilation page;
    - **Edit** (admin): edits the metadata. The **ID can be renamed** too: the old ID is kept as a *historical alias*, so later restores and imports that quote it still match this language. The old ID stays free: if you give it to another language, from then on it matches that one (the same applies to parameters and questions);
    - **Duplicate** (admin): copies the language with answers and examples;
    - **Debug** (admin): initial and final value of every parameter (see §7);
    - **Delete** (admin): permanently removes the language, after typing its ID. History and the archive of removed questions are kept.

---

### Notes on the map

Markers are colored by **top-family**. The legend below the map lists every top-family with its color: hovering a label dims the others (useful to visually isolate a family).

---

## 7. Compiling a language

You get here from:

- Dashboard → click on an assigned language;
- Languages → row of the language → **Data**.

If you were assigned **parameters** instead, see *Compiling by parameter* below.

### Language header

![Top of the compilation page: metadata, status and squares](img/manuale/compilation-header.png)

At the top you find name, ID and metadata of the language, and the export button (admins get the parametric data in Excel or PDF, Users the examples in Excel).

---

### Language status

Below the header are the review status and the completion.

| Status | Meaning |
|---|---|
| **Draft** | being compiled |
| **Under review** | confirmed by the assigned user, waiting for an admin |
| **Validated** | checked by an admin |

**The status never locks the data**: you can change answers at any time.

- The assigned user presses **Confirm** when the language is ready.
- On a language under review the admin chooses **Validate** or **Send back** (with an optional note shown to the user).
- If an answer changes in a validated language, it goes back to **Draft** by itself.

---

### The parameter squares

![Grid of squares, one per parameter](img/manuale/compilation-wizard.png)

There is one square for each active parameter: click it to open its block of questions. The search box jumps to a parameter.

The colour tells how far the parameter is compiled, and small marks may warn about things to check (conflicting answers, modified questions, internal variation). The **Legend** button explains colours and marks; hover a square to see details and jump to the question concerned.

---

### A parameter's block

![A parameter block with answer and examples](img/manuale/compilation-block.png)

The block contains ID, name and description of the parameter, one card per question and the **Save → Next** button. Admins also have **Admin notes**, a note for that language and parameter, not visible to Users and not exported.

---

### Questions

Each question shows its text, the instructions (general and specific to the chosen answer), an illustrative example and possibly **More info**.

The possible answers are **YES**, **NO**, **UNSURE** and **MISSING**. Click the selected answer again to clear it.

- With **NO** you can tick one or more **Motivations**.
- **YES** and **UNSURE** need **at least 2 examples**: with fewer, saving is blocked.
- With **MISSING** the parameter stays flagged as to be completed.
- With YES or NO you can tick **Subject to internal variation**, when the answer changes across speakers or contexts; describe the variation in the comments.

#### Examples

For each example: text, transliteration, gloss, English translation and reference. You can:

- add, reorder and remove them (until you save, **Undo** brings them back);
- copy them to the site clipboard (see below);
- import an example already written for another question or language: you get an independent copy.

An admin can mark an example as **Fake example** (a placeholder): the parameter stays flagged while the example is there.

#### Comments

Free text at the bottom of each question.

---

### Example clipboard

It saves you from retyping the same example in several questions of one language:

1. **Copy** on an example (or **Copy all** for all those of the question);
2. go to another question and press **Paste here**: the examples are added as new ones, and the clipboard stays full;
3. **Clear** empties it.

The clipboard belongs to one language: opening another one empties it.

---

### Saving a parameter block

The **Save → Next** button stays in view while you scroll.

It saves the whole block (answers, examples, motivations, comments and, for admins, the note) and moves to the next parameter.

If the save succeeds: no special feedback, you find yourself on the next parameter.

If the save fails, it can be one of these reasons:

- **fewer than 2 examples** on a YES or UNSURE answer: a notice takes you to the question concerned.
- **block changed**: meanwhile another user saved the same block. If you touched different questions, or different parts of the same question (answer, comment, examples, motivations), the site merges the two versions and saves on its own: you see no warning. Only if you both changed the same part of the same question a window lists the parts in common: **Keep my changes** puts your version on top of the other person's without saving (review it and press Save), **Discard changes** drops your changes and reloads the block.
- **Network error**: generic alert, retry later.

---

### Other users on the same page

If another user has opened the same block (same language and same parameter) or the same Edit Parameter / Question / Language form, their name appears at the top with a dot (e.g. **Mario Rossi editing**) and stays pinned there while you scroll.

A **dot** with their name also appears next to the question or field the other user clicked last; if they are typing there, **is typing…** appears after the name.

The check runs every 15 seconds when you are alone and about every 3 seconds when two or more of you are there: the dot can take a few seconds to show up.

---

### Switching parameter without saving

If you've changed something and click another square without saving, the site **asks for confirmation** before discarding the current block's changes. Same if you close the tab or navigate away via breadcrumb: automatic protection.

---

### Compiling by parameter

A user can be assigned **parameters**, to be compiled in every language. You find them in **Sidebar > Parameters** and on the dashboard. **Data** opens the parameter: pick a language among the squares (filters narrow the list) and fill in its block as above. Admins reach the same view with the **Data** button of the parameter list.

---

### What an admin sees in addition

- **Apply implicational condition(s)**: opens the language's **Debug** page, which shows for every parameter the answers, the **initial value** (from the answers alone), the implicational condition with its outcome and the **final value**, and lets you recompute the language.
- **Admin notes** in every parameter block.
- **Completion** (super-admin only): forces the completion of the language or returns it to automatic.

---

## 8. ADMIN ONLY — Parameters

Page: **Sidebar > Parameters** (`/admin/parameters`).

### Parameter list

![Parameters page: filters, action buttons and table](img/manuale/parameters-list.png)

The table lists the parameters with their classification, number of questions and stop questions and active status. Filters: search by ID or name, Schema, Type, Level, Active, **To do**.

- **Download ▾** exports the selected parameters, **Maintenance ▾** creates a full backup of the parameters, **Add Parameter** creates one.
- Drag rows to change the order.
- On each row: **Data** (compile the parameter language by language), **Edit** and a menu with PDF/Excel export and backup of that parameter.

---

### Edit parameter

![Edit Parameter page](img/manuale/parameter-edit.png)

- **Parameter ID**: can be renamed (letters, digits, underscore). Conditions of other parameters quoting it are updated, and the old ID is kept as a *historical alias*.
- Name, position, Schema, Type, Level.
- **Short** and **Long Description**.
- **Implicational Condition(s)** and its explanation (see below).
- **Admin remarks**: internal notes.
- **Needs work**: on some sections you can flag that they are still to be completed; the parameter shows up in the **To do** column and on the dashboard.
- **Reason for the change** (required): goes into the change log. With **Minor change** the entry is left out of the latest changes.

On the same page you manage the parameter's **questions** (normal and stop questions), see **Where Used** (who quotes it in conditions) and open its **History**.

**Quick-fill** fills the missing answers in all languages (YES on stop questions, NO on the others), for one question or all of them; it never overwrites existing answers.

---

### Deactivating a parameter

**Deactivate Parameter** asks for your password (and an optional reason). A deactivated parameter is not offered for compilation and is left out of Table A, DAG and exports; answers are kept. A parameter quoted by the conditions of other active parameters cannot be deactivated.

---

### Implicational condition (notes)

The target parameter is "comparable" only if its `implicational_condition` is satisfied by the cited "ref" parameters.

- `+P` means: parameter `P` has value `+` for the language;
- `-P`: value `-`;
- `0P`: value `0` (neutralized);
- `&` = AND, `|` = OR, `not` = NOT, `( )` = grouping.

Example: `+SPK & -DEM` means "parameter SPK is `+` AND parameter DEM is `-`". If false, the target parameter is forced to `0`.

The condition is checked when you save. If it later becomes unusable (for instance it quotes a parameter that no longer exists), the parameter gets the value `?` and the problem is reported on the Debug page and on the dashboard.

---

### Parameters Graph (`/admin/parameters/graph`)

![Parameters Graph: filters (Language, Schema, Type, Level), Fit all/Reload buttons, parameter graph in the center and side card with details of the selected node](img/manuale/parameters-graph.png)

Visualization of the **implicational DAG graph** in an interactive diagram. Useful to understand which parameters depend on which. Each node is a parameter, edges go from `ref → target`.

---

## 9. ADMIN ONLY — Questions

Page: **Sidebar > Questions** (`/admin/questions`).

### Question list

![Questions page: search and question table](img/manuale/questions-list.png)

All questions, with search and an active/inactive filter. **Stop questions** are those that close a parameter's block.

---

### Edit/Add question

- **Destination Parameter** and **Stop Question**;
- **Question ID** (convention `<param_id>_<NN>`): can be renamed, the old ID is kept as a *historical alias*;
- **Question Text**;
- **General Instructions**, **Instruction for YES**, **Instruction for NO**;
- **Example for YES**: illustrative example shown to the linguist;
- **Help info**: text behind the More info button;
- **Allowed Motivations**: those selectable when answering NO;
- **Reason for the change** (required).

When creating a question you can start from an existing one, with its data (answers, examples, motivations) or with the text only.

When you edit a question, the languages that had already answered are flagged for re-check, unless you tick **Minor change**.

---

### Deactivating and deleting

- **Deactivate** hides the question and keeps the data; before that you can copy its examples to another question. **Restore** reactivates it.
- A deactivated question can be **deleted permanently**: answers and examples move to the **archive** ([History → Old questions archive](#15-admin-only--history-backups-backup-restore-recompute)), where they remain readable.

---

## 10. ADMIN ONLY — Motivations

Page: **Sidebar > Motivations** (`/admin/motivations`).

![Motivations page: search, Add Motivation button, table with Code/Description/Linked Questions/Actions and Edit/Delete per row](img/manuale/motivations.png)

The **motivations** are the predefined reasons a linguist can tick when answering NO to a question. Example: "no corresponding structure", "marginal phenomenon", "phonetically reduced".

### List

Each motivation has:

- **Code**: unique identifier (e.g. `NO_STRUCT`);
- **Label**: the text shown to the linguist (can be long, multiline).

---

### Edits

You can add, edit and delete motivations. A motivation in use cannot be deleted.

Motivations are **linked to questions** from the [Questions](#9-admin-only--questions) page (field **Allowed motivations**), not from here.

---

## 11. ADMIN ONLY — Taxonomy

Page: **Sidebar > Taxonomy** (`/admin/taxonomy`).

![Taxonomy page: three columns (Top-Families with + New, Unassigned Subfamilies, Unassigned Groups) with cards per family and Edit/Delete buttons](img/manuale/taxonomy.png)

Editor of the **language family hierarchy**:

```
Top Family (e.g. Indo-European)
└── Family / Subfamily (e.g. Romance)
    └── Group (e.g. Italian-Romance)
```

Three columns: the **Top-Families**, the **Subfamilies** of the selected top-family and the **Groups** of the selected subfamily. Click an item to see its children in the next column. At the bottom of the first two columns, the *Unassigned subfamilies* and *Unassigned groups* rows show the items without a parent. The page remembers your last selection.

- **Search**: type part of a name and click a result (or press Enter for the first one): the page opens the right column and highlights the item.
- **+ New** creates an item; **Edit** renames it or changes its parent; **Delete** is enabled only when the item has no children and no languages (hover the grey button to see why).
- **Moving**: drag a subfamily onto a top-family, or a group onto a subfamily; drop it on the *Unassigned* row to detach it. If the item has languages, you are asked to confirm.
- **N lang**: click to see the languages of that item; click a language to open its page.
- **To assign**: names written on some languages that match no taxonomy item (for example coming from an Excel import). To fix them, create the item with **+ New** using exactly the same name: the languages are linked automatically and the name leaves the box.

Each language keeps a copy of its top-family / subfamily / group names: that copy is what filters, the map, TableA and exports use. Renaming or moving an item updates the copy on every affected language, and each one gets a row in **History**. Moving an item to *Unassigned* clears the level above on its languages (e.g. a subfamily detached from its top-family → its languages are left without a top-family).

---

## 12. ADMIN ONLY — Accounts

Page: **Sidebar > Accounts** (`/admin/accounts`).

### Account list

![Accounts page: administrators, users and public users](img/manuale/accounts-list.png)

Accounts are grouped by role, with the assignments of each. A mark shows who is online. Buttons: **Add Account**, **Assign** and **Delete** on rows.

---

### Add account

![Create New Account form](img/manuale/account-create.png)

Name, surname, email, temporary password (at least 8 characters) and role (Standard User, Administrator, Public User). The user receives a welcome email with a link to set the password.

---

### Assignments

**Assign** opens a page with two lists:

- **Languages**: each language has one user; picking an already assigned one transfers it;
- **Parameters**: the user compiles them in every language; a parameter can have several users.

Saving replaces the previous assignments.

---

### Safeguards

- **You cannot delete yourself**.
- **You cannot delete the last admin**.
- **The super-admin account cannot be deleted**.

---

## 13. ADMIN ONLY — Table A

Page: **Sidebar > Table A** (`/tablea`).

![Table A page: Parameters View / Questions View toggle, Language Filters and Parameters Filters, Apply Filters / Reset filters / Download Data buttons, and start of the value matrix](img/manuale/tablea.png)

**Table A** is the comparative matrix: **one language per column, one parameter (or question) per row**, with the consolidated value in each cell (`+`, `−`, `0`, `?`).

### Modes

- **Parameters** (default): rows = parameters.
- **Questions**: rows = individual questions.

Switch at the top.

---

### Filters

- **Languages**: top family / family / group / historical / specific (per-language checkboxes in the lower section);
- **Parameters**: schema, type, level of comparison;
- **Questions**: template, stop question (visible only in Questions mode).

After choosing the filters, click **Apply Filters** to recompute the matrix; **Reset filters** clears them.

---

### Search

Above the matrix there is a **text search** box that filters the visible rows (parameters or questions) instantly as you type, on top of the filters you applied above. Handy to jump to a specific parameter/question ID or label without changing the active filters. Clearing the box — or switching between Parameters and Questions mode — resets the search. To show a precise set of rows, separate the IDs with commas (e.g. `FGP, POA`): each piece must then match an ID exactly.

---

### Manual selection

The checkboxes next to the rows (or **Select All** / **Deselect All**) choose which parameters or questions to download.

---

### Exports and analyses

The **Download Data ▾** menu offers: the table in Excel or CSV (transposed), distance matrices, geographic distances, dendrograms, cluster map, PCA and Mantel test. For cluster map and Mantel a window asks which distances to use.

Distances and clusters are meaningful only on sets that are large and homogeneous enough. Languages without coordinates are left out of geographic analyses.

---

## 14. ADMIN ONLY — Filters (Queries Q1–Q13)

Page: **Sidebar > Filters** (`/queries`).

![Filters & Queries page: on the left the Queries Configuration menu with the 13 queries listed, on the right the execution area for the selected query](img/manuale/queries.png)

13 predefined views to query the database in a focused way. Menu on the left (collapsible), main area on the right.

| Query | Question |
|---|---|
| **Q1** | Show implicational condition(s) (per parameter) |
| **Q2** | Show parameter values for all languages (per parameter) |
| **Q3** | Show **why** a parameter is neutralized (per language) |
| **Q4** | Parameters with value `+` (per language) |
| **Q5** | Parameters with value `−` (per language) |
| **Q6** | Parameters with value `0` (per language) |
| **Q7** | Comparable parameters (per pair of languages) |
| **Q8** | Question with answer YES (per language) |
| **Q9** | Question with answer NO (per language) |
| **Q10** | Show answers and examples (per question) |
| **Q11** | Question without an answer (per language) |
| **Q12** | Question with answer UNSURE (per language) |
| **Q13** | Question with answer MISSING (per language) |

### Q3 — why a parameter is neutralized

It's the **DAG debug view**: pick a language and a neutralized parameter, and you get:

- the parameter's implicational condition;
- for each `ref` cited in the condition, what its value is (`value_eval` if present, else `value_orig`);
- whether the condition is satisfied or not;
- the list of linguist Answers that contributed to each ref's `value_orig`.

Each `ref` is also tagged with its **state**. A special **"NO ANSWERS"** tag marks the refs that have *no contributing answers at all*, so you can tell apart "neutralized because the ref is genuinely `−`/`0`" from "we simply don't have data on that ref yet".

Useful to understand **why** a particular parameter is not being compared in a particular language.

---

### Q10 — answers and examples

Q10 has 2 optional filters (language + parameter) to **restrict the dropdown of available questions**. Leaving them empty, the dropdown shows all the questions.

---

## 15. ADMIN ONLY — History, Backups, Backup Restore, Recompute

### History & Backups (`/admin/history`)

The page has **3 tabs** at the top.

#### "Changes" tab

![Changes tab: Search box and From / To dates, More filters and Reset filters buttons, list of changes grouped by day](img/manuale/history-versions.png)

List of **all changes** on the site, newest first and grouped by day: parameters, questions, motivations, languages and answers. Each row is a sentence saying who did what on which item (for edits, also which fields changed), with the note left when saving underneath.

The **Search** box searches the item ID, the note and the author's name; next to it, **From** (today by default) and **To** limit the date range: it reads backwards, from From back to To. Results update as you type. **More filters** shows the other filters: **What** (item type), **Author**, **Operation** (create / update / delete), **Source** (manual = panel edit, excel_import = arrived from an Excel import, system = generated by the app). **Reset filters** clears them all. At the bottom of the list, **Show older changes** loads earlier changes.

Click a row → a **side panel** opens with the **before/after comparison** of every modified field, plus a collapsible full snapshot at the bottom.

#### "History" button on the edit pages

The edit pages of a **parameter**, a **question** and a **language** have a **History** button: it opens a side panel with the history of that item only, no filters. Click a change to see the before/after comparison right there.

#### "Full backups (languages & parameters)" tab

![Full backups tab: Languages / Parameters sub-tabs, "Create global languages backup" card with optional Note and "+ Create languages backup now" button, and table of saved backups](img/manuale/history-backups.png)

List of **complete snapshots** of the system, grouped by date and time. Sub-tabs **Languages** or **Parameters** (switch at the top), selecting two different snapshot types:

- **Language backups** are created from [Languages → Maintenance → Full Languages Backup](#6-the-languages-page) and contain all languages with answers and examples at the moment of capture.
- **Parameter backups** are created from [Parameters → Maintenance → Full parameters backup](#8-admin-only--parameters) and contain the state of all parameters (definitions, implicational conditions, descriptions) at capture time.

You can also **create one on the fly** from here: the top card has an optional **Note** field and a **+ Create languages backup now** (or **+ Create parameters backup now** on the other sub-tab) button. Clicking a row in the table opens the backup detail, with the option to download an Excel of all data for audit or external restore.

#### "Old questions archive" tab

![Old questions archive tab: behavior description, search, and table with Question ID / Parameter / number of Archived versions / Latest archive / Show versions button](img/manuale/history-old-questions.png)

When a deactivated question is deleted permanently, its answers and examples are **not lost**: they end up here, with a snapshot of the question.

Each row groups the archived versions of one question; **Show versions** opens the text, the motivations allowed at the time and the answers of every language.

---

### Backup Restore (`/admin/backup-restore`) — super-admin only

![Backup Restore page: Start backup, Single upload, Update and Delete database, restart from zero cards](img/manuale/backup-restore.png)

- **Start backup**: downloads the complete site backup (.zip).
- **Single upload**: imports the schema or the data of a single language from an Excel file, in the same format as the site's Excel export (`Database_model` sheet, 50 MB max). **Emergency use only**: languages, parameters and questions are edited directly on the site.
- **Update**: restores a backup .zip by updating the data that already exists and adding what is missing, without deleting anything. It also accepts the lighter backup from [Languages → Download → Export backup (.zip)](#6-the-languages-page).
- **Delete database, restart from zero**: deletes all data (users are kept) and replaces it with the backup's. It asks for confirmation before starting.

---

### Recompute final values

Reached **from Languages → Maintenance → Recompute final values**, no dedicated page.

Re-runs the **implicational DAG** for **all** languages in the system. Use:

- after important changes to implicational conditions;
- after a bulk import;
- if you suspect some `value_eval` is stale.

It runs in the background (it can take a few minutes on large datasets). A small notification box at the bottom-right shows progress. When done: "Recompute complete" message, or "Recompute completed with N error(s) over M language(s). See server logs for details" if some language has problems.

---

### Legal Documents (`/admin/legal-documents`)

Where an admin manages the versions of the **Terms of Use** and the **Privacy Notice**. Uploading a new PDF for a document type publishes it as the **current** version for everyone — and triggers, on their next login, the acceptance modal described in §2.

The page has:

- two **upload** cards, one per document type (Terms of Use, Privacy Notice);
- an **All versions** table listing every version with its **Type**, **Version**, **Published** date, **Status** (current / superseded) and a link to the **File**.

Older versions are kept (never overwritten), so the record of "who accepted which version" stays intact.

---

### What's New (`/admin/whats-new`) — super-admin only

Composes the announcement shown once to users after login: one or more slides with title, text and screenshot, visible to everybody or to admins only. **Save & Publish** shows it again to the chosen audience; leaving the slides empty shows nothing.

---

## 16. Common errors and what to do

### "Question X needs at least 2 valid examples when answering YES or UNSURE"

You picked YES or UNSURE on a question with fewer than 2 non-empty examples. Add/complete the examples and retry.

### "This block was changed by another user"

You and another user changed the same part of the same question (changes to different parts are merged and saved on their own). The window lists the parts in common. **Keep my changes** puts your version on top of the other person's, without saving: review it and press **Save**. **Discard changes** drops your changes and shows the other person's version. The same window appears in the Edit Parameter, Edit Question and Edit Language forms ("This parameter / question / language was changed by another user") when another admin changed the same fields, or when you reopen a form with a draft started before someone else's save. If the other person renamed the ID, the buttons are **Stay on page** and **Discard changes** (which opens the new ID).

### "Wrong email or password"

Wrong credentials. If you don't remember the password, use **Forgot password?** on the login page to receive a reset link by email.

### "Too Many Requests" at login

You typed the wrong password 5 times within a minute. Wait 1 minute and retry.

### "Invalid email format"

You're creating an account or changing email with an invalid value (e.g. missing `.it`, space, double `@`). Fix it.

### "You cannot delete your own account"

Have another admin do it.

### "You cannot delete the last remaining administrator"

Create a second admin **before** deleting the existing one.

### The "Confirm" button is missing

It is shown only to the user assigned to the language, while it is in **Draft**. Admins use **Validate** and **Send back**.

### The site logged me out unexpectedly

Your session expired. Just log in again. (Sessions are long-lived, so this happens rarely.)

### I changed the taxonomy but languages still show the old names

Renames and moves made on the **Taxonomy** page update the languages automatically. If a language still shows an old name, that name most likely matches no taxonomy item: you will find it in the **To assign** box at the bottom of the Taxonomy page (see [section 11](#11-admin-only--taxonomy)).

---

## 17. Quick interface glossary

| Term | Meaning |
|---|---|
| **Squares** | the buttons of the compilation page, one per parameter |
| **Block / parameter block** | the set of all questions of a parameter for one language |
| **Save → Next** | the save button of the block: saves everything and moves to the next parameter |
| **Block changed** | a block another user saved while you were editing it |
| **Confirm** | the assigned user marks the language as ready for review |
| **Send back** | the admin returns the language to Draft, with a note |
| **Draft / Under review / Validated** | the review statuses of a language |
| **Completion** | how far a language or parameter is compiled: Empty, Incomplete, Complete |
| **Super-admin** | the administrator with extra privileges: Backup Restore, What's New, forcing completion |
| **Implicational DAG** | the parameter dependency graph (`+SPK & -DEM`) deciding whether a value should be neutralized |
| **value_orig vs value_eval** | `orig` = aggregated from the linguist's answers; `eval` = `orig` post-DAG (can be `0` if neutralized) |
| **Comparable** | a parameter is "comparable" between two languages if both have a non-null `value_eval` |
| **Implicational condition** | the string like `+SPK & -DEM` that triggers neutralization |
| **Neutralized** | a parameter forced to `0` because its implicational condition is not satisfied |
| **Unsure answer** | an `unsure` answer: the parameter stays incomplete |
| **Answer conflict** | a question and a stop question of the same parameter are both answered `yes` (flagged by a badge on the square and on the Debug page) |
| **Needs work** | a section of a parameter flagged by an admin as still to be completed |
| **Hamming / Jaccard distance** | distance metrics between languages based on parameter values |
| **GCD** | Geographic Distance, kilometric distance computed from lat/lng |
| **Mantel test** | statistical test measuring correlation between distance matrices |
| **Top family / Family / Group** | the 3 levels of the linguistic taxonomy |
| **Glossary** | dictionary of technical terms |
| **Instructions** | the page with compilation guidelines |
| **How to cite** | the page with the PCM Hub bibliographic citations |
| **ZIP bundle** | the compressed archive used for backup-restore |
| **Recompute** | the job that re-runs the DAG over all languages |

---

*For doubts, suggestions or bug reports: write to `pcm_lab@unimore.it` (link at the bottom of every page on the site).*
