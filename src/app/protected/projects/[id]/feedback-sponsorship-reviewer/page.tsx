import { sampleSponsorshipMeta, sampleSponsorshipStudents } from "./sponsorship-review-data";
import { SponsorshipReviewerView } from "./sponsorship-reviewer-view";

export default function SponsorshipReviewerPreviewPage() {
  return (
    <SponsorshipReviewerView
      meta={sampleSponsorshipMeta}
      students={sampleSponsorshipStudents}
      initialHeaderDecisions={{
        title: { status: "approved", feedback: "" },
        location: { status: "approved", feedback: "" },
        projectDurationMonths: { status: "pending", feedback: "" },
        situation: { status: "pending", feedback: "" },
        risk: { status: "pending", feedback: "" },
        goal: { status: "pending", feedback: "" },
        mission: { status: "pending", feedback: "" },
        change: { status: "pending", feedback: "" },
        sustainability: { status: "pending", feedback: "" },
      }}
      initialStudentDecisions={{
        "demo-student-1": { status: "approved", feedback: "" },
        "demo-student-2": {
          status: "changes_requested",
          feedback: "School fee appears high relative to other boarding students. Please verify.",
        },
        "demo-student-3": { status: "pending", feedback: "" },
      }}
    />
  );
}
