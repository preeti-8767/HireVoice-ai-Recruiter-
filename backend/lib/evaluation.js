function calculateFinalEvaluation(interview) {
  const phaseScore = (phase) => {
    const result = interview.phaseEvaluations.find(
      (item) => item.phase === phase
    );

    return result ? result.score : 0;
  };

  const technicalScore = phaseScore("Technical Skills");
  const unscored = interview.evaluationProvider === "manual-review";

  // Availability is not a communication assessment.
  const communicationScore = 0;

  const problemSolvingScore = phaseScore("Ownership & Execution");
  const collaborationScore = phaseScore("Collaboration & Feedback");
  const careerScore = phaseScore("Career & Role Fit");

  const behavioralScore = Number(
    (
      (problemSolvingScore + collaborationScore + careerScore) / 3
    ).toFixed(1)
  );

  const overallScore = Number(
    (
      technicalScore * 0.35 +
      problemSolvingScore * 0.25 +
      collaborationScore * 0.25 +
      careerScore * 0.15
    ).toFixed(1)
  );

  let recommendation = "Not Recommended";

  if (overallScore >= 8) {
    recommendation = "Strong Match";
  } else if (overallScore >= 5) {
    recommendation = "Potential Match";
  }

  const allStrengths = interview.phaseEvaluations.flatMap(
    (item) => item.strengths || []
  );

  const allConcerns = interview.phaseEvaluations.flatMap(
    (item) => item.concerns || []
  );

  return {
    technicalScore,
    communicationScore,
    problemSolvingScore,
    behavioralScore,
    overallScore,
    recommendation: unscored ? "Pending" : recommendation,
    strengths: [...new Set(allStrengths)],
    concerns: [...new Set(allConcerns)],
    summary:
      (unscored ? "AI evaluation unavailable for one or more answers. Scores are incomplete; human assessment is required. " : "") +
      `AI reviewed ${interview.answers.length} of 6 responses. Unanswered competency phases contribute zero. ` +
      `The evidence-based screening score is ${overallScore}/10. ` +
      `HR should review the recorded answers, strengths and concerns ` +
      `before making a hiring decision.`
  };
}


module.exports = { calculateFinalEvaluation };
