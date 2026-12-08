import 'dotenv/config'; import express from 'express'; import cors from 'cors';
import bcrypt from 'bcryptjs'; import jwt from 'jsonwebtoken'; import { q } from './db.js';
const app = express(); app.use(cors({ origin: process.env.CLIENT_ORIGIN })); app.use(express.json());
const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'Server error' }); });
const sign = u => jwt.sign({ id: u.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
// Token comes from the header, or from ?token= (EventSource cannot send headers)
const auth = (req, res, next) => { try { const t = (req.headers.authorization || '').slice(7) || req.query.token; req.uid = jwt.verify(t, process.env.JWT_SECRET).id; next(); } catch { res.status(401).json({ error: 'Please sign in' }); } };
const member = async (req, res, next) => {
  try {
    const [m] = await q('SELECT role FROM project_members WHERE project_id=$1 AND user_id=$2', [req.params.pid, req.uid]);
    if (!m) return res.status(403).json({ error: 'You are not on this project' }); req.role = m.role; next();
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
};
const log = (pid, uid, text) => q('INSERT INTO activity(project_id,user_id,text) VALUES($1,$2,$3)', [pid, uid, text]);

// ---- Instant updates (Server-Sent Events) ----
const streams = new Map(); // projectId -> Set of responses
const broadcast = pid => (streams.get(String(pid)) || new Set()).forEach(r => r.write('data: change\n\n'));
// Any successful write under /api/projects/:pid tells everyone watching that project
app.use('/api/projects/:pid', (req, res, next) => {
  if (req.method !== 'GET') res.on('finish', () => { if (res.statusCode < 300) broadcast(req.params.pid); });
  next();
});
app.get('/api/projects/:pid/stream', auth, member, (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' }); res.flushHeaders();
  const k = String(req.params.pid); if (!streams.has(k)) streams.set(k, new Set()); streams.get(k).add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); streams.get(k)?.delete(res); });
});

app.post('/api/auth/register', wrap(async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || (password || '').length < 8) return res.status(400).json({ error: 'Name, email and a password of 8+ characters are required' });
  if ((await q('SELECT 1 FROM users WHERE email=$1', [email.toLowerCase()])).length) return res.status(409).json({ error: 'That email is already registered' });
  const [u] = await q('INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id,name,email', [name, email.toLowerCase(), await bcrypt.hash(password, 10)]);
  res.json({ token: sign(u), user: u });
}));
app.post('/api/auth/login', wrap(async (req, res) => {
  const [u] = await q('SELECT * FROM users WHERE email=$1', [(req.body.email || '').toLowerCase()]);
  if (!u || !(await bcrypt.compare(req.body.password || '', u.password_hash))) return res.status(401).json({ error: 'Wrong email or password' });
  res.json({ token: sign(u), user: { id: u.id, name: u.name, email: u.email } });
}));
app.get('/api/me', auth, wrap(async (req, res) => res.json((await q('SELECT id,name,email FROM users WHERE id=$1', [req.uid]))[0])));

app.get('/api/projects', auth, wrap(async (req, res) => res.json(await q(
  `SELECT p.*, (SELECT count(*) FROM tasks t WHERE t.project_id=p.id) total, (SELECT count(*) FROM tasks t WHERE t.project_id=p.id AND status='done') done
   FROM projects p JOIN project_members m ON m.project_id=p.id WHERE m.user_id=$1 ORDER BY p.created_at DESC`, [req.uid]))));
app.post('/api/projects', auth, wrap(async (req, res) => {
  if (!req.body.name) return res.status(400).json({ error: 'Give the project a name' });
  const [p] = await q('INSERT INTO projects(name,description,owner_id) VALUES($1,$2,$3) RETURNING *', [req.body.name, req.body.description || '', req.uid]);
  await q("INSERT INTO project_members VALUES($1,$2,'owner')", [p.id, req.uid]); await log(p.id, req.uid, 'created the project'); res.json(p);
}));
// Edit project name / description (any member)
app.patch('/api/projects/:pid', auth, member, wrap(async (req, res) => {
  const name = (req.body.name || '').trim(); if (!name) return res.status(400).json({ error: 'The project needs a name' });
  const [p] = await q('UPDATE projects SET name=$2, description=$3 WHERE id=$1 RETURNING *', [req.params.pid, name, req.body.description || '']);
  await log(req.params.pid, req.uid, 'updated the project details'); res.json(p);
}));
app.delete('/api/projects/:pid', auth, member, wrap(async (req, res) => {
  if (req.role !== 'owner') return res.status(403).json({ error: 'Only the owner can delete a project' });
  await q('DELETE FROM projects WHERE id=$1', [req.params.pid]); res.json({ ok: true });
}));

app.get('/api/projects/:pid/board', auth, member, wrap(async (req, res) => {
  const pid = req.params.pid;
  const [project] = await q('SELECT * FROM projects WHERE id=$1', [pid]);
  res.json({ project,
    members: await q('SELECT u.id,u.name,u.email,m.role FROM project_members m JOIN users u ON u.id=m.user_id WHERE m.project_id=$1 ORDER BY u.name', [pid]),
    tasks: await q(`SELECT t.*, (SELECT count(*) FROM comments c WHERE c.task_id=t.id) comment_count FROM tasks t WHERE project_id=$1 ORDER BY created_at`, [pid]),
    activity: await q('SELECT a.text,a.created_at,u.name FROM activity a JOIN users u ON u.id=a.user_id WHERE project_id=$1 ORDER BY a.id DESC LIMIT 15', [pid]) });
}));
app.post('/api/projects/:pid/members', auth, member, wrap(async (req, res) => {
  const [u] = await q('SELECT id,name FROM users WHERE email=$1', [(req.body.email || '').toLowerCase()]);
  if (!u) return res.status(404).json({ error: 'No account with that email. Ask them to sign up first.' });
  await q('INSERT INTO project_members(project_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [req.params.pid, u.id]);
  await log(req.params.pid, req.uid, `added ${u.name} to the team`); res.json({ ok: true });
}));

app.post('/api/projects/:pid/tasks', auth, member, wrap(async (req, res) => {
  const b = req.body; if (!b.title) return res.status(400).json({ error: 'A task needs a title' });
  const [t] = await q('INSERT INTO tasks(project_id,title,status,priority,assignee_id,due_date,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',
    [req.params.pid, b.title, b.status || 'todo', b.priority || 'medium', b.assignee_id || null, b.due_date || null, req.uid]);
  await log(req.params.pid, req.uid, `added task "${t.title}"`); res.json(t);
}));
app.patch('/api/projects/:pid/tasks/:id', auth, member, wrap(async (req, res) => {
  const allowed = ['title', 'description', 'status', 'priority', 'assignee_id', 'due_date'];
  const keys = Object.keys(req.body).filter(k => allowed.includes(k)); if (!keys.length) return res.status(400).json({ error: 'Nothing to update' });
  const [t] = await q(`UPDATE tasks SET ${keys.map((k, i) => `${k}=$${i + 3}`).join(',')} WHERE id=$1 AND project_id=$2 RETURNING *`,
    [req.params.id, req.params.pid, ...keys.map(k => req.body[k] === '' ? null : req.body[k])]);
  if (!t) return res.status(404).json({ error: 'Task not found' });
  if (req.body.status) await log(req.params.pid, req.uid, `moved "${t.title}" to ${t.status}`); res.json(t);
}));
app.delete('/api/projects/:pid/tasks/:id', auth, member, wrap(async (req, res) => { await q('DELETE FROM tasks WHERE id=$1 AND project_id=$2', [req.params.id, req.params.pid]); res.json({ ok: true }); }));
app.get('/api/projects/:pid/tasks/:id/comments', auth, member, wrap(async (req, res) => res.json(await q(
  'SELECT c.*,u.name FROM comments c JOIN users u ON u.id=c.user_id JOIN tasks t ON t.id=c.task_id WHERE c.task_id=$1 AND t.project_id=$2 ORDER BY c.id', [req.params.id, req.params.pid]))));
app.post('/api/projects/:pid/tasks/:id/comments', auth, member, wrap(async (req, res) => {
  if (!req.body.body) return res.status(400).json({ error: 'Write a comment first' });
  const [c] = await q('INSERT INTO comments(task_id,user_id,body) SELECT $1,$2,$3 WHERE EXISTS(SELECT 1 FROM tasks WHERE id=$1 AND project_id=$4) RETURNING *', [req.params.id, req.uid, req.body.body, req.params.pid]);
  res.json(c);
}));
app.listen(process.env.PORT || 4000, () => console.log('TeamFlow API on :' + (process.env.PORT || 4000)));