const router = require('express').Router();
const Job = require('../models/Job');
const Candidate = require('../models/Candidate');
const Interview = require('../models/Interview');
const { ensureInterview } = require('../lib/applications');
const { hasSkill } = require('../lib/resume');
const { calculateFinalEvaluation } = require('../lib/evaluation');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const applicationUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 6 },
  fileFilter: (req, file, done) => done(null, file.mimetype === 'application/pdf')
});
router.get('/open-jobs', async (req, res) => res.json({ jobs: await Job.find({ status: 'Active' }).sort({ createdAt: -1 }) }));
router.post('/apply', applicationUpload.single('resume'), async (req, res) => {
  if (req.is('multipart/form-data')) {
    if (!req.file) return res.status(400).json({ message: 'Please upload your resume as a PDF, up to 5 MB.' });
    if (!req.file.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) return res.status(400).json({ message: 'The uploaded file is not a valid PDF.' });
    try {
      const parsed = await pdfParse(req.file.buffer);
      req.body.resumeText = parsed.text.trim();
    } catch {
      return res.status(400).json({ message: 'This PDF could not be read. Upload an unencrypted PDF with selectable text.' });
    }
    if (req.body.resumeText.length < 50) return res.status(400).json({ message: 'We could not read enough resume text. Upload a PDF with selectable text instead of a scanned image.' });
    if (req.body.resumeText.length > 50000) return res.status(400).json({ message: 'This resume is too long. Upload a shorter PDF.' });
    req.body.consent = req.body.consent === 'true';
  }
  const { name, email, phone, resumeText, jobId, consent } = req.body;
  if (consent !== true || typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof resumeText !== 'string' || resumeText.trim().length < 50 || resumeText.length > 50000) return res.status(400).json({ message: 'Provide your name, valid email, resume text (50–50,000 characters), and screening consent.' });
  const job = await Job.findById(jobId);
  if (!job || job.status !== 'Active') return res.status(400).json({ message: 'Select an active job.' });
  let candidate = await Candidate.findOne({ email: email.trim().toLowerCase() });
  if (candidate) return res.status(409).json({ message: 'This email already has an application. Use your existing invitation or contact HR.' });
  candidate = await Candidate.create({ name: name.trim(), email: email.trim().toLowerCase(), phone: String(phone || '').slice(0, 40), resumeText, skills: job.requiredSkills.filter(s => hasSkill(resumeText, s)) });
  const invitation = await ensureInterview(candidate, job);
  res.status(201).json({ message: 'Application received. Your screening is ready.', invitation });
});
router.get('/reports', async (req, res) => {
  const interviews = await Interview.find(req.query.jobId ? { jobId: req.query.jobId } : {}).populate('candidateId').populate('jobId').sort({ completedAt: -1 });
  const latest = new Map();
  for (const i of interviews.filter(i => i.status === 'Completed')) {
    const key = `${i.candidateId?._id}:${i.jobId?._id}`;
    if (!latest.has(key)) latest.set(key, i);
  }
  const reports = [...latest.values()];
  for (const interview of reports) {
    if (interview.evaluationProvider === 'ollama') interview.evaluation = calculateFinalEvaluation(interview);
  }
  reports.sort((a,b) => Number(a.evaluation.recommendation === 'Pending') - Number(b.evaluation.recommendation === 'Pending') || b.evaluation.overallScore - a.evaluation.overallScore);
  const shortlist = reports.filter(i => i.evaluationProvider === 'ollama' && i.evaluation.overallScore >= 5);
  res.json({ reports, shortlist, total: reports.length });
});
router.post('/interviews/:id/cancel', async (req, res) => {
  const interview = await Interview.findById(req.params.id);
  if (!interview) return res.status(404).json({ message: 'Interview not found.' });
  if (interview.status === 'Completed') return res.status(409).json({ message: 'Completed interviews cannot be cancelled.' });
  interview.status = 'Cancelled'; interview.endedAt = new Date(); interview.monitoring.status = 'Stopped';
  await interview.save(); res.json({ interview });
});
module.exports = router;
