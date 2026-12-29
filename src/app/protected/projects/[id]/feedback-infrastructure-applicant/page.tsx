import {
  initialBeneficiaries,
  initialCosts,
  initialSubmission,
  narrativeFields,
} from "../feedback-infrastructure-reviewer/feedback-data";
import { ApplicantRevisionView } from "./applicant-revision-view";
import { reviewerFeedback } from "./revision-data";

export default function ApplicantRevisionPage() {
  return (
    <ApplicantRevisionView
      submission={{
        ...initialSubmission,
        currentRound: 1,
      }}
      narrativeFields={narrativeFields}
      beneficiaries={initialBeneficiaries}
      costs={initialCosts}
      reviewerFeedback={reviewerFeedback}
    />
  );
}
