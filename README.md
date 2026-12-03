# StudySystem Frontend

Frontend UI for **StudySystem** — an Arabic (RTL) 5-week study and revision planner interface.

## Included Files

- `index.html` — Page shell, top status bar, navigation tabs, quiz modal, and toast container.
- `styles.css` — Responsive RTL layout, cards, progress bars, lesson workspace, PDF viewer container, and modal styles.
- `app.js` — Client-side state and UI rendering for:
  - **Today & 5-Week Plan (`today`)**: Daily tasks, school exit-time advisor, overall and per-subject progress, and task rescheduling.
  - **Subjects & Lessons (`subjects`)**: Subject overview, units/lessons list, video player with progress tracking, lesson steps checklist, and textbook page viewer.
  - **Quizzes & Mistake Bank (`quizzes`)**: Quiz filters, interactive quiz modal (MCQ, True/False, short answer), attempts history, and mistake review bank.
  - **AI Studio (`ai`)**: Local AI status/model controls and AI quiz generator UI.
  - **Management (`manage`)**: Adding German lessons and importing local or YouTube lesson videos.

## Notes

- These files are the standalone frontend source files copied as-is from the project's `frontend/` directory.
- `index.html` references `/static/styles.css` and `/static/app.js`, and `app.js` fetches data from backend `/api/*` endpoints (not included in this repository).
