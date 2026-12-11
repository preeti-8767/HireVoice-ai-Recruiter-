import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import CameraMonitor from './CameraMonitor';
import AudioCapture from './AudioCapture';
import './App.css';

const PHASES = ['Professional Etiquette', 'Personal Logistics', 'Technical Skills', 'Ownership & Execution', 'Collaboration & Feedback', 'Career & Role Fit'];
const SHORT = ['Introduction', 'Logistics', 'Technical', 'Ownership', 'Collaboration', 'Career fit'];
const FINISHED = ['Completed', 'Flagged for Review', 'Cancelled', 'Failed'];
function currentQuestion(interview) {
  return [...(interview?.questions || [])].reverse().find(q => q.phase === interview.currentPhase)?.question || '';
}
export default function CandidateInterview() {
  const id = new URLSearchParams(window.location.search).get('id');
  const [interview, setInterview] = useState(null), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [answer, setAnswer] = useState(''), [interim, setInterim] = useState('');
  const [consent, setConsent] = useState(false), [cameraConsent, setCameraConsent] = useState(false), [referenceReady, setReferenceReady] = useState(false);
  const [listening, setListening] = useState(false), [speaking, setSpeaking] = useState(false), [handsFree, setHandsFree] = useState(false);
  const recognition = useRef(null), keepListening = useRef(false), flow = useRef({}), sessionStatus = useRef('');
  const active = interview?.status === 'In Progress', completed = interview?.status === 'Completed';
  const browser = interview?.interviewMode === 'Browser';
  const question = currentQuestion(interview);
  const supportsVoice = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const stopListening = useCallback(() => { keepListening.current = false; recognition.current?.stop(); setListening(false); }, []);
  const stopSpeaking = useCallback(() => { window.speechSynthesis?.cancel(); setSpeaking(false); }, []);
  const updateSession = useCallback((updated) => {
    setInterview(previous => previous?.status === 'Completed' && updated.status !== 'Completed' ? previous : updated);
    sessionStatus.current = updated.status;
    if (FINISHED.includes(updated.status)) { stopListening(); stopSpeaking(); setAnswer(''); setInterim(''); }
  }, [stopListening, stopSpeaking]);
  useEffect(() => {
    let cancelled = false;
    api(`/interviews/${id}`).then(data => {
      if (!cancelled) {
        const loaded = data.interview || data;
        updateSession(loaded);
        if (loaded.status === 'In Progress' && loaded.draftPhase === loaded.currentPhase) setAnswer(loaded.draftAnswer || '');
      }
    }).catch(e => { if (!cancelled) setError(e.message); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; keepListening.current = false; recognition.current?.abort(); window.speechSynthesis?.cancel(); };
  }, [id, updateSession]);
  function speak(text = question) {
    if (!text || !window.speechSynthesis) return;
    stopListening(); window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(text); speech.lang = 'en-IN'; speech.rate = 0.95;
    speech.onstart = () => setSpeaking(true);
    speech.onend = () => { setSpeaking(false); if (flow.current.handsFree && flow.current.active && flow.current.ready) flow.current.listen(); };
    speech.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(speech);
  }
  useEffect(() => {
    if (active && question) flow.current.speak(question);
    // Voice callbacks are updated in flow after each render.
  }, [active, question]);
  function startListening() {
    if (!supportsVoice || listening || busy || (browser && !referenceReady)) return;
    stopSpeaking(); setError('');
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const r = new SpeechRecognition(); r.lang = 'en-IN'; r.continuous = true; r.interimResults = true;
    r.onstart = () => setListening(true);
    r.onresult = event => {
      let finalText = '', partial = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) finalText += event.results[i][0].transcript + ' ';
        else partial += event.results[i][0].transcript;
      }
      if (finalText.trim()) setAnswer(previous => `${previous} ${finalText.trim()}`.trim());
      setInterim(partial);
    };
    r.onerror = event => {
      if (['no-speech', 'aborted'].includes(event.error)) return;
      keepListening.current = false; setListening(false); setError(`Microphone: ${event.error}. You can type your answer.`);
    };
    r.onend = () => {
      if (keepListening.current && flow.current.active) { try { r.start(); return; } catch { /* Browser stopped recognition. */ } }
      setListening(false); setInterim('');
    };
    recognition.current = r; keepListening.current = true;
    try { r.start(); } catch { keepListening.current = false; setError('Could not start voice input. Please try again or type your answer.'); }
  }
  async function begin() {
    if (!consent || (browser && (!cameraConsent || !referenceReady))) return;
    setBusy(true); setError('');
    try {
      const data = await api(`/interviews/${id}/consent`, { method: 'POST', body: { consentGiven: true, cameraConsent: browser && cameraConsent, monitoringConsent: browser && cameraConsent, recordingConsent: false } });
      updateSession(data.interview); setNotice('Interview started.');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function submit() {
    if (!answer.trim() || busy || listening || !active || (browser && !referenceReady)) return;
    setBusy(true); setError(''); stopSpeaking();
    try {
      const result = await api(`/interviews/${id}/answer`, { method: 'POST', body: { answer: answer.trim(), phase: interview.currentPhase } });
      // Monitoring may have submitted this session while a request was pending.
      if (sessionStatus.current === 'Completed' && result.interview.status !== 'Completed') return;
      updateSession(result.interview); setAnswer(''); setInterim(''); setNotice(result.deferred ? result.message : result.completed ? 'Your interview has been submitted.' : 'Answer saved.');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  useEffect(() => { flow.current = { speak, listen: startListening, submit, active, handsFree, ready: !browser || referenceReady }; });
  useEffect(() => {
    if (!handsFree || !active || !listening || busy || !answer.trim()) return;
    const timer = setTimeout(() => { stopListening(); setTimeout(() => { if (flow.current.active && flow.current.handsFree) flow.current.submit(); }, 400); }, 4500);
    return () => clearTimeout(timer);
  }, [handsFree, active, listening, busy, answer, interim, stopListening]);
  useEffect(() => {
    if (!active || !answer.trim()) return;
    const timer = setTimeout(() => { api(`/interviews/${id}/draft`, { method: 'POST', body: { answer, phase: interview.currentPhase } }).catch(() => {}); }, 1500);
    return () => clearTimeout(timer);
  }, [id, active, answer, interview?.currentPhase]);
  if (loading) return <main className="interview-main"><h2>Loading your interview…</h2></main>;
  if (!interview) return <main className="interview-main"><h2>Interview unavailable</h2><p>{error || 'Open your candidate invitation link.'}</p></main>;
  const candidate = interview.candidateId || {}, job = interview.jobId || {};
  const phase = Math.max(0, PHASES.indexOf(interview.currentPhase));
  const auto = interview.submittedAutomatically;
  return <div className="candidate-interview">
    <header className="interview-topbar"><div className="interview-brand"><div className="brand-icon">H</div><div><strong>HireVoice</strong><span>AI Recruitment Platform</span></div></div><span className="interview-secure">Candidate interview</span></header>
    <main className="interview-main">
      {browser && ['Scheduled','In Progress'].includes(interview.status) && <CameraMonitor interview={interview} enabled={active || cameraConsent} onReady={setReferenceReady} onSessionUpdate={updateSession} draft={{ answer: `${answer} ${interim}`.trim(), phase: interview.currentPhase }} />}
      <div className="interview-heading"><div><span className="interview-eyebrow">FIRST-ROUND SCREENING</span><h1>{job.title || 'Candidate interview'}</h1><p>Welcome{candidate.name ? `, ${candidate.name}` : ''}. Answer in your own words.</p></div><div className="interview-duration"><span>ESTIMATED DURATION</span><strong>7–8 minutes</strong></div></div>
      {error && <p role="alert" className="interview-alert">{error}</p>}{notice && <p role="status" className="interview-feedback">{notice}</p>}
      {interview.status === 'Scheduled' && <section className="interview-card consent-card"><span className="interview-eyebrow">BEFORE YOU BEGIN</span><h2>Prepare for your screening</h2><p className="consent-intro">We will discuss availability, work logistics, resume-backed technical skills, ownership, collaboration and feedback, and career direction.</p>
        <div className="consent-notice"><strong>Camera setup and monitoring</strong><p>First enable the camera, show exactly one clear face, and capture your reference using the corner panel. During the interview we compare the visible face with that reference and monitor face absence, multiple faces, camera interruptions, and leaving the interview tab.</p><p>Three warnings are allowed. If sustained unusual activity continues afterward, your interview and current draft will be submitted automatically for HR review. Face matching is a technical signal, not proof of misconduct.</p><p>Your transcript and reference image are saved for recruitment review. Face analysis runs locally in your browser. Optional microphone recording requires separate consent.</p></div>
        <label className="consent-checkbox"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} /><span>I agree to participate in this screening and save my responses for recruiter review.</span></label>
        {browser && <label className="consent-checkbox"><input type="checkbox" checked={cameraConsent} onChange={e=>setCameraConsent(e.target.checked)} /><span>I consent to capturing a face reference, comparing camera frames against it, and recording technical monitoring events.</span></label>}
        {browser && <p className="interview-feedback">{referenceReady ? 'Camera and reference are ready.' : 'Use the camera panel: Enable camera → Capture reference face → Start interview.'}</p>}
        {interview.scheduledAt && <p>Scheduled: {new Date(interview.scheduledAt).toLocaleString()}</p>}
        <button className="interview-primary-button" onClick={begin} disabled={busy || !consent || (browser && (!cameraConsent || !referenceReady))}>{busy ? 'Starting…' : 'Start interview'}</button>
      </section>}
      {active && <><section className="interview-progress-card"><div className="progress-heading"><strong>Stage {phase+1} of 6</strong><span>{Math.round(phase/6*100)}% completed</span></div><div className="interview-progress-track"><div style={{width:`${phase/6*100}%`}}/></div><div className="phase-list">{SHORT.map((label,i)=><div className={`phase-item ${i===phase?'active':i<phase?'completed':''}`} key={label}><span>{i+1}</span><small>{label}</small></div>)}</div></section>
        {browser && !referenceReady && <p className="interview-alert">Restore the camera and capture a reference if needed before continuing. Monitoring remains active.</p>}
        <section className="interview-card"><span className="interview-eyebrow">{interview.currentPhase}</span><h2>{question}</h2><div className="question-controls"><button className="secondary-button" onClick={()=>speak()} disabled={speaking}>Play question</button><button className="secondary-button" onClick={stopSpeaking}>Stop audio</button></div>
          <label htmlFor="candidate-answer">Your response</label><textarea id="candidate-answer" rows="5" value={answer} onChange={e=>setAnswer(e.target.value)} maxLength={12000} disabled={busy || (browser&&!referenceReady)} placeholder="Speak or type your response…"/>
          {interim && <p className="interview-feedback">Listening: {interim}</p>}
          <div className="answer-actions"><button className={`voice-button ${listening?'listening':''}`} disabled={busy || !supportsVoice || (browser&&!referenceReady)} onClick={listening?stopListening:startListening}>{listening?'Stop listening':'Answer with voice'}</button><button className="interview-primary-button" disabled={busy || listening || !answer.trim() || (browser&&!referenceReady)} onClick={submit}>{busy?'Evaluating response…':'Submit answer'}</button></div>
          {supportsVoice && <label className="consent-checkbox"><input type="checkbox" checked={handsFree} onChange={e=>{setHandsFree(e.target.checked);if(!e.target.checked)stopListening();}}/><span>Hands-free: listen after each question and submit after 4.5 seconds of silence.</span></label>}
        </section><details className="interview-card" style={{marginTop:16}}><summary>Optional audio recording</summary><AudioCapture interviewId={id} active={active} finished={completed}/></details></>}
      {completed && <section className="interview-card completion-card"><div className="completion-check">✓</div><span className="interview-eyebrow">{auto?'AUTOMATICALLY SUBMITTED':'INTERVIEW SUBMITTED'}</span><h2>Thank you{candidate.name?`, ${candidate.name}`:''}.</h2><p>{auto?'Your saved responses and current draft were submitted after three warnings and continued monitoring activity. HR will review the session.':'Your interview responses and evaluation have been saved for the recruitment team.'}</p><div className="completion-summary"><div><strong>{interview.answers?.length||0} / 6</strong><span>Responses saved</span></div><div><strong>{auto||interview.evaluation?.recommendation==='Pending'?'Pending review':`${interview.evaluation?.overallScore ?? 0}/10`}</strong><span>Assessment</span></div></div><p>{interview.evaluation?.summary}</p></section>}
      {interview.status==='Flagged for Review' && <section className="interview-card"><h2>Session awaiting HR review</h2><p>This previously interrupted interview is saved. HR can resume it from the review screen.</p></section>}
      {['Cancelled','Failed'].includes(interview.status) && <section className="interview-card"><h2>Interview {interview.status.toLowerCase()}</h2><p>Please contact your recruiter for the next step.</p></section>}
    </main><footer className="interview-footer">HireVoice · Candidate screening</footer>
  </div>;
}
