import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { google, type drive_v3 } from "googleapis";
import type { GoogleAuth } from "./auth";

export interface UploadedFile {
  id: string;
  viewUrl: string;
  downloadUrl: string;
  sizeBytes: number;
}

const FOLDER_MIME = "application/vnd.google-apps.folder";

/** Folders the app creates for itself, by role, with their default names. */
export const APP_FOLDERS = {
  videos: "Videos",
  "voice-samples": "Voice samples",
} as const;
export type AppFolderRole = keyof typeof APP_FOLDERS;
const APP_ROLE_KEY = "martial_role";

/** Drive query for the app's folder with `role`, in any parent. */
export function appFolderQuery(role: AppFolderRole): string {
  return [
    `mimeType = '${FOLDER_MIME}'`,
    "trashed = false",
    `appProperties has { key='${APP_ROLE_KEY}' and value='${escapeQuery(role)}' }`,
  ].join(" and ");
}

/**
 * Thin Drive gateway. Every object the bot creates carries `appProperties.video_id`,
 * which makes uploads idempotent: a retried job finds and reuses what an earlier
 * attempt already uploaded instead of creating duplicates.
 */
export class DriveGateway {
  private readonly api: drive_v3.Drive;

  constructor(private readonly auth: GoogleAuth) {
    this.api = google.drive({ version: "v3", auth });
  }

  async ensureVideoFolder(parentId: string, name: string, videoId: string): Promise<{ id: string; url: string }> {
    const existing = await this.findByAppProperty(parentId, videoId, FOLDER_MIME, null);
    if (existing) return { id: existing, url: folderUrl(existing) };
    const res = await this.api.files.create({
      requestBody: { name, mimeType: FOLDER_MIME, parents: [parentId], appProperties: { video_id: videoId } },
      fields: "id",
    });
    const id = must(res.data.id, "Drive did not return a folder id");
    return { id, url: folderUrl(id) };
  }

  /** Uploads (or replaces the content of) `name` inside `folderId` using a resumable session. */
  async upload(folderId: string, localPath: string, name: string, mimeType: string, videoId: string): Promise<UploadedFile> {
    const size = (await stat(localPath)).size;
    const existing = await this.findByAppProperty(folderId, videoId, null, name);
    const initUrl = existing
      ? `https://www.googleapis.com/upload/drive/v3/files/${existing}?uploadType=resumable&fields=id`
      : "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id";
    const metadata = existing
      ? { name }
      : { name, parents: [folderId], mimeType, appProperties: { video_id: videoId } };

    const init = await this.auth.request<unknown>({
      url: initUrl,
      method: existing ? "PATCH" : "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": mimeType,
        "X-Upload-Content-Length": String(size),
      },
      data: metadata,
    });
    const sessionUrl = headerValue(init.headers, "location");
    if (!sessionUrl) throw new Error("Drive did not return a resumable upload session URL");

    const body = await readFile(localPath);
    const put = await this.auth.request<{ id?: string }>({
      url: sessionUrl,
      method: "PUT",
      headers: { "Content-Type": mimeType, "Content-Length": String(size) },
      data: body,
      // Large videos: give the single PUT enough time on slow uplinks.
      timeout: 30 * 60 * 1000,
    });
    const id = must(put.data?.id ?? existing ?? undefined, "Drive upload returned no file id");
    return { id, viewUrl: viewUrl(id), downloadUrl: downloadUrl(id), sizeBytes: size };
  }

  /** Downloads every audio file of a folder (used for the private voice samples). */
  async downloadAudioFolder(folderId: string, destDir: string): Promise<string[]> {
    await mkdir(destDir, { recursive: true });
    const res = await this.api.files.list({
      q: `'${escapeQuery(folderId)}' in parents and trashed = false and mimeType contains 'audio/'`,
      fields: "files(id,name)",
      pageSize: 50,
    });
    const files = res.data.files ?? [];
    if (files.length === 0) throw new Error("The voice samples Drive folder has no audio files");
    const out: string[] = [];
    for (const f of files) {
      const safeName = path.basename(f.name ?? `${f.id}.mp3`).replace(/[^\w.\-]+/g, "_");
      const media = await this.api.files.get({ fileId: f.id!, alt: "media" }, { responseType: "arraybuffer" });
      const target = path.join(destDir, safeName);
      await writeFile(target, Buffer.from(media.data as ArrayBuffer));
      out.push(target);
    }
    return out;
  }

  /**
   * The app's own top-level folder for `role` ("Videos", "Voice samples"). With the
   * drive.file scope the app can only see folders it created, so it finds its folder
   * by a private app property, wherever Tural has moved it, and creates it at the
   * top of My Drive when it does not exist yet.
   */
  async ensureAppFolder(role: AppFolderRole): Promise<{ id: string; url: string; created: boolean }> {
    const res = await this.api.files.list({ q: appFolderQuery(role), fields: "files(id)", pageSize: 1, spaces: "drive" });
    const found = res.data.files?.[0]?.id;
    if (found) return { id: found, url: folderUrl(found), created: false };
    const created = await this.api.files.create({
      requestBody: { name: APP_FOLDERS[role], mimeType: FOLDER_MIME, appProperties: { [APP_ROLE_KEY]: role } },
      fields: "id",
    });
    const id = must(created.data.id, "Drive did not return a folder id");
    return { id, url: folderUrl(id), created: true };
  }

  /** Uploads a small file without app properties (voice samples). Skips files that already exist by name. */
  async uploadPlain(folderId: string, localPath: string, mimeType: string): Promise<string> {
    const name = path.basename(localPath);
    const existing = await this.api.files.list({
      q: `'${escapeQuery(folderId)}' in parents and trashed = false and name = '${escapeQuery(name)}'`,
      fields: "files(id)",
      pageSize: 1,
    });
    if (existing.data.files?.[0]?.id) return existing.data.files[0].id;
    const res = await this.api.files.create({
      requestBody: { name, parents: [folderId] },
      media: { mimeType, body: await readFile(localPath) },
      fields: "id",
    });
    return must(res.data.id, "Drive did not return a file id");
  }

  /** "Anyone with the link can view" on one file; idempotent. */
  async shareWithLink(fileId: string): Promise<void> {
    const perms = await this.api.permissions.list({ fileId, fields: "permissions(id,type,role)" });
    if (perms.data.permissions?.some((p) => p.type === "anyone")) return;
    await this.api.permissions.create({
      fileId,
      requestBody: { type: "anyone", role: "reader", allowFileDiscovery: false },
    });
  }

  private async findByAppProperty(
    parentId: string,
    videoId: string,
    mimeType: string | null,
    name: string | null,
  ): Promise<string | null> {
    const clauses = [
      `'${escapeQuery(parentId)}' in parents`,
      "trashed = false",
      `appProperties has { key='video_id' and value='${escapeQuery(videoId)}' }`,
    ];
    if (mimeType) clauses.push(`mimeType = '${escapeQuery(mimeType)}'`);
    if (name) clauses.push(`name = '${escapeQuery(name)}'`);
    const res = await this.api.files.list({ q: clauses.join(" and "), fields: "files(id)", pageSize: 1, spaces: "drive" });
    return res.data.files?.[0]?.id ?? null;
  }
}

export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;
export const viewUrl = (id: string) => `https://drive.google.com/file/d/${id}/view`;
export const downloadUrl = (id: string) => `https://drive.google.com/uc?export=download&id=${id}`;

export function escapeQuery(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function headerValue(headers: unknown, name: string): string | undefined {
  if (!headers) return undefined;
  if (typeof (headers as Headers).get === "function") return (headers as Headers).get(name) ?? undefined;
  const rec = headers as Record<string, string | string[] | undefined>;
  const v = rec[name] ?? rec[name.toLowerCase()] ?? rec[name[0]!.toUpperCase() + name.slice(1)];
  return Array.isArray(v) ? v[0] : v;
}

function must<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined || value === "") throw new Error(message);
  return value;
}
