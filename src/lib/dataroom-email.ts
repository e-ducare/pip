import "server-only";

import { after } from "next/server";
import { Resend } from "resend";
import { REVIEWER_EMAIL } from "./dataroom";

type DataroomEmailPayload = {
  to: string | string[];
  subject: string;
  text: string;
};

function getAppOrigin(): string {
  const configured = process.env.BETTER_AUTH_URL?.trim();
  if (!configured) return "http://localhost:3000";
  return configured.replace(/\/+$/, "");
}

export function getDataroomUrl(projectId: string): string {
  return `${getAppOrigin()}/protected/projects/${encodeURIComponent(projectId)}/dataroom`;
}

export function getDataroomReviewerRecipient(): string {
  return process.env.DATAROOM_REVIEWER_EMAIL?.trim() || REVIEWER_EMAIL;
}

function sendDataroomEmail(payload: DataroomEmailPayload) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !from) {
    console.error("Dataroom email skipped: RESEND_API_KEY or RESEND_FROM_EMAIL is not configured.");
    return;
  }

  const resend = new Resend(apiKey);
  after(async () => {
    try {
      const { error } = await resend.emails.send({
        from,
        to: payload.to,
        subject: payload.subject,
        text: payload.text,
      });
      if (error) {
        console.error("Dataroom email delivery failed", {
          name: error.name,
          statusCode: error.statusCode,
        });
      }
    } catch {
      console.error("Dataroom email delivery failed: Resend request could not complete");
    }
  });
}

export function sendDataroomSubmittedEmail(input: {
  projectId: string;
  projectTitle: string;
  projectReference: string;
  round: number;
  fileCount: number;
  isResubmission: boolean;
  additionalFilesNote?: string | null;
  driveFolderUrl?: string | null;
}) {
  const to = getDataroomReviewerRecipient();
  const dataroomUrl = getDataroomUrl(input.projectId);
  const subject = input.isResubmission
    ? `[PIP] ${input.projectReference}: Re-uploaded files ready for review (Round ${input.round})`
    : `[PIP] ${input.projectReference}: Dataroom submitted for review`;

  const lines = [
    `Project: ${input.projectTitle} (${input.projectReference})`,
    `Round: ${input.round}`,
    `Files uploaded in this round: ${input.fileCount}`,
  ];

  if (input.additionalFilesNote?.trim()) {
    lines.push("", "Applicant note on additional files:", input.additionalFilesNote.trim());
  }

  if (input.driveFolderUrl) {
    lines.push("", `Google Drive folder: ${input.driveFolderUrl}`);
  }

  lines.push("", `Review Dataroom in PIP: ${dataroomUrl}`);

  sendDataroomEmail({ to, subject, text: lines.join("\n") });
}

export function sendDataroomRejectedEmail(input: {
  to: string;
  projectId: string;
  projectTitle: string;
  projectReference: string;
  round: number;
  rejectedFiles: Array<{ fileName: string; reviewNote: string; replacementRequired: boolean }>;
  requestedFiles: Array<{ title: string; reason: string }>;
  generalNote?: string | null;
}) {
  const dataroomUrl = getDataroomUrl(input.projectId);
  const subject = `[PIP] ${input.projectReference}: Action required — Document re-submission (Round ${input.round})`;

  const lines = [
    `The review for "${input.projectTitle}" (${input.projectReference}) requested document updates before approval.`,
  ];

  if (input.rejectedFiles.length > 0) {
    lines.push("", "Rejected files:");
    for (const file of input.rejectedFiles) {
      const suffix = file.replacementRequired ? "" : " (no replacement required)";
      lines.push(`- ${file.fileName}${suffix}: ${file.reviewNote}`);
    }
  }

  if (input.requestedFiles.length > 0) {
    lines.push("", "Additional missing files requested:");
    for (const req of input.requestedFiles) {
      lines.push(`- ${req.title}: ${req.reason}`);
    }
  }

  if (input.generalNote?.trim()) {
    lines.push("", `General note: ${input.generalNote.trim()}`);
  }

  lines.push("", `Upload updated documents in PIP: ${dataroomUrl}`);

  sendDataroomEmail({ to: input.to, subject, text: lines.join("\n") });
}

export function sendDataroomApprovedEmail(input: {
  to: string;
  projectId: string;
  projectTitle: string;
  projectReference: string;
  round: number;
  generalNote?: string | null;
}) {
  const dataroomUrl = getDataroomUrl(input.projectId);
  const subject = `[PIP] ${input.projectReference}: Dataroom approved`;

  const lines = [
    `All Dataroom documents for "${input.projectTitle}" (${input.projectReference}) passed review in Round ${input.round}.`,
    "Document uploads are now locked to preserve the approved submission.",
  ];

  if (input.generalNote?.trim()) {
    lines.push("", `Reviewer note: ${input.generalNote.trim()}`);
  }

  lines.push("", `View Dataroom in PIP: ${dataroomUrl}`);

  sendDataroomEmail({ to: input.to, subject, text: lines.join("\n") });
}
