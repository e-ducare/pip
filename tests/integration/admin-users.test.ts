import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminUser, Role } from "@/app/protected/admin/types";

type Message = { to: string; subject: string; text: string };
const mocks = vi.hoisted(() => ({
  cookie: "",
  send: vi.fn<(message: Message) => Promise<unknown>>(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => void task() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3100", cookie: mocks.cookie }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mocks.send };
  },
}));

const databaseURL = process.env.TEST_DATABASE_URL;
const baseURL = "http://localhost:3100";
const password = "Original-test-password-123!";

describe.skipIf(!databaseURL)("Admin users and programs with isolated Postgres", () => {
  let auth: typeof import("@/lib/auth").auth;
  let users: typeof import("@/app/protected/admin/users/actions");
  let programs: typeof import("@/app/protected/admin/programs/actions");
  let listUsers: () => Promise<AdminUser[]>;
  let listPrograms: typeof import("@/app/protected/admin/programs/data").listPrograms;
  let db: Pool;
  let adminId: string;
  let adminCookie: string;

  beforeAll(async () => {
    const url = new URL(databaseURL!);
    if (
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.pathname !== "/pip_auth_test" ||
      url.search
    ) {
      throw new Error("TEST_DATABASE_URL must target local pip_auth_test without query parameters");
    }
    vi.stubEnv("BETTER_AUTH_URL", baseURL);
    vi.stubEnv("BETTER_AUTH_SECRET", "pip-integration-only-secret-at-least-32-characters");
    vi.stubEnv("RESEND_API_KEY", "re_test_never_sent");
    vi.stubEnv("RESEND_FROM_EMAIL", "PIP Test <auth@example.test>");
    db = new Pool({ connectionString: databaseURL, max: 2 });
    ({ auth } = await import("@/lib/auth"));
    users = await import("@/app/protected/admin/users/actions");
    programs = await import("@/app/protected/admin/programs/actions");
    ({ listUsers } = await import("@/app/protected/admin/users/data"));
    ({ listPrograms } = await import("@/app/protected/admin/programs/data"));
  });

  async function clean() {
    await db.query("DELETE FROM public.programs");
    await db.query('DELETE FROM public."verification"');
    await db.query('DELETE FROM public."user"');
  }

  function request(path: string, body: Record<string, unknown>, cookie = "") {
    return auth.handler(
      new Request(`${baseURL}/api/auth/${path}`, {
        method: "POST",
        headers: { origin: baseURL, "content-type": "application/json", cookie },
        body: JSON.stringify(body),
      }),
    );
  }

  const signIn = (email: string) => request("sign-in/email", { email, password });

  const cookieOf = (response: Response) =>
    response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; ");

  async function activeUser(email: string, role: Role[]) {
    const { user } = await auth.api.createUser({
      body: { email, password, name: email, role, data: { emailVerified: true } },
    });
    return user.id;
  }

  function inviteToken() {
    const link = mocks.send.mock.calls.at(-1)![0].text.match(/https?:\/\/\S+/)![0];
    const url = new URL(link);
    expect(url.origin + url.pathname).toBe(`${baseURL}/auth/reset-password`);
    return url.searchParams.get("token")!;
  }

  const findUser = async (email: string) =>
    (await listUsers()).find((user) => user.email === email);

  beforeEach(async () => {
    await clean();
    mocks.send.mockReset().mockResolvedValue({ data: { id: "test-email" }, error: null });
    adminId = await activeUser("admin@e-ducare.org", ["admin"]);
    adminCookie = cookieOf(await signIn("admin@e-ducare.org"));
    mocks.cookie = adminCookie;
  });

  afterAll(async () => {
    if (db) {
      await clean();
      await db.end();
    }
    vi.unstubAllEnvs();
  });

  it("invites a user, who sets a password and logs in", async () => {
    expect(
      await users.inviteUser({ name: " New User ", email: "New@E-ducare.org", roles: ["board"] }),
    ).toEqual({ ok: true });
    expect(await findUser("new@e-ducare.org")).toMatchObject({
      name: "New User",
      status: "invite_pending",
      roles: ["board"],
    });
    expect((await signIn("new@e-ducare.org")).status).toBe(401);

    const { rows } = await db.query(
      `SELECT "expiresAt" > now() + interval '6 days 23 hours' AS long FROM public."verification"`,
    );
    expect(rows).toEqual([{ long: true }]);

    const reset = await request("reset-password", { token: inviteToken(), newPassword: password });
    expect(reset.status).toBe(200);
    expect(await findUser("new@e-ducare.org")).toMatchObject({ status: "active" });
    expect((await signIn("new@e-ducare.org")).status).toBe(200);
    expect(await users.resendInvite((await findUser("new@e-ducare.org"))!.id)).toMatchObject({
      ok: false,
    });
  });

  it("rejects other email domains, duplicates and unknown roles", async () => {
    const invite = (email: string, roles: Role[] = []) =>
      users.inviteUser({ name: "Someone", email, roles });
    for (const email of ["a@example.org", "a@e-ducare.org.example.org", "a@x@e-ducare.org"]) {
      expect(await invite(email)).toMatchObject({ ok: false });
    }
    expect(await invite("ADMIN@e-ducare.org")).toMatchObject({ ok: false });
    expect(await invite("a@e-ducare.org", ["owner" as Role])).toMatchObject({ ok: false });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(await listUsers()).toHaveLength(1);
  });

  it("keeps the user and reports a failed invite email, then resends", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.send.mockResolvedValueOnce({ error: { name: "rate_limit", statusCode: 429 } });
    expect(
      await users.inviteUser({ name: "New", email: "new@e-ducare.org", roles: [] }),
    ).toMatchObject({ ok: false });
    const user = (await findUser("new@e-ducare.org"))!;
    expect(user).toMatchObject({ status: "invite_pending", roles: [] });
    expect(await users.resendInvite(user.id)).toEqual({ ok: true });
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it("signs out a removed user and lets them back in once restored", async () => {
    const id = await activeUser("member@e-ducare.org", []);
    const cookie = cookieOf(await signIn("member@e-ducare.org"));
    expect(await users.removeUser(id)).toEqual({ ok: true });
    expect(await findUser("member@e-ducare.org")).toMatchObject({ status: "removed" });
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
    expect((await signIn("member@e-ducare.org")).status).toBe(403);
    expect(await users.restoreUser(id)).toEqual({ ok: true });
    expect((await signIn("member@e-ducare.org")).status).toBe(200);
  });

  it("changes roles, but not away from your own admin role", async () => {
    const id = await activeUser("member@e-ducare.org", []);
    expect(await users.setRoles(id, ["admin", "board"])).toEqual({ ok: true });
    expect((await findUser("member@e-ducare.org"))!.roles).toEqual(["admin", "board"]);
    expect(await users.setRoles(id, [])).toEqual({ ok: true });
    expect((await findUser("member@e-ducare.org"))!.roles).toEqual([]);

    expect(await users.setRoles(adminId, ["board"])).toMatchObject({ ok: false });
    expect(await users.removeUser(adminId)).toMatchObject({ ok: false });
    expect(await findUser("admin@e-ducare.org")).toMatchObject({
      status: "active",
      roles: ["admin"],
    });
  });

  it("refuses everyone who is not an admin", async () => {
    await activeUser("board@e-ducare.org", ["board"]);
    await activeUser("pm@e-ducare.org", ["program_manager"]);
    const boardCookie = cookieOf(await signIn("board@e-ducare.org"));
    const pmCookie = cookieOf(await signIn("pm@e-ducare.org"));
    for (const cookie of [boardCookie, pmCookie, ""]) {
      mocks.cookie = cookie;
      const results = [
        await users.inviteUser({ name: "New", email: "new@e-ducare.org", roles: ["admin"] }),
        await users.setRoles(adminId, []),
        await users.resendInvite(adminId),
        await users.removeUser(adminId),
        await users.restoreUser(adminId),
        await programs.saveProgram({ name: "Program", manager: { userId: adminId } }),
        await programs.deleteProgram(crypto.randomUUID()),
      ];
      for (const result of results) expect(result.ok).toBe(false);
      await expect(listUsers()).rejects.toThrow("NOT_FOUND");
      await expect(listPrograms()).rejects.toThrow("NOT_FOUND");
    }
  });

  it("does not expose user changes on Better Auth's own admin API", async () => {
    for (const path of ["set-role", "create-user", "ban-user", "unban-user"]) {
      expect((await request(`admin/${path}`, { userId: adminId }, adminCookie)).status).toBe(404);
    }
    for (const path of ["remove-user", "impersonate-user"]) {
      const id = await activeUser(`${path}@e-ducare.org`, []);
      expect((await request(`admin/${path}`, { userId: id }, adminCookie)).status).toBe(403);
    }
  });

  it("replaces the first program manager and keeps the others", async () => {
    const first = await activeUser("first@e-ducare.org", ["program_manager"]);
    const second = await activeUser("second@e-ducare.org", ["program_manager"]);
    const third = await activeUser("third@e-ducare.org", ["program_manager"]);
    const { listAvailableManagers } = await import("@/app/protected/admin/programs/data");
    const emails = async () => (await listPrograms())[0]?.managers.map(({ email }) => email);

    expect(
      (await listAvailableManagers()).map(({ email }) => email).sort(),
    ).toEqual(["first@e-ducare.org", "second@e-ducare.org", "third@e-ducare.org"]);
    expect(await programs.saveProgram({ name: "Rejected", manager: { userId: adminId } })).toMatchObject(
      { ok: false },
    );

    expect(await programs.saveProgram({ name: "One", manager: { userId: first } })).toEqual({
      ok: true,
    });
    const { id } = (await listPrograms())[0]!;
    await db.query("INSERT INTO public.program_managers (program_id, user_id) VALUES ($1, $2)", [
      id,
      second,
    ]);
    expect(await emails()).toEqual(["first@e-ducare.org", "second@e-ducare.org"]);

    await programs.saveProgram({ id, name: "Renamed", manager: { userId: first } });
    expect(await emails()).toEqual(["first@e-ducare.org", "second@e-ducare.org"]);
    await programs.saveProgram({ id, name: "Renamed", manager: { userId: third } });
    expect(await emails()).toEqual(["third@e-ducare.org", "second@e-ducare.org"]);
    await programs.saveProgram({ id, name: "Renamed", manager: { userId: second } });
    expect(await emails()).toEqual(["second@e-ducare.org"]);
    expect(await programs.deleteProgram(id)).toEqual({ ok: true });
    expect(await listPrograms()).toEqual([]);
  });
});
