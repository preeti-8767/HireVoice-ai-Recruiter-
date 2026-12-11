import { useEffect, useRef, useState } from 'react';
import { api } from './api';
export default function AudioCapture({ interviewId, active, finished }) {
  const recorder = useRef(null), stream = useRef(null);
  const [recording, setRecording] = useState(false), [message, setMessage] = useState('');
  useEffect(() => { if (!active && recorder.current?.state === 'recording') recorder.current.stop(); }, [active, finished]);
  useEffect(() => () => { if(recorder.current?.state === 'recording') recorder.current.stop(); stream.current?.getTracks().forEach(t=>t.stop()); }, []);
  async function start() {
    try {
      if (!window.MediaRecorder) throw new Error('Audio recording is unavailable in this browser. Your transcript will still be saved.');
      stream.current = await navigator.mediaDevices.getUserMedia({ audio:true });
      const r = new MediaRecorder(stream.current); recorder.current = r;
      const chunks=[];
      r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      r.onstop=async()=>{
        setRecording(false); stream.current?.getTracks().forEach(t=>t.stop());
        const form=new FormData();form.append('audio',new Blob(chunks,{type:r.mimeType}),'screening.webm');
        form.append('recordingConsent','true');
        try { await api(`/interviews/${interviewId}/audio`,{method:'POST',body:form});setMessage('Audio recording saved for HR review.'); }
        catch(e){setMessage(e.message);}
      };
      r.start(1000); setRecording(true);setMessage('Recording microphone audio. It will be saved when you stop or complete the interview.');
    }catch(e){stream.current?.getTracks().forEach(t=>t.stop());setMessage(e.message);}
  }
  return <section className="interview-card"><p>Optional audio recording: by selecting “Record my audio”, you consent to storing microphone audio for HR review. Your transcript is saved separately.</p>{active&&<button onClick={()=>recording?recorder.current.stop():start()}>{recording?'Stop and save audio':'Record my audio'}</button>}<p role="status">{message}</p></section>;
}
