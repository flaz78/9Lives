# Scheduled email reports

The optional [Compose overlay](../docker-compose.reports.yml) provides a dedicated SMTP service for three narrowly scoped report templates. This is separate from the interactive Gmail tool. No model receives an SMTP password, chooses the recipient or supplies an attachment path.

The gateway requires an enabled, non-Crew job with an active scheduler occurrence, a live run linked to it and a matching operator grant. Grant format in REPORT_GRANTS is a JSON object keyed by job UUID. Each value has a kind (news, weather or workout) and a hash. Compute SHA-256 over UTF-8 JSON.stringify([id,live_id,crew_id,cron_expr,prompt]) from the approved row. Review the full job before generating a grant. Changes to the schedule, recipient, prompt or Live invalidate it. Never commit grants, Gmail credentials or job prompts.

Use the same gateway build for REPORT_IMAGE. Mount a private root-owned directory with permissions 0700 at REPORT_SOCKET_DIR. The worker gets only the socket and reports directories. SMTP uses the configured Gmail account as both sender and sole recipient. A job prompt must contain that address exactly once. Keep the existing Gmail and data source guardrails enabled. Explicit confirmation requirements take precedence.

- news uses the first five current-day Google News Italy feed entries, with summaries based on headlines and links to the sources.
- weather uses Open-Meteo for Manta, Italy. Adverse conditions or a precipitation probability of at least 50% trigger the indoor recommendation or a late-day warning.
- workout uses the configured Italian training plan and the most recent prior workout markdown in the reports directory. The worker creates a date-stamped file exclusively and attaches the same bytes. It refuses to overwrite an existing report.

Report dates use Europe/Rome. Cron expressions retain the scheduler timezone. The standard runtime still handles other jobs. Only enable the presets for jobs whose intended behavior matches these templates.

The scheduled_delivery table stores a unique occurrence ID, run ID and SMTP acceptance receipt. Acceptance means the SMTP server accepted the email. It does not guarantee inbox delivery. If a submission has no receipt, inspect sent mail before any manual reconciliation. Never automatically replay uncertain submissions.
