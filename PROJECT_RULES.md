# InsightHub Project Rules

## 1. Project Overview

InsightHub is a macOS Electron application.

Its purpose is to collect and analyze information from social-media posts, beginning with Xiaohongshu.

The application is not merely a scraper. It is intended to become an AI-assisted research and credibility-analysis system.

## 2. Current Development Stage

Current version: v0.6

Completed:

- Electron project created

- Application starts with `npm start`

- Browser-style interface

- Xiaohongshu browsing and login persistence

- Page Inspector

- Analysis architecture MVP

Current target: validate the one-click analysis pipeline against real Xiaohongshu notes without claiming untested automation reliability.

## 3. Technology Stack

- macOS

- Electron

- JavaScript

- HTML

- CSS

- Node.js

Do not introduce frameworks or additional dependencies unless they are genuinely necessary.

## 4. Development Principles

1. Develop only one small feature at a time.

2. The application must remain runnable after every change.

3. Do not rewrite or delete unrelated code.

4. Do not add unnecessary dependencies.

5. Prefer simple and maintainable solutions.

6. Explain important changes in Chinese.

7. Before modifying files, inspect the existing project.

8. Never expose API keys in source code.

9. Preserve a clear separation between:

   - Electron main process

   - preload bridge

   - renderer interface

   - future data and AI modules

10. Do not implement features outside the current version scope.

## 5. Planned Product Pipeline

The planned information-processing sequence is:

1. Extract author text

2. Extract image text with OCR

3. Read visible comments manually in batches

4. Deduplicate comments

5. Analyze author claims

6. Cluster comment viewpoints

7. Evaluate credibility

8. Evaluate temporal validity

9. Build evidence-linked conclusions

10. Generate a final research report

## 6. Planned Versions

- v0.1: Electron application launches

- v0.2: Browser-style interface

- v0.3: Xiaohongshu browsing and login persistence

- v0.4: Page Inspector

- v0.5: Xiaohongshu note metadata extraction

- v0.6: Analysis architecture MVP

- v0.7: Reliable live Xiaohongshu image traversal and OCR

- v0.8: Reliable live Xiaohongshu comment collection

- v0.9: AI analysis integration

- v0.10: Credibility and temporal-validity engine

- v1.0: Evidence-based final report

## 7. Current Task Restrictions

For v0.6, implement:

- One-click Analyze Note UI

- Modular analysis controller architecture

- Author/title/body extraction

- Bounded image and comment collection attempts

- OCR service interface with explicit unavailable warnings

- Configurable OpenAI-compatible AI provider settings

- Evidence report display and export

Do not implement:

- Fake OCR results

- Fake comment data

- Fake AI report data

- API keys in renderer source, localStorage, logs, or exports

- Unbounded automation loops

- Claims of live Xiaohongshu automation reliability before manual validation

- External fact verification
