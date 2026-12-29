import "server-only";
import { requiredEnv } from "./auth-env";

// Plain fetch and Web Crypto: Google's Node client libraries fail on Workers.
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const FILES_URL = "https://www.googleapis.com/drive/v3/files";
const UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const encodeJson = (value: object) => base64Url(new TextEncoder().encode(JSON.stringify(value)));

let cachedToken: { value: string; expiresAt: number } | undefined;

export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export function sanitizeDriveFolderName(name: string | null | undefined, fallback: string): string {
  const withoutControlChars = Array.from(name ?? "", (ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || code === 127 ? " " : ch;
  }).join("");
  const cleaned = withoutControlChars
    .replace(/[\\/]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  return cleaned || fallback;
}

export function buildDriveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

// Signs a service-account JWT and exchanges it for an access token, reused until shortly
// before it expires.
async function getAccessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;
  const pem = requiredEnv("GOOGLE_SA_PRIVATE_KEY").replace(/\\n/g, "\n");
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encodeJson({ alg: "RS256", typ: "JWT" })}.${encodeJson({
    iss: requiredEnv("GOOGLE_SA_EMAIL"),
    // The Shared Drive only admits e-ducare.org members, so the service account acts as
    // an org user through domain-wide delegation.
    sub: requiredEnv("GOOGLE_DRIVE_IMPERSONATE"),
    scope: "https://www.googleapis.com/auth/drive",
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  );

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${base64Url(new Uint8Array(signature))}`,
    }),
  });
  if (!response.ok) throw new Error(`Google token request failed: ${response.status}`);
  const { access_token, expires_in } = (await response.json()) as {
    access_token: string;
    expires_in: number;
  };
  cachedToken = { value: access_token, expiresAt: Date.now() + (expires_in - 300) * 1000 };
  return access_token;
}

async function driveFetch(url: string | URL, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${await getAccessToken()}`);
  const response = await fetch(url, { ...init, headers });
  if (!response.ok) {
    throw new Error(`Drive request failed: ${response.status} ${await response.text()}`);
  }
  return response;
}

// Finds or creates a subfolder strictly by parentId + every key/value in appProperties
// (never matching by display name so renamed folders are still found and special chars
// cannot break Drive queries).
export async function findOrCreateSubfolder({
  name,
  parentId,
  appProperties,
}: {
  name: string;
  parentId: string;
  appProperties: Record<string, string>;
}): Promise<string> {
  const propertyClauses = Object.entries(appProperties).map(
    ([key, value]) =>
      `appProperties has { key = '${escapeDriveQueryValue(key)}' and value = '${escapeDriveQueryValue(value)}' }`,
  );
  const listUrl = new URL(FILES_URL);
  listUrl.search = new URLSearchParams({
    q: [
      `'${escapeDriveQueryValue(parentId)}' in parents`,
      `mimeType = '${FOLDER_MIME_TYPE}'`,
      "trashed = false",
      ...propertyClauses,
    ].join(" and "),
    corpora: "allDrives",
    includeItemsFromAllDrives: "true",
    supportsAllDrives: "true",
    fields: "files(id)",
    pageSize: "1",
  }).toString();

  const { files } = (await (await driveFetch(listUrl)).json()) as { files?: { id: string }[] };
  const existingId = files?.[0]?.id;
  if (existingId) return existingId;

  const folder = (await (
    await driveFetch(`${FILES_URL}?supportsAllDrives=true&fields=id`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: sanitizeDriveFolderName(name, "Folder"),
        mimeType: FOLDER_MIME_TYPE,
        parents: [parentId],
        appProperties,
      }),
    })
  ).json()) as { id?: string };
  if (!folder.id) throw new Error("Drive did not return an id for the new folder.");
  return folder.id;
}

// Each project's files go in their own folder, tagged with the project id so a renamed
// folder is still found.
export async function findOrCreateProjectFolder(projectId: string, displayName?: string) {
  const rootFolderId = requiredEnv("GOOGLE_DRIVE_FOLDER_ID");
  const fallback = `Project ${projectId.length > 16 ? projectId.slice(0, 8) : projectId}`;
  return findOrCreateSubfolder({
    name: sanitizeDriveFolderName(displayName, fallback),
    parentId: rootFolderId,
    appProperties: { pipProjectId: projectId },
  });
}

export async function findOrCreateDocumentationFolder(
  projectId: string,
  displayName?: string,
  cachedProjectFolderId?: string | null,
): Promise<{ projectFolderId: string; docsFolderId: string }> {
  const projectFolderId =
    cachedProjectFolderId || (await findOrCreateProjectFolder(projectId, displayName));
  const docsFolderId = await findOrCreateSubfolder({
    name: "Documentation",
    parentId: projectFolderId,
    appProperties: { pipProjectId: projectId, pipFolderRole: "documentation" },
  });
  return { projectFolderId, docsFolderId };
}

export type CachedDriveFolders = {
  projectFolderId?: string | null;
  docsFolderId?: string | null;
  roundFolders?: Record<string, string> | null;
};

export type RoundFolderResult = {
  projectFolderId: string;
  docsFolderId: string;
  folderId: string;
  folderName: string;
};

export async function findOrCreateRoundFolder(
  projectId: string,
  round: number,
  displayName?: string,
  cached?: CachedDriveFolders,
): Promise<RoundFolderResult> {
  const fallbackLabel = `Project ${projectId.length > 16 ? projectId.slice(0, 8) : projectId}`;
  const folderLabel = sanitizeDriveFolderName(displayName, fallbackLabel);

  const projectFolderId =
    cached?.projectFolderId || (await findOrCreateProjectFolder(projectId, displayName));
  const docsFolderId =
    cached?.docsFolderId ||
    (await findOrCreateSubfolder({
      name: "Documentation",
      parentId: projectFolderId,
      appProperties: { pipProjectId: projectId, pipFolderRole: "documentation" },
    }));

  if (round <= 1) {
    return {
      projectFolderId,
      docsFolderId,
      folderId: docsFolderId,
      folderName: "Documentation",
    };
  }

  const roundFolderName = `${folderLabel}-v${round}`;
  const cachedRoundFolderId = cached?.roundFolders?.[String(round)];
  if (cachedRoundFolderId) {
    return {
      projectFolderId,
      docsFolderId,
      folderId: cachedRoundFolderId,
      folderName: roundFolderName,
    };
  }

  const folderId = await findOrCreateSubfolder({
    name: roundFolderName,
    parentId: docsFolderId,
    appProperties: { pipProjectId: projectId, pipRound: String(round) },
  });

  return {
    projectFolderId,
    docsFolderId,
    folderId,
    folderName: roundFolderName,
  };
}

// Returns a resumable session URI the browser PUTs the file bytes to, so large files
// never pass through this server. `origin` must be the page's origin: Drive only sends
// CORS headers on the session URI for the origin given here.
export async function startResumableUpload(
  file: { name: string; type: string; size: number },
  parentId: string,
  origin: string,
) {
  const response = await driveFetch(
    `${UPLOAD_URL}?uploadType=resumable&supportsAllDrives=true&fields=id,name,webViewLink`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(file.size),
        ...(file.type && { "X-Upload-Content-Type": file.type }),
        Origin: origin,
      },
      body: JSON.stringify({ name: file.name, parents: [parentId] }),
    },
  );
  const uploadUrl = response.headers.get("location");
  if (!uploadUrl) throw new Error("Drive did not return an upload session URI.");
  return uploadUrl;
}

export async function getDriveFileMetadata(
  fileId: string,
): Promise<{ id: string; name?: string; webViewLink?: string }> {
  const url = `${FILES_URL}/${encodeURIComponent(fileId)}?fields=id,name,webViewLink&supportsAllDrives=true`;
  return (await (await driveFetch(url)).json()) as {
    id: string;
    name?: string;
    webViewLink?: string;
  };
}
