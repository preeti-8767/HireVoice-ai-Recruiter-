// Download and warm the configured local model without depending on CLI PATH.
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const model = process.env.OLLAMA_MODEL || 'llama3.2:1b';
const base = new URL(process.env.OLLAMA_URL || 'http://127.0.0.1:11434/api/chat');
(async () => {
  const url = new URL('/api/pull', base);
  console.log(`Downloading ${model} through ${url.origin}`);
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, stream: true }) });
  if (!response.ok) throw new Error(`Model download failed: ${response.status} ${await response.text()}`);
  let buffer = '', lastPrinted = 0, lastStatus = '';
  for await (const chunk of response.body) {
    buffer += new TextDecoder().decode(chunk);
    const lines = buffer.split('\n'); buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const progress = JSON.parse(line);
      if (progress.error) throw new Error(progress.error);
      if (progress.status !== lastStatus || Date.now() - lastPrinted > 5000) {
        console.log(progress.total ? `${progress.status}: ${Math.round(100 * (progress.completed || 0) / progress.total)}% (${Math.round((progress.completed || 0) / 1048576)} / ${Math.round(progress.total / 1048576)} MB)` : progress.status);
        lastStatus = progress.status; lastPrinted = Date.now();
      }
    }
  }
  console.log('Loading model for its first response...');
  const warm = await fetch(new URL('/api/chat', base), { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(180000), body: JSON.stringify({ model, stream: false, format: 'json', keep_alive: '10m', messages: [{ role: 'user', content: 'Return exactly this JSON: {"ready":true}' }], options: { num_predict: 30, num_ctx: 4096, temperature: 0, ...(process.env.OLLAMA_NUM_GPU === undefined || process.env.OLLAMA_NUM_GPU === '' ? {} : { num_gpu: Number(process.env.OLLAMA_NUM_GPU) }) } }) });
  const result = await warm.json();
  if (!warm.ok || !result.message?.content) throw new Error(result.error || 'Model warm-up failed.');
  console.log(JSON.stringify({ success: true, model, response: result.message.content, seconds: Number((result.total_duration / 1e9).toFixed(1)) }));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
