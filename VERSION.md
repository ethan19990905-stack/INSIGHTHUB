# Current Version

## v0.6 Analysis Architecture MVP

### Goal

Provide a one-click analysis workflow architecture for Xiaohongshu notes.

### Features

- Remove the visible Page Inspector product UI
- Add a persistent InsightHub Analysis panel
- Add Analyze Note and Cancel controls
- Add explicit progress states for author, images, OCR, comments, AI, and report
- Preserve browser navigation and Xiaohongshu persistent login
- Preserve underlying page-reading capability in IPC
- Extract author/title/body text from the loaded DOM
- Detect likely note images from the loaded DOM
- Run a bounded visible/comment scrolling collector
- Deduplicate comments and evidence
- Save analysis sessions as local JSON in Electron userData
- Store AI API keys through Electron safeStorage
- Support configurable OpenAI-compatible AI provider settings
- Support DeepSeek-compatible defaults through a configurable base URL
- Export Markdown and JSON

### Scope Restrictions

This version does not claim reliable full Xiaohongshu automation until it is manually tested against live notes.

Known limitations:

- OCR service interface exists, but no real OCR engine is configured yet.
- Image collection reads the current DOM; carousel clicking still needs live validation.
- Comment collection is bounded and cancellable, but Xiaohongshu-specific expansion/scrolling still needs live validation.
- AI report generation requires saved provider settings and a valid model/API key.
- No external fact verification is performed.

### Acceptance Criteria For This Build

When the user clicks Analyze Note, InsightHub shows progress, preserves partial data, produces an offline evidence draft when AI is not configured, and never fabricates OCR/comment/AI results.
