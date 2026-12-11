// Use the ordinary interview write queue so a final review and an HR edit
// cannot overwrite one another. Start after the submission is acknowledged.
function requestFinalReview(req, res, interview) {
  if (interview.evaluationProvider !== 'manual-review' || !interview.answers.length) return;
  const url = `http://127.0.0.1:${req.socket.localPort}/api/interviews/${interview._id}/reevaluate`;
  const headers = process.env.HR_API_KEY ? { Authorization: `Bearer ${process.env.HR_API_KEY}` } : {};
  res.once('finish', async () => {
    try {
      const response = await fetch(url, { method: 'POST', headers });
      await response.arrayBuffer();
      if (!response.ok) console.warn('Final AI review is pending:', response.status);
    } catch (error) {
      console.warn('Final AI review is pending:', error.message);
    }
  });
}
module.exports = { requestFinalReview };
