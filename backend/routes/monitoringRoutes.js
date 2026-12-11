const router = require('express').Router();
const Interview = require('../models/Interview');
const Candidate = require('../models/Candidate');
const { ALLOWED_EVENTS, applyMonitoringEvent, finishForMonitoring } = require('../lib/monitoring');
const { requestFinalReview } = require('../lib/final-review');
router.post('/:id/reference', async (req, res) => {
  const { descriptor, imageData, cameraConsent } = req.body;
  const norm = Array.isArray(descriptor) ? Math.sqrt(descriptor.reduce((s, v) => s + v * v, 0)) : 0;
  if (cameraConsent !== true || !Array.isArray(descriptor) || descriptor.length !== 128 || descriptor.some(v => typeof v !== 'number' || !Number.isFinite(v)) || norm < 0.5 || norm > 2) return res.status(400).json({ message: 'Camera consent and a valid captured face reference are required.' });
  const imageMatch = typeof imageData === 'string' && imageData.match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/);
  if (!imageMatch) return res.status(400).json({ message: 'A valid reference image is required.' });
  const image = Buffer.from(imageMatch[2], 'base64');
  if (image.length > 1024 * 1024) return res.status(413).json({ message: 'Reference image must be smaller than 1 MB.' });
  const validHeader = imageMatch[1] === 'jpeg' ? image[0] === 255 && image[1] === 216 && image[2] === 255 : image.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (!validHeader) return res.status(400).json({ message: 'Reference image data is invalid.' });
  const interview = await Interview.findById(req.params.id).select('+initialSnapshot.image +initialSnapshot.descriptor');
  if (!interview) return res.status(404).json({ message: 'Interview not found.' });
  if (!['Scheduled', 'In Progress'].includes(interview.status) || interview.interviewMode !== 'Browser') return res.status(409).json({ message: 'This session cannot capture a reference.' });
  if (interview.initialSnapshot?.descriptor?.length === 128) return res.status(409).json({ message: 'A reference is already saved and cannot be replaced during this session.' });
  interview.initialSnapshot = { image, descriptor, referenceReady: true, contentType: `image/${imageMatch[1]}`, capturedAt: new Date() };
  interview.cameraConsent = true; interview.monitoringConsent = true;
  await interview.save(); res.status(201).json({ success: true, capturedAt: interview.initialSnapshot.capturedAt });
});
router.get('/:id/reference', async (req, res) => {
  const interview = await Interview.findById(req.params.id).select('+initialSnapshot.image +initialSnapshot.descriptor');
  if (!interview) return res.status(404).json({ message: 'Interview not found.' });
  if (!interview.initialSnapshot?.image || interview.initialSnapshot?.descriptor?.length !== 128) return res.status(404).json({ message: 'No reference captured yet.' });
  res.set('Cache-Control', 'no-store').json({ imageData: `data:${interview.initialSnapshot.contentType};base64,${Buffer.from(interview.initialSnapshot.image).toString('base64')}`, descriptor: interview.initialSnapshot.descriptor, capturedAt: interview.initialSnapshot.capturedAt });
});
router.post('/:id/draft', async (req, res) => {
  const { answer, phase } = req.body;
  if (typeof answer !== 'string' || answer.length > 12000) return res.status(400).json({ message: 'Invalid draft.' });
  const interview = await Interview.findById(req.params.id);
  if (!interview) return res.status(404).json({ message: 'Interview not found.' });
  if (interview.status !== 'In Progress' || phase !== interview.currentPhase) return res.status(409).json({ message: 'This question is no longer active.' });
  interview.draftAnswer = answer; interview.draftPhase = phase; await interview.save(); res.json({ success: true });
});
router.post('/:id/monitoring-event', async (req, res) => {
  const { eventType, description, message, eventId, draftAnswer, draftPhase } = req.body;
  if (!ALLOWED_EVENTS.includes(eventType)) return res.status(400).json({ message: 'Invalid monitoring event type.' });
  const interview = await Interview.findById(req.params.id).populate('candidateId').populate('jobId');
  if (!interview) return res.status(404).json({ message: 'Interview not found.' });
  if (interview.submittedAutomatically) return res.json({ submittedAutomatically: true, warningCount: 3, interview });
  if (interview.status !== 'In Progress') return res.status(409).json({ message: 'Interview is not active.' });
  if (interview.interviewMode !== 'Browser' || !interview.cameraConsent || !interview.monitoringConsent || interview.monitoring.status !== 'Active') return res.status(403).json({ message: 'Active camera and monitoring consent is required.' });
  if (!interview.initialSnapshot?.referenceReady) return res.status(409).json({ message: 'Capture the candidate reference before monitoring.' });
  const now = new Date();
  const outcome = applyMonitoringEvent(interview, { eventType, description: description || message, eventId: typeof eventId === 'string' ? eventId.slice(0, 100) : '' }, now);
  if (typeof draftAnswer === 'string' && draftPhase === interview.currentPhase) { interview.draftAnswer = draftAnswer.slice(0, 12000); interview.draftPhase = draftPhase; }
  if (outcome.submit) finishForMonitoring(interview, now);
  await interview.save();
  if (outcome.submit && interview.candidateId) { interview.candidateId.status = 'Interviewed'; await interview.candidateId.save(); }
  if (outcome.submit) requestFinalReview(req, res, interview);
  res.json({ ...outcome, submittedAutomatically: Boolean(outcome.submit), warningCount: interview.monitoring.warningCount, maximumWarnings: 3, interview });
});
module.exports = router;
