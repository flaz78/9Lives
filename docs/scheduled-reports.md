# Scheduled email reports

The optional [Compose overlay](../docker-compose.reports.yml) provides a dedicated SMTP service for three narrowly scoped report templates. This is separate from the interactive Gmail tool. No model receives an SMTP password, chooses the recipient or supplies an attachment path.

The gateway requires an enabled, non-Crew job with an active scheduler occurrence, a live run linked to it and a matching operator grant. Grant format in REPORT_GRANTS is a JSON object keyed by job UUID. Each value has a kind (news, weather or workout) and a hash. Compute SHA-256 over UTF-8 JSON.stringify([id,live_id,crew_id,cron_expr,prompt]) from the approved row. Review the full job before generating a grant. A time edit through the authorized job editor preserves the originally approved cron expression in report_cron. A changed recipient, prompt or Live still requires a matching grant. Never commit grants, Gmail credentials or job prompts.

Use the same gateway build for REPORT_IMAGE. Mount a private root-owned directory with permissions 0700 at REPORT_SOCKET_DIR. The worker gets only the socket and reports directories. SMTP uses the configured Gmail account as both sender and sole recipient. A job prompt must contain that address exactly once. Keep the existing Gmail and data source guardrails enabled. Explicit confirmation requirements take precedence.

- news uses the first five current-day Google News Italy feed entries, with summaries based on headlines and links to the sources.
- weather uses Open-Meteo for Manta, Italy. Adverse conditions or a precipitation probability of at least 50% trigger the indoor recommendation or a late-day warning.
- workout uses the configured Italian training plan and the most recent prior workout markdown in the reports directory. The worker creates a date-stamped file exclusively and attaches the same bytes. It refuses to overwrite an existing report.

Report dates and cron expressions use the installation time zone in Settings. The standard runtime still handles other jobs. Only enable the presets for jobs whose intended behavior matches these templates.

The scheduled_delivery table stores a unique occurrence ID, run ID and SMTP acceptance receipt. Acceptance means the SMTP server accepted the email. It does not guarantee inbox delivery. If a submission has no receipt, inspect sent mail before any manual reconciliation. Never automatically replay uncertain submissions.


## Time zone and execution status

Settings → Time zone applies to all scheduled tasks. Automatic reads the installation’s time zone, falling back to the gateway process zone. For Docker on Linux with a valid /etc/timezone file, append docker-compose.timezone.yml to your existing Compose file list. If the gateway only sees UTC, select an IANA zone manually. Changing the zone keeps the saved clock times. A repeated local slot during the autumn clock change is claimed once. A missing spring hour is skipped.

Job calendar shows the latest occurrence and any failure reason. A warning appears in the navigation for failures or skipped jobs while the UI is connected. A receipt means the service accepted the message. Investigate uncertain deliveries before retrying.

Scheduled web research uses assigned, policy-allowed read tools. It cannot grant itself access to unrelated tools or create another job. For Telegram delivery, configure TELEGRAM_AUTO_RESEARCH_BOT with exactly one authorized private chat and enable the delivery checkbox on the Live job. The gateway binds the bot, recipient, Live and prompt at save time. It sends the final text only after the required research succeeds. Changed recipients require a new authorization in the job editor. Delivery attempts without a receipt are never retried automatically.
