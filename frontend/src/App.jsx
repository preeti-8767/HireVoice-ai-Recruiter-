import CandidateInterview from './CandidateInterview';
import RecruiterApp, { Application } from './RecruiterApp';
export default function App() {
  const query = new URLSearchParams(window.location.search);
  if (query.get('id')) return <CandidateInterview />;
  if (query.has('apply')) return <Application />;
  return <RecruiterApp />;
}
