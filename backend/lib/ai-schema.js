const text = (maxLength) => ({ type: 'string', maxLength });
const choice = (values) => ({ type: 'string', enum: values });
const list = { type: 'array', items: text(180), maxItems: 3 };
const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const questionSchema = object({ question: text(350) });
const evaluationSchema = object({
  relevance: choice(['Relevant', 'Partially Relevant', 'Irrelevant']),
  correctness: choice(['Correct', 'Partially Correct', 'Incorrect', 'Not Applicable']),
  score: { type: 'number', minimum: 0, maximum: 10 },
  feedback: text(350), evidence: text(500), strengths: list, concerns: list,
  logistics: object({ location: text(100), workMode: choice(['Remote', 'Hybrid', 'On-site', 'Not Specified']), noticePeriod: text(100), expectedCTC: text(100) })
});
module.exports = { questionSchema, evaluationSchema };
