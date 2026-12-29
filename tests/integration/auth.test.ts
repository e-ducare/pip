import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { getMigrations } from "better-auth/db/migration";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Message = { from: string; to: string; subject: string; text: string };
const delivery = vi.hoisted(() => ({
  queue: [] as Array<() => Promise<void>>,
  send: vi.fn<(message: Message) => Promise<unknown>>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => delivery.queue.push(task),
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: delivery.send };
  },
}));

// Never fall back to another database or load a private env file.
const databaseURL = process.env.TEST_DATABASE_URL;
const baseURL = "http://localhost:3100";
const password = "Original-test-password-123!";
const newPassword = "Replacement-test-password-456!";

describe.skipIf(!databaseURL)("Better Auth with isolated Postgres", () => {
  let auth: typeof import("@/lib/auth").auth;
  let db: Pool | undefined;

  beforeAll(async () => {
    const url = new URL(databaseURL!);
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.pathname !== "/pip_auth_test" ||
      url.search ||
      url.hash
    ) {
      throw new Error("TEST_DATABASE_URL must target local pip_auth_test without query parameters");
    }
    vi.stubEnv("BETTER_AUTH_URL", baseURL);
    vi.stubEnv("BETTER_AUTH_SECRET", "pip-integration-only-secret-at-least-32-characters");
    vi.stubEnv("RESEND_API_KEY", "re_test_never_sent");
    vi.stubEnv("RESEND_FROM_EMAIL", "PIP Test <auth@example.test>");
    vi.stubEnv("NODE_ENV", "test");
    db = new Pool({ connectionString: databaseURL, max: 2 });
    const result = await db.query("SELECT current_database() AS name");
    if (result.rows[0].name !== "pip_auth_test") {
      throw new Error("Refusing to run against a database other than pip_auth_test");
    }
    // The cloudflare:workers test stub points auth at TEST_DATABASE_URL.
    ({ auth } = await import("@/lib/auth"));
  });

  async function clean() {
    // Sessions and accounts go with their user. TRUNCATE would need every table that references it.
    await db!.query('DELETE FROM public."verification"');
    await db!.query('DELETE FROM public."user"');
  }

  beforeEach(async () => {
    await clean();
    delivery.queue.length = 0;
    delivery.send.mockReset().mockResolvedValue({ data: { id: "test-email" }, error: null });
  });

  afterAll(async () => {
    try {
      if (auth) await clean();
    } finally {
      await db?.end();
      vi.unstubAllEnvs();
    }
  });

  function request(path: string, body?: Record<string, unknown>, cookie?: string) {
    return auth.handler(
      new Request(new URL(path, `${baseURL}/api/auth/`), {
        method: body ? "POST" : "GET",
        headers: {
          origin: baseURL,
          ...(body ? { "content-type": "application/json" } : {}),
          ...(cookie ? { cookie } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
  }

  async function flush() {
    while (delivery.queue.length) await delivery.queue.shift()!();
  }

  // Better Auth disables origin checks in test mode unless explicitly configured.
  async function withOriginChecks() {
    const { betterAuth } = await import("better-auth");
    const options: import("better-auth").BetterAuthOptions = auth.options;
    return betterAuth({
      ...options,
      advanced: {
        ...options.advanced,
        disableOriginCheck: false,
        disableCSRFCheck: false,
      },
    });
  }

  function emailLink(subject: string, origin = baseURL): URL {
    const messages = delivery.send.mock.calls.map(([message]) => message);
    const message = messages.filter((message) => message.subject === subject).at(-1);
    expect(message).toBeDefined();
    const link = message!.text.match(/https?:\/\/\S+/)?.[0];
    expect(link).toBeTruthy();
    const url = new URL(link!);
    expect(url.origin).toBe(origin);
    return url;
  }

  function sessionCookie(response: Response) {
    const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]);
    expect(cookies.some((cookie) => cookie.startsWith("better-auth.session_token="))).toBe(true);
    return cookies.join("; ");
  }

  async function unverifiedUser() {
    const email = `auth-${randomUUID()}@example.test`;
    // Sign-up is closed, so create the unverified account on the server.
    await auth.api.createUser({ body: { email, password, name: "Test User" } });
    return email;
  }

  async function sendVerification(email: string) {
    expect((await request("send-verification-email", { email })).status).toBe(200);
    await flush();
  }

  async function verifiedUser() {
    const email = await unverifiedUser();
    await sendVerification(email);
    const link = emailLink("Verify your PIP email address");
    expect((await request(link.href)).status).toBeLessThan(400);
    return email;
  }

  async function signIn(email: string, value = password) {
    const response = await request("sign-in/email", { email, password: value });
    expect(response.status).toBe(200);
    return sessionCookie(response);
  }

  async function resetToken(email: string) {
    const response = await request("request-password-reset", {
      email,
      redirectTo: `${baseURL}/auth/reset-password`,
    });
    expect(response.status).toBe(200);
    await flush();
    const link = emailLink("Reset your PIP password");
    const callback = await request(link.href);
    expect(callback.status).toBe(302);
    const token = new URL(callback.headers.get("location")!).searchParams.get("token");
    expect(token).toBeTruthy();
    return token!;
  }

  it("requires email verification, then creates and revokes a cookie session", async () => {
    const email = await unverifiedUser();
    const denied = await request("sign-in/email", { email, password });
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
    await flush();
    // The denied sign-in does not send a link.
    expect(delivery.send).not.toHaveBeenCalled();
    await sendVerification(email);
    expect(delivery.send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        to: email,
        from: "PIP Test <auth@example.test>",
      }),
    );
    const verified = await request(emailLink("Verify your PIP email address").href);
    expect(verified.status).toBeLessThan(400);
    const verifiedSession = await request("get-session", undefined, sessionCookie(verified));
    expect(await verifiedSession.json()).toMatchObject({ user: { email, emailVerified: true } });
    const cookie = await signIn(email);
    const session = await request("get-session", undefined, cookie);
    expect(await session.json()).toMatchObject({ user: { email, emailVerified: true } });
    expect((await request("sign-out", {}, cookie)).status).toBe(200);
    expect(await (await request("get-session", undefined, cookie)).json()).toBeNull();
  });

  it("rejects sign-up", async () => {
    const email = `auth-${randomUUID()}@e-ducare.org`;
    const response = await request("sign-up/email", { email, password, name: "Test User" });
    expect(response.status).toBe(400);
    const { rowCount } = await db!.query('SELECT 1 FROM public."user"');
    expect(rowCount).toBe(0);
  });

  it("returns identical reset responses for known and unknown accounts", async () => {
    const email = await verifiedUser();
    delivery.send.mockClear();
    const unknown = await request("request-password-reset", { email: "missing@example.test" });
    await flush();
    expect(delivery.send).not.toHaveBeenCalled();
    const known = await request("request-password-reset", { email });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(known.status);
    expect(await unknown.json()).toEqual(await known.json());
    expect(delivery.send).not.toHaveBeenCalled();
    await flush();
    expect(delivery.send).toHaveBeenCalledTimes(1);
  });

  it("resets a password once, revokes existing sessions, and signs in", async () => {
    const email = await verifiedUser();
    const cookies = [await signIn(email), await signIn(email)];
    const token = await resetToken(email);
    const response = await request("reset-password", { token, newPassword });
    expect(response.status).toBe(200);
    const resetSession = await request("get-session", undefined, sessionCookie(response));
    expect(await response.json()).toMatchObject({ status: true });
    expect(await resetSession.json()).toMatchObject({ user: { email } });
    const reused = await request("reset-password", { token, newPassword: password });
    expect(reused.status).toBe(400);
    expect(await reused.json()).toMatchObject({ code: "INVALID_TOKEN" });
    for (const cookie of cookies) {
      expect(await (await request("get-session", undefined, cookie)).json()).toBeNull();
    }
    expect((await request("sign-in/email", { email, password })).status).toBe(401);
    const cookie = await signIn(email, newPassword);
    expect(await (await request("get-session", undefined, cookie)).json()).toMatchObject({
      user: { email },
    });
  });

  it("verifies the email of an unverified user who resets their password", async () => {
    const email = await unverifiedUser();
    const token = await resetToken(email);
    const response = await request("reset-password", { token, newPassword });
    expect(response.status).toBe(200);
    const session = await request("get-session", undefined, sessionCookie(response));
    expect(await session.json()).toMatchObject({ user: { email, emailVerified: true } });
    await signIn(email, newPassword);
  });

  it("rejects invalid and expired reset tokens without changing the password", async () => {
    const email = await verifiedUser();
    const token = await resetToken(email);
    const result = await db!.query(
      'UPDATE public."verification" SET "expiresAt" = CURRENT_TIMESTAMP - INTERVAL \'1 hour\' WHERE identifier = $1',
      [`reset-password:${token}`],
    );
    expect(result.rowCount).toBe(1);
    for (const candidate of ["invalid-reset-token", token]) {
      const response = await request("reset-password", { token: candidate, newPassword });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: "INVALID_TOKEN" });
      expect(response.headers.getSetCookie()).toEqual([]);
    }
    await signIn(email);
    expect((await request("sign-in/email", { email, password: newPassword })).status).toBe(401);
  });

  it("rejects untrusted reset and verification redirect URLs", async () => {
    const securedAuth = await withOriginChecks();
    function secureRequest(path: string, body?: Record<string, unknown>) {
      return securedAuth.handler(
        new Request(new URL(path, `${baseURL}/api/auth/`), {
          method: body ? "POST" : "GET",
          headers: {
            origin: baseURL,
            ...(body ? { "content-type": "application/json" } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        }),
      );
    }

    const email = await unverifiedUser();
    await sendVerification(email);
    const link = emailLink("Verify your PIP email address");
    delivery.send.mockClear();
    const reset = await secureRequest("request-password-reset", {
      email,
      redirectTo: "https://untrusted.example/reset",
    });
    expect(reset.status).toBe(403);
    expect(reset.headers.get("location")).toBeNull();
    await flush();
    expect(delivery.send).not.toHaveBeenCalled();

    const allowed = await secureRequest("request-password-reset", {
      email,
      redirectTo: `${baseURL}/auth/reset-password`,
    });
    expect(allowed.status).toBe(200);
    await flush();
    const resetLink = emailLink("Reset your PIP password");
    const trustedCallback = await secureRequest(resetLink.href);
    expect(trustedCallback.status).toBe(302);
    expect(new URL(trustedCallback.headers.get("location")!).origin).toBe(baseURL);
    resetLink.searchParams.set("callbackURL", "https://untrusted.example/reset");
    const resetCallback = await secureRequest(resetLink.href);
    expect(resetCallback.status).toBe(403);
    expect(await resetCallback.json()).toMatchObject({ code: "INVALID_CALLBACK_URL" });
    expect(resetCallback.headers.get("location")).toBeNull();

    link.searchParams.set("callbackURL", "https://untrusted.example/verified");
    const verification = await secureRequest(link.href);
    expect(verification.status).toBe(403);
    expect(await verification.json()).toMatchObject({ code: "INVALID_CALLBACK_URL" });
    expect(verification.headers.get("location")).toBeNull();
  });

  it("serves Worker Previews from their own origin and rejects other hosts", async () => {
    const securedAuth = await withOriginChecks();
    const email = await unverifiedUser();
    function verifyFrom(origin: string) {
      return securedAuth.handler(
        new Request(new URL("send-verification-email", `${origin}/api/auth/`), {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify({ email }),
        }),
      );
    }

    // Any branch name matches the "*-pip.e-ducare-org.workers.dev" pattern.
    const preview = "https://some-branch-pip.e-ducare-org.workers.dev";
    expect((await verifyFrom(preview)).status).toBe(200);
    await flush();
    emailLink("Verify your PIP email address", preview);

    // Custom-domain subdomains match the "*.pip.e-ducare.org" pattern.
    const subdomain = "https://admin.pip.e-ducare.org";
    expect((await verifyFrom(subdomain)).status).toBe(200);
    await flush();
    emailLink("Verify your PIP email address", subdomain);

    // An unknown host never reaches the email link, and cannot sign in.
    const untrusted = "https://pip.untrusted.example";
    delivery.send.mockClear();
    await verifyFrom(untrusted);
    await flush();
    emailLink("Verify your PIP email address", baseURL);
    const denied = await securedAuth.handler(
      new Request(`${untrusted}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { origin: untrusted, "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      }),
    );
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ code: "INVALID_ORIGIN" });
  });

  it("matches the schema required by the runtime auth configuration", async () => {
    const migration = await getMigrations(auth.options);
    expect(migration.toBeCreated).toHaveLength(0);
    expect(migration.toBeAdded).toHaveLength(0);
  });

  it("enables RLS and grants no Data API role access to auth tables", async () => {
    const tables = ["user", "session", "account", "verification"];
    const result = await db!.query(
      `SELECT c.relname, c.relrowsecurity,
        has_table_privilege(r.rolname, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS table_access,
        has_any_column_privilege(r.rolname, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES') AS column_access,
        r.rolname
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       CROSS JOIN pg_roles r
       WHERE n.nspname = 'public' AND c.relname = ANY($1::text[])
         AND r.rolname IN ('anon', 'authenticated', 'service_role')`,
      [tables],
    );
    expect(result.rows).toHaveLength(12);
    for (const row of result.rows) {
      expect(row, `${row.rolname} on ${row.relname}`).toMatchObject({
        relrowsecurity: true,
        table_access: false,
        column_access: false,
      });
    }
  });
});
