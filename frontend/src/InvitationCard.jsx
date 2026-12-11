import { useEffect, useRef, useState } from 'react';
export default function InvitationCard({ invitation, onReview, onCall, busy, phoneReady }) {
  const panel = useRef(null);
  const [copyStatus, setCopyStatus] = useState('');
  useEffect(() => { panel.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [invitation]);
  const interview = invitation.interview;
  const browser = interview.interviewMode === 'Browser';
  const paused = interview.status === 'Flagged for Review';
  async function copy() {
    try { await navigator.clipboard.writeText(invitation.url); setCopyStatus('Invitation link copied.'); }
    catch { setCopyStatus('Select the link above and press Ctrl+C to copy.'); }
  }
  return <section ref={panel} className="invitation-card" aria-label="Screening invitation">
    <h2>{paused ? 'Existing screening needs review' : browser ? 'Browser invitation ready' : 'Phone screening ready'}</h2>
    <p><strong>{interview.candidateId?.name || 'Candidate'}</strong> · {interview.jobId?.title || 'Selected role'} · {interview.interviewMode} · {interview.status}</p>
    <p>{invitation.message}</p>
    {browser && <><label>Candidate invitation link<input readOnly value={invitation.url} onFocus={e => e.target.select()} /></label><a className="invitation-open" href={invitation.url} target="_blank" rel="noreferrer">Open screening</a><button type="button" onClick={copy}>Copy invitation</button></>}
    {paused && <p>This session is paused. Review its events and choose Resume Interview before the candidate continues.</p>}
    <button type="button" disabled={busy} onClick={onReview}>{paused ? 'Review and resume existing interview' : 'View screening details'}</button>
    {!browser && interview.status === 'Scheduled' && <button type="button" disabled={busy || !phoneReady} onClick={onCall}>Call candidate</button>}
    {copyStatus && <p role="status">{copyStatus}</p>}
  </section>;
}
