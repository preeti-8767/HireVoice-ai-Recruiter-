const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const express = require('express');
const mongoose = require('mongoose');
const app = express();
app.use(require('cors')({ origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '3mb' }));
app.use('/api', (req, res, next) => {
  const segment = req.path.match(/^\/(?:interviews|phone|jobs)\/([^/]+)/)?.[1];
  if (segment && !['start','schedule','create'].includes(segment) && !mongoose.isValidObjectId(segment)) return res.status(400).json({ message: 'Invalid ID.' });
  if (/\/undefined|\/null/.test(req.path)) return res.status(400).json({ message: 'Invalid ID.' });
  next();
});
app.get('/api/health', async (req, res) => {
  let ai = 'unavailable';
  try {
    const url = new URL(process.env.OLLAMA_URL || 'http://127.0.0.1:11434/api/chat'); url.pathname = '/api/tags';
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    const body = await response.json();
    ai = body.models?.some(m => m.name === (process.env.OLLAMA_MODEL || 'llama3.2:1b')) ? 'ready' : 'model missing';
  } catch {}
  res.json({ success: true, storage: process.env.DATA_STORE === 'mongo' ? 'mongo' : 'local', ai, model: process.env.OLLAMA_MODEL || 'llama3.2:1b', phone: require('./lib/phone').configured() ? 'ready' : 'not configured' });
});
app.use('/api', (req, res, next) => {
  const publicRoute = req.path === '/health' || req.path === '/workflow/apply' || req.path === '/workflow/open-jobs' || /^\/phone\/[a-f0-9]{24}\/(welcome|consent|status|answer\/\d+|result\/\d+)$/i.test(req.path) || /^\/interviews\/[a-f0-9]{24}(\/(consent|answer|snapshot|monitoring-event|reference|draft))?$/i.test(req.path) || (req.method === 'POST' && /^\/interviews\/[a-f0-9]{24}\/audio$/i.test(req.path));
  if (!process.env.HR_API_KEY || publicRoute || req.get('Authorization') === `Bearer ${process.env.HR_API_KEY}`) return next();
  res.status(401).json({ message: 'Recruiter access key required.' });
});
app.use('/api/candidates', require('./routes/candidateRoutes'));
app.use('/api/jobs', require('./routes/jobRoutes'));
const interviewWrites = new Map();
app.use('/api/interviews/:id', (req, res, next) => {
  if (!['POST', 'PUT', 'PATCH'].includes(req.method)) return next();
  const key = req.params.id;
  const queue = interviewWrites.get(key) || [];
  if (queue.length >= 10) return res.status(429).json({ message: 'Please wait for the current interview update.' });
  queue.push(next); interviewWrites.set(key, queue);
  let released = false;
  const release = () => { if (released) return; released = true; queue.shift(); if (queue.length) queue[0](); else interviewWrites.delete(key); };
  const end = res.end;
  // Release when the handler ends even if the browser disconnected meanwhile.
  res.end = function(...args) { const result = end.apply(this, args); release(); return result; };
  res.once('finish', release);
  if (queue.length === 1) next();
});
app.use('/api/interviews', require('./routes/audioRoutes'));
app.use('/api/interviews', require('./routes/monitoringRoutes'));
app.use('/api/interviews', require('./routes/interviewRoutes'));
app.use('/api/workflow', require('./routes/workflowRoutes'));
app.use('/api/phone', require('./routes/phoneRoutes'));
app.use(express.static(path.join(__dirname, '../frontend/dist')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, '../frontend/dist/index.html')));
app.use((error, req, res, next) => {
  const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : error.code === 11000 ? 409 : error.name === 'CastError' || error.name === 'ValidationError' || error instanceof SyntaxError || error.name === 'MulterError' || /Only PDF/.test(error.message) ? 400 : 500;
  res.status(status).json({ success: false, message: status === 500 ? 'Unexpected server error.' : error.message });
});
async function start(port = Number(process.env.PORT || 5000)) {
  if (process.env.DATA_STORE === 'mongo') {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required for MongoDB mode.');
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 8000 });
  }
  require('./lib/scheduler').startScheduler();
  return app.listen(port, '127.0.0.1', () => console.log(`HireVoice: http://localhost:${port} (${process.env.DATA_STORE === 'mongo' ? 'MongoDB' : 'local storage'})`));
}
if (require.main === module) start().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { app, start };
