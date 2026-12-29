import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe("google-drive helpers", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GOOGLE_SA_EMAIL", "sa@example.iam.gserviceaccount.com");
    vi.stubEnv(
      "GOOGLE_SA_PRIVATE_KEY",
      "-----BEGIN PRIVATE KEY-----\\nAAAA\\n-----END PRIVATE KEY-----",
    );
    vi.stubEnv("GOOGLE_DRIVE_FOLDER_ID", "root-folder-id");
    vi.stubEnv("GOOGLE_DRIVE_IMPERSONATE", "impersonate@e-ducare.org");

    vi.spyOn(crypto.subtle, "importKey").mockResolvedValue({} as CryptoKey);
    vi.spyOn(crypto.subtle, "sign").mockResolvedValue(new Uint8Array([1, 2, 3]).buffer);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("escapes Drive query values and sanitizes folder display names", async () => {
    const { escapeDriveQueryValue, sanitizeDriveFolderName } = await import("@/lib/google-drive");

    expect(escapeDriveQueryValue("Children's \\ Lab")).toBe("Children\\'s \\\\ Lab");
    expect(sanitizeDriveFolderName("  Children's / Lab\n2026  ", "Fallback")).toBe(
      "Children's - Lab 2026",
    );
    expect(sanitizeDriveFolderName("   ", "Project 12345678")).toBe("Project 12345678");
  });

  it("targets Documentation for round 1 and {folderLabel}-v2 for round 2 using appProperties", async () => {
    const { findOrCreateRoundFolder } = await import("@/lib/google-drive");

    fetchMock
      // 1. OAuth token exchange
      .mockResolvedValueOnce(jsonResponse({ access_token: "tok-1", expires_in: 3600 }))
      // 2. List project folder -> not found
      .mockResolvedValueOnce(jsonResponse({ files: [] }))
      // 3. Create project folder
      .mockResolvedValueOnce(jsonResponse({ id: "proj-folder-1" }))
      // 4. List Documentation subfolder -> not found
      .mockResolvedValueOnce(jsonResponse({ files: [] }))
      // 5. Create Documentation subfolder
      .mockResolvedValueOnce(jsonResponse({ id: "docs-folder-1" }))
      // 6. Round 2: list v2 subfolder -> not found
      .mockResolvedValueOnce(jsonResponse({ files: [] }))
      // 7. Round 2: create v2 subfolder
      .mockResolvedValueOnce(jsonResponse({ id: "v2-folder-1" }));

    const r1 = await findOrCreateRoundFolder(
      "550e8400-e29b-41d4-a716-446655440000",
      1,
      "INF-2026-014",
    );
    expect(r1).toEqual({
      projectFolderId: "proj-folder-1",
      docsFolderId: "docs-folder-1",
      folderId: "docs-folder-1",
      folderName: "Documentation",
    });

    // Pass cached project + docs folder IDs for Round 2
    const r2 = await findOrCreateRoundFolder(
      "550e8400-e29b-41d4-a716-446655440000",
      2,
      "INF-2026-014",
      {
        projectFolderId: r1.projectFolderId,
        docsFolderId: r1.docsFolderId,
      },
    );
    expect(r2).toEqual({
      projectFolderId: "proj-folder-1",
      docsFolderId: "docs-folder-1",
      folderId: "v2-folder-1",
      folderName: "INF-2026-014-v2",
    });

    // Verify Round 2 list query searched by parentId + pipProjectId + pipRound (never name)
    const r2ListUrl = getRequestUrl(fetchMock.mock.calls[5][0]);
    const decodedQuery = new URL(r2ListUrl).searchParams.get("q") ?? "";
    expect(decodedQuery).toContain("'docs-folder-1' in parents");
    expect(decodedQuery).toContain("key = 'pipProjectId'");
    expect(decodedQuery).toContain("key = 'pipRound' and value = '2'");
    expect(decodedQuery).not.toContain("name =");

    // Verify cached Round 2 folder makes zero additional Drive calls
    const callCountBeforeCached = fetchMock.mock.calls.length;
    const r2Cached = await findOrCreateRoundFolder(
      "550e8400-e29b-41d4-a716-446655440000",
      2,
      "INF-2026-014",
      {
        projectFolderId: "proj-folder-1",
        docsFolderId: "docs-folder-1",
        roundFolders: { "2": "v2-folder-1" },
      },
    );
    expect(r2Cached.folderId).toBe("v2-folder-1");
    expect(fetchMock.mock.calls.length).toBe(callCountBeforeCached);
  });

  it("requests webViewLink when starting a resumable upload", async () => {
    const { startResumableUpload } = await import("@/lib/google-drive");

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ access_token: "tok-2", expires_in: 3600 }))
      .mockResolvedValueOnce(
        new Response(null, {
          status: 200,
          headers: { location: "https://www.googleapis.com/upload/session/123" },
        }),
      );

    const url = await startResumableUpload(
      { name: "Budget.xlsx", type: "application/vnd.ms-excel", size: 1024 },
      "docs-folder-1",
      "http://localhost:3000",
    );

    expect(url).toBe("https://www.googleapis.com/upload/session/123");
    const uploadRequestUrl = getRequestUrl(fetchMock.mock.calls[1][0]);
    expect(uploadRequestUrl).toContain("fields=id,name,webViewLink");
  });
});
