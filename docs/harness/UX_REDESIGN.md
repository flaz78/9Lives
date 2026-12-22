# Existing flows
See chat-390.png and chat-1440.png. Lit app-root login → Chat (Live/Crew, send, clear), Lives editing, Crews roster, Skills, Connectors and Settings. Reuse icons.ts, wsClient and existing views. Navigation scrollWidth 764 at 390, desktop 1440 at 1440. Fixed horizontal menu risks unreachable controls. Active violet on dark and focus order need audit. Repository assets/ totals 16,507,824 bytes across three files, separate from UI transfer.
M7 proposal only. Collapse navigation into accessible drawer, retain all actions, add Home, Scheduler and Observatory. Validate create Live → assign skills → chat → approval → schedule using fixtures. Offline deterministic avatar per Live, original local presets star, lens, headphones, geometry, pen and shield. No authority from appearance.

## Guida M7

1. Apri /ui/ sul gateway privato. Se il token è ancora change_me configura una credenziale privata nel servizio gateway e rifai login. Non cambiare APP_MASTER_KEY. Con un token predefinito le viste operative protette restano indisponibili.
2. In Home, Refresh rilegge le ultime 100 esecuzioni. Il grafico mostra le ultime 36. Chat sulla scheda seleziona il Live. Per aggiungerne uno scegli Manage Lives e New Agent.
3. In Lives cerca nome o modello. Customize avatar salva subito il preset, la palette o l'accessorio condiviso. Edit configura motore, provider, skill, guardrail e job. In Crews riordina con Up e Down o trascina. In Adaptive l'ultimo membro riceve le bozze precedenti.
4. In Chat scegli Live o apri il dialogo Crew. Gli allegati restano disponibili per Live. Run details legge gli eventi, Stop richiede la cancellazione della run corrente quando esiste il ticket. Non annulla effetti già avvenuti. I banner consentono una decisione sulla richiesta corrente. Approvals riepiloga le richieste della connessione e Observatory conserva la cronologia autorizzata.
5. Job calendar mostra per 14 giorni il primo orario previsto per ciascun job nel fuso del gateway. Seleziona un giorno per filtrare. La previsione non garantisce esecuzione. Memoria cerca nelle chat web e negli avvii manuali del Live scelto su tutti i dispositivi. System legge CPU, memoria, temperatura e disco visibili al container. Un dato assente viene marcato Unavailable.
6. Menu apre la navigazione mobile. Compact e il tema scuro, chiaro o di sistema sono preferenze locali. Escape chiude i dialoghi di configurazione. Il grafico di Observatory seleziona una run. Replay events rilegge gli eventi senza rieseguire strumenti.

## Chat e Memoria

In **Chat** seleziona un Live e apri **Storico**. Sul computer il pannello a sinistra ricorda se lo hai chiuso. Sul telefono si chiude quando scegli una conversazione, tocchi fuori dal pannello o premi Esc. Puoi rinominare una conversazione, eliminarla o iniziarne una nuova. Una nuova chat compare nello storico dopo il primo invio.

Il gateway salva la domanda prima di confermare l’invio. Puoi cambiare pagina e tornare alla stessa chat. Il browser prova a riconnettersi con il token salvato. Una richiesta di approvazione può scadere mentre sei assente. Se il lavoro si interrompe, **Riprendi domanda** copia il testo nella casella di scrittura. Controlla gli allegati e gli eventuali effetti già prodotti prima di inviare di nuovo.

In **Memoria** scegli un agente. Cerca nel testo, nel titolo o nella risposta parziale e premi **Carica altri** per i risultati successivi. Per i canali riservati, tra cui Telegram e le attività pianificate, vedi solo i conteggi giornalieri in UTC.

- **Elimina messaggio** rimuove solo la voce scelta.
- **Elimina domanda e risposta** rimuove la coppia collegata, anche se il filtro mostra solo una delle due voci.
- **Seleziona** permette di scegliere più messaggi. Controlla il totale prima di confermare.
- **Svuota memoria agente** cancella tutti i messaggi del Live indicato, compresi quelli dei canali riservati e quelli esclusi dai filtri. La cancellazione è irreversibile dall’interfaccia.

La memoria consultabile non trasferisce automaticamente le informazioni fra chat diverse. Per limiti, backup e configurazione del [servizio Python](../chat-memory.md#python-sandbox), consulta la guida operativa.
