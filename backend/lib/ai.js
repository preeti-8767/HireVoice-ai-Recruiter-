function fallbackQuestion(phase, candidate, job) {
  const skill = candidate.skills?.find(s => job.requiredSkills?.includes(s)) || candidate.skills?.[0];
  const questions = {
    'Technical Skills': skill ? `Your resume lists ${skill}. Describe a project where you used it, a technical failure you diagnosed, your specific changes, and the measured result.` : 'Describe a project from your resume, a technical challenge you solved, and how you measured the outcome.',
    'Ownership & Execution': 'Tell me about an ambiguous or high-stakes challenge. What motivated you, what did you personally own, and how did you deliver the outcome?',
    'Collaboration & Feedback': 'Which peers help you do your best work? Describe critical feedback you received, how you responded, and what changed as a result.',
    'Career & Role Fit': `Over the next two to three years, do you prefer production impact and reliability or experimental prototyping, and why does the ${job.title} role fit your goals?`
  };
  return questions[phase];
}
function fallbackEvaluation(phase, answer) {
  // Do not fabricate competency ratings when no model is available.
  const location = answer.match(/(?:based in|live in|location[: ]+)\s*([^,;.]+)/i)?.[1] || '';
  return { relevance: 'Partially Relevant', correctness: 'Not Applicable', score: 0,
    feedback: 'Response saved. AI evaluation unavailable; HR assessment is required.',
    evidence: answer.slice(0, 1200), strengths: [], concerns: ['Requires human assessment; no AI score assigned.'],
    logistics: { location, workMode: /hybrid/i.test(answer) ? 'Hybrid' : /remote/i.test(answer) ? 'Remote' : /on.site/i.test(answer) ? 'On-site' : 'Not Specified',
      noticePeriod: answer.match(/\b\d+\s*days?\b/i)?.[0] || '', expectedCTC: answer.match(/\b\d+(?:\.\d+)?\s*(?:LPA|lakhs?|lacs?)\b/i)?.[0] || '' },
    provider: 'manual-review' };
}
module.exports = { fallbackQuestion, fallbackEvaluation };
