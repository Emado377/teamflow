# TeamFlow — project management & team collaboration
Neon (Postgres) + Node/Express + React (Vite).

## Setup
1. Create a project at neon.tech and copy its connection string.
2. `cd server && cp .env.example .env` (paste DATABASE_URL, set JWT_SECRET) then `npm i && npm run migrate && npm run dev`
3. `cd client && npm i && npm run dev` → http://localhost:5173

## Included
Sign-up/login (bcrypt + JWT), projects, per-project membership checks, kanban board with drag-and-drop,
task drawer (assignee, priority, due date, comments), invite by email, activity feed, progress bars, auto-refresh every 6s.

## Next steps
Real-time via WebSockets, file attachments, notifications, roles beyond owner/member, tests, rate limiting, deploy (Neon + Render/Fly + Vercel).
