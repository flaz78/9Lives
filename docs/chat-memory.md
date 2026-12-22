# Chat, memory and coding

## Returning to a conversation

Use **Storico** to open the history for a Live. The desktop sidebar remembers its open or closed state. At 980 CSS pixels or less, history opens as a drawer. Selecting a chat, tapping the backdrop or pressing Escape closes it. A blank new conversation appears in history after the first accepted message. Chat loads up to 50 messages per page.

The browser stores the gateway token, last Live and selected session per Live in local storage for the current origin. Use a trusted browser profile. Switching between a host name and an IP address changes the origin. A different browser can find saved conversations through history after authentication.

The gateway saves the web question before acknowledging it. Changing pages or losing the WebSocket connection does not by itself cancel a running turn. On return, Chat checks the selected session and polls every three seconds while it is active. The browser retries transient connection failures and asks for a new token if authentication fails.

A native run normally has a 15-minute timeout. A connection-bound approval may expire while the browser is away. If the gateway handles an interruption, it can retain text already received from the provider. A sudden process stop can leave only the question. **Riprendi domanda** places the text in the composer for review. Reattach any required files and check prior tool effects before resubmitting. This starts a new request and can incur charges.

## Deletion and retention

**Memory** requires a private gateway token. Select a Live to search web chats and manual runs across devices. The newest 30 matching messages appear first. Search includes custom titles and partial answers. Private sources such as Telegram, WhatsApp and scheduled jobs expose daily counts in UTC. The model draws context from its own session. Browsing history does not merge conversations.

| Action | Scope |
| --- | --- |
| Delete message | One readable message, including any partial answer stored on that row |
| Delete question and answer | Both sides of a linked pair, even if the other side is outside the current search results |
| Delete selected | Up to 500 checked messages. Changing the search or source clears the selection |
| Clear agent memory | All chat history rows for the selected Live, including private channels and rows hidden by filters |

Check the Live name and message count in the confirmation prompt. The gateway issues a single-use confirmation valid for 90 seconds on the same connection. It rechecks row versions and blocks deletion of active sessions. Refresh if the selection changed. Removing the first message preserves a custom title while the session still has messages.

Deletion removes the selected records from future chat context. It has no undo in the UI. Uploaded files, delivery records, backups, messages on external services and content quoted in other answers may still exist. Review those separately when handling a data removal request.

## Python sandbox

Ask for a complete HTML page with inline CSS and JavaScript or a Python script in a fenced code block. Download the file from the assistant message. Review generated code before running it. The web UI sends Python to the runner only when you choose **Esegui in Python**.

For a standard installation with no other overrides, run these commands from the repository root after configuring the private gateway token and database.

```bash
docker compose -f docker-compose.yml -f docker-compose.coding.yml config --services
docker compose -f docker-compose.yml -f docker-compose.coding.yml up -d --build coding gateway
```

If you use additional Compose files, include them in their existing order before the coding override. Explicit file lists replace automatic override discovery. Keep the same project name and database volume. Ensure the container can read the bind-mounted [runner](../tools/coding.py).

The optional [Compose service](../docker-compose.coding.yml) runs Python 3.12 with the standard library, no network and a read-only root filesystem. It shares a Unix socket with the gateway. The script runs as UID 65534 with a 96 MiB address-space limit, three CPU seconds, five seconds of elapsed time and up to 32 KiB of output. The JSON request must fit in 64 KiB. Docker restarts the runner after each request. Wait for it to be ready before running another script. Some Raspberry Pi kernels ignore the container memory limit. The process limit still applies.

## Upgrade and rollback

1. Preserve the PostgreSQL database, workspace, master key, environment, Compose overrides and previous gateway image. Wait for active runs and check pending approvals before restarting.
2. Follow the [upgrade procedure](../README.md#upgrading-an-existing-installation). The gateway applies [099](../apps/gateway/src/storage/pg/migrations/099_chat_titles.sql) for titles, [100](../apps/gateway/src/storage/pg/migrations/100_pending_chats.sql) for turn state and partial answers, and [101](../apps/gateway/src/storage/pg/migrations/101_chat_pairs.sql) for question and answer links. Existing pairs are inferred from adjacent completed user and assistant rows in the same Live and session.
3. Check gateway startup and compare history counts with the pre-upgrade snapshot. Test deletion on a disposable Live. Confirm a second Live retains its messages.
4. For rollback, wait for idle workers and restore the previous image and matching Compose configuration. Retain the additive columns. An application rollback cannot restore deleted messages. Validate a database backup in isolation before restoring data.

## Local checks

With workspace dependencies installed and the shared package built, run from the project root. The database test uses disposable PGlite data. The browser tests use Edge, a local build and simulated WebSocket responses.

```bash
npm install --prefix .memory-test --no-audit --no-fund --ignore-scripts @electric-sql/pglite@0.6.4
node --experimental-strip-types tools/test-memory.mjs
pnpm --filter @9lives/control-ui exec vite build --outDir ../../.chat-test-build
node tools/test-memory-ui.cjs
node tools/test-chat-mobile.cjs
```

The [runner test](../tools/test-coding.py) needs a disposable Linux environment with permission to switch to UID 65534. It checks the child identity, timeout and output limit.
