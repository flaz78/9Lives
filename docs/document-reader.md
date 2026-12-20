# Attachment reader

Start the optional `docker-compose.documents.yml` overlay with your normal Compose files. Set DOC_SOCKET_DIR to a private, empty directory owned by UID 1000 and start document-reader alongside the rebuilt gateway. The gateway applies migration 021. Keep the directory out of version control.

The worker accepts bytes over a Unix socket. It has no network, application credentials or access to the gateway's uploads. A disposable process converts each file under resource limits. Macros are not executed. Office extraction targets text and worksheet values. It cannot reproduce formatting, calculate formulas or read all embedded objects.

Telegram and the Live chat accept uploads. The Live job form can save, replace or detach a set of up to five files (10 MiB each). Jobs retain encrypted snapshots of extracted text and image previews, not live paths. Reattach a changed document to update its snapshot. The dedicated email presets do not support additional documents.

Supported input includes DOCX, PPTX, XLSX, legacy Office formats, PDF, Markdown, plain text, CSV, TSV, JSON, XML and common raster images. OCR uses Italian and English. PDF text extraction covers up to 100 pages and OCR up to five blank-text pages. Text may be shortened to fit the run budget. Up to three image previews can be sent to a vision-capable model. OCR alone cannot describe a photograph or diagram.

Uploaded content is input to the selected model. Choose a suitable provider for confidential data. Interactive attachments are not permission to read server paths or operate arbitrary tools. Follow-ups may reuse recent documents for 30 minutes in the same authenticated session. Clearing the conversation drops its reference. Scheduled delivery and other external actions require their own grants.
