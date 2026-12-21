import {
  initialBeneficiaries,
  initialCosts,
  initialDecisions,
  initialSubmission,
  narrativeFields,
} from "./feedback-data";
import { ReviewerFeedbackView } from "./reviewer-feedback-view";

export default function FeedbackFormPage() {
  return (
    <ReviewerFeedbackView
      submission={{
        ...initialSubmission,
        currentRound: 1,
      }}
      narrativeFields={narrativeFields}
      beneficiaries={initialBeneficiaries}
      costs={initialCosts}
      initialDecisions={initialDecisions}
    />
  );
}
