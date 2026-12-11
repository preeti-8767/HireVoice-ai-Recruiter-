// Opt-in live integration check. Uses synthetic answers and an isolated store.
// Run: node backend/test/ollama-live.cjs (Ollama must already be running).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hirevoice-live-'));
process.env.DATA_STORE = 'local';
process.env.LOCAL_DATA_FILE = path.join(dir, 'store.json');
const { app } = require('../server');
const server = app.listen(0, '127.0.0.1');
async function request(route, body) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api${route}`, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(300000)
  });
  const result = await response.json();
  assert(response.ok, JSON.stringify(result));
  return result;
}
(async () => {
  if (!server.listening) await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const health = await request('/health');
  assert.equal(health.ai, 'ready', 'Configured model must be downloaded and Ollama running.');
  console.log(`Live model: ${health.model}`);
  const { job } = await request('/jobs/create', { title: 'AI Engineer', description: 'Build production RAG systems and improve retrieval accuracy with measurable results.', requiredSkills: ['Python', 'RAG'], location: 'Pune', workMode: 'Hybrid' });
  const { invitation } = await request('/workflow/apply', { name: 'Synthetic Integration Candidate', email: 'ollama-smoke@example.test', jobId: job._id, consent: true, resumeText: 'AI engineer with 3 years of experience in Python and RAG. Built a support retrieval pipeline using hybrid BM25 and dense embeddings, reranking and evaluation benchmarks.' });
  const id = invitation.interviewId;
  await request(`/interviews/${id}/reference`, { cameraConsent: true, descriptor: Array(128).fill(0.09), imageData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jV1kAAAAASUVORK5CYII=' });
  let state = await request(`/interviews/${id}/consent`, { consentGiven: true, cameraConsent: true, monitoringConsent: true });
  const answers = [
    'Yes, I have eight minutes available now and am happy to continue.',
    'I am based in Pune and comfortable with hybrid work in Pune. My notice period is 30 days and my expected annual CTC is 18 LPA.',
    'Our RAG search missed exact product codes with dense embeddings. I added BM25 hybrid retrieval, a cross-encoder reranker and semantic document chunks. On a held-out set of 500 tickets, precision improved from 68 to 91 percent. I load-tested p95 latency below 600 milliseconds.',
    'I owned a production retrieval regression without waiting for a ticket. I built a reproducible evaluation set, isolated failures, compared alternatives and deployed the fix behind a feature flag with rollback and monitoring. I was motivated by resolving customer impact and measured the outcome.',
    'I enjoy candid peers who challenge assumptions with data. My tech lead warned that my reranker would bottleneck under concurrent load. I asked for the failing benchmark, reproduced it, tested a distilled model with the lead and cut compute cost in half without lowering precision.',
    'Over the next three years I want to deepen production reliability and performance engineering. I like experimenting, but choose changes using measured customer impact, cost and latency. This production RAG role fits that direction and offers ownership of real systems.'
  ];
  for (const answer of answers) {
    const phase = state.interview.currentPhase;
    const started = Date.now();
    state = await request(`/interviews/${id}/answer`, { phase, answer });
    console.log(`${phase}: ${((Date.now()-started)/1000).toFixed(1)}s; provider=${state.interview.evaluationProvider}`);
    assert.equal(state.interview.evaluationProvider, 'ollama', `${phase} fell back to manual review.`);
  }
  assert.equal(state.completed, true);
  assert.equal(state.interview.answers.length, 6);
  assert.notEqual(state.evaluation.recommendation, 'Pending');
  console.log(JSON.stringify({ success: true, model: health.model, overallScore: state.evaluation.overallScore, recommendation: state.evaluation.recommendation, answerCount: state.interview.answers.length }));
})().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(async () => {
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});
