const WARNING_EVENTS = ['CAMERA_UNAVAILABLE', 'CAMERA_INTERRUPTED', 'FACE_NOT_DETECTED', 'MULTIPLE_FACES', 'FACE_MISMATCH', 'TAB_HIDDEN', 'WINDOW_BLUR', 'MONITORING_INTERRUPTED', 'PHONE_DETECTED'];
const ALLOWED_EVENTS = [...WARNING_EVENTS, 'FACE_DETECTION_UNAVAILABLE', 'OTHER'];
function applyMonitoringEvent(interview, { eventType, description, eventId }, now = new Date()) {
  const warning = WARNING_EVENTS.includes(eventType);
  if (eventId && interview.securityEvents.some(e => e.eventId === eventId)) return { duplicate: true, warningIssued: false };
  const latest = [...interview.securityEvents].reverse().find(e => WARNING_EVENTS.includes(e.eventType));
  if (warning && latest && now - new Date(latest.timestamp) < 15000) return { duplicate: true, warningIssued: false };
  const submit = warning && interview.monitoring.warningCount >= 3;
  interview.securityEvents.push({ eventType, eventId, description: String(description || eventType).slice(0, 400), severity: submit ? 'CRITICAL' : warning ? 'WARNING' : 'INFO', warningIssued: warning && !submit, timestamp: now });
  if (warning && !submit) interview.monitoring.warningCount += 1;
  return { duplicate: false, warningIssued: warning && !submit, submit };
}
function finishForMonitoring(interview, now = new Date()) {
  if (interview.draftAnswer?.trim() && interview.draftPhase === interview.currentPhase && !interview.answers.some(a => a.phase === interview.currentPhase)) {
    const question = [...interview.questions].reverse().find(q => q.phase === interview.currentPhase);
    if (question) {
      interview.answers.push({ phase: interview.currentPhase, question: question.question, answer: interview.draftAnswer.trim(), relevance: 'Partially Relevant', correctness: 'Not Applicable', score: 0, feedback: 'Unassessed draft saved at automatic submission. HR review required.', evidence: interview.draftAnswer.trim().slice(0, 1200) });
      interview.transcript.push({ speaker: 'Candidate', message: interview.draftAnswer.trim() });
    }
  }
  interview.status = 'Completed'; interview.currentPhase = 'Completed'; interview.submittedAutomatically = true;
  interview.completionReason = 'Monitoring limit'; interview.completedAt = now; interview.endedAt = now;
  interview.reviewStatus = 'Pending Review'; interview.hrDecision = 'Pending'; interview.evaluationProvider = 'manual-review';
  interview.monitoring.status = 'Stopped'; interview.monitoring.stoppedAt = now; interview.monitoring.sessionTerminated = true;
  interview.monitoring.terminationReason = 'Continued monitoring activity after three warnings.';
  interview.evaluation = { recommendation: 'Pending', summary: `Automatically submitted after three warnings and further sustained monitoring activity. ${interview.answers.length} of 6 responses saved. Partial responses and monitoring events require human review; no complete competency score has been assigned.`, strengths: [], concerns: ['Session automatically submitted; review monitoring signals and saved answers.'] };
  interview.transcript.push({ speaker: 'AI', message: 'Your interview has been submitted automatically after three warnings and further monitoring activity. Your saved responses will be reviewed by HR.' });
  interview.draftAnswer = ''; interview.draftPhase = '';
}
module.exports = { WARNING_EVENTS, ALLOWED_EVENTS, applyMonitoringEvent, finishForMonitoring };
