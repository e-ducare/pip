import "server-only";

import { auth } from "@/lib/auth";
import { deliverAuthEmail } from "@/lib/auth-email";
import { requiredEnv } from "@/lib/auth-env";

const INVITE_DAYS = 7;

/**
 * Emails a set-password link and returns whether the email was accepted for delivery.
 *
 * The token is a Better Auth reset-password token written directly, because the expiry
 * option is global and its 1 hour is too short for an invite. The identifier format is
 * internal to Better Auth; tests/integration/admin-users.test.ts fails if it changes.
 */
export async function sendInvite(user: { id: string; email: string }): Promise<boolean> {
  const token = crypto.randomUUID();
  const { internalAdapter } = await auth.$context;
  await internalAdapter.createVerificationValue({
    identifier: `reset-password:${token}`,
    value: user.id,
    expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
  });

  const url = new URL("/auth/reset-password", requiredEnv("BETTER_AUTH_URL"));
  url.searchParams.set("token", token);
  return deliverAuthEmail({
    to: user.email,
    subject: "You're invited to PIP",
    text: `E-ducare has invited you to PIP, its app for project requests.\n\nSet your password using this link:\n\n${url.href}\n\nThe link works for ${INVITE_DAYS} days.`,
  });
}
