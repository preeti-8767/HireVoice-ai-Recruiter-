const Interview = require('../models/Interview');
async function ensureInterview(candidate, job) {
  let interview = await Interview.findOne({ candidateId: candidate._id, jobId: job._id, status: { $in: ['Scheduled', 'In Progress', 'Flagged for Review', 'Completed'] } });
  if (!interview) interview = await Interview.create({ candidateId: candidate._id, jobId: job._id, interviewMode: process.env.AUTO_CALL === 'true' ? 'Phone' : 'Browser' });
  return { interviewId: interview._id, candidateName: candidate.name, path: `/?id=${interview._id}` };
}
module.exports = { ensureInterview };
