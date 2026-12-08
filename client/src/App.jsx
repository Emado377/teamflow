import { useEffect, useState, useCallback } from 'react';
import { api } from './api.js';

const COLS = [['todo', 'To do'], ['doing', 'In progress'], ['review', 'In review'], ['done', 'Done']];
const PRI = { low: '#7aa6a1', medium: '#e9a23b', high: '#c2410c' };
const ini = n => (n || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
const ago = d => { const m = Math.round((Date.now() - new Date(d)) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
const day = d => (d || '').slice(0, 10);
const todayStr = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };

function Auth({ onAuth }) {
  const [mode, setMode] = useState('login'); const [f, setF] = useState({}); const [err, setErr] = useState('');
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const submit = async e => { e.preventDefault(); setErr('');
    try { const r = await api('/auth/' + mode, 'POST', f); localStorage.token = r.token; onAuth(r.user); } catch (x) { setErr(x.message); } };
  return <div className="auth"><div className="hero"><h1>Ship work, together.</h1><p>Plan projects, assign tasks and talk them through in one shared board.</p></div>
    <form onSubmit={submit}><h2>{mode === 'login' ? 'Sign in' : 'Create your account'}</h2>
      {mode === 'register' && <input placeholder="Full name" onChange={set('name')} required />}
      <input type="email" placeholder="Email" onChange={set('email')} required />
      <input type="password" placeholder="Password (8+ characters)" onChange={set('password')} required />
      {err && <div className="err">{err}</div>}
      <button className="btn">{mode === 'login' ? 'Sign in' : 'Create account'}</button>
      <button type="button" className="btn ghost" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'I need an account' : 'I already have an account'}</button></form></div>;
}

function TaskDrawer({ task, pid, members, me, onClose, refresh }) {
  const [t, setT] = useState(task); const [cs, setCs] = useState([]); const [txt, setTxt] = useState('');
  const base = `/projects/${pid}/tasks/${task.id}`;
  const load = useCallback(() => api(base + '/comments').then(setCs), [base]);
  useEffect(() => { load(); }, [load]);
  const save = async (k, v) => { setT({ ...t, [k]: v }); await api(base, 'PATCH', { [k]: v }); refresh(); };
  const send = async e => { e.preventDefault(); if (!txt.trim()) return; await api(base + '/comments', 'POST', { body: txt }); setTxt(''); load(); refresh(); };
  return <aside className="drawer" role="dialog" aria-label="Task details">
    <div style={{ display: 'flex', justifyContent: 'space-between' }}><h2>Task</h2><button className="btn ghost" onClick={onClose}>Close</button></div>
    <input defaultValue={t.title} onBlur={e => e.target.value !== t.title && save('title', e.target.value)} aria-label="Title" />
    <textarea rows="3" placeholder="Add details" defaultValue={t.description} onBlur={e => save('description', e.target.value)} />
    <select value={t.status} onChange={e => save('status', e.target.value)}>{COLS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    <select value={t.priority} onChange={e => save('priority', e.target.value)}>{['low', 'medium', 'high'].map(p => <option key={p} value={p}>{p} priority</option>)}</select>
    <select value={t.assignee_id || ''} onChange={e => save('assignee_id', e.target.value)}><option value="">Unassigned</option>{members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
    <input type="date" value={day(t.due_date)} onChange={e => save('due_date', e.target.value)} aria-label="Due date" />
    <h3>Discussion</h3>
    {cs.length === 0 && <p className="muted">No comments yet. Start the conversation.</p>}
    {cs.map(c => <div className="cm" key={c.id}><small>{c.name} · {ago(c.created_at)}</small><div>{c.body}</div></div>)}
    <form onSubmit={send} className="add"><input value={txt} onChange={e => setTxt(e.target.value)} placeholder="Write a comment" /><button className="btn">Post</button></form>
    <button className="btn ghost" style={{ color: 'var(--red)' }} onClick={async () => { await api(base, 'DELETE'); onClose(); refresh(); }}>Delete task</button>
  </aside>;
}

function Calendar({ tasks, onOpen }) {
  const [m, setM] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const y = m.getFullYear(), mo = m.getMonth(), lead = m.getDay(), days = new Date(y, mo + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const key = d => `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const by = {}; tasks.forEach(t => { if (t.due_date) (by[day(t.due_date)] ||= []).push(t); });
  return <div className="panel">
    <div className="calhead"><h3>{m.toLocaleString('en', { month: 'long', year: 'numeric' })}</h3>
      <div><button className="btn ghost" onClick={() => setM(new Date(y, mo - 1, 1))}>Previous</button>{' '}
        <button className="btn ghost" onClick={() => { const n = new Date(); setM(new Date(n.getFullYear(), n.getMonth(), 1)); }}>Today</button>{' '}
        <button className="btn ghost" onClick={() => setM(new Date(y, mo + 1, 1))}>Next</button></div></div>
    <div className="cal">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <b key={d} className="dow">{d}</b>)}
      {cells.map((d, i) => <div key={i} className={'cell' + (d && key(d) === todayStr() ? ' today' : '')}>{d && <><span className="dn">{d}</span>
        {(by[key(d)] || []).map(t => <button key={t.id} className="chip" style={{ '--c': PRI[t.priority] }} onClick={() => onOpen(t)} title={t.title}>{t.title}</button>)}</>}</div>)}</div></div>;
}

function Board({ pid, me, onDeleted, onProjectChanged }) {
  const [d, setD] = useState(null); const [open, setOpen] = useState(null); const [over, setOver] = useState(''); const [title, setTitle] = useState(''); const [email, setEmail] = useState(''); const [msg, setMsg] = useState('');
  const [mine, setMine] = useState(false); const [view, setView] = useState('board'); const [edit, setEdit] = useState(null);
  const refresh = useCallback(() => api(`/projects/${pid}/board`).then(setD).catch(() => {}), [pid]);
  useEffect(() => {
    setD(null); setOpen(null); setEdit(null); refresh();
    // Instant updates: the server pings us whenever anyone changes this project
    const es = new EventSource(`/api/projects/${pid}/stream?token=${localStorage.token}`);
    es.onmessage = () => { refresh(); onProjectChanged(); };
    const i = setInterval(refresh, 30000); // slow fallback in case the stream drops
    return () => { es.close(); clearInterval(i); };
  }, [refresh]); // eslint-disable-line
  if (!d) return <div className="main muted">Loading board…</div>;
  const who = id => d.members.find(m => m.id === id);
  const move = async (id, status) => { setD({ ...d, tasks: d.tasks.map(t => t.id === id ? { ...t, status } : t) }); await api(`/projects/${pid}/tasks/${id}`, 'PATCH', { status }); refresh(); };
  const add = async e => { e.preventDefault(); if (!title.trim()) return; await api(`/projects/${pid}/tasks`, 'POST', { title }); setTitle(''); refresh(); };
  const invite = async e => { e.preventDefault(); try { await api(`/projects/${pid}/members`, 'POST', { email }); setEmail(''); setMsg('Added to the team'); refresh(); } catch (x) { setMsg(x.message); } };
  const saveProject = async e => { e.preventDefault(); try { await api(`/projects/${pid}`, 'PATCH', edit); setEdit(null); refresh(); onProjectChanged(); } catch (x) { setMsg(x.message); } };
  const tasks = d.tasks.filter(t => !mine || t.assignee_id === me.id);
  const overdue = t => t.due_date && day(t.due_date) < todayStr() && t.status !== 'done';
  return <div className="main">
    <div className="head"><div>
        {edit ? <form onSubmit={saveProject} className="editp"><input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} aria-label="Project name" required />
          <input value={edit.description} onChange={e => setEdit({ ...edit, description: e.target.value })} placeholder="Description" aria-label="Description" />
          <div><button className="btn">Save</button> <button type="button" className="btn ghost" onClick={() => setEdit(null)}>Cancel</button></div></form>
        : <><h1>{d.project.name}</h1><span className="muted">{d.project.description || `${d.tasks.length} tasks`}</span>{' '}
          <button className="btn ghost" onClick={() => setEdit({ name: d.project.name, description: d.project.description || '' })}>Edit project</button></>}</div>
      <div className="team">{d.members.map(m => <span key={m.id} className="av" title={m.name}>{ini(m.name)}</span>)}
        <button className="btn ghost" onClick={() => setMine(!mine)}>{mine ? 'Show all tasks' : 'Only my tasks'}</button>
        <button className="btn ghost" onClick={() => setView(view === 'board' ? 'calendar' : 'board')}>{view === 'board' ? 'Calendar view' : 'Board view'}</button></div></div>
    {view === 'calendar' ? <Calendar tasks={tasks} onOpen={setOpen} /> :
    <div className="board">{COLS.map(([k, label]) => { const list = tasks.filter(t => t.status === k);
      return <div key={k} className={'col' + (over === k ? ' over' : '')} onDragOver={e => { e.preventDefault(); setOver(k); }} onDragLeave={() => setOver('')} onDrop={e => { setOver(''); move(+e.dataTransfer.getData('id'), k); }}>
        <h3>{label}<span className="muted">{list.length}</span></h3>
        {list.map(t => <div key={t.id} className="task" style={{ '--c': PRI[t.priority] }} draggable onDragStart={e => e.dataTransfer.setData('id', t.id)} onClick={() => setOpen(t)} tabIndex="0" onKeyDown={e => e.key === 'Enter' && setOpen(t)}>
          <b>{t.title}</b><div className="meta">{t.assignee_id && <span className="av" title={who(t.assignee_id)?.name}>{ini(who(t.assignee_id)?.name)}</span>}
            {t.due_date && <span style={{ color: overdue(t) ? 'var(--red)' : undefined }}>Due {day(t.due_date).slice(5)}</span>}{+t.comment_count > 0 && <span>{t.comment_count} comments</span>}</div></div>)}
        {k === 'todo' && <form onSubmit={add} className="add"><input placeholder="New task" value={title} onChange={e => setTitle(e.target.value)} /><button className="btn">Add</button></form>}
      </div>; })}</div>}
    <div className="lower">
      <div className="panel"><h3>Recent activity</h3>{d.activity.map((a, i) => <p key={i} style={{ margin: '8px 0' }}><b>{a.name}</b> {a.text} <span className="muted">· {ago(a.created_at)}</span></p>)}</div>
      <div className="panel"><h3>Invite a teammate</h3><form onSubmit={invite} style={{ display: 'grid', gap: 8, marginTop: 8 }}><input type="email" placeholder="teammate@email.com" value={email} onChange={e => setEmail(e.target.value)} required /><button className="btn">Add to project</button></form>{msg && <p className="muted">{msg}</p>}
        {d.project.owner_id === me.id && <button className="btn ghost" style={{ marginTop: 12, color: 'var(--red)' }} onClick={async () => { if (confirm('Delete this project and all its tasks?')) { await api('/projects/' + pid, 'DELETE'); onDeleted(); } }}>Delete project</button>}</div></div>
    {open && <TaskDrawer key={open.id} task={open} pid={pid} members={d.members} me={me} onClose={() => setOpen(null)} refresh={refresh} />}
  </div>;
}

export default function App() {
  const [me, setMe] = useState(null); const [ready, setReady] = useState(!localStorage.token);
  const [projects, setProjects] = useState([]); const [pid, setPid] = useState(null); const [name, setName] = useState('');
  const load = useCallback(() => api('/projects').then(p => { setProjects(p); setPid(c => c ?? p[0]?.id ?? null); }), []);
  useEffect(() => { if (localStorage.token) api('/me').then(setMe).catch(() => {}).finally(() => setReady(true)); }, []);
  useEffect(() => { if (me) load(); }, [me, load]);
  if (!ready) return null; if (!me) return <Auth onAuth={setMe} />;
  const create = async e => { e.preventDefault(); if (!name.trim()) return; const p = await api('/projects', 'POST', { name }); setName(''); setPid(p.id); load(); };
  return <div className="shell"><nav className="side"><h2>TeamFlow</h2>
    {projects.map(p => <button key={p.id} className={'item' + (p.id === pid ? ' on' : '')} onClick={() => setPid(p.id)}>{p.name}<div className="bar"><i style={{ width: p.total > 0 ? (100 * p.done / p.total) + '%' : 0 }} /></div></button>)}
    <form onSubmit={create} style={{ marginTop: 10, display: 'grid', gap: 6 }}><input placeholder="New project name" value={name} onChange={e => setName(e.target.value)} /><button className="btn">Create project</button></form>
    <div style={{ marginTop: 'auto', padding: 8 }}>{me.name}<br /><button className="item" style={{ padding: 0 }} onClick={() => { localStorage.removeItem('token'); location.reload(); }}>Sign out</button></div></nav>
    {pid ? <Board pid={pid} me={me} onProjectChanged={load} onDeleted={() => { setPid(null); load(); }} /> : <div className="main"><h1>Start your first project</h1><p className="muted">Name a project in the sidebar to open its board.</p></div>}</div>;
}