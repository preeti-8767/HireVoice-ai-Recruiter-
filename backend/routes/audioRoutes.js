const router = require('express').Router();
const multer = require('multer');
const fs = require('node:fs/promises');
const path = require('node:path');
const Interview = require('../models/Interview');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 1 } });
const dir = path.resolve(process.env.AUDIO_DIR || path.join(__dirname, '../data/audio'));
router.post('/:id/audio', upload.single('audio'), async (req, res) => {
  const interview = await Interview.findById(req.params.id);
  if (!interview) return res.status(404).json({ message: 'Interview not found.' });
  if (!interview.consentGiven || req.body.recordingConsent !== 'true') return res.status(403).json({ message: 'Audio recording consent is required.' });
  if (!req.file || !/^audio\/(webm|ogg|mp4|wav)(;.*)?$/.test(req.file.mimetype)) return res.status(400).json({ message: 'Provide an audio recording.' });
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${interview._id}.audio`), req.file.buffer);
  interview.recordingConsent = true; interview.audioContentType = req.file.mimetype;
  await interview.save(); res.json({ success: true });
});
router.get('/:id/audio', async (req, res) => {
  const interview = await Interview.findById(req.params.id);
  if (!interview?.recordingConsent || !interview.audioContentType) return res.status(404).json({ message: 'No audio recording available.' });
  res.type(interview.audioContentType).sendFile(path.join(dir, `${interview._id}.audio`));
});
module.exports = router;
