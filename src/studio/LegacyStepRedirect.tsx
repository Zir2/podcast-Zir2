import { Navigate, useParams } from 'react-router-dom';

/** Leitet die früheren Seiten „Folgen-Paket“ und „Nach der Aufnahme“ auf den passenden Schritt um. */
export function LegacyStepRedirect({ step }: { step: string }) {
  const { topicId = '' } = useParams();
  return <Navigate to={`/admin/studio/folge/${topicId}?schritt=${step}`} replace />;
}
