# PCM-Hub — Manuale utente

Guida pratica all'uso del sito **PCM-Hub** (`hub.parametricomparison.unimore.it`). Questa guida è pensata per chi usa il sito tutti i giorni: linguisti che compilano le lingue assegnate, e amministratori che gestiscono parametri, domande, account e analisi cross-lingua.

> **Trovi quello che cerchi più in fretta** se sai che ruolo hai:
> - **Linguista (User)** → leggi le sezioni 1-7 e salta direttamente alla §7 (Compilare una lingua).
> - **Amministratore (Admin)** → leggi tutto: gli admin vedono tutte le funzionalità degli User più una decina di strumenti aggiuntivi (sezioni 8-15).

---

## Indice

1. [Cos'è il PCM-Hub](#1-cosè-il-pcm-hub)
2. [Accedere al sito](#2-accedere-al-sito)
3. [Orientarsi: sidebar, topbar, breadcrumb](#3-orientarsi-sidebar-topbar-breadcrumb)
4. [La Dashboard](#4-la-dashboard)
5. [Pagine condivise: Glossary, Instructions, How to cite, Manual, My Account](#5-pagine-condivise)
6. [La pagina Languages](#6-la-pagina-languages)
7. [Compilare una lingua (linguista o admin)](#7-compilare-una-lingua)
8. [SOLO ADMIN — Parameters](#8-solo-admin--parameters)
9. [SOLO ADMIN — Questions](#9-solo-admin--questions)
10. [SOLO ADMIN — Motivations](#10-solo-admin--motivations)
11. [SOLO ADMIN — Taxonomy](#11-solo-admin--taxonomy)
12. [SOLO ADMIN — Accounts](#12-solo-admin--accounts)
13. [SOLO ADMIN — Table A](#13-solo-admin--table-a)
14. [SOLO ADMIN — Filters (Queries Q1–Q13)](#14-solo-admin--filters-queries-q1q13)
15. [SOLO ADMIN — History & Backups, Backup Restore, Import Excel, Recompute, Legal Documents](#15-solo-admin--history-backups-backup-restore-import-excel-recompute)
16. [Errori comuni e cosa fare](#16-errori-comuni-e-cosa-fare)
17. [Glossario rapido di interfaccia](#17-glossario-rapido-di-interfaccia)

---

## 1. Cos'è il PCM-Hub

Il **Parametric Comparison Method** (PCM, Longobardi & Guardiano 2009) confronta lingue diverse usando un set di **parametri sintattici universali**. Ogni lingua viene "compilata" da un linguista che, per ciascun parametro, risponde a un set di domande (di solito sì/no) e fornisce esempi linguistici a supporto delle risposte.

A partire dai dati raccolti, il sito produce automaticamente:

- valori di parametro consolidati per ogni lingua (`+`, `−`, `0`, `?`);
- matrici comparative tra lingue;
- distanze di Hamming, Jaccard e geografiche;
- dendrogrammi e cluster map;
- analisi PCA, test di Mantel.

Tutto questo permette di studiare relazioni filogenetiche, divergenze e convergenze tra lingue di famiglie diverse.

### I tre ruoli

| Ruolo | Cosa può fare |
|---|---|
| **Public** | il visitatore non loggato vede la home con la mappa interattiva e la pagina How to cite; un account con ruolo public vede solo Dashboard e How to cite |
| **User** (linguista) | compila le lingue e i parametri che gli sono stati assegnati, vede glossario, istruzioni, dashboard personale |
| **Admin** | tutto quello che fa lo User, su tutte le lingue, più: gestione parametri/domande/motivazioni/tassonomia, creazione account, Table A, Filters, History & Backups |

---

## 2. Accedere al sito

### Primo accesso

L'amministratore che ti ha creato l'account ti comunica:

- l'**email** del tuo account;
- una **password temporanea** (almeno 8 caratteri).

Vai sull'URL del sito → clicca **Login** dalla home (o vai direttamente a `/login`) → inserisci le credenziali → **Log in**.

![Form di login con i campi Email e Password e il pulsante Log in](img/manuale/login.png)

Quando viene creato l'account ricevi anche una mail di benvenuto con un link per impostare la tua password. Se usi quella temporanea, al primo login **ti consigliamo di cambiarla**: in alto a destra clicca **MyAccount** → sezione **Change password**.

---

### Accettare Terms of Use e Privacy Notice

Al primo accesso — e di nuovo ogni volta che viene pubblicata una nuova versione dei documenti legali — compare un modale che ti chiede di **leggere e accettare i Terms of Use e la Privacy Notice** (con una checkbox separata per le "clausole vessatorie", dove la legge lo richiede). Finché non spunti la/e casella/e e clicchi **Accept**, l'unica alternativa è **Logout**: l'accettazione è obbligatoria per usare il sito. I documenti sono linkati dentro il modale così puoi leggerli prima di accettare.

---

### Cambiare password

Dalla pagina **My Account** trovi:

- **Profile**: nome, cognome, email (per cambiare l'email serve la password attuale; la nuova email diventa la credenziale di login);
- **Appearance**: tema chiaro o scuro;
- **Change Password**: password attuale + nuova due volte. Minimo 8 caratteri.

---

### Dimenticato la password?

**Il reset via email è ora attivo.** Nella pagina di login clicca **Forgot password?** → inserisci l'email del tuo account → ricevi una mail con un link di reset (valido 30 minuti). Aprila, imposta una nuova password e accedi. Per privacy, se l'indirizzo non è registrato il sito risponde comunque allo stesso modo ("se l'indirizzo esiste riceverai una mail"), così non rivela mai quali indirizzi esistono.

Se la mail non arriva (controlla lo spam) o il link è scaduto, richiedine uno nuovo o contatta un amministratore.

---

### Sessione scaduta

La sessione resta valida a lungo, quindi nell'uso quotidiano non vieni sloggato. Se però scade, le pagine protette ti rimandano automaticamente al login. Niente di rotto — basta rifare login.

---

### Limite tentativi falliti

Per sicurezza: **dopo 5 tentativi falliti di login dalla stessa connessione in 1 minuto**, il sistema risponde con un errore "Too Many Requests" per qualche secondo. Aspetta un minuto e riprova.

---

## 3. Orientarsi: sidebar, topbar, breadcrumb

Una volta loggato, l'interfaccia ha 3 elementi fissi:

### Sidebar (a sinistra)

Tutte le pagine principali. Le voci che vedi dipendono dal tuo ruolo:

| Voce | User | Admin |
|---|---|---|
| Dashboard | ✓ | ✓ |
| Citation Guidelines / How to cite | ✓ | ✓ |
| Languages | ✓ | ✓ |
| Parameters | ✓ (quelli assegnati) | ✓ |
| Parameters Graph | — | ✓ |
| Questions | — | ✓ |
| Motivations | — | ✓ |
| Taxonomy | — | ✓ |
| Table A | — | ✓ |
| Filters | — | ✓ |
| Accounts | — | ✓ |
| History & Backups | — | ✓ |
| Legal Documents | — | ✓ |
| Backup Restore | — | solo super-admin |
| What's New | — | solo super-admin |
| Instructions | ✓ | ✓ |
| Manual | ✓ | ✓ |
| Glossary | ✓ | ✓ |

> **Super-admin**: **Backup Restore**, **What's New** e la forzatura del completamento di una lingua sono riservati al super-admin. Un admin normale non li vede.

Il **bottone in alto della sidebar** la collassa/espande (utile per recuperare spazio orizzontale, soprattutto in TableA). La preferenza viene ricordata.

---

### Topbar (in alto)

- **Breadcrumb** a sinistra: mostra il percorso della pagina (es. `Dashboard / Languages / Italiano / Data`). Le voci cliccabili in **azzurro** sono navigabili; quelle in **grigio** sono solo informative (es. ID dinamici).
- **MyAccount** a destra: shortcut alla pagina del profilo.
- **Interruttore tema (Light/Dark)**: cambia il tema visivo. Anche questa preferenza è ricordata.
- **Logout**: termina la sessione e ti riporta alla home pubblica.

---

### Footer

In fondo a ogni pagina:

- citazione del PCM-Hub (CC BY 4.0);
- link a Privacy Policy, Disclaimer, contatti del laboratorio (`pcm_lab@unimore.it`) e dell'assistenza (`support_pcm@unimore.it`);
- link al sito istituzionale del progetto PCM Unimore;
- versione del sito.

---

## 4. La Dashboard

È la prima pagina che vedi dopo il login.

### Dashboard utente (User)

Mostra **le lingue** e **i parametri** che ti sono stati assegnati, ciascuno con una barra di avanzamento. Per le lingue vedi anche lo stato (`Draft`, `Under review`, `Validated`). Clicca su una riga per aprirla.

Se un admin ti ha rimandato indietro una lingua, sotto la riga trovi la sua nota (**Admin feedback**).

Una finestra **What's New** può comparire dopo il login per presentare le novità del sito: la vedi una volta sola.

---

### Dashboard admin

![Dashboard amministratore con i pannelli riassuntivi](img/manuale/dashboard-admin.png)

La dashboard è fatta di **pannelli**: cose da sistemare (**To fix**), ultimi elementi su cui hai lavorato, attività del gruppo, lingue in attesa di revisione, lingue per stato, avanzamento di lingue e parametri, ultime modifiche. Con **Customize dashboard** scegli quali pannelli vedere e dove metterli (trascinandoli). Quasi ogni voce è un link all'elemento corrispondente.

---

## 5. Pagine condivise

### Glossary (`/glossary`)

![Pagina Glossary: campo di ricerca, pulsante Add term e tabella dei termini con Edit/Delete](img/manuale/glossary.png)

Lista alfabetica dei termini tecnici usati nel progetto, con descrizione.

- Tutti gli utenti possono **cercare** (campo di ricerca in alto).
- Solo admin: pulsante **Add term**, **Edit** e **Delete** sulle righe.

---

### Instructions (`/instructions`)

![Pagina Instructions: titolo, pulsante Edit (admin) in alto a destra e contenuto del documento](img/manuale/instructions.png)

Documento HTML editabile (powered by TinyMCE) con le linee guida per la compilazione. La versione di default include:

- le regole generali per l'inserimento dei dati;
- istruzioni specifiche per le **glosse linguistiche** con tabella dei simboli (ACC, NOM, GEN, ecc.);
- esempi di glossing.

Solo admin: pulsante **Edit** in alto a destra → un editor visuale (vedi il risultato mentre scrivi) con formattazione, tabelle e, se serve, codice HTML. **Save** persiste il documento per tutti.

---

### How to cite (`/how-to-cite`)

![Pagina How to cite: due card affiancate con il testo della citazione e il pulsante Copy in alto a destra](img/manuale/how-to-cite.png)

Due card:

- **Parameters & Manifestations**: come citare i parametri e le domande del PCM Hub;
- **Updated language list & map, analyses, graphs and scripts**: come citare tutto il resto.

Il pulsante **Copy** copia la citazione completa. Solo admin: **Edit reference** per modificare il testo.

---

### My Account (`/me`)

![Pagina My Account: card Profile con Save Profile e card Change Password con Update Password](img/manuale/my-account.png)

- **Profile**: nome, cognome, email (**Save Profile**). Per cambiare l'email serve la password attuale.
- **Appearance**: tema chiaro o scuro.
- **Change password**: vecchia password + nuova due volte. Minimo 8 caratteri. Se le due copie non coincidono il sistema rifiuta.

⚠ Se cambi l'email, la **nuova email diventa la tua credenziale di login**. Memorizzala bene (o usa un password manager).

---

### Manual (`/manual`)

La pagina da cui scarichi i manuali PDF del PCM-Hub. L'elenco si adatta al tuo ruolo: i linguisti vedono il **Manuale utente**, gli amministratori il **Manuale completo** (linguisti + amministratori), ciascuno in **italiano e inglese**. Ogni voce ha un pulsante di download — o un'etichetta "coming soon" finché quel PDF non è stato pubblicato.

---

## 6. La pagina Languages

L'elenco delle lingue: gli admin le vedono tutte, un User solo quelle assegnate a lui. Sopra la tabella c'è una **mappa interattiva** (OpenStreetMap) con un pin per ogni lingua georeferenziata.

### Filtri (admin)

![Filtri della pagina Languages e pulsanti di azione](img/manuale/languages-toolbar.png)

- **Search**: cerca per ID o nome.
- **Top Family / Subfamily / Group**: scelta multipla, gerarchica.
- **Historical**: lingue storiche e/o non storiche.
- **Completion**: Empty / Incomplete / Complete.
- **Compilation**: Draft / Under review / Validated.

Accanto ai filtri ci sono il contatore delle lingue e i pulsanti:

- **Reset filters**;
- **Clear exclusions** (compare se hai escluso lingue a mano);
- **Download ▾**: esporta i dati delle lingue **filtrate e non escluse** (metadati in Excel, backup .zip con risposte ed esempi, mappa in immagine, distanze geografiche). Le esportazioni pesanti girano in background, con un avviso che mostra il progresso;
- **Maintenance ▾**: **Recompute final values** e **Full Languages Backup**, su tutte le lingue;
- **Add Language**: crea una nuova lingua.

---

### La tabella

![Tabella delle lingue con completamento, stato e pulsanti di riga](img/manuale/languages-table.png)

- La casella di ogni riga include o esclude la lingua da mappa, distanze ed export.
- **Completion** dice quanto è compilata la lingua (si calcola da sola dai quadratini dei parametri; il super-admin può forzarla). **Compilation** è lo stato di revisione.
- Azioni:
    - **Data**: apre la pagina di compilazione;
    - **Edit** (admin): modifica i metadati. Si può **rinominare anche l'ID**: il vecchio ID viene conservato come *alias storico*, così i futuri restore e import che lo citano continuano a corrispondere a questa lingua. Il vecchio ID resta libero: se lo dai a un'altra lingua, da quel momento corrisponde a quella (vale anche per parametri e domande);
    - **Duplicate** (admin): copia la lingua con risposte ed esempi;
    - **Debug** (admin): valori iniziali e finali di ogni parametro (vedi §7);
    - **Delete** (admin): elimina definitivamente la lingua, dopo aver digitato il suo ID. La History e l'archivio delle domande rimosse restano.

---

### Note sulla mappa

I marker sono colorati per **top-family**. La legenda sotto la mappa elenca tutte le top-family con il loro colore: passandoci sopra col mouse, le altre famiglie si attenuano (utile per isolare visivamente una famiglia).

---

## 7. Compilare una lingua

È il **cuore del sito**. Si arriva da:

- Dashboard → click su una lingua assegnata;
- Languages → riga della lingua → **Data**.

Se invece ti sono stati assegnati dei **parametri**, vedi *Compilare per parametro* più sotto.

### Header della lingua

![Intestazione della pagina di compilazione: metadati, stato e quadratini](img/manuale/compilation-header.png)

In alto trovi nome, ID e metadati della lingua, e il pulsante di export (per gli admin i dati parametrici in Excel o PDF, per gli User gli esempi in Excel).

---

### Stato della lingua

Sotto l'intestazione ci sono lo stato di revisione e il completamento.

| Stato | Significato |
|---|---|
| **Draft** | in compilazione |
| **Under review** | l'utente assegnato l'ha confermata, in attesa di un admin |
| **Validated** | controllata da un admin |

**Lo stato non blocca mai la scrittura**: puoi modificare le risposte in qualsiasi momento.

- L'utente assegnato preme **Confirm** quando considera la lingua pronta.
- L'admin, su una lingua in revisione, sceglie **Validate** oppure **Send back** (con una nota facoltativa, che l'utente vede).
- Se in una lingua validata cambia una risposta, torna da sola in **Draft**.

---

### I quadratini dei parametri

![Griglia dei quadratini, uno per parametro](img/manuale/compilation-wizard.png)

C'è un quadratino per ogni parametro attivo: cliccandolo apri il suo blocco di domande. La casella di ricerca porta direttamente a un parametro.

Il colore dice quanto è compilato il parametro, e dei piccoli segni possono avvisare di cose da controllare (conflitti tra risposte, domande modificate, internal variation). Il pulsante **Legend** spiega colori e segni; passando su un quadratino vedi i dettagli e puoi andare alla domanda interessata.

---

### Il blocco di un parametro

![Blocco di un parametro con risposta ed esempi](img/manuale/compilation-block.png)

Il blocco contiene ID, nome e descrizione del parametro, una card per ogni domanda e il pulsante **Save → Next**. Gli admin hanno anche le **Admin notes**, una nota per quella lingua e quel parametro, non visibile agli User e non esportata.

---

### Le domande

Ogni domanda mostra il testo, le istruzioni (generali e specifiche per la risposta scelta), un esempio illustrativo ed eventualmente **More info**.

Le risposte possibili sono **YES**, **NO**, **UNSURE** e **MISSING**. Cliccando di nuovo la risposta scelta la togli.

- Con **NO** puoi indicare una o più **Motivations**.
- Con **YES** o **UNSURE** servono **almeno 2 esempi**: con meno di 2 il salvataggio viene bloccato.
- Con **MISSING** il parametro resta segnalato come da completare.
- Con YES o NO puoi spuntare **Subject to internal variation**, quando la risposta cambia tra parlanti o contesti; descrivi la variazione nei commenti.

#### Esempi

Per ogni esempio: testo, traslitterazione, glossa, traduzione inglese e fonte. Puoi:

- aggiungerne, riordinarli, rimuoverli (finché non salvi, **Undo** li rimette);
- copiarli nella clipboard del sito (vedi sotto);
- importare un esempio già scritto per un'altra domanda o lingua: ne ottieni una copia indipendente.

Un admin può marcare un esempio come **Fake example** (di prova): il parametro resta segnalato finché l'esempio c'è.

#### Comments

Campo di testo libero in fondo a ogni domanda.

---

### La clipboard degli esempi

Serve per non riscrivere lo stesso esempio in più domande della stessa lingua:

1. **Copy** su un esempio (o **Copy all** per tutti quelli della domanda);
2. vai su un'altra domanda e premi **Paste here**: gli esempi vengono aggiunti come nuovi, e la clipboard resta piena;
3. **Clear** la svuota.

La clipboard vale per una sola lingua: aprendone un'altra si svuota.

---

### Salvare un blocco parametro

Il pulsante **Save → Next** resta in vista mentre scorri.

Salva tutto il blocco (risposte, esempi, motivazioni, commenti e, per gli admin, la nota) e passa al parametro successivo.

Se il save va a buon fine: nessun feedback particolare, ti ritrovi sul parametro successivo.

Se invece il save fallisce, può essere per uno di questi motivi:

- **meno di 2 esempi** su una risposta YES o UNSURE: un avviso ti porta alla domanda interessata.
- **blocco cambiato**: nel frattempo un altro utente ha salvato lo stesso blocco. Se avete toccato domande diverse, o parti diverse della stessa domanda (risposta, commento, esempi, motivazioni), il sito unisce le due versioni e salva da solo: non vedi nessun avviso. Solo se avete cambiato la stessa parte della stessa domanda compare una finestra con l'elenco delle parti in comune: **Keep my changes** mette la tua versione sopra quella dell'altro senza salvare (controlli e premi Save), **Discard changes** scarta le tue modifiche e ricarica il blocco.
- **Errore di rete**: alert generico, ritenta più tardi.

---

### Altri utenti sulla stessa pagina

Se un altro utente ha aperto lo stesso blocco (stessa lingua e stesso parametro) o lo stesso form Edit Parameter / Question / Language, in cima compare il suo nome con un pallino giallo (es. **Mario Rossi editing**), che resta fisso in alto mentre scorri.

Un **pallino giallo** con il nome compare anche accanto alla domanda o al campo su cui l'altro utente ha cliccato per ultimo; se sta scrivendo lì, dopo il nome compare **is typing…**.

Il controllo si aggiorna ogni 15 secondi quando sei da solo e ogni 3 secondi circa quando siete in due o più: il pallino può arrivare con qualche secondo di ritardo.

---

### Cambiare parametro senza salvare

Se hai modificato qualcosa e clicchi un altro quadratino senza salvare, il sito **ti chiede conferma** prima di scartare le modifiche del blocco corrente. Stessa cosa se chiudi la tab o navighi via con il breadcrumb: protezione automatica.

---

### Compilare per parametro

A un utente possono essere assegnati dei **parametri**, da compilare in tutte le lingue. Li trovi in **Sidebar > Parameters** e in dashboard. Con **Data** apri il parametro: scegli una lingua tra i quadratini (con i filtri per restringere l'elenco) e compili il suo blocco come sopra. Gli admin hanno la stessa vista dal pulsante **Data** della lista parametri.

---

### Cosa vede l'admin in più

- **Apply implicational condition(s)**: apre la pagina **Debug** della lingua, che per ogni parametro mostra risposte, **valore iniziale** (dalle sole risposte), condizione implicazionale con il suo esito e **valore finale**, e permette di ricalcolare la lingua.
- **Admin notes** in ogni blocco parametro.
- **Completion** (solo super-admin): forza il completamento della lingua o lo riporta in automatico.

---

## 8. SOLO ADMIN — Parameters

Pagina: **Sidebar > Parameters** (`/admin/parameters`).

### Lista parametri

![Pagina Parameters: filtri, pulsanti di azione e tabella](img/manuale/parameters-list.png)

La tabella elenca i parametri con classificazione, numero di domande e di stop question e stato attivo. Filtri: ricerca per ID o nome, Schema, Type, Level, Active, **To do**.

- **Download ▾** esporta i parametri selezionati, **Maintenance ▾** crea un backup completo dei parametri, **Add Parameter** ne crea uno.
- Trascinando le righe si cambia l'ordine.
- Per ogni riga: **Data** (compilazione del parametro lingua per lingua), **Edit** e un menu con export PDF/Excel e backup del singolo parametro.

---

### Edit parametro

![Pagina Edit Parameter](img/manuale/parameter-edit.png)

- **Parameter ID**: si può rinominare (lettere, numeri e underscore). Le condizioni degli altri parametri che lo citano si aggiornano da sole e il vecchio ID resta come *alias storico*.
- Nome, posizione, Schema, Type, Level.
- **Short** e **Long Description**.
- **Implicational Condition(s)** e la sua spiegazione (vedi sotto).
- **Admin remarks**: note interne.
- **Needs work**: su alcune sezioni puoi segnare che sono ancora da completare; il parametro compare nella colonna **To do** e in dashboard.
- **Reason for the change** (obbligatorio): finisce nella cronologia. Con **Minor change** la voce non compare tra le ultime modifiche.

Nella stessa pagina gestisci le **domande** del parametro (normali e stop question), vedi **Where Used** (chi lo cita nelle condizioni) e apri la **History**.

**Quick-fill** riempie le risposte mancanti in tutte le lingue (YES sulle stop question, NO sulle altre), per una domanda o per tutte; non sovrascrive mai risposte esistenti.

---

### Disattivare un parametro

**Deactivate Parameter** chiede la tua password (e un motivo facoltativo). Un parametro disattivato non è proposto in compilazione e non entra in Table A, DAG ed export; le risposte restano. Non si può disattivare un parametro citato dalle condizioni di altri parametri attivi.

---

### Implicational condition (cenni)

Il parametro target è "comparabile" solo se la sua `implicational_condition` è soddisfatta dai parametri "ref" che cita.

- `+P` significa: il parametro `P` ha valore `+` per la lingua;
- `-P`: valore `-`;
- `0P`: valore `0` (neutralizzato);
- `&` = AND, `|` = OR, `not` = NOT, `( )` = raggruppamento.

Esempio: `+SPK & -DEM` significa "il parametro SPK è `+` E il parametro DEM è `-`". Se è falso, il parametro target viene forzato a `0`.

La condizione viene controllata al salvataggio. Se in seguito diventa inutilizzabile (per esempio cita un parametro che non esiste più), il parametro riceve valore `?` e il problema viene segnalato nella pagina Debug e in dashboard.

---

### Parameters Graph (`/admin/parameters/graph`)

![Parameters Graph: filtri (Language, Schema, Type, Level), pulsanti Fit all/Reload, grafo dei parametri al centro e card laterale con dettagli del nodo selezionato](img/manuale/parameters-graph.png)

Visualizzazione del **grafo del DAG implicazionale** in un diagramma interattivo. Utile per capire quali parametri dipendono da quali. Ogni nodo è un parametro, gli archi vanno da `ref → target`.

---

## 9. SOLO ADMIN — Questions

Pagina: **Sidebar > Questions** (`/admin/questions`).

### Lista domande

![Pagina Questions: ricerca e tabella delle domande](img/manuale/questions-list.png)

Tutte le domande, con ricerca e filtro attive/inattive. Le **stop question** sono quelle che chiudono il blocco di un parametro.

---

### Edit/Add domanda

- **Destination Parameter** e **Stop Question**;
- **Question ID** (convenzione `<param_id>_<NN>`): si può rinominare, il vecchio ID resta come *alias storico*;
- **Question Text**;
- **General Instructions**, **Instruction for YES**, **Instruction for NO**;
- **Example for YES**: esempio illustrativo mostrato al linguista;
- **Help info**: testo dietro il pulsante More info;
- **Allowed Motivations**: quelle selezionabili quando si risponde NO;
- **Reason for the change** (obbligatorio).

Creando una domanda puoi partire da una esistente, con i suoi dati (risposte, esempi, motivazioni) o solo con il testo.

Quando modifichi una domanda, le lingue che avevano già risposto vengono segnalate come da ricontrollare, a meno che tu non spunti **Minor change**.

---

### Disattivare ed eliminare

- **Deactivate** nasconde la domanda e conserva i dati; prima puoi copiarne gli esempi su un'altra domanda. **Restore** la riattiva.
- Una domanda disattivata si può **eliminare definitivamente**: risposte ed esempi vengono spostati nell'**archivio** ([History → Old questions archive](#15-solo-admin--history-backups-backup-restore-import-excel-recompute)), dove restano consultabili in sola lettura.

---

## 10. SOLO ADMIN — Motivations

Pagina: **Sidebar > Motivations** (`/admin/motivations`).

![Pagina Motivations: ricerca, pulsante Add Motivation, tabella con Code/Description/Linked Questions/Actions e Edit/Delete per riga](img/manuale/motivations.png)

Le **motivations** sono i motivi predefiniti che un linguista può spuntare quando risponde NO a una domanda. Esempio: "no corresponding structure", "marginal phenomenon", "phonetically reduced".

### Lista

Ogni motivation ha:

- **Code**: identificativo univoco (es. `NO_STRUCT`);
- **Label**: il testo che appare al linguista (può essere lungo, multilinea).

---

### Modifiche

Aggiunta, modifica e cancellazione. Una motivation in uso non si può cancellare.

Le motivations vengono **collegate alle domande** dalla pagina [Questions](#9-solo-admin--questions) (campo **Allowed motivations**), non da qui.

---

## 11. SOLO ADMIN — Taxonomy

Pagina: **Sidebar > Taxonomy** (`/admin/taxonomy`).

![Pagina Taxonomy: tre colonne (Top-Families con + New, Unassigned Subfamilies, Unassigned Groups) con card per ciascuna famiglia e pulsanti Edit/Delete](img/manuale/taxonomy.png)

Editor della **gerarchia delle famiglie linguistiche**:

```
Top Family (es. Indo-European)
└── Family / Subfamily (es. Romance)
    └── Group (es. Italian-Romance)
```

Tre colonne: le **Top-Families**, le **Subfamilies** della top-family selezionata e i **Groups** della subfamily selezionata. Clic su una voce per vederne i figli nella colonna accanto. In fondo alle prime due colonne, le righe *Unassigned subfamilies* e *Unassigned groups* mostrano le voci senza genitore. La pagina ricorda l'ultima selezione.

- **Search**: scrivi parte di un nome e clicca il risultato (o premi Invio per il primo): la pagina apre la colonna giusta ed evidenzia la voce.
- **+ New** crea una voce; **Edit** la rinomina o le cambia genitore; **Delete** è attivo solo se la voce non ha figli né lingue (passando col mouse sul pulsante grigio si vede il motivo).
- **Spostare**: trascina una subfamily su una top-family, o un group su una subfamily; trascinala sulla riga *Unassigned* per staccarla. Se la voce ha lingue, viene chiesta conferma.
- **N lang**: clic per vedere le lingue di quella voce; clic su una lingua per aprirne la scheda.
- **To assign**: nomi scritti su qualche lingua che non corrispondono a nessuna voce (per esempio arrivati da un import Excel). Per sistemarli crea la voce con **+ New** usando esattamente lo stesso nome: le lingue vengono collegate da sole e il nome sparisce dal riquadro.

ℹ Ogni lingua conserva una copia dei nomi top-family / subfamily / group: è quella usata da filtri, mappa, Tabella A ed export. Rinominare o spostare una voce aggiorna questa copia su tutte le lingue interessate, e ognuna riceve una riga nella **History**. Spostare una voce su *Unassigned* svuota il livello sopra sulle sue lingue (es. una subfamily staccata dalla top-family → le sue lingue restano senza top-family).

---

## 12. SOLO ADMIN — Accounts

Pagina: **Sidebar > Accounts** (`/admin/accounts`).

### Lista account

![Pagina Accounts: amministratori, utenti e utenti public](img/manuale/accounts-list.png)

Gli account sono divisi per ruolo, con le assegnazioni di ciascuno. Un segno indica chi è online. Pulsanti: **Add Account**, **Assign** e **Delete** sulle righe.

---

### Add account

![Form Create New Account](img/manuale/account-create.png)

Nome, cognome, email, password temporanea (minimo 8 caratteri) e ruolo (Standard User, Administrator, Public User). L'utente riceve una mail di benvenuto con il link per impostare la password.

---

### Assegnazioni

**Assign** apre la pagina con due elenchi:

- **Languages**: ogni lingua ha un solo utente; scegliendone una già assegnata, passa a questo;
- **Parameters**: l'utente li compila in tutte le lingue; un parametro può avere più utenti.

Il salvataggio sostituisce le assegnazioni precedenti.

---

### Safeguards

- **Non puoi cancellare te stesso**.
- **Non puoi cancellare l'ultimo admin**.

---

## 13. SOLO ADMIN — Table A

Pagina: **Sidebar > Table A** (`/tablea`).

![Pagina Table A: toggle Parameters View / Questions View, Language Filters e Parameters Filters, pulsanti Apply Filters / Reset filters / Download Data, e l'inizio della matrice valori](img/manuale/tablea.png)

La **TableA** è la matrice fondamentale del progetto: **una lingua per colonna, un parametro (o domanda) per riga**, con il valore consolidato in ogni cella (`+`, `−`, `0`, `?`).

### Modalità

- **Params** (default): righe = parametri.
- **Questions**: righe = singole domande.

Interruttore in alto.

---

### Filtri

- **Lingue**: top family / family / group / historical / specifiche (checkbox per lingua nella sezione bassa);
- **Parametri**: schema, type, level of comparison;
- **Domande**: template, stop question (visibili solo in modalità Questions).

Dopo aver scelto i filtri, clicca **Apply Filters** per ricalcolare la matrice; **Reset filters** li azzera.

---

### Search

Sopra la matrice c'è una casella di **ricerca testuale** che filtra le righe visibili (parametri o domande) all'istante mentre digiti, in aggiunta ai filtri che hai applicato sopra. Comoda per saltare a un ID o a un'etichetta di parametro/domanda senza toccare i filtri attivi. Svuotando la casella — o passando tra modalità Params e Questions — la ricerca si azzera. Per vedere un insieme preciso di righe, separa gli ID con la virgola (es. `FGP, POA`): ogni pezzo deve allora corrispondere esattamente a un ID.

---

### Selezioni manuali

Le caselle accanto alle righe (o **Select All** / **Deselect All**) scelgono quali parametri o domande scaricare.

---

### Export e analisi

Il menu **Download Data ▾** offre: la tabella in Excel o CSV (trasposta), le matrici di distanza, le distanze geografiche, i dendrogrammi, la mappa dei cluster, la PCA e il test di Mantel. Per cluster map e Mantel una finestra chiede quali distanze usare.

⚠ Distanze e cluster sono significativi solo su insiemi abbastanza grandi e omogenei. Le lingue senza coordinate vengono escluse dalle analisi geografiche.

---

## 14. SOLO ADMIN — Filters (Queries Q1–Q13)

Pagina: **Sidebar > Filters** (`/queries`).

![Pagina Filters & Queries: a sinistra il menu Queries Configuration con le 13 query elencate, a destra l'area di esecuzione della query selezionata](img/manuale/queries.png)

13 viste predefinite per interrogare il database in modo mirato. Menu a sinistra (collassabile), area principale a destra.

| Query | Domanda |
|---|---|
| **Q1** | Show implicational condition(s) (per parameter) |
| **Q2** | Show parameter values for all languages (per parameter) |
| **Q3** | Show **why** a parameter is neutralized (per language) ⭐ |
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

### Q3 — la più ricca

È la **debug view del DAG**: scegli una lingua e un parametro neutralizzato, e ottieni:

- la condizione implicazionale del parametro;
- per ogni `ref` citato nella condizione, qual è il suo valore (`value_eval` se presente, altrimenti `value_orig`);
- se la condizione è soddisfatta o no;
- la lista delle Answer del linguista che hanno contribuito al `value_orig` di ogni ref.

Ogni `ref` è inoltre etichettato con il suo **stato**. Un'etichetta speciale **"NO ANSWERS"** segnala i ref che *non hanno alcuna risposta che vi contribuisce*, così distingui "neutralizzato perché il ref è davvero `−`/`0`" da "semplicemente non abbiamo ancora dati su quel ref".

Utile per capire **perché** un certo parametro non viene confrontato in una certa lingua.

---

### Q10 — risposte ed esempi

Q10 ha 2 filtri opzionali (lingua + parametro) per **restringere il dropdown delle domande** disponibili. Lasciandoli vuoti, il dropdown mostra tutte le ~N centinaia di domande del sistema.

---

## 15. SOLO ADMIN — History, Backups, Backup Restore, Import Excel, Recompute

Tutto quello che riguarda **audit, snapshot, import/export massivi**.

### History & Backups (`/admin/history`)

Centro di **audit** del sito. La pagina ha **3 tab** in alto: ognuna risponde a una domanda diversa ("chi ha cambiato cosa", "ho uno snapshot completo da qualche parte", "che fine ha fatto la vecchia versione di una domanda?").

#### Tab "Changes"

![Tab Changes: casella Search e date From / To, pulsanti More filters e Reset filters, elenco delle modifiche raggruppate per giorno](img/manuale/history-versions.png)

Elenco di **tutte le modifiche** del sito, le più recenti in alto e raggruppate per giorno: parametri, domande, motivation, lingue e risposte. Ogni riga è una frase che dice chi ha fatto cosa e su quale elemento (per le modifiche, anche quali campi sono cambiati), con sotto la nota lasciata al salvataggio. Pensata per rispondere a "chi ha modificato il parametro FGM e perché", "chi ha cambiato la risposta della lingua francese per il parametro SPK il giorno tot?", "chi ha cancellato la lingua XYZ il mese scorso?".

La casella **Search** cerca nell'ID dell'elemento, nella nota e nel nome dell'autore; accanto, **From** (di default oggi) e **To** limitano l'intervallo di date: si legge a ritroso, da From indietro fino a To. I risultati si aggiornano mentre scrivi. **More filters** mostra gli altri filtri: **What** (tipo di elemento), **Author**, **Operation** (create / update / delete), **Source** (manual = modifica dal pannello, excel_import = arrivata da un import Excel, system = generata dall'app). **Reset filters** li azzera tutti. In fondo all'elenco, **Show older changes** carica le modifiche precedenti.

Click su una riga → si apre un **pannello laterale** con il **confronto prima/dopo** di ogni campo modificato, più uno snapshot completo richiudibile in fondo.

#### Pulsante "History" nelle pagine di modifica

Nelle pagine di modifica di un **parametro**, di una **domanda** e di una **lingua** c'è il pulsante **History**: apre un pannello laterale con la storia di quell'elemento soltanto, senza filtri. Click su una modifica per vedere il confronto prima/dopo direttamente lì.

#### Tab "Full backups (languages & parameters)"

![Tab Full backups: sotto-tab Languages / Parameters, card "Create global languages backup" con Note opzionale e pulsante "+ Create languages backup now", e tabella dei backup salvati](img/manuale/history-backups.png)

Lista degli **snapshot completi** del sistema, raggruppati per data e ora. Sotto-tab **Languages** o **Parameters** (interruttore in alto), che selezionano due tipi diversi di snapshot:

- I **backup languages** sono creati da [Languages → Maintenance → Full Languages Backup](#6-la-pagina-languages) e contengono tutte le lingue con risposte ed esempi al momento dello scatto.
- I **backup parameters** sono creati da [Parameters → Maintenance → Full parameters backup](#8-solo-admin--parameters) e contengono lo stato di tutti i parametri (definizioni, condizioni implicazionali, descrizioni) al momento dello scatto.

Da qui puoi anche **crearne uno nuovo "al volo"**: la card in alto ha un campo **Note (optional)** e il pulsante **+ Create languages backup now** (o **+ Create parameters backup now** sull'altra sotto-tab). Cliccando una riga della tabella si apre il dettaglio del backup, con la possibilità di scaricare un Excel di tutti i dati per audit o restore esterno.

#### Tab "Old questions archive"

![Tab Old questions archive: descrizione del comportamento, ricerca, e tabella con Question ID / Parameter / numero di Archived versions / Latest archive / pulsante Show versions](img/manuale/history-old-questions.png)

Quando una domanda disattivata viene eliminata definitivamente, le sue risposte ed esempi **non vengono persi**: finiscono qui, insieme a uno snapshot della domanda.

Ogni riga raggruppa le versioni archiviate di una domanda; **Show versions** apre il testo, le motivazioni consentite all'epoca e le risposte di ogni lingua.

Utile per chi deve dimostrare a un revisore "i dati linguistici originali esistono ancora, anche se la domanda nel frattempo è stata modificata".

---

### Backup Restore (`/admin/backup-restore`) — solo super-admin

![Pagina Backup Restore: card Start backup, Single upload, Update e Delete database, restart from zero](img/manuale/backup-restore.png)

- **Start backup**: scarica il backup completo del sito (.zip).
- **Single upload**: importa da un file Excel lo schema o i dati di una sola lingua, nello stesso formato dell'export Excel del sito (foglio `Database_model`, max 50 MB). ⚠ **Solo per emergenze**: lingue, parametri e question si modificano direttamente sul sito.
- **Update**: ripristina un backup .zip aggiornando i dati che esistono già e aggiungendo quelli mancanti, senza cancellare nulla. Accetta anche il backup leggero di [Languages → Download → Export backup (.zip)](#6-la-pagina-languages).
- **Delete database, restart from zero**: cancella tutti i dati (gli utenti restano) e li sostituisce con quelli del backup. Chiede conferma prima di partire.

---

### Recompute final values

⚠ **Da Languages → Maintenance → Recompute final values**, non c'è una pagina dedicata.

Rilancia il **DAG implicazionale** per **tutte** le lingue del sistema. Da usare:

- dopo aver modificato condizioni implicazionali importanti;
- dopo un import bulk;
- se sospetti che qualche `value_eval` sia stale.

Gira in background (può richiedere qualche minuto su dataset grossi). Un piccolo avviso in basso a destra mostra il progresso. Quando finisce: messaggio "Recompute complete" o "Recompute completed with N error(s) over M language(s). See server logs for details" se qualche lingua ha problemi.

---

### Legal Documents (`/admin/legal-documents`)

Dove un admin gestisce le versioni dei **Terms of Use** e della **Privacy Notice**. Caricando un nuovo PDF per un tipo di documento, questo viene pubblicato come versione **corrente** per tutti — e fa scattare, al login successivo, il modale di accettazione descritto in §2.

La pagina ha:

- due card di **upload**, una per tipo di documento (Terms of Use, Privacy Notice);
- una tabella **All versions** che elenca ogni versione con **Type**, **Version**, data di **Published**, **Status** (corrente / superata) e un link al **File**.

Le versioni precedenti vengono conservate (mai sovrascritte), così resta intatta la tracciabilità di "chi ha accettato quale versione".

---

### What's New (`/admin/whats-new`) — solo super-admin

Compone l'annuncio mostrato una volta agli utenti dopo il login: una o più slide con titolo, testo e screenshot, visibili a tutti o solo agli admin. **Save & Publish** lo ripropone a tutto il pubblico scelto; lasciando le slide vuote non viene mostrato nulla.

---

## 16. Errori comuni e cosa fare

### "Question X needs at least 2 valid examples when answering YES or UNSURE"

Hai messo YES o UNSURE su una domanda con meno di 2 esempi non vuoti. Aggiungi/completa gli esempi, riprova.

### "This block was changed by another user"

Tu e un altro utente avete cambiato la stessa parte della stessa domanda (le modifiche a parti diverse vengono unite e salvate da sole). La finestra elenca le parti in comune. **Keep my changes** mette la tua versione sopra quella dell'altro, senza salvare: controlla e premi **Save**. **Discard changes** scarta le tue modifiche e mostra la versione dell'altro. La stessa finestra compare nei form Edit Parameter, Edit Question ed Edit Language ("This parameter / question / language was changed by another user") quando un altro admin ha cambiato gli stessi campi, o riaprendo un form con una bozza nata prima di un salvataggio altrui. Se l'altro ha rinominato l'ID, i pulsanti sono **Stay on page** e **Discard changes** (che apre il nuovo ID).

### "Wrong email or password"

Le credenziali sono errate. Se non ricordi la password, usa **Forgot password?** nella pagina di login per ricevere un link di reset via email.

### "Too Many Requests" al login

Hai sbagliato password 5 volte di fila in 1 minuto. Aspetta 1 minuto e riprova.

### "Invalid email format"

Stai creando un account o cambiando email con un valore non valido (es. dimenticato il `.it`, spazio, doppia `@`). Correggi.

### "You cannot delete your own account"

Devi farti cancellare da un altro admin.

### "You cannot delete the last remaining administrator"

Crea un secondo admin **prima** di cancellare quello esistente.

### Il pulsante "Confirm" non c'è

Compare solo all'utente assegnato alla lingua, quando è in **Draft**. Gli admin usano **Validate** e **Send back**.

### Il sito mi ha sloggato all'improvviso

La sessione è scaduta. Rifai login. (Le sessioni durano a lungo, quindi capita di rado.)

### Ho cambiato il taxonomy ma le lingue mostrano ancora i vecchi nomi

Rinomine e spostamenti fatti nella pagina **Taxonomy** aggiornano le lingue da soli. Se una lingua mostra ancora un nome vecchio, quel nome probabilmente non corrisponde a nessuna voce della tassonomia: lo trovi nel riquadro **To assign** in fondo alla pagina Taxonomy (vedi [sezione 11](#11-solo-admin--taxonomy)).

---

## 17. Glossario rapido di interfaccia

| Termine | Significato |
|---|---|
| **Quadratini** | i pulsanti della pagina di compilazione, uno per parametro |
| **Block / blocco parametro** | l'insieme di tutte le domande di un parametro per una lingua |
| **Save → Next** | il pulsante di salvataggio del blocco: salva tutto e passa al parametro successivo |
| **Blocco cambiato** | un blocco che un altro utente ha salvato mentre lo modificavi |
| **Confirm** | l'utente assegnato segnala che la lingua è pronta per la revisione |
| **Send back** | l'admin rimanda la lingua in Draft, con una nota |
| **Draft / Under review / Validated** | gli stati di revisione di una lingua |
| **Completion** | quanto è compilata una lingua o un parametro: Empty, Incomplete, Complete |
| **Super-admin** | un amministratore con privilegi extra — l'unico che può accedere a Backup Restore |
| **DAG implicazionale** | il grafo di dipendenze tra parametri (`+SPK & -DEM`) che decide se un valore va neutralizzato |
| **value_orig vs value_eval** | `orig` = aggregato dalle risposte del linguista; `eval` = `orig` post-DAG (può essere `0` se neutralizzato) |
| **Comparable** | un parametro è "comparable" tra due lingue se entrambe hanno un `value_eval` non nullo |
| **Implicational condition** | la stringa tipo `+SPK & -DEM` che scatena la neutralizzazione |
| **Neutralized** | un parametro forzato a `0` perché la sua condizione implicazionale non è soddisfatta |
| **Unsure answer** | risposta `unsure`: il parametro resta incompleto |
| **Answer conflict** | una domanda e una stop question dello stesso parametro hanno entrambe `yes` (segnalato da un badge sul quadratino e nella pagina Debug) |
| **Needs work** | sezione di un parametro segnata dall'admin come ancora da completare |
| **Hamming / Jaccard distance** | metriche di distanza tra lingue basate sui valori dei parametri |
| **GCD** | Geographic Distance, distanza in km calcolata da lat/lng |
| **Mantel test** | test statistico che misura la correlazione tra matrici di distanza |
| **Top family / Family / Group** | i 3 livelli della tassonomia linguistica |
| **Glossary / Glossario** | dizionario dei termini tecnici |
| **Instructions** | la pagina con le linee guida di compilazione |
| **How to cite** | la pagina con le citazioni bibliografiche del PCM Hub |
| **Bundle ZIP** | l'archivio compresso usato per backup-restore |
| **Recompute** | il job che rilancia il DAG su tutte le lingue |

---

*Per dubbi, suggerimenti o segnalazioni di bug: scrivi a `pcm_lab@unimore.it` (link in fondo a ogni pagina del sito).*
