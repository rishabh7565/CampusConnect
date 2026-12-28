const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const seed = path.join(__dirname, 'data', 'db.json');
const DB_FILE = process.env.CAMPUS_DB || path.join(__dirname, 'data', 'runtime.json');
if (!process.env.CAMPUS_DB && !fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, fs.readFileSync(seed), {flag: 'wx', mode: 0o600});
}

// Single-process limits. When deployed behind a proxy, also limit traffic at the edge.
function limitWrites(max, windowMs = 60000) {
  const clients = new Map();
  let reset = Date.now() + windowMs;
  return (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const now = Date.now();
    if (now >= reset) {
      clients.clear();
      reset = now + windowMs;
    }
    const count = clients.get(req.ip) || 0;
    if (count >= max || (!count && clients.size >= 10000)) {
      res.set('Retry-After', String(Math.ceil((reset - now) / 1000)));
      return res.status(429).json({error: 'Too many requests. Please try again later.'});
    }
    clients.set(req.ip, count + 1);
    next();
  };
}

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
  });
  next();
});

app.use(['/api/admin', '/api/registrations'], (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api/admin/login', limitWrites(15));
app.use('/api/registrations', limitWrites(30));
app.use(express.json({limit: '32kb'}));
app.use(express.static(path.join(__dirname, 'public')));

function readDB() {
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}
function writeDB(db) {
  const temp = DB_FILE + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(db, null, 2), {mode: 0o600});
    fs.renameSync(temp, DB_FILE);
  } finally {
    fs.rmSync(temp, {force: true});
  }
}
function nextId(items) {
  return items.length ? Math.max(...items.map(x => Number(x.id))) + 1 : 1;
}

function minutes(time) {
  const parts = /^(\d{1,2}):(\d{2})\s*([ap]m)?$/i.exec(String(time).trim());
  if (!parts) return 1440;
  let hour = Number(parts[1]);
  if (parts[3]) hour = hour % 12 + (parts[3].toLowerCase() === 'pm' ? 12 : 0);
  return hour * 60 + Number(parts[2]);
}

app.get('/api/events', (req, res) => {
  const db = readDB();
  let events = db.events;
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim().toLowerCase();
  if (q) events = events.filter(event =>
    [event.name, event.venue, event.description].some(value =>
      String(value || '').toLowerCase().includes(q)));
  if (category && category !== 'all') events = events.filter(e => e.category.toLowerCase() === category);
  events.sort((a,b) => new Date(a.date) - new Date(b.date) ||
    minutes(a.time) - minutes(b.time) || a.id - b.id);
  res.json(events);
});

app.get('/api/events/:id', (req, res) => {
  const event = readDB().events.find(e => e.id === Number(req.params.id));
  if (!event) return res.status(404).json({error:'Event not found'});
  res.json(event);
});

app.post('/api/registrations', (req, res) => {
  const {eventId} = req.body || {};
  const fields = ['name', 'email', 'collegeYear', 'phone'];
  const values = fields.map(key => typeof req.body?.[key] === 'string' ? req.body[key].trim() : '');
  if (values.includes('') || !['string', 'number'].includes(typeof eventId) ||
      !Number.isSafeInteger(Number(eventId)) || Number(eventId) < 1) {
    return res.status(400).json({error: 'Valid contact details and event ID are required'});
  }
  const [name, email, collegeYear, phone] = values;
  if (name.length > 100 || collegeYear.length > 120 || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({error: 'Check name, college and email address'});
  }
  if (phone.length > 24 || !/^\+?[\d ()-]+$/.test(phone) ||
      !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))) {
    return res.status(400).json({error: 'Enter a phone number with 7 to 15 digits'});
  }
  const db = readDB();
  const event = db.events.find(e => e.id === Number(eventId));
  if (!event) return res.status(404).json({error:'Event not found'});
  const duplicate = db.registrations.find(r => r.eventId === Number(eventId) && r.email.trim().toLowerCase() === email.toLowerCase());
  if (duplicate) return res.status(409).json({error:'This email is already registered for this event.'});
  const registration = {
    id: nextId(db.registrations), eventId: Number(eventId), eventName: event.name,
    name, email, collegeYear, phone,
    registeredAt: new Date().toISOString()
  };
  db.registrations.push(registration);
  writeDB(db);
  res.status(201).json({message:'Registration successful', registration});
});

const {randomUUID, timingSafeEqual, createHash} = require('node:crypto');
const sessions = new Map();
function issueSession() {
  const now = Date.now();
  for (const [key, expiry] of sessions) {
    if (expiry <= now) sessions.delete(key);
  }
  if (sessions.size >= 100) sessions.delete(sessions.keys().next().value);
  const token = randomUUID();
  sessions.set(token, now + 8 * 60 * 60 * 1000);
  return token;
}

function admin(req, res, next) {
  const token = req.headers['x-admin-token'];
  if (!sessions.has(token) || sessions.get(token) <= Date.now()) return res.status(401).json({error:'Unauthorized'});
  next();
}

app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body || {};
  const secret = process.env.CAMPUS_ADMIN_PASSWORD;
  if (!secret || secret.trim().length < 16) return res.status(503).json({error: 'Admin access is not configured'});
  const digest = value => createHash('sha256').update(value).digest();
  if (typeof password === 'string' && timingSafeEqual(digest(password), digest(secret)) &&
      username === (process.env.CAMPUS_ADMIN_USER || 'admin')) {
    return res.json({token: issueSession()});
  }
  res.status(401).json({error:'Invalid username or password'});
});

app.post('/api/admin/logout', admin, (req, res) => {
  sessions.delete(req.headers['x-admin-token']);
  res.json({message: 'Signed out'});
});

app.get('/api/admin/registrations', admin, (req, res) => {
  let rows = readDB().registrations;
  const q = String(req.query.q || '').trim().toLowerCase();
  const eventId = String(req.query.eventId || '').trim();
  if (q) rows = rows.filter(r => [r.name,r.email,r.collegeYear,r.phone,r.eventName].some(v => String(v).toLowerCase().includes(q)));
  if (eventId && eventId !== 'all') rows = rows.filter(r => r.eventId === Number(eventId));
  rows.sort((a,b) => new Date(b.registeredAt) - new Date(a.registeredAt));
  res.json(rows);
});

function validateEvent(req, res, next) {
  for (const key of ['name', 'category', 'date', 'time', 'venue', 'description']) {
    const value = req.body?.[key];
    if (typeof value !== 'string' || !value.trim() || value.length > (key === 'description' ? 5000 : 200)) {
      return res.status(400).json({error: 'Invalid event field: ' + key});
    }
    req.body[key] = value.trim();
  }
  const {date, time} = req.body;
  const day = new Date(date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== date) {
    return res.status(400).json({error: 'Use a valid YYYY-MM-DD date'});
  }
  if (!/^(?:([01]?\d|2[0-3]):[0-5]\d|(0?[1-9]|1[0-2]):[0-5]\d\s?[ap]m)$/i.test(time)) {
    return res.status(400).json({error: 'Use 14:30 or 2:30 PM for the time'});
  }
  if (req.body.featured !== undefined && typeof req.body.featured !== 'boolean') {
    return res.status(400).json({error: 'Featured must be a boolean'});
  }
  next();
}

app.post('/api/admin/events', admin, validateEvent, (req, res) => {
  const { name, category, date, time, venue, description, featured } = req.body;
  const db = readDB();
  if (featured) db.events.forEach(e => e.featured = false);
  const event = { id: nextId(db.events), name, category, date, time, venue, description, featured: !!featured };
  db.events.push(event); writeDB(db); res.status(201).json(event);
});

app.put('/api/admin/events/:id', admin, validateEvent, (req, res) => {
  const db = readDB();
  const event = db.events.find(e => e.id === Number(req.params.id));
  if (!event) return res.status(404).json({error:'Event not found'});
  const { name, category, date, time, venue, description, featured } = req.body;
  if (featured) db.events.forEach(e => e.featured = false);
  Object.assign(event, {name, category, date, time, venue, description, featured: !!featured});
  for (const registration of db.registrations) {
    if (registration.eventId === event.id) registration.eventName = name;
  }
  writeDB(db);
  res.json(event);
});

app.delete('/api/admin/events/:id', admin, (req, res) => {
  const db = readDB();
  const id = Number(req.params.id);
  const exists = db.events.some(e => e.id === id);
  if (!exists) return res.status(404).json({error:'Event not found'});
  db.events = db.events.filter(e => e.id !== id);
  db.registrations = db.registrations.filter(r => r.eventId !== id);
  writeDB(db); res.json({message:'Event deleted'});
});

app.use('/api', (req, res) => res.status(404).json({error: 'Unknown API route'}));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.parse.failed') return res.status(400).json({error: 'Invalid JSON'});
  if (error.status === 413) return res.status(413).json({error: 'Request too large'});
  console.error('CampusConnect request failed', error.code || error.name);
  res.status(500).json({error: 'Unable to complete request'});
});

app.get(/^\/.*$/, (req,res) => res.sendFile(path.join(__dirname,'public','index.html')));
module.exports = app;
if (require.main === module) {
  app.listen(PORT, () => console.log('CampusConnect running on port ' + PORT));
}