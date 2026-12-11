import { useEffect, useRef, useState } from 'react';
import { API } from './api';
import { describeFaces, loadFaceEngine } from './faceEngine';
import { createSignalGate, faceDistance, MATCH_LIMIT } from './monitorPolicy.mjs';
import './CameraMonitor.css';

const messages = {
  FACE_NOT_DETECTED: 'Keep your face visible and well lit in the camera.',
  MULTIPLE_FACES: 'More than one face is visible. Only the candidate should be in view.',
  FACE_MISMATCH: 'The visible face may not match the captured reference. Face the camera in good lighting.',
  CAMERA_INTERRUPTED: 'The camera is disconnected. Restore camera access.',
  TAB_HIDDEN: 'Return to the interview tab and keep it visible.',
  MONITORING_INTERRUPTED: 'Face monitoring is interrupted. Restore the camera or contact HR.'
};
export default function CameraMonitor({ interview, enabled, onReady, onSessionUpdate, draft }) {
  const id = interview._id, active = interview.status === 'In Progress';
  const video = useRef(null), stream = useRef(null), baseline = useRef(null), gate = useRef(createSignalGate());
  const callbacks = useRef({}), state = useRef({}), eventPending = useRef(false), analysing = useRef(false);
  const [connected, setConnected] = useState(false), [loading, setLoading] = useState(false), [engineReady, setEngineReady] = useState(false);
  const [reference, setReference] = useState(''), [referenceLoaded, setReferenceLoaded] = useState(false), [capturing, setCapturing] = useState(false);
  const [faceCount, setFaceCount] = useState(0), [match, setMatch] = useState('Waiting for camera'), [notice, setNotice] = useState(''), [error, setError] = useState('');
  const [minimized, setMinimized] = useState(false);
  const warnings = interview.monitoring?.warningCount || 0;
  useEffect(() => { callbacks.current = { onReady, onSessionUpdate, draft }; state.current = { active, enabled, referenceLoaded }; });
  useEffect(() => { onReady(Boolean(connected && engineReady && referenceLoaded)); }, [connected, engineReady, referenceLoaded, onReady]);
  useEffect(() => {
    if (enabled) return;
    stream.current?.getTracks().forEach(t => { t.onended = null; t.stop(); });
    stream.current = null; setConnected(false);
  }, [enabled]);
  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/interviews/${id}/reference`).then(async response => {
      if (response.status === 404) return null;
      const data = await response.json(); if (!response.ok) throw new Error(data.message); return data;
    }).then(data => {
      if (!cancelled && data) { baseline.current = data.descriptor; setReference(data.imageData); setReferenceLoaded(true); }
    }).catch(e => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; stream.current?.getTracks().forEach(t => { t.onended = null; t.stop(); }); };
  }, [id]);
  useEffect(() => {
    if (active || interview.status === 'Scheduled') return;
    stream.current?.getTracks().forEach(t => { t.onended = null; t.stop(); });
    stream.current = null; setConnected(false);
  }, [active, interview.status]);
  async function startCamera() {
    setLoading(true); setError('');
    try {
      if (!enabled) throw new Error('Check camera and monitoring consent first.');
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Use HTTPS or localhost to access your camera.');
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      stream.current?.getTracks().forEach(t => t.stop()); stream.current = media;
      video.current.srcObject = media; await video.current.play();
      media.getVideoTracks()[0].onended = () => { setConnected(false); setMatch('Camera disconnected'); };
      setConnected(true); setMatch('Loading face monitor');
      await loadFaceEngine(); setEngineReady(true); setMatch('Position your face inside the frame');
    } catch (e) { setError(e.message); setEngineReady(false); }
    finally { setLoading(false); }
  }
  async function captureReference() {
    if (!connected || !engineReady || referenceLoaded || capturing) return;
    setCapturing(true); setError('');
    while (analysing.current) await new Promise(resolve => setTimeout(resolve, 50));
    analysing.current = true;
    try {
      const samples = [];
      for (let i = 0; i < 3; i++) {
        const faces = await describeFaces(video.current);
        if (faces.length !== 1 || faces[0].detection.box.width < 80) throw new Error('Show exactly one clear face, move closer, and try again.');
        if (samples.length && faceDistance(samples[0], Array.from(faces[0].descriptor)) > 0.45) throw new Error('Keep still while capturing your reference.');
        samples.push(Array.from(faces[0].descriptor));
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      const descriptor = samples[0].map((_, i) => samples.reduce((sum, sample) => sum + sample[i], 0) / samples.length);
      const canvas = document.createElement('canvas'); canvas.width = video.current.videoWidth; canvas.height = video.current.videoHeight;
      canvas.getContext('2d').drawImage(video.current, 0, 0);
      const imageData = canvas.toDataURL('image/jpeg', 0.8);
      const response = await fetch(`${API}/interviews/${id}/reference`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ descriptor, imageData, cameraConsent: true }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message);
      baseline.current = descriptor; setReference(imageData); setReferenceLoaded(true); setMatch('Reference captured'); setNotice('Reference saved. You can now start the interview.');
    } catch (e) { setError(e.message); }
    finally { analysing.current = false; setCapturing(false); }
  }
  async function report(type) {
    if (eventPending.current || !state.current.active) return;
    eventPending.current = true;
    try {
      const response = await fetch(`${API}/interviews/${id}/monitoring-event`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventType: type, description: messages[type], draftAnswer: callbacks.current.draft?.answer || '', draftPhase: callbacks.current.draft?.phase, eventId: crypto.randomUUID() })
      });
      const result = await response.json(); if (!response.ok) throw new Error(result.message);
      if (result.interview) callbacks.current.onSessionUpdate(result.interview);
      if (result.submittedAutomatically) setNotice('Interview submitted automatically after three warnings and further activity.');
      else if (result.warningIssued) setNotice(`Warning ${result.warningCount} of 3. ${messages[type]}${result.warningCount === 3 ? ' Further sustained activity will submit your interview.' : ''}`);
    } catch (e) { setError(`Monitoring update could not be saved: ${e.message}`); }
    finally { eventPending.current = false; }
  }
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (document.hidden && baseline.current && gate.current('TAB_HIDDEN', Date.now(), 5000)) report('TAB_HIDDEN');
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  useEffect(() => {
    let cancelled = false, timer;
    async function tick() {
      try {
        let type = null;
        if (active && document.hidden) type = 'TAB_HIDDEN';
        else if (active && (!stream.current || stream.current.getVideoTracks()[0]?.readyState !== 'live')) type = 'CAMERA_INTERRUPTED';
        else if (connected && engineReady && video.current?.readyState >= 2 && !analysing.current) {
          analysing.current = true;
          let faces;
          try { faces = await describeFaces(video.current); } finally { analysing.current = false; }
          if (cancelled) return;
          setFaceCount(faces.length);
          if (faces.length === 0) { type = 'FACE_NOT_DETECTED'; setMatch('Face not visible'); }
          else if (faces.length > 1) { type = 'MULTIPLE_FACES'; setMatch('Multiple faces visible'); }
          else if (baseline.current) {
            const distance = faceDistance(baseline.current, Array.from(faces[0].descriptor));
            if (distance > MATCH_LIMIT) { type = 'FACE_MISMATCH'; setMatch('Possible reference mismatch'); }
            else setMatch('Reference match');
          } else setMatch('One face visible — ready to capture');
        } else if (active && connected && !engineReady) type = 'MONITORING_INTERRUPTED';
        if (active && baseline.current && gate.current(type, Date.now(), type === 'FACE_MISMATCH' ? 10000 : type === 'TAB_HIDDEN' || type === 'MULTIPLE_FACES' ? 5000 : 8000)) await report(type);
      } catch (e) { if (!cancelled) { setMatch('Monitoring interrupted'); setError(e.message); if (active && gate.current('MONITORING_INTERRUPTED', Date.now(), 10000)) await report('MONITORING_INTERRUPTED'); } }
      if (!cancelled) timer = setTimeout(tick, 900);
    }
    tick();
    return () => { cancelled = true; clearTimeout(timer); };
    // report uses refs so current answers and parent callbacks never restart detection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, connected, engineReady]);
  return <aside className={`candidate-monitor ${minimized ? 'monitor-minimized' : ''}`} aria-label="Candidate camera monitoring">
    <div className="monitor-title"><span className={`monitor-dot ${connected && engineReady ? 'is-live' : ''}`} /><strong>{active ? 'Live monitoring' : 'Camera check'}</strong><button type="button" aria-label={minimized ? 'Expand camera' : 'Minimize camera'} onClick={() => setMinimized(!minimized)}>{minimized ? '+' : '−'}</button></div>
    <div className="monitor-video"><video ref={video} autoPlay muted playsInline /><div className="monitor-guide" />{!connected && <span>Camera preview</span>}{reference && <img src={reference} alt="Captured candidate reference" className="monitor-reference" />}</div>
    <div className="monitor-body"><strong>{match}</strong><p>{faceCount} face{faceCount !== 1 ? 's' : ''} detected · {referenceLoaded ? 'Reference saved' : 'Reference needed'}</p>
      {!connected && <button type="button" disabled={!enabled || loading} onClick={startCamera}>{loading ? 'Preparing camera…' : active ? 'Reconnect camera' : 'Enable camera'}</button>}
      {connected && !engineReady && <button type="button" disabled={loading} onClick={startCamera}>Retry face monitor</button>}
      {connected && engineReady && !referenceLoaded && <button type="button" disabled={capturing || faceCount !== 1} onClick={captureReference}>{capturing ? 'Capturing reference…' : 'Capture reference face'}</button>}
      <div className="monitor-warnings" aria-label={`${warnings} of 3 warnings`}>{[1,2,3].map(n => <span key={n} className={warnings >= n ? 'used' : ''}>{n}</span>)}<small>{warnings}/3 warnings</small></div>
      <p className="monitor-policy">Three warnings allowed. Continued activity automatically submits your saved responses for HR review.</p>
      {notice && <p role="status" className="monitor-notice">{notice}</p>}{error && <p role="alert" className="monitor-error">{error}</p>}
    </div>
  </aside>;
}
