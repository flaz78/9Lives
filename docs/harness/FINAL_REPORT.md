# 9Lives · Consegna M0–M7

Branch feature/harness-evolution, base 96a61a2. Revisione locale su dati sintetici. Nessun deploy o push. Raccomandazione di rilascio condizionato a una prova in staging isolato.

| Gate | Evidenza e limiti |
| --- | --- |
| [M0](reports/M0.md) | Audit e baseline. Il primo install frozen fallì. M6 ha aggiornato il lock pnpm e ripetuto il controllo. |
| [M1](reports/M1.md) | Native, code per sessione, cancellazione, replay e recupero dopo scadenza del lease simulata. |
| [M2](reports/M2.md) | Policy, consenso, rete e storage. Per scelta dell'utente gli strumenti a rischio restano bloccati senza worker isolato verificabile, anche dopo approvazione. |
| [M3](reports/M3.md) | Contesto e memoria. Su 24 skill la stima scende da 54.386 a 944 unità con caricamento progressivo. Nessuna misura di fatturazione. |
| [M4](reports/M4.md) | CLI Codex Linux reale offline con provider sintetico. Il verificatore scrive il file dopo confronto esatto. Nessuna scrittura autonoma della CLI. |
| [M5](reports/M5.md) | Crew legacy e DAG, ricevute ACP, MCP locale limitato alla lettura. Crew mista con processo Codex simulato. |
| [M6](reports/M6.md) | Observatory autenticato, SSE e budget. 11/11 test con PostgreSQL 16, Edge a 390 e 1440 px. |

## Riproduzione

Usare Node 22.14 e pnpm 9.15.9 dalla radice della worktree con Docker Desktop e dati temporanei. In PowerShell eseguire in ordine

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
pnpm test
./tools/test-storage.ps1
./tools/harness-db.ps1 -UI -Benchmark
```

Per la prova CLI seguire la preparazione in M4 e avviare ./tools/codex-fixture/test.ps1. Il test DB condizionale viene saltato da pnpm test senza database e incluso dal secondo script Docker. Installazione finale verificata anche offline con cache presente. Typecheck gateway e UI superati. Lint dedicato assente.

## Configurazione e rilascio

- Usare un gateway privato per singolo proprietario, GATEWAY_TOKEN segreto e diverso dal valore predefinito. In Compose passare esplicitamente le variabili al servizio. Evitare segreti nel repository.
- Partire con Native, LANE_LIMIT=4 e TOOL_PROFILE=supervised. Per lo storage vedere docker-compose.storage.yml e M2. Verificare che gli strumenti privi di isolamento restino negati. Abilitare Codex e MCP solo dopo le prove descritte in M4 e M5.
- PROGRESSIVE_SKILLS=1 abilita la selezione esplicita, ad esempio @skill:search. STREAM_PROVIDERS accetta nomi model_provider separati da virgola per provider SSE compatibili con include_usage. Verificare un provider alla volta.
- Esempio RUN_BUDGETS `{"live":{"fixture":524288},"crew":{"team":1048576}}`. Si tratta di limiti cumulativi stimati per esecuzione con riserva di output. Costo monetario non disponibile.
- Prima della promozione provare [upgrade e rollback](MIGRATION_ROLLBACK.md) su copia isolata con backup ripristinabile. Migrazioni additive 012–017. Fermare nuovi invii e scheduler, riconciliare effetti incerti e disabilitare integrazioni opzionali prima del ritorno al codice precedente. Mantenere i blocchi di sicurezza anche durante il rollback.

## Decisione

Il [benchmark](BENCHMARK.md) misura 390 campioni con provider controllato. Il fatto iniziale raggiunge il modello in 30/30 prove contro 0/30. La latenza mediana con due strumenti sale da 34,41 a 101,15 ms. Il p95 supera la soglia anche dopo ripetizione. Profilare accessi PostgreSQL e caricamento skill senza indebolire le verifiche di consenso. Ripetere sul dispositivo di destinazione.

Restano da verificare Raspberry fisico, stack Compose completo, ripristino operativo, worker di produzione, modelli e canali reali e MCP esterno. Consultare [compatibilità](COMPATIBILITY.md) e [rischi](THREAT_MODEL.md). M7 autorizzata in seguito alla prima consegna. Vedi [report M7](reports/M7.md), [guida UI](UX_REDESIGN.md) e [confronto UI](BENCHMARK.md). La migrazione 018 aggiunge solo gli avatar. Prima di aprire la nuova Home verificare GATEWAY_TOKEN privato e mantenere invariata APP_MASTER_KEY.
