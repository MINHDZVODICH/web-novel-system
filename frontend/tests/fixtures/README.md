# `frontend/tests/fixtures`

JSON fixtures consumed by Playwright specifications and manual Story Advisor evaluation scripts.

| File | Contents | Used By |
| --- | --- | --- |
| `public-routes.json` | 18 smoke-test route templates and `http://127.0.0.1:3001` URLs (`/`, `/search`, `/novels`, `/chat`, `/leaderboard`, `/lists`, `/continue-reading`, `/contact`, `/request`, `/rules`, `/privacy`, `/login`, `/signup`, `/login/reset`, `/series/[slug]`, `/series/[slug]/[chapter]`, `/novels/[slug]`, `/novels/[slug]/[chapter]`) | `tests/public-expansion.spec.ts` |
| `story-advisor-100.json` | 100-case evaluation matrix (`version: 1`, `source: data/public/chikari/chikari-novels.json`) testing new search, filter refinement, conflicts, and fault recovery | `tests/story-advisor-100.spec.ts`, `scripts/evaluate-story-advisor.mjs` |
| `story-advisor-intent-regressions.json` | Recorded real-model intent responses (`Q035`, `Q039`, `Q045`, etc.) preserving edge cases for regression testing | `tests/story-advisor-policy.spec.ts` |
