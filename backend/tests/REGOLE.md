# Regole del PCM-Hub

Elenco delle regole che il sito deve rispettare, divise per argomento. I test servono a verificare queste regole; il codice le implementa. Una regola non si ricava dal codice: se il codice fa una cosa che qui non c'è, o si aggiunge la regola (dopo averla decisa) o è un bug.

File personale (in `.gitignore`). Aggiornato il 2026-11-18.

## Come si legge

Ogni riga: **codice** — regola — *fonte* — test.

**Fonte** (da dove viene la regola):
- **D** = decisa dal maintainer (decisione presa in una conversazione, con data quando nota)
- **R** = concordata con il gruppo di ricerca
- **M** = scritta nel manuale utente (`docs/manuale_utente_it.md`), quindi già comunicata ai linguisti
- **C** = ricavata solo dal codice → **DA CONFERMARE**: finché non è confermata non è una regola, è "quello che il codice fa oggi"

**Test**:
- ✅ verificata da un test (file indicato, senza `test_` e `.py`)
- ⚠️ verificata solo in parte
- ❌ nessun test

Le regole **C** già coperte da test vanno confermate per prime: se sono sbagliate, il test sta proteggendo un bug.

---

## 1. Accesso e login

- **AUTH-1** — Le pagine che richiedono il login rifiutano chi non è loggato. — *D* — ✅ http_permissions
- **AUTH-2** — Senza login si vedono solo: home con mappa, How to cite, glossario, documenti legali, login, password dimenticata. — *M* — ✅ http_permissions (elenco delle 10 pagine pubbliche: *C*, da confermare una per una)
- **AUTH-3** — Un token falso o firmato con un'altra chiave non dà accesso. — *D* — ✅ http_permissions
- **AUTH-4** — Il ruolo vale come scritto nel database, non come dichiarato nel token. Un admin declassato perde subito l'accesso alle pagine admin. — *D* — ✅ http_permissions
- **AUTH-5** — Un utente disattivato non entra più, nemmeno con un token già in mano. — *D (revisione sicurezza ott 2026)* — ✅ http_permissions
- **AUTH-6** — Dopo un cambio password i token vecchi smettono di funzionare. — *D (revisione sicurezza ott 2026)* — ✅ http_permissions
- **AUTH-7** — Il token di un utente cancellato non funziona. — *C* — ✅ http_permissions
- **AUTH-8** — Dopo 5 login falliti in un minuto dalla stessa connessione arriva "Too Many Requests". — *M* — ❌
- **AUTH-9** — Il link di reset password vale una volta sola e scade. — *C* — ❌
- **AUTH-10** — Cambiare email richiede la password attuale. — *D (revisione sicurezza ott 2026)* — ❌

## 2. Ruoli e permessi

- **PERM-1** — Solo gli admin usano le funzioni admin (parametri, domande, motivazioni, tassonomia, account, Table A, Filters, History, backup, recompute). — *M* — ✅ http_permissions (controlla tutte le 132 pagine admin)
- **PERM-2** — Solo il super-admin (l'admin con l'email `ADMIN_EMAIL`) può fare import Excel, backup restore, What's New e override del completamento. — *D* — ✅ http_permissions
- **PERM-3** — Senza `ADMIN_EMAIL` configurata non esiste nessun super-admin. — *C* — ✅ http_permissions
- **PERM-4** — Un linguista vede nell'elenco solo le lingue assegnate a lui. — *M* — ✅ http_permissions
- **PERM-5** — Un linguista apre, compila ed esporta solo le lingue assegnate a lui; l'admin tutte. — *M* — ✅ http_permissions
- **PERM-6** — Una lingua ha un solo linguista assegnato. — *D (2026-11-18)* — ❌
- **PERM-7** — La ricerca "Import example from another answer" mostra a chiunque sia loggato gli esempi di tutte le lingue. — *C* — ❌ — **da decidere** (vedi sezione finale)
- **PERM-8** — L'elenco lingue e famiglie usato per i filtri (`/api/tablea/options`) è visibile anche ai linguisti. — *C* — ❌ — **da decidere**

## 3. Stati della lingua

- **STATO-1** — Gli stati sono tre: draft → submitted → validated. — *D (giu 2026)* — ⚠️ http_permissions
- **STATO-2** — Solo il linguista assegnato fa Submit, e solo da draft. L'admin non può fare Submit. — *D* (la parte "l'admin no" è *C*) — ✅ http_permissions
- **STATO-3** — Il Submit si può fare quando si vuole: non serve che la lingua sia completa. — *D (giu 2026)* — ❌
- **STATO-4** — Solo l'admin valida (solo da submitted) e rimanda indietro (solo da submitted, con nota). Send back riporta la lingua in draft, Validate la porta in validated. Reopen non esiste più. — *D (giu 2026, nov 2026)* — ✅ http_permissions
- **STATO-5** — La nota di rinvio si cancella al Submit successivo. — *C* — ✅ http_permissions
- **STATO-6** — Nessun blocco: il linguista assegnato e l'admin possono modificare in ogni stato. — *D (nov 2026)* — ✅ http_permissions
- **STATO-7** — Se una risposta cambia davvero (risposta, commento, esempi, motivazioni), una lingua validated torna in draft, chiunque salvi. Un salvataggio senza modifiche la lascia validated. Una lingua submitted resta submitted. Vale anche per il quick fill e per l'import Excel di una lingua (Single upload); il restore da backup invece tiene lo stato scritto nel backup. — *D (nov 2026, dic 2026)* — ✅ http_permissions, parameter_quick_fill, excel_import
- **STATO-9** — Validate ricalcola i valori finali della lingua. — *D (giu 2026)* — ❌
- **STATO-10** — Il completamento (empty / incomplete / complete) si calcola dai colori dei quadratini e non si salva. "Complete" = tutti verdi. — *D (giu 2026)* — ✅ dashboard
- **STATO-11** — L'override del completamento del super-admin vince sul calcolo. Un valore non valido è rifiutato; il campo vuoto toglie l'override. — *D* (rifiuto e svuotamento: *C*) — ✅ dashboard, http_permissions

## 4. Compilazione: salvataggio delle risposte

- **COMP-1** — Le risposte possibili sono YES, NO, UNSURE, MISSING, oppure nessuna risposta. — *M* — ❌
- **COMP-2** — Una risposta YES o UNSURE deve avere almeno 2 esempi non vuoti. Altrimenti il salvataggio è rifiutato, viene indicata la domanda e non si scrive nulla. — *M* — ❌
- **COMP-3** — Le motivazioni si salvano solo con NO; con un'altra risposta vengono tolte. — *M* — ❌
- **COMP-4** — Si possono scegliere solo le motivazioni ammesse per quella domanda. — *C* (oggi il backend non lo controlla) — ❌ — **da decidere**
- **COMP-5** — Un esempio con il testo vuoto non conta e non si salva. — *M* — ⚠️ param_state (solo per il colore)
- **COMP-6** — Una risposta NO o MISSING può avere esempi. — *C* — ❌ — **da decidere** (il manuale fa comparire gli esempi solo per YES/UNSURE)
- **COMP-7** — Un salvataggio con dati malformati è rifiutato prima di scrivere. — *C* — ✅ http_permissions
- **COMP-8** — Un blocco salva solo domande attive di quel parametro. — *C* (oggi il backend accetta qualunque domanda) — ❌ — **da decidere**
- **COMP-9** — Salvare un blocco toglie il badge ✎ ("modificata da un admin") da quel parametro. — *M* — ❌
- **COMP-10** — La nota admin del blocco la scrive solo un admin, e i linguisti non la vedono. — *M* — ❌
- **COMP-11** — Dopo il salvataggio il valore del parametro si aggiorna subito, quelli finali della lingua poco dopo. — *M* — ❌
- **COMP-12** — Un errore nel ricalcolo dopo il salvataggio non annulla il salvataggio. — *C* — ❌
- **COMP-13** — La clipboard degli esempi incolla solo nella stessa lingua. — *M* — ❌ (frontend)
- **COMP-14** — Togliere un esempio si può annullare ("Undo") finché non si salva. — *D (2026-11-18, in lavorazione)* — ❌ (frontend)
- **COMP-15** — Cambiando parametro o pagina con modifiche non salvate, il sito chiede conferma. — *M* — ❌ (frontend)

## 5. Lavoro contemporaneo sullo stesso blocco

- **CONC-1** — Se qualcun altro ha salvato il blocco dopo che l'ho aperto, niente si sovrascrive in silenzio: modifiche a domande diverse o a parti diverse della stessa domanda si uniscono e si salvano da sole; se abbiamo cambiato la stessa parte, compare la finestra Keep my changes / Discard changes con le parti in comune. Vale anche se il blocco era vuoto quando l'ho aperto. — *D (2026-11-20)* — ⚠️ save_block_concurrency (il 409 lato server; l'unione è solo frontend, senza test)
- **CONC-2** — CONC-1 vale anche quando l'altro ha cambiato solo esempi o motivazioni, o quando un admin ha copiato esempi da un'altra domanda. — *M* — ✅ save_block_concurrency (corretto 2026-11-20)
- **CONC-5** — Salvare un blocco aperto prima che un admin modificasse una domanda non toglie il ✎ di quella domanda. — *D (2026-11-20)* — ✅ modified_question_marks
- **CONC-7** — Nei form Edit Parameter / Question / Language vale la stessa regola del blocco, campo per campo: campi diversi si uniscono e si salvano, stessi campi → finestra. Disattivare il parametro o cambiare lo stato della lingua non conta. Se nel frattempo l'ID è stato rinominato: finestra Stay on page / Discard changes (che apre il nuovo ID). — *D (2026-11-20)* — ✅ edit_conflicts (409 lato server)
- **CONC-8** — La bozza di un form ricorda solo i campi che ho cambiato; le bozze del formato vecchio vengono scartate. Se riapro il form e nel frattempo un altro utente l'ha salvato, prima di usare la bozza compare la finestra Keep my changes / Discard changes. — *D (2026-11-20)* — ❌ (frontend)
- **CONC-6** — Cambiare solo la spunta "test" di un esempio conta come modifica (conflitti). — *C* — ❌ — **da decidere** (oggi non conta: niente 409 e niente riga in History)
- **CONC-3** — Le risposte delle domande disattivate non contano per il controllo dei conflitti. — *C* — ✅ save_block_concurrency
- **CONC-4** — Il pallino "altro utente qui" mostra chi è attivo da meno di 60 secondi, senza dire chi è. — *D* — ✅ presence_heartbeat, presence_entity_types

## 6. Colori dei quadratini, badge, dashboard

- **COL-1** — Grigio: nessuna risposta, o parametro senza domande attive. — *M* — ✅ param_state
- **COL-2** — Rosso: almeno una domanda senza risposta, oppure una risposta UNSURE. — *M* — ✅ param_state
- **COL-3** — Giallo: tutto risposto, ma c'è un MISSING, un YES con meno di 2 esempi, un esempio di test o una modifica admin da ricontrollare. — *M* — ✅ param_state
- **COL-4** — Verde: tutte YES o NO e niente da ricontrollare. — *M* — ✅ param_state
- **COL-5** — Il rosso vince sul giallo. — *M* — ✅ param_state
- **COL-6** — Badge **!**: una domanda normale e una stop question dello stesso parametro sono entrambe YES. — *M* — ✅ compilation_answer_conflict
- **COL-7** — I parametri disattivati non entrano nei totali, e le risposte su di loro non contano. — *D* — ✅ dashboard
- **COL-8** — Un parametro con UNSURE non è completo. — *M* — ✅ dashboard
- **COL-9** — La dashboard admin segnala in rosso i parametri lasciati a metà, non quelli mai iniziati né quelli risolti. — *C* — ✅ dashboard
- **COL-10** — Le risposte con stato "rejected" non contano come risposte date. — *C* (stato delle risposte forse non più usato) — ✅ dashboard — **da confermare**
- **COL-11** — Le notifiche del quadratino (MISSING, meno di 2 esempi, esempio fake, domanda modificata, conflitto, variazione interna) compaiono tutte, qualunque sia il colore; sulla domanda compaiono tutte quelle che la riguardano. Ogni voce del menu porta alla prima domanda interessata; se non c'è una domanda precisa (es. domanda modificata senza ✎), alla prima domanda del blocco. — *D (dic 2026)* — ✅ cell_notices, cell_badges_snapshot

## 7. Valore del parametro dalle risposte (valore iniziale)

- **CONS-1** — Almeno un YES su una domanda normale → `+`. — *M/R* — ⚠️ parameter_quick_fill, compilation_answer_conflict
- **CONS-2** — Nessun YES normale ma un YES su una stop question → `−`. — *M/R* — ✅ parameter_quick_fill
- **CONS-3** — Tutte le domande normali NO → `−`. — *M/R* — ✅ parameter_quick_fill
- **CONS-4** — Mancano risposte normali (e nessun YES) → nessun valore. — *M/R* — ⚠️ recompute
- **CONS-5** — YES normale insieme a YES su una stop question → `+` con avviso di conflitto. — *M* — ✅ compilation_answer_conflict, dag_eval
- **CONS-6** — Contano solo le domande attive. — *D* — ⚠️
- **CONS-7** — Parametro senza domande normali → nessun valore. — *C* — ❌
- **CONS-8** — Come contano UNSURE e MISSING nel valore iniziale (oggi: come "non NO", quindi nessun valore). — *C* — ❌ — **da confermare** con il gruppo di ricerca

## 8. Condizioni implicazionali e valori finali

- **DAG-1** — Condizione vera → il valore finale è quello iniziale; falsa → `0`. — *R* — ✅ dag_eval
- **DAG-2** — Valore iniziale mancante → `?`, che si propaga ai parametri che lo citano. — *R* — ✅ dag_eval
- **DAG-3** — Conflitto sulle risposte → `?`. — *R* — ✅ dag_eval
- **DAG-4** — Lo `0` ferma la propagazione dell'incertezza. — *R* — ✅ dag_eval
- **DAG-5** — Una condizione inutilizzabile (sintassi, parametro inesistente o spento, ciclo) dà `?` ed è segnalata, mai `0`. — *D (ott 2026)* — ✅ dag_eval
- **DAG-6** — Ricalcolare due volte dà gli stessi valori. — *D* — ✅ dag_eval
- **DAG-7** — Al salvataggio di un parametro sono rifiutate: sintassi errata, parametri inesistenti, citazione di sé stesso, ciclo (mostrando il giro), parametro attivo che cita uno spento. — *D (ott 2026)* — ✅ condition_rules
- **DAG-8** — Si può disattivare un parametro solo se nessun parametro attivo lo cita; non si riattiva se cita parametri spenti. — *D (ott 2026)* — ✅ condition_rules
- **DAG-9** — Le citazioni si riconoscono a parola intera (ABC non trova ABCD). — *D* — ✅ condition_rules
- **DAG-10** — Logica a tre valori (`?` dentro un OR già vero). — *R: domanda aperta per il gruppo* — ❌
- **DAG-11** — Disattivare un parametro chiede la password dell'admin. — *M* — ❌

## 9. Ricalcolo

- **RIC-1** — Il ricalcolo di una lingua riparte dalle risposte (valore iniziale + finale), non dai valori vecchi. — *D (ott 2026)* — ✅ recompute
- **RIC-2** — Dopo un restore si ricalcolano tutte le lingue presenti. — *D* — ✅ recompute
- **RIC-3** — Dopo un import Excel si ricalcola la lingua, o tutte se cambia lo schema. — *D* — ✅ recompute
- **RIC-4** — "Recompute final values" ricalcola tutte le lingue. — *D* — ✅ recompute

## 10. Quick fill

- **QF-1** — Riempie solo le combinazioni vuote: NO sulle domande normali, YES sulle stop question. — *D* — ✅ parameter_quick_fill
- **QF-2** — Non tocca le risposte esistenti. — *D* — ✅ parameter_quick_fill
- **QF-3** — Ignora le domande disattivate; è bloccato su un parametro disattivato o senza domande attive. — *D* — ✅ parameter_quick_fill
- **QF-4** — Scrive una voce in History. — *D* — ✅ parameter_quick_fill (una voce sola sul parametro: *C*; il punto unico delle risposte la cambierebbe in una voce per risposta)
- **QF-5** — Riempie tutte le lingue, in ogni stato; una lingua validated a cui aggiunge risposte torna in draft (STATO-7). — *D (dic 2026)* — ✅ parameter_quick_fill

## 11. History (storico)

- **HIST-1** — Ogni modifica a parametro, domanda, motivazione, lingua o risposta lascia una voce con chi, quando e il contenuto completo. — *D* — ⚠️ versioning, parameter_needs_work
- **HIST-2** — Salvare senza cambiare nulla non crea voci. — *C* — ❌
- **HIST-3** — Una voce di risposta include esempi e motivazioni. — *C* — ⚠️ versioning
- **HIST-4** — La History mostra le differenze tra una versione e la precedente. — *D* — ✅ versioning
- **HIST-5** — Il restore non scrive History nuova (ripristina quella del backup). — *D* — ✅ backup_restore

## 12. Rinomine e vecchi ID (alias)

- **REN-1** — Rinominare lingua, parametro o domanda conserva il vecchio ID come alias e sposta tutti i dati collegati. — *M* — ✅ language/parameter/question_rename
- **REN-2** — Rinominare un parametro aggiorna le condizioni che lo citano, senza toccare altri ID né cambiare la logica. — *M* — ✅ parameter_rename, rename_param_in_expression
- **REN-3** — ID vuoto, troppo lungo, già usato o (per i parametri) con caratteri non ammessi è rifiutato. — *M/C* — ✅
- **REN-4** — Si può prendere il vecchio ID di un'altra entità: l'alias passa al nuovo proprietario. — *D (ott 2026)* — ✅
- **REN-5** — Due domande possono scambiarsi l'ID. — *D* — ✅ question_rename
- **REN-6** — Import e restore riconoscono i vecchi ID tramite gli alias. — *M* — ✅ *_alias, *_rename

## 13. Cancellazioni e archivio

- **DEL-1** — Cancellare una lingua toglie tutti i suoi dati operativi ma non tocca History, dizionario delle motivazioni e risposte archiviate. Lascia una voce "delete" in History. — *M* — ✅ language_delete
- **DEL-2** — Si cancella solo una domanda disattivata, e i suoi dati vanno prima in archivio. — *M/C* — ✅ question_delete
- **DEL-3** — Le modifiche "distruttive" a una domanda (cambio template, tolte motivazioni ammesse) spostano le risposte toccate in archivio, consultabile in sola lettura. — *M* — ❌
- **DEL-4** — Copiare gli esempi tra due domande non modifica la sorgente; ripeterla non duplica. — *C* — ✅ question_copy_examples
- **DEL-5** — "Copia dati question" (risposte intere). — *C* — ❌

## 14. Tassonomia

- **TAX-1** — Le lingue seguono gli spostamenti di family e group; "Unassigned" svuota il livello sopra. — *D (ott 2026)* — ✅ taxonomy
- **TAX-2** — Rinomine e spostamenti scrivono una riga di History per ogni lingua toccata. — *D (ott 2026)* — ✅ taxonomy
- **TAX-3** — Nomi senza spazi ai lati, non vuoti, unici senza distinguere maiuscole. — *D (ott 2026)* — ✅ taxonomy

## 15. Table A e analisi

- **TA-1** — Vista questions: YES → `+`, NO → `−`, il resto → `0` (saltato dalle distanze). Ogni domanda vale da sola. — *R (giu 2026)* — ✅ tablea_questions_scripts
- **TA-2** — Vista params: si usano i valori finali; `0` e `?` sono saltati dalle distanze. — *R* — ✅ tablea_questions_scripts
- **TA-3** — I calcoli pesanti (dendrogrammi, cluster map, PCA, Mantel) girano uno alla volta; chi aspetta oltre 60 s riceve un messaggio. — *D (set 2026)* — ✅ tablea_heavy_export
- **TA-4** — Distanze Hamming e Jaccard corrette su piccoli casi calcolati a mano. — *R* — ✅ tablea_questions_scripts (manca un caso più grande e realistico)
- **TA-5** — Vista questions: YES verde, NO rosso; UNSURE e MISSING neutri. — *D (2026-11-18)* — ❌ (frontend)
- **TA-6** — Ricerca con la virgola: ogni pezzo è un ID esatto. Senza virgola resta la ricerca di oggi. — *D (2026-11-18)* — ❌ (frontend)

## 16. Filters (query)

- **Q-1** — Q11: domande senza risposta (nessuna riga, o risposta vuota); UNSURE conta come risposta; solo domande e parametri attivi; ordinate per parametro. — *C* — ✅ queries_q11
- **Q-2** — Q2: le liste `+`/`−`/`0` sono ordinate per sigla. — *D (2026-11-18)* — ✅ queries_q2 (scritto dall'altra sessione)
- **Q-3** — Filtri per risposta UNSURE e MISSING, come quelli YES/NO. — *D (2026-11-18)* — ❌
- **Q-4** — Q1, Q3 e le altre query. — *C* — ❌

## 17. Export e citazione

- **EXP-1** — **Ogni file scaricabile (Excel, PDF, CSV/TXT, HTML, PNG) riporta la citazione del PCM-Hub.** — *D (requisito del gruppo)* — ❌ **nessun test**
- **EXP-2** — Le intestazioni degli Excel restano quelle del formato storico. — *C* — ✅ excel_export
- **EXP-3** — Il linguista scarica solo il foglio esempi della sua lingua; l'admin i 4 fogli. — *C* — ✅ excel_export
- **EXP-4** — Caratteri invisibili non ammessi da Excel vengono sostituiti, l'export non fallisce. — *D* — ✅ excel_safety
- **EXP-5** — I PDF dei parametri non mostrano le domande disattivate. — *D (ott 2026)* — ✅ parameter_pdf, language_pdf
- **EXP-6** — Titolo della sezione nel PDF dei parametri: "Dependency conditions". — *D (2026-11-18)* — ❌

## 18. Import Excel (emergenza) e migration

- **IMP-1** — L'import Excel è solo per il super-admin, come strumento di emergenza. — *D (ott 2026)* — ✅ http_permissions
- **IMP-2** — Esportare e reimportare senza modifiche non cambia nulla (esempi di test, MISSING, UNSURE, motivazioni, note admin compresi). — *D* — ✅ excel_import
- **IMP-3** — ID sconosciuti non creano nulla e sono segnalati; gli errori a cascata sono spiegati. — *D* — ✅ excel_import
- **IMP-4** — Righe che renderebbero le condizioni inutilizzabili sono rifiutate (non nel restore). — *D (ott 2026)* — ✅ condition_rules
- **IMP-5** — Risposte accettate: YES/NO/UNSURE e forme brevi, anche maiuscole. — *C* — ✅ excel_import

## 19. Backup e restore

- **BAK-1** — Backup → cancella tutto → restore: i dati tornano identici. — *D* — ✅ backup_restore
- **BAK-2** — Il backup completo contiene tutto il sito: alias, utenti, flag, documenti legali e consensi con i PDF, History. — *D (lug 2026)* — ✅ backup_restore
- **BAK-3** — Gli utenti nel backup non hanno la password; il restore non tocca le password esistenti. — *D (lug 2026)* — ✅ backup_restore
- **BAK-4** — Il restore non può disattivare o declassare chi lo esegue. — *D (lug 2026)* — ❌
- **BAK-5** — Le immagini del What's New non sono nel backup. — *D (2026-11-18)* — ✅ whats_new_slides
- **BAK-6** — Un file zip rovinato è rifiutato senza danni. — *C* — ✅ backup_restore

## 20. Documenti legali e consensi

- **LEG-1** — Chi non ha accettato i documenti legali in vigore è bloccato, ma può aprire il suo account e accettarli. — *D* — ✅ http_permissions, consent_enforcement
- **LEG-2** — Il blocco vale anche per gli admin. — *C* — ✅ http_permissions — **da confermare**
- **LEG-3** — Un consenso revocato non conta. — *C* — ✅ consent_enforcement
- **LEG-4** — Accettare la versione nuova sblocca il sito. — *D* — ✅ http_permissions

## 21. What's New

- **WN-1** — Si mostra una volta sola a ogni utente, e di nuovo dopo ogni pubblicazione. — *D* — ❌
- **WN-2** — Destinatari "all" oppure solo "admins"; l'admin lo vede sempre. — *D* — ✅ whats_new_audience
- **WN-3** — Pagine con titolo, testo e immagine facoltativa; pagine vuote rifiutate; il vecchio formato si legge come una pagina. — *D (2026-11-18)* — ✅ whats_new_slides
- **WN-4** — Le immagini non più usate si cancellano a ogni Publish; massimo 2 MB, solo PNG/JPG/WebP. — *D (2026-11-18)* — ✅ whats_new_slides

## 22. Database

- **DB-1** — Le migrazioni Alembic producono esattamente le tabelle dei modelli. — *D (regola del progetto)* — ❌ **nessun test**: i test costruiscono il database dai modelli, non dalle migrazioni
- **DB-2** — Il comportamento su Postgres è uguale a quello su SQLite usato nei test. — *C* — ❌

---

## Da decidere (contraddizioni e regole mancanti)

1. **PERM-7** — La ricerca esempi deve mostrare a un linguista anche le lingue di altri?
2. **PERM-8** — I linguisti possono vedere l'elenco di tutte le lingue nei filtri?
3. **COMP-4** — Solo motivazioni ammesse per quella domanda?
4. **COMP-6** — Le risposte NO e MISSING possono avere esempi?
5. **COMP-8** — Il backend deve rifiutare domande disattivate o di un altro parametro?
6. **LEG-2** — Anche gli admin bloccati finché non accettano i documenti?
7. **COL-10** — Lo stato "rejected" delle singole risposte serve ancora?
8. **CONS-8** — Come contano UNSURE e MISSING nel valore iniziale (gruppo di ricerca).
9. **AUTH-2** — Le 10 pagine pubbliche sono tutte giuste?

## Altre cose trovate

- **Manuali non aggiornati:** il manuale utente (sezione 7, "Banner di stato" e "Submit / Reopen") e la documentazione tecnica (sezione 9 "Workflow" e sezione 14 "Testing") descrivono ancora i 4 stati vecchi (Pending / Waiting / Approved / Rejected) e il menu "Change Status", tolti a giugno 2026.
- **Librerie diverse dalla produzione:** sul PC le librerie Python hanno versioni diverse da `requirements.txt`, quindi i test girano su versioni diverse da quelle del server.

## Piano di lavoro sui test (da fare, deciso il 2026-11-18)

1. Misurare la copertura una volta (pytest-cov): mappa del codice mai provato.
2. Test del salvataggio risposte, con casi limite (0/1/2/3 esempi, testo solo spazi) e combinazioni (risposta × motivazioni × ruolo × stato).
3. Sezione "Invarianti" in questo file: cose sempre vere senza bisogno di decisioni (stesso valore nelle 4 pagine, salva→rileggi, export→import, ricalcolo stabile), con i loro test.
4. Test su Postgres e sulle migrazioni, con un database di prova separato.
5. 3-4 percorsi end-to-end con Playwright (login→compila→salva→valore; due schede in conflitto; validazione admin).
6. Sessioni di esplorazione a mano con "missioni" da 30 minuti.
7. Mutation testing (mutmut) su valore del parametro, condizioni, salvataggio.

## Test mancanti più importanti (in ordine)

1. **COMP-1…12 e CONC-1/2** — Il salvataggio delle risposte: è il cuore del sito e serve prima del punto unico delle risposte.
2. **EXP-1** — La citazione su ogni file scaricabile: è un requisito esplicito del gruppo.
3. **DB-1** — Le migrazioni corrispondono ai modelli: protegge i deploy.
4. **CONS-1…8** — Le regole del valore iniziale scritte una per una.
5. **DEL-3** — L'archivio sulle modifiche distruttive alle domande.
6. **HIST-2/3** — Lo storico.
7. **Frontend** (COMP-13…15, TA-5/6): servirebbe uno strumento di test per il frontend, oggi assente.
