import {
  sampleHeaderFeedback,
  sampleSponsorshipMeta,
  sampleSponsorshipStudents,
  sampleStudentFeedback,
} from "../feedback-sponsorship-reviewer/sponsorship-review-data";
import { SponsorshipRevisionView } from "./sponsorship-revision-view";

export default function SponsorshipApplicantPreviewPage() {
  return (
    <SponsorshipRevisionView
      meta={sampleSponsorshipMeta}
      students={sampleSponsorshipStudents}
      headerFeedback={sampleHeaderFeedback}
      studentFeedback={sampleStudentFeedback}
    />
  );
}
