const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hirevoice-test-'));
process.env.LOCAL_DATA_FILE = path.join(dir, 'store.json');
process.env.AUDIO_DIR = path.join(dir, 'audio');
process.env.DATA_STORE = 'local';
process.env.OLLAMA_URL = 'http://127.0.0.1:1/api/chat';
process.env.AI_TIMEOUT_MS = '200';
const { app } = require('../server');
const server = app.listen(0, '127.0.0.1');
const base = () => `http://127.0.0.1:${server.address().port}/api`;
async function call(url, body, expected = 200) {
  const response = await fetch(base()+url, body === undefined ? {} : { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
  const result = await response.json();
  assert.equal(response.status, expected, JSON.stringify(result)); return result;
}
const referenceFixture = { cameraConsent: true, descriptor: Array(128).fill(0.09), imageData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jV1kAAAAASUVORK5CYII=' };
async function enroll(id) { return call(`/interviews/${id}/reference`, referenceFixture, 201); }
after(async()=>{ await new Promise(r=>server.close(r)); fs.rmSync(dir,{recursive:true,force:true}); });
test('application, consent, six phases, fallback review, transcript, HR decision, persistence', async()=>{
  const {job} = await call('/jobs/create',{title:'AI Engineer',description:'Production RAG and voice agents',requiredSkills:['Python','RAG'],location:'Pune'},201);
  const application = await call('/workflow/apply',{name:'Test Candidate',email:'test@example.com',jobId:job._id,resumeText:'Python and RAG engineer. Built production retrieval with hybrid search and measured precision.',consent:true},201);
  const id=application.invitation.interviewId;
  await call('/workflow/apply',{name:'Test Candidate',email:'test@example.com',jobId:job._id,resumeText:'Python and RAG engineer. Built production retrieval with hybrid search and measured precision.',consent:true},409);
  await call(`/interviews/${id}/answer`,{answer:'Yes'},400);
  await call(`/interviews/${id}/consent`,{consentGiven:false},400);
  await enroll(id);
  let state=await call(`/interviews/${id}/consent`,{consentGiven:true,cameraConsent:true,monitoringConsent:true});
  const phases=['Professional Etiquette','Personal Logistics','Technical Skills','Ownership & Execution','Collaboration & Feedback','Career & Role Fit'];
  for (const phase of phases) {
    assert.equal(state.interview.currentPhase,phase);
    state=await call(`/interviews/${id}/answer`,{phase,answer:phase==='Personal Logistics'?'I am based in Pune, hybrid, 30 days notice, expected 18 LPA.':'Yes. I owned the production project and measured retrieval precision from 68 to 91 percent after reranking. I tested peer feedback with data.'});
  }
  assert.equal(state.completed,true); assert.equal(state.interview.answers.length,6); assert.equal(state.evaluation.recommendation,'Pending');
  assert.equal(state.interview.logistics.expectedCTC,'18 LPA');
  assert.equal(state.interview.evaluationProvider,'manual-review');
  await call(`/interviews/${id}/answer`,{answer:'repeat'},400);
  const reports=await call('/workflow/reports');assert.equal(reports.reports.length,1);assert.equal(reports.reports[0].candidateId.name,'Test Candidate');
  await call(`/interviews/${id}/hr-review`,{decision:'Selected',notes:'Reviewed supporting evidence.'});
  const candidates=await call('/candidates');assert.equal(candidates.candidates[0].status,'Shortlisted');
  const stored=JSON.parse(fs.readFileSync(process.env.LOCAL_DATA_FILE));assert.equal(stored.Interview[0].status,'Completed');assert.equal(stored.Interview[0].candidateId,candidates.candidates[0]._id);
  const form=new FormData();form.append('recordingConsent','true');form.append('audio',new Blob(['audio-data'],{type:'audio/webm'}),'test.webm');
  const audio=await fetch(base()+`/interviews/${id}/audio`,{method:'POST',body:form});assert.equal(audio.status,200);
  const playback=await fetch(base()+`/interviews/${id}/audio`);assert.equal(playback.status,200);assert.equal(await playback.text(),'audio-data');
});
test('all fifteen supplied resumes parse and trigger one screening each; duplicates reported',async()=>{
  const {job}=await call('/jobs/create',{title:'Dataset role',description:'AI engineering',requiredSkills:['Python']},201);
  const folder=path.join(__dirname,'../../dataset');const files=fs.readdirSync(folder).filter(f=>f.endsWith('.pdf'));
  const upload=async()=>{const form=new FormData();form.append('jobId',job._id);for(const file of files)form.append('resumes',new Blob([fs.readFileSync(path.join(folder,file))],{type:'application/pdf'}),file);const r=await fetch(base()+'/candidates/extract',{method:'POST',body:form});assert.equal(r.status,201);return r.json();};
  const first=await upload(); assert.equal(first.successful,15,JSON.stringify(first.failed));assert.equal(first.invitations.length,15);
  assert(first.candidates.every(c=>c.location));
  const second=await upload();assert.equal(second.successful,0);assert.equal(second.failed.length,15);
});
test('candidate application accepts a PDF and rejects unreadable uploads', async () => {
  const { jobs } = await call('/jobs');
  const submit = async (bytes, email, type = 'application/pdf') => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ name: 'PDF Applicant', email, jobId: jobs[0]._id, consent: 'true' })) form.append(key, value);
    form.append('resume', new Blob([bytes], { type }), 'resume.pdf');
    return fetch(base() + '/workflow/apply', { method: 'POST', body: form });
  };
  const bytes = fs.readFileSync(path.join(__dirname, '../../dataset/01_Aarav_Kulkarni_AI_Engineer.pdf'));
  const response = await submit(bytes, 'pdf-application@example.test');
  assert.equal(response.status, 201);
  const { invitation } = await response.json();
  const interview = await call('/interviews/' + invitation.interviewId);
  assert.match(interview.candidateId.resumeText, /Python/i);
  assert.equal((await submit(bytes, 'pdf-application@example.test')).status, 409);
  assert.equal((await submit('fake PDF', 'bad-pdf@example.test')).status, 400);
  assert.equal((await submit('text document', 'text-file@example.test', 'text/plain')).status, 400);
  assert.equal((await submit(Buffer.alloc(5 * 1024 * 1024 + 1), 'large-pdf@example.test')).status, 413);
});
test('skill boundaries avoid C in unrelated words and invalid IDs are rejected',async()=>{
  const {hasSkill}=require('../lib/resume');assert(!hasSkill('Machine Learning React','C'));assert(hasSkill('C++, Python','C++'));assert(!hasSkill('C++','C'));assert(hasSkill('Node.js backend','Node.js'));
  await call('/interviews/invalid',undefined,400);
});
test('AI reevaluation recovers an unscored report and produces a ranked recommendation',async()=>{
  const original=global.fetch;
  global.fetch=async(url,options)=>{
    if(String(url)==='http://127.0.0.1:1/api/chat')return new Response(JSON.stringify({message:{content:JSON.stringify({relevance:'Relevant',correctness:'Correct',score:9,feedback:'Specific actions and measured outcomes.',evidence:'I owned the production project',strengths:['Measured outcomes'],concerns:[],logistics:{}})}}),{headers:{'Content-Type':'application/json'}});
    return original(url,options);
  };
  try {
    const {reports}=await call('/workflow/reports'); const id=reports[0]._id;
    const result=await call(`/interviews/${id}/reevaluate`,{});
    assert.equal(result.interview.evaluation.overallScore,9);assert.equal(result.interview.evaluation.recommendation,'Strong Match');assert.equal(result.interview.evaluationProvider,'ollama');
    assert.equal(result.interview.transcript.length,13);
    assert.equal(result.interview.hrDecision,'Selected');
  }finally{global.fetch=original;}
});
test('phone callbacks enforce provider signatures and phone consent starts screening',async()=>{
  const crypto=require('node:crypto');
  process.env.TWILIO_ACCOUNT_SID='test-sid';process.env.TWILIO_AUTH_TOKEN='test-token';process.env.TWILIO_FROM_NUMBER='+15005550006';process.env.PUBLIC_BASE_URL='https://example.test';process.env.PORT=String(server.address().port);
  const {candidates}=await call('/candidates');const {jobs}=await call('/jobs');
  const {interview}=await call('/interviews/start',{candidateId:candidates[0]._id,jobId:jobs[0]._id,interviewMode:'Phone'},201);
  const request=async(part,body={},valid=true)=>{
    const url=`/phone/${interview._id}/${part}`;
    let payload=process.env.PUBLIC_BASE_URL+'/api'+url;for(const k of Object.keys(body).sort())payload+=k+body[k];
    const signature=crypto.createHmac('sha1',process.env.TWILIO_AUTH_TOKEN).update(payload).digest('base64');
    return fetch(base()+url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-Twilio-Signature':valid?signature:'bad'},body:new URLSearchParams(body)});
  };
  assert.equal((await request('welcome',{},false)).status,403);
  const welcome=await request('welcome');assert.match(await welcome.text(),/Press 1/);
  const consent=await request('consent',{Digits:'1'});assert.equal(consent.status,200);assert.match(await consent.text(),/Gather input="speech"/);
  const state=await call(`/interviews/${interview._id}`);assert.equal(state.status,'In Progress');assert.equal(state.consentGiven,true);
  for(let index=0;index<6;index++) {
    const accepted=await request(`answer/${index}`,{SpeechResult:index===0?'Yes, I am available now.':'I owned a production retrieval improvement, tested alternatives with my peers, and measured the impact.'});
    assert.equal(accepted.status,200);
    let xml='';
    for(let attempt=0;attempt<100;attempt++) {
      xml=await (await request(`result/${index}`)).text();
      if(!xml.includes('<Pause'))break;
    }
    assert.match(xml,index===5?/<Hangup\/>/:/<Gather input="speech"/);
  }
  const finished=await call(`/interviews/${interview._id}`);assert.equal(finished.status,'Completed');assert.equal(finished.answers.length,6);
  for(const key of ['TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM_NUMBER','PUBLIC_BASE_URL'])delete process.env[key];
});
test('recruiter access key protects administrative APIs while application listing remains public',async()=>{
  process.env.HR_API_KEY='local-test-secret';
  try {
    await call('/workflow/reports',undefined,401);
    const response=await fetch(base()+'/workflow/reports',{headers:{Authorization:'Bearer local-test-secret'}});assert.equal(response.status,200);
    await call('/workflow/open-jobs');
  }finally{delete process.env.HR_API_KEY;}
});
test('availability defers without scoring and invalid job inputs return actionable errors',async()=>{
  await call('/jobs/create',{title:'Bad',description:'Bad',requiredSkills:'Python'},400);
  const {jobs}=await call('/jobs');
  const {invitation}=await call('/workflow/apply',{name:'Busy Candidate',email:'busy@example.com',jobId:jobs[0]._id,resumeText:'Python developer with production engineering and retrieval experience.',consent:true},201);
  const id=invitation.interviewId;
  await enroll(id);
  await call(`/interviews/${id}/consent`,{consentGiven:true,cameraConsent:true,monitoringConsent:true});
  const result=await call(`/interviews/${id}/answer`,{answer:'I am busy, please call later.'});
  assert(result.deferred);assert.equal(result.interview.status,'Scheduled');assert.equal(result.interview.answers.length,0);
});
test('reference enrollment is required and immutable; three warnings then continued activity submits saved answers and draft', async()=>{
  const {jobs}=await call('/jobs');
  const {invitation}=await call('/workflow/apply',{name:'Camera Test',email:'camera@example.test',jobId:jobs[0]._id,resumeText:'Python engineer with production retrieval experience and ownership of evaluation pipelines.',consent:true},201);
  const id=invitation.interviewId;
  await call(`/interviews/${id}/consent`,{consentGiven:true,cameraConsent:true,monitoringConsent:true},400);
  await call(`/interviews/${id}/reference`,{...referenceFixture,descriptor:Array(128).fill(0)},400);
  await enroll(id);
  await call(`/interviews/${id}/reference`,referenceFixture,409);
  await call(`/interviews/${id}/consent`,{consentGiven:true,cameraConsent:true,monitoringConsent:true});
  await call(`/interviews/${id}/answer`,{answer:'Yes, I have eight minutes available.',phase:'Professional Etiquette'});
  await call(`/interviews/${id}/draft`,{answer:'I am in Pune, hybrid, 30 days notice and 18 LPA.',phase:'Personal Logistics'});
  const info=await call(`/interviews/${id}/monitoring-event`,{eventType:'FACE_DETECTION_UNAVAILABLE'});assert.equal(info.warningCount,0);
  let state=await call(`/interviews/${id}/monitoring-event`,{eventType:'FACE_NOT_DETECTED',eventId:'first'});assert.equal(state.warningCount,1);
  const duplicate=await call(`/interviews/${id}/monitoring-event`,{eventType:'MULTIPLE_FACES'});assert(duplicate.duplicate);assert.equal(duplicate.warningCount,1);
  const Interview=require('../models/Interview');
  async function ageLastEvent(){const doc=await Interview.findById(id);doc.securityEvents.at(-1).timestamp=new Date(Date.now()-16000);await doc.save();}
  for(const eventType of ['MULTIPLE_FACES','FACE_MISMATCH']){await ageLastEvent();state=await call(`/interviews/${id}/monitoring-event`,{eventType});}
  assert.equal(state.warningCount,3);assert.equal(state.interview.status,'In Progress');assert(!state.submittedAutomatically);
  await ageLastEvent();
  state=await call(`/interviews/${id}/monitoring-event`,{eventType:'CAMERA_INTERRUPTED',eventId:'fourth'});
  assert(state.submittedAutomatically);assert.equal(state.interview.status,'Completed');assert.equal(state.interview.answers.length,2);
  assert.equal(state.interview.answers[0].answer,'Yes, I have eight minutes available.');assert.match(state.interview.answers[1].answer,/18 LPA/);
  assert.equal(state.interview.evaluation.recommendation,'Pending');assert.equal(state.interview.reviewStatus,'Pending Review');assert.equal(state.warningCount,3);
  assert.equal(state.interview.securityEvents.filter(e=>e.warningIssued).length,3);
  const retried=await call(`/interviews/${id}/monitoring-event`,{eventType:'CAMERA_INTERRUPTED',eventId:'fourth'});assert.equal(retried.interview.transcript.length,state.interview.transcript.length);
  const reference=await call(`/interviews/${id}/reference`);assert.deepEqual(reference.descriptor,referenceFixture.descriptor);assert.equal(reference.imageData,referenceFixture.imageData);
  await call(`/interviews/${id}/answer`,{answer:'late answer'},400);
  await call(`/interviews/${id}/reevaluate`,{},503);
  const previousFetch = global.fetch;
  global.fetch = async (url, options) => String(url) === process.env.OLLAMA_URL
    ? Response.json({ message: { content: JSON.stringify({ relevance: 'Relevant', correctness: 'Not Applicable', score: 6, feedback: 'Response reviewed.', evidence: 'Unsupported quotation' }) } })
    : previousFetch(url, options);
  try {
    const { interview } = await call(`/interviews/${id}/reevaluate`, {});
    assert.equal(interview.evaluationProvider, 'ollama');
    assert.equal(interview.phaseEvaluations.length, 2);
    assert.equal(interview.evaluation.recommendation, 'Not Recommended');
    assert.equal(interview.answers[0].evidence, interview.answers[0].answer);
    assert.equal(interview.monitoring.warningCount, 3);
  } finally { global.fetch = previousFetch; }
});
test('monitoring ignores short glitches and repeats sustained incidents only after cooldown', async()=>{
  const {createSignalGate,faceDistance,MATCH_LIMIT}=await import('../../frontend/src/monitorPolicy.mjs');
  const gate=createSignalGate();assert(!gate('FACE_NOT_DETECTED',0));assert(!gate('FACE_NOT_DETECTED',7999));assert(gate('FACE_NOT_DETECTED',8000));
  assert(!gate('FACE_NOT_DETECTED',16000));assert(gate('FACE_NOT_DETECTED',23000));
  assert(!gate(null,24000));assert(!gate('MULTIPLE_FACES',25000,5000));assert(!gate(null,27000));assert(!gate('MULTIPLE_FACES',28000,5000));assert(gate('MULTIPLE_FACES',38000,5000));
  assert.equal(faceDistance(Array(128).fill(0.1),Array(128).fill(0.1)),0);
  assert(faceDistance(Array(128).fill(0.1),Array(128).fill(0.105))<MATCH_LIMIT);
  assert(faceDistance(Array(128).fill(0.1),Array(128).fill(0.3))>MATCH_LIMIT);
});
test('invitation retrieval reuses a paused application and permits invitations for a different job', async()=>{
  const {job:a}=await call('/jobs/create',{title:'Invitation role A',description:'First application',requiredSkills:['Python']},201);
  const {job:b}=await call('/jobs/create',{title:'Invitation role B',description:'Separate application',requiredSkills:['Python']},201);
  const {invitation}=await call('/workflow/apply',{name:'Invitation Candidate',email:'invitations@example.test',jobId:a._id,resumeText:'Python engineer with production application development and ownership experience.',consent:true},201);
  const body={candidateId:(await call(`/interviews/${invitation.interviewId}`)).candidateId._id,jobId:a._id,interviewMode:'Browser'};
  const existing=await call('/interviews/start',body);assert.equal(existing.interview._id,invitation.interviewId);assert(existing.alreadyExists);
  const Interview=require('../models/Interview');const paused=await Interview.findById(invitation.interviewId);paused.status='Flagged for Review';paused.monitoring.warningCount=3;await paused.save();
  const reopened=await call('/interviews/start',body);assert.equal(reopened.interview._id,invitation.interviewId);assert.equal(reopened.interview.status,'Flagged for Review');assert.equal(reopened.interview.monitoring.warningCount,3);
  const separate=await call('/interviews/start',{...body,jobId:b._id},201);assert.notEqual(separate.interview._id,invitation.interviewId);assert.equal(separate.interview.jobId._id,b._id);
  const repeated=await call('/interviews/start',{...body,jobId:b._id});assert.equal(repeated.interview._id,separate.interview._id);
  await call('/interviews/schedule',{...body,jobId:b._id,scheduledAt:new Date(Date.now()+3600000).toISOString(),durationMinutes:10});
});
test('unconfigured phone screening returns setup guidance without changing a browser invitation', async()=>{
  const keys=['TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM_NUMBER','PUBLIC_BASE_URL'];
  const prior=Object.fromEntries(keys.map(key=>[key,process.env[key]]));keys.forEach(key=>delete process.env[key]);
  try {
    const Interview=require('../models/Interview');const interviews=await Interview.find({status:'Scheduled',interviewMode:'Browser'});const existing=interviews[0];
    const body={candidateId:String(existing.candidateId),jobId:String(existing.jobId),interviewMode:'Phone'};
    const failed=await call('/interviews/start',body,503);assert.equal(failed.code,'PHONE_NOT_CONFIGURED');assert.match(failed.message,/Twilio/);
    await call('/interviews/schedule',{...body,scheduledAt:new Date(Date.now()+3600000).toISOString()},503);
    assert.equal((await Interview.findById(existing._id)).interviewMode,'Browser');
  }finally{for(const key of keys){if(prior[key]===undefined)delete process.env[key];else process.env[key]=prior[key];}}
});
