import type {
  CreateCommentInput,
  DriveBackend,
  DriveUser,
  FolderContents,
  FolderItem,
  StorageQuota,
  TrackComment,
  TrackItem,
  TrackVersion,
  VersionMetaMap,
} from '../types/tunebox';
import { decodeCommentContent, encodeCommentContent } from '../utils/comments';
import { resizeCoverImage } from '../utils/coverArt';
import { inferAudioMimeType, isAudioFile } from '../utils/format';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const META_REGEX = /<!--tunebox-meta:([\s\S]*?)-->/;
const CLIENT_ID_STORAGE_KEY = 'tunebox_google_client_id';
const SESSION_STORAGE_KEY = 'tunebox_session_v1';
const COVERS_FOLDER_NAME = '.Tunebox Covers';
const COMMENT_FIELDS =
  'id,content,author(displayName,photoLink),createdTime,modifiedTime,resolved,deleted';

export type StoredSession =
  | { mode: 'demo' }
  | {
      mode: 'google-drive';
      accessToken: string;
      expiresAt: number;
      emailHint?: string;
    };

export function loadSavedSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (parsed.mode === 'demo') {
      return { mode: 'demo' };
    }
    if (
      parsed.mode === 'google-drive' &&
      typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 0 &&
      typeof parsed.expiresAt === 'number'
    ) {
      return {
        mode: 'google-drive',
        accessToken: parsed.accessToken,
        expiresAt: parsed.expiresAt,
        emailHint: typeof parsed.emailHint === 'string' ? parsed.emailHint : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveDemoSession(): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ mode: 'demo' }));
  } catch {
    // ignore storage errors
  }
}

export function saveGoogleSession(
  accessToken: string,
  expiresAt: number,
  emailHint?: string
): void {
  try {
    const existing = loadSavedSession();
    const resolvedHint =
      emailHint ?? (existing?.mode === 'google-drive' ? existing.emailHint : undefined);
    const payload: StoredSession = {
      mode: 'google-drive',
      accessToken,
      expiresAt,
      ...(resolvedHint ? { emailHint: resolvedHint } : {}),
    };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function updateSavedSessionEmailHint(email: string): void {
  try {
    const existing = loadSavedSession();
    if (existing?.mode === 'google-drive' && existing.emailHint !== email) {
      saveGoogleSession(existing.accessToken, existing.expiresAt, email);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearSavedSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

interface GoogleIdentityNamespace {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        hint?: string;
        callback: (response: {
          access_token?: string;
          expires_in?: number;
          error?: string;
          error_description?: string;
        }) => void;
        error_callback?: (error: { type?: string; message?: string }) => void;
      }) => GoogleTokenClient;
      revoke?: (token: string, done?: () => void) => void;
    };
  };
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
  description?: string;
  appProperties?: Record<string, string>;
}

interface RawRevision {
  id: string;
  modifiedTime?: string;
  size?: string;
  originalFilename?: string;
  keepForever?: boolean;
  mimeType?: string;
}

interface RawDriveComment {
  id: string;
  content?: string;
  author?: {
    displayName?: string;
    photoLink?: string;
  };
  createdTime?: string;
  modifiedTime?: string;
  resolved?: boolean;
  deleted?: boolean;
}

export function getSavedGoogleClientId(): string {
  const envId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
  if (envId) return envId;
  try {
    return localStorage.getItem(CLIENT_ID_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveGoogleClientId(clientId: string): void {
  try {
    const trimmed = clientId.trim();
    if (trimmed) {
      localStorage.setItem(CLIENT_ID_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function ensureGsiLoaded(timeoutMs = 5000): Promise<GoogleIdentityNamespace> {
  const getG = () => (window as unknown as { google?: GoogleIdentityNamespace }).google;
  const existing = getG();
  if (existing?.accounts?.oauth2) {
    return existing;
  }

  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = window.setInterval(() => {
      const g = getG();
      if (g?.accounts?.oauth2) {
        window.clearInterval(timer);
        resolve(g);
        return;
      }
      if (Date.now() - start >= timeoutMs) {
        window.clearInterval(timer);
        reject(
          new Error(
            'Google Identity Services konnten nicht geladen werden. Bitte Internetverbindung oder Ad-Blocker prüfen und Seite neu laden.'
          )
        );
      }
    }, 100);
  });
}

export async function requestGoogleAccessToken(
  clientId: string,
  prompt: '' | 'consent' | 'select_account' = 'consent',
  hint?: string
): Promise<{ accessToken: string; expiresAt: number }> {
  const cleanId = clientId.trim();
  if (!cleanId) {
    throw new Error('Bitte füge zuerst deine Google OAuth 2.0 Client-ID im Setup-Feld ein.');
  }
  if (!cleanId.endsWith('.apps.googleusercontent.com')) {
    throw new Error(
      'Ungültiges Format: Bitte die Google Client-ID (endet auf .apps.googleusercontent.com) einfügen, nicht das Client Secret.'
    );
  }

  const g = await ensureGsiLoaded();
  const originLabel =
    typeof window !== 'undefined' ? window.location.origin : 'diese Seite';

  return new Promise((resolve, reject) => {
    let settled = false;
    const finishError = (msg: string) => {
      if (settled) return;
      settled = true;
      reject(new Error(msg));
    };

    try {
      const client = g.accounts!.oauth2!.initTokenClient({
        client_id: cleanId,
        scope: DRIVE_SCOPE,
        ...(hint ? { hint } : {}),
        callback: (resp) => {
          if (settled) return;
          if (resp.error || !resp.access_token) {
            finishError(
              resp.error_description || resp.error || 'Google-Anmeldung wurde abgebrochen.'
            );
            return;
          }
          settled = true;
          const expiresInMs = (resp.expires_in ?? 3500) * 1000;
          resolve({
            accessToken: resp.access_token,
            expiresAt: Date.now() + expiresInMs - 60_000,
          });
        },
        error_callback: (err) => {
          if (err?.type === 'popup_failed_to_open') {
            finishError(
              `Das Google-Login-Popup wurde vom Browser blockiert. Bitte Popups für ${originLabel} erlauben oder die Seite direkt in Chrome/Edge öffnen.`
            );
          } else if (err?.type === 'popup_closed') {
            finishError(
              'Das Google-Login-Fenster wurde geschlossen, bevor die Anmeldung abgeschlossen war.'
            );
          } else {
            finishError(err?.message || 'Google-Login-Fenster konnte nicht geöffnet werden.');
          }
        },
      });
      client.requestAccessToken({ prompt, ...(hint ? { hint } : {}) });
    } catch (err) {
      finishError(
        err instanceof Error ? err.message : 'Google OAuth konnte nicht gestartet werden.'
      );
    }
  });
}

export function revokeGoogleToken(token: string): void {
  const g = (window as unknown as { google?: GoogleIdentityNamespace }).google;
  g?.accounts?.oauth2?.revoke?.(token);
}

export interface ServerSessionResult {
  available: boolean;
  configured: boolean;
  authenticated: boolean;
  expired?: boolean;
  accessToken?: string;
  expiresAt?: number;
  user?: {
    email?: string;
    displayName?: string;
    photoLink?: string;
  };
}

export async function fetchServerSession(): Promise<ServerSessionResult> {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { available: false, configured: false, authenticated: false };
    }
    const data = (await res.json()) as Partial<ServerSessionResult>;
    return {
      available: true,
      configured: Boolean(data.configured),
      authenticated: Boolean(data.authenticated),
      expired: Boolean(data.expired),
      accessToken: typeof data.accessToken === 'string' ? data.accessToken : undefined,
      expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : undefined,
      user: data.user,
    };
  } catch {
    return { available: false, configured: false, authenticated: false };
  }
}

export async function refreshServerSession(): Promise<{
  accessToken: string;
  expiresAt: number;
}> {
  const res = await fetch('/api/auth/session', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Auth-Server nicht erreichbar.');
  }
  const data = (await res.json()) as Partial<ServerSessionResult> & { error?: string };
  if (!res.ok || !data.authenticated || !data.accessToken || !data.expiresAt) {
    throw new Error(
      data.error || 'Deine Google-Sitzung ist abgelaufen. Bitte melde dich erneut an.'
    );
  }
  return {
    accessToken: data.accessToken,
    expiresAt: data.expiresAt,
  };
}

export async function logoutServerSession(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    // ignore network errors during logout
  }
}

export function startServerGoogleLogin(): void {
  window.location.assign('/api/auth/login');
}

function parseVersionMeta(description?: string): VersionMetaMap {
  if (!description) return {};
  const match = description.match(META_REGEX);
  if (!match) return {};
  try {
    const parsed = JSON.parse(match[1]);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function buildDescriptionWithMeta(existingDescription: string | undefined, meta: VersionMetaMap): string {
  const cleaned = (existingDescription ?? '').replace(META_REGEX, '').trim();
  const block = `<!--tunebox-meta:${JSON.stringify(meta)}-->`;
  return cleaned ? `${cleaned}\n\n${block}` : block;
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export interface GoogleDriveBackendOptions {
  emailHint?: string;
  refreshTokenFn?: () => Promise<{ accessToken: string; expiresAt: number }>;
  onTokenRefreshed?: (token: string, expiresAt: number) => void;
  onSessionExpired?: () => void;
}

export class GoogleDriveBackend implements DriveBackend {
  readonly mode = 'google-drive' as const;
  private accessToken: string;
  private expiresAt: number;
  private clientId: string;
  private emailHint?: string;
  private refreshTokenFn?: () => Promise<{ accessToken: string; expiresAt: number }>;
  private onTokenRefreshed?: (token: string, expiresAt: number) => void;
  private onSessionExpired?: () => void;
  private refreshPromise: Promise<string> | null = null;
  private rootFolderId: string | null = null;
  private coversFolderId: string | null = null;
  private blobCache = new Map<string, Blob>();
  private coverCache = new Map<string, Blob>();
  private revisionCountCache = new Map<string, number>();

  constructor(
    accessToken: string,
    expiresAt: number,
    clientId: string,
    options: GoogleDriveBackendOptions = {}
  ) {
    this.accessToken = accessToken;
    this.expiresAt = expiresAt;
    this.clientId = clientId;
    this.emailHint = options.emailHint;
    this.refreshTokenFn = options.refreshTokenFn;
    this.onTokenRefreshed = options.onTokenRefreshed;
    this.onSessionExpired = options.onSessionExpired;
  }

  private async refreshSilently(): Promise<string> {
    if (this.refreshPromise) return this.refreshPromise;
    const doRefresh = this.refreshTokenFn
      ? this.refreshTokenFn()
      : requestGoogleAccessToken(this.clientId, '', this.emailHint);
    this.refreshPromise = doRefresh
      .then((refreshed) => {
        this.accessToken = refreshed.accessToken;
        this.expiresAt = refreshed.expiresAt;
        this.onTokenRefreshed?.(refreshed.accessToken, refreshed.expiresAt);
        return this.accessToken;
      })
      .catch((err) => {
        this.onSessionExpired?.();
        throw err;
      })
      .finally(() => {
        this.refreshPromise = null;
      });
    return this.refreshPromise;
  }

  private async ensureValidToken(): Promise<string> {
    if (Date.now() < this.expiresAt) {
      return this.accessToken;
    }
    return this.refreshSilently();
  }

  private async driveFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
    const token = await this.ensureValidToken();
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(url, { ...init, headers });
    if (res.status === 401) {
      const nextToken = await this.refreshSilently();
      headers.set('Authorization', `Bearer ${nextToken}`);
      const retry = await fetch(url, { ...init, headers });
      if (!retry.ok) {
        const text = await retry.text();
        throw new Error(`Google Drive API Fehler (${retry.status}): ${text}`);
      }
      if (retry.status === 204) return undefined as T;
      return (await retry.json()) as T;
    }

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Google Drive API Fehler (${res.status}): ${text}`);
    }

    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  async getRootFolderId(): Promise<string> {
    if (this.rootFolderId) return this.rootFolderId;

    const q = encodeURIComponent(
      `name = '${escapeDriveQuery('Tunebox')}' and mimeType = '${FOLDER_MIME}' and 'root' in parents and trashed = false`
    );
    const data = await this.driveFetch<{ files: RawDriveFile[] }>(
      `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&pageSize=5`
    );

    if (data.files.length > 0) {
      this.rootFolderId = data.files[0].id;
      return this.rootFolderId;
    }

    const created = await this.driveFetch<RawDriveFile>(`${DRIVE_API_BASE}/files?fields=id,name`, {
      method: 'POST',
      body: JSON.stringify({
        name: 'Tunebox',
        mimeType: FOLDER_MIME,
        parents: ['root'],
        description: 'Tunebox Music Manager Root-Ordner',
      }),
    });

    this.rootFolderId = created.id;
    return this.rootFolderId;
  }

  async getAccountInfo(): Promise<{ user: DriveUser; quota: StorageQuota }> {
    const data = await this.driveFetch<{
      user: { displayName?: string; emailAddress?: string; photoLink?: string };
      storageQuota?: { usage?: string; limit?: string };
    }>(`${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress,photoLink),storageQuota(usage,limit)`);

    const email = data.user.emailAddress ?? '';
    if (email) {
      this.emailHint = email;
      updateSavedSessionEmailHint(email);
    }

    return {
      user: {
        displayName: data.user.displayName ?? 'Google Drive Nutzer',
        emailAddress: email,
        photoLink: data.user.photoLink,
      },
      quota: {
        usage: Number(data.storageQuota?.usage ?? 0),
        limit: Number(data.storageQuota?.limit ?? 15 * 1024 ** 3),
      },
    };
  }

  async listAllFolders(): Promise<FolderItem[]> {
    const rootId = await this.getRootFolderId();
    const allFolders: RawDriveFile[] = [];
    let pageToken: string | undefined;

    do {
      const q = encodeURIComponent(`mimeType = '${FOLDER_MIME}' and trashed = false`);
      const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const res = await this.driveFetch<{ files: RawDriveFile[]; nextPageToken?: string }>(
        `${DRIVE_API_BASE}/files?q=${q}&fields=nextPageToken,files(id,name,parents,modifiedTime,createdTime)&pageSize=1000${tokenParam}`
      );
      allFolders.push(...res.files);
      pageToken = res.nextPageToken;
    } while (pageToken);

    // Filter to folders that are descendants of rootId
    const byParent = new Map<string, RawDriveFile[]>();
    for (const f of allFolders) {
      const pid = f.parents?.[0];
      if (!pid) continue;
      const list = byParent.get(pid) ?? [];
      list.push(f);
      byParent.set(pid, list);
    }

    const result: FolderItem[] = [];
    const queue: string[] = [rootId];
    const visited = new Set<string>([rootId]);

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const children = byParent.get(currentId) ?? [];
      children.sort((a, b) => a.name.localeCompare(b.name, 'de'));
      for (const child of children) {
        if (visited.has(child.id)) continue;
        if (currentId === rootId && child.name === COVERS_FOLDER_NAME) continue;
        visited.add(child.id);
        result.push({
          id: child.id,
          name: child.name,
          parentId: currentId,
          modifiedTime: child.modifiedTime ?? new Date().toISOString(),
          createdTime: child.createdTime ?? new Date().toISOString(),
        });
        queue.push(child.id);
      }
    }

    return result;
  }

  async listFolderContents(folderId: string): Promise<FolderContents> {
    const q = encodeURIComponent(`'${escapeDriveQuery(folderId)}' in parents and trashed = false`);
    const fields =
      'files(id,name,mimeType,parents,size,modifiedTime,createdTime,description,appProperties)';
    const res = await this.driveFetch<{ files: RawDriveFile[] }>(
      `${DRIVE_API_BASE}/files?q=${q}&fields=${encodeURIComponent(fields)}&pageSize=1000`
    );

    const folders: FolderItem[] = [];
    const rawTracks: RawDriveFile[] = [];

    for (const item of res.files) {
      if (item.mimeType === FOLDER_MIME) {
        if (item.name === COVERS_FOLDER_NAME) continue;
        folders.push({
          id: item.id,
          name: item.name,
          parentId: folderId,
          modifiedTime: item.modifiedTime ?? new Date().toISOString(),
          createdTime: item.createdTime ?? new Date().toISOString(),
        });
      } else if (isAudioFile(item.name, item.mimeType)) {
        rawTracks.push(item);
      }
    }

    folders.sort((a, b) => a.name.localeCompare(b.name, 'de'));

    // Fetch revision counts in bounded parallel batches for tracks not yet cached
    await Promise.all(
      rawTracks.map(async (file) => {
        if (!this.revisionCountCache.has(file.id)) {
          try {
            const revs = await this.driveFetch<{ revisions: RawRevision[] }>(
              `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/revisions?fields=revisions(id)`
            );
            this.revisionCountCache.set(file.id, Math.max(1, revs.revisions.length));
          } catch {
            this.revisionCountCache.set(file.id, 1);
          }
        }
      })
    );

    const tracks: TrackItem[] = rawTracks.map((file, idx) => {
      const orderStr = file.appProperties?.tuneboxOrder;
      const sortOrder = orderStr !== undefined && !Number.isNaN(Number(orderStr))
        ? Number(orderStr)
        : 10_000 + idx;
      const bpmStr = file.appProperties?.tuneboxBpm;
      const parsedBpm =
        bpmStr && !Number.isNaN(Number(bpmStr)) && Number(bpmStr) > 0 ? Number(bpmStr) : null;
      const musicalKey = file.appProperties?.tuneboxKey || '';
      const title = file.appProperties?.tuneboxTitle || '';
      const coverFileId = file.appProperties?.tuneboxCoverId || null;

      return {
        id: file.id,
        name: file.name,
        title,
        parentId: folderId,
        mimeType: file.mimeType || inferAudioMimeType({ name: file.name, type: '' } as File),
        size: Number(file.size ?? 0),
        modifiedTime: file.modifiedTime ?? new Date().toISOString(),
        createdTime: file.createdTime ?? new Date().toISOString(),
        versionCount: this.revisionCountCache.get(file.id) ?? 1,
        sortOrder,
        versionMeta: parseVersionMeta(file.description),
        musicalKey,
        bpm: parsedBpm,
        coverFileId,
      };
    });

    tracks.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'de'));

    return { folders, tracks };
  }

  async createFolder(name: string, parentId: string): Promise<FolderItem> {
    const created = await this.driveFetch<RawDriveFile>(
      `${DRIVE_API_BASE}/files?fields=id,name,parents,modifiedTime,createdTime`,
      {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          mimeType: FOLDER_MIME,
          parents: [parentId],
        }),
      }
    );

    return {
      id: created.id,
      name: created.name,
      parentId,
      modifiedTime: created.modifiedTime ?? new Date().toISOString(),
      createdTime: created.createdTime ?? new Date().toISOString(),
    };
  }

  async renameItem(id: string, newName: string): Promise<void> {
    await this.driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(id)}?fields=id,name`, {
      method: 'PATCH',
      body: JSON.stringify({ name: newName.trim() }),
    });
  }

  async moveItem(id: string, oldParentId: string, newParentId: string): Promise<void> {
    if (oldParentId === newParentId) return;
    await this.driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(id)}?addParents=${encodeURIComponent(newParentId)}&removeParents=${encodeURIComponent(oldParentId)}&fields=id,parents`,
      {
        method: 'PATCH',
        body: JSON.stringify({}),
      }
    );
  }

  async trashItem(id: string): Promise<void> {
    await this.driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(id)}?fields=id,trashed`, {
      method: 'PATCH',
      body: JSON.stringify({ trashed: true }),
    });
  }

  async restoreItem(id: string): Promise<void> {
    await this.driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(id)}?fields=id,trashed`, {
      method: 'PATCH',
      body: JSON.stringify({ trashed: false }),
    });
  }

  async updateTrackOrder(updates: Array<{ id: string; sortOrder: number }>): Promise<void> {
    await Promise.all(
      updates.map(({ id, sortOrder }) =>
        this.driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(id)}?fields=id`, {
          method: 'PATCH',
          body: JSON.stringify({
            appProperties: { tuneboxOrder: String(sortOrder) },
          }),
        })
      )
    );
  }

  async updateTrackMeta(
    fileId: string,
    updates: { title?: string; musicalKey?: string; bpm?: number | null }
  ): Promise<void> {
    const appProperties: Record<string, string> = {};
    if (updates.title !== undefined) {
      appProperties.tuneboxTitle = updates.title.trim().slice(0, 100);
    }
    if (updates.musicalKey !== undefined) {
      appProperties.tuneboxKey = updates.musicalKey.trim();
    }
    if (updates.bpm !== undefined) {
      appProperties.tuneboxBpm =
        updates.bpm && Number.isFinite(updates.bpm) && updates.bpm > 0
          ? String(Math.round(updates.bpm))
          : '';
    }
    if (Object.keys(appProperties).length === 0) return;
    await this.driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id`, {
      method: 'PATCH',
      body: JSON.stringify({ appProperties }),
    });
  }

  private async getCoversFolderId(): Promise<string> {
    if (this.coversFolderId) return this.coversFolderId;
    const rootId = await this.getRootFolderId();
    const q = encodeURIComponent(
      `name = '${escapeDriveQuery(COVERS_FOLDER_NAME)}' and mimeType = '${FOLDER_MIME}' and '${escapeDriveQuery(rootId)}' in parents and trashed = false`
    );
    const data = await this.driveFetch<{ files: RawDriveFile[] }>(
      `${DRIVE_API_BASE}/files?q=${q}&fields=files(id)&pageSize=5`
    );
    if (data.files.length > 0) {
      this.coversFolderId = data.files[0].id;
      return this.coversFolderId;
    }
    const created = await this.driveFetch<RawDriveFile>(`${DRIVE_API_BASE}/files?fields=id`, {
      method: 'POST',
      body: JSON.stringify({
        name: COVERS_FOLDER_NAME,
        mimeType: FOLDER_MIME,
        parents: [rootId],
        description: 'Interne Cover-Bilder für Tunebox Tracks',
      }),
    });
    this.coversFolderId = created.id;
    return this.coversFolderId;
  }

  private async permanentlyDeleteFile(id: string): Promise<void> {
    const token = await this.ensureValidToken();
    const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(id)}`;
    let res = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      const nextToken = await this.refreshSilently();
      res = await fetch(url, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${nextToken}` },
      });
    }
    if (res.status === 204 || res.status === 200 || res.status === 404) {
      return;
    }
    await this.trashItem(id).catch(() => {});
  }

  private async cleanupUnusedTrackCovers(
    coversFolderId: string,
    trackId: string,
    keepCoverId?: string | null,
    knownOldCoverId?: string | null
  ): Promise<void> {
    const toDelete = new Set<string>();
    if (knownOldCoverId && knownOldCoverId !== keepCoverId) {
      toDelete.add(knownOldCoverId);
    }

    try {
      const q = encodeURIComponent(
        `name contains 'cover_${escapeDriveQuery(trackId)}.' and '${escapeDriveQuery(coversFolderId)}' in parents and trashed = false`
      );
      const existing = await this.driveFetch<{ files: Array<{ id: string }> }>(
        `${DRIVE_API_BASE}/files?q=${q}&fields=files(id)&pageSize=50`
      );
      for (const f of existing.files) {
        if (f.id && f.id !== keepCoverId) {
          toDelete.add(f.id);
        }
      }
    } catch {
      // ignore query failure; knownOldCoverId will still be cleaned up
    }

    if (toDelete.size === 0) return;

    await Promise.all(
      [...toDelete].map((id) => {
        this.coverCache.delete(id);
        return this.permanentlyDeleteFile(id).catch(() => {});
      })
    );
  }

  async uploadCoverImage(fileId: string, file: File): Promise<string> {
    const [coversFolderId, existingMeta] = await Promise.all([
      this.getCoversFolderId(),
      this.driveFetch<{ appProperties?: Record<string, string> }>(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=appProperties`
      ),
    ]);

    const resizedBlob = await resizeCoverImage(file, 640);
    const mimeType = resizedBlob.type || file.type || 'image/webp';
    const ext = mimeType.includes('png')
      ? 'png'
      : mimeType.includes('jpeg')
        ? 'jpg'
        : mimeType.includes('svg')
          ? 'svg'
          : 'webp';
    const coverFile = new File([resizedBlob], `cover_${fileId}.${ext}`, { type: mimeType });

    const uploaded = await this.resumableUpload(
      'POST',
      `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id`,
      {
        name: coverFile.name,
        parents: [coversFolderId],
        mimeType,
      },
      coverFile,
      mimeType
    );

    const oldCoverId = existingMeta.appProperties?.tuneboxCoverId;
    await this.driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id`, {
      method: 'PATCH',
      body: JSON.stringify({
        appProperties: { tuneboxCoverId: uploaded.id },
      }),
    });

    await this.cleanupUnusedTrackCovers(coversFolderId, fileId, uploaded.id, oldCoverId);

    this.coverCache.set(uploaded.id, resizedBlob);
    return uploaded.id;
  }

  async removeCoverImage(fileId: string, coverId?: string | null): Promise<void> {
    let resolvedCoverId = coverId || null;
    if (!resolvedCoverId) {
      try {
        const meta = await this.driveFetch<{ appProperties?: Record<string, string> }>(
          `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=appProperties`
        );
        resolvedCoverId = meta.appProperties?.tuneboxCoverId || null;
      } catch {
        // ignore lookup failure
      }
    }

    await this.driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id`, {
      method: 'PATCH',
      body: JSON.stringify({
        appProperties: { tuneboxCoverId: '' },
      }),
    });

    const coversFolderId = await this.getCoversFolderId().catch(() => null);
    if (coversFolderId) {
      await this.cleanupUnusedTrackCovers(coversFolderId, fileId, null, resolvedCoverId);
    } else if (resolvedCoverId) {
      this.coverCache.delete(resolvedCoverId);
      await this.permanentlyDeleteFile(resolvedCoverId).catch(() => {});
    }
  }

  async fetchCoverBlob(_fileId: string, coverId?: string | null): Promise<Blob | null> {
    if (!coverId) return null;
    const cached = this.coverCache.get(coverId);
    if (cached) return cached;

    const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(coverId)}?alt=media`;
    const token = await this.ensureValidToken();
    let res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      const nextToken = await this.refreshSilently();
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${nextToken}` },
      });
    }
    if (!res.ok) return null;
    const blob = await res.blob();
    this.coverCache.set(coverId, blob);
    return blob;
  }

  private async resumableUpload(
    method: 'POST' | 'PATCH',
    url: string,
    metadata: Record<string, unknown>,
    file: File,
    mimeType: string,
    onProgress?: (percent: number) => void
  ): Promise<RawDriveFile> {
    const startUploadSession = async (authToken: string) =>
      fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': mimeType,
          'X-Upload-Content-Length': String(file.size),
        },
        body: JSON.stringify(metadata),
      });

    const token = await this.ensureValidToken();
    let initRes = await startUploadSession(token);
    if (initRes.status === 401) {
      const nextToken = await this.refreshSilently();
      initRes = await startUploadSession(nextToken);
    }

    if (!initRes.ok) {
      const errText = await initRes.text();
      throw new Error(`Upload-Start fehlgeschlagen (${initRes.status}): ${errText}`);
    }

    const sessionUri = initRes.headers.get('Location');
    if (!sessionUri) {
      throw new Error('Google Drive hat keine Upload-Session-URL zurückgegeben.');
    }

    return new Promise<RawDriveFile>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', sessionUri, true);
      xhr.setRequestHeader('Content-Type', mimeType);

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress?.(100);
          try {
            resolve(JSON.parse(xhr.responseText) as RawDriveFile);
          } catch {
            reject(new Error('Ungültige Antwort nach Upload.'));
          }
        } else {
          reject(new Error(`Upload fehlgeschlagen (${xhr.status}): ${xhr.responseText}`));
        }
      };

      xhr.onerror = () => reject(new Error('Netzwerkfehler beim Hochladen zu Google Drive.'));
      xhr.send(file);
    });
  }

  async uploadTrack(
    file: File,
    parentId: string,
    onProgress?: (percent: number) => void
  ): Promise<TrackItem> {
    const mimeType = inferAudioMimeType(file);
    const fields = encodeURIComponent(
      'id,name,mimeType,parents,size,modifiedTime,createdTime,description,appProperties'
    );
    const created = await this.resumableUpload(
      'POST',
      `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=${fields}`,
      {
        name: file.name,
        parents: [parentId],
        mimeType,
        appProperties: { tuneboxOrder: String(Date.now()) },
      },
      file,
      mimeType,
      onProgress
    );

    this.revisionCountCache.set(created.id, 1);

    return {
      id: created.id,
      name: created.name,
      parentId,
      mimeType: created.mimeType || mimeType,
      size: Number(created.size ?? file.size),
      modifiedTime: created.modifiedTime ?? new Date().toISOString(),
      createdTime: created.createdTime ?? new Date().toISOString(),
      versionCount: 1,
      sortOrder: Number(created.appProperties?.tuneboxOrder ?? Date.now()),
      versionMeta: {},
    };
  }

  async listRevisions(fileId: string): Promise<TrackVersion[]> {
    const [fileMeta, revRes] = await Promise.all([
      this.driveFetch<{ description?: string; name: string }>(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=name,description`
      ),
      this.driveFetch<{ revisions: RawRevision[] }>(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/revisions?fields=revisions(id,modifiedTime,size,originalFilename,keepForever,mimeType)`
      ),
    ]);

    const metaMap = parseVersionMeta(fileMeta.description);
    const revs = revRes.revisions ?? [];
    this.revisionCountCache.set(fileId, Math.max(1, revs.length));

    return revs
      .map((rev, idx) => {
        const meta = metaMap[rev.id] ?? {};
        const isLast = idx === revs.length - 1;
        return {
          id: rev.id,
          versionNumber: idx + 1,
          modifiedTime: rev.modifiedTime ?? new Date().toISOString(),
          size: Number(rev.size ?? 0),
          originalFilename: rev.originalFilename ?? fileMeta.name,
          keepForever: Boolean(rev.keepForever),
          label: meta.label ?? (idx === 0 ? 'Original' : `Version ${idx + 1}`),
          note: meta.note ?? '',
          isCurrent: isLast,
        };
      })
      .reverse();
  }

  async uploadNewVersion(
    fileId: string,
    file: File,
    label?: string,
    note?: string,
    onProgress?: (percent: number) => void
  ): Promise<TrackVersion[]> {
    const mimeType = inferAudioMimeType(file);
    await this.resumableUpload(
      'PATCH',
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?uploadType=resumable&fields=id,modifiedTime,size`,
      { mimeType },
      file,
      mimeType,
      onProgress
    );

    // Clear cached current blob so audio reloads newest version
    this.invalidateBlobCache(fileId);

    const versions = await this.listRevisions(fileId);
    const newest = versions[0];
    if (newest) {
      const cleanLabel = label?.trim();
      const cleanNote = note?.trim();
      await this.updateRevisionMeta(fileId, newest.id, {
        keepForever: true,
        ...(cleanLabel ? { label: cleanLabel } : {}),
        ...(cleanNote ? { note: cleanNote } : {}),
      });
    }

    return this.listRevisions(fileId);
  }

  async updateRevisionMeta(
    fileId: string,
    revisionId: string,
    updates: { label?: string; note?: string; keepForever?: boolean }
  ): Promise<void> {
    if (updates.keepForever !== undefined) {
      try {
        await this.driveFetch(
          `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revisionId)}?fields=id,keepForever`,
          {
            method: 'PATCH',
            body: JSON.stringify({ keepForever: updates.keepForever }),
          }
        );
      } catch {
        // Some Drive file types don't allow keepForever toggles; continue updating label/note
      }
    }

    if (updates.label !== undefined || updates.note !== undefined) {
      const fileData = await this.driveFetch<{ description?: string }>(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=description`
      );
      const metaMap = parseVersionMeta(fileData.description);
      const current = metaMap[revisionId] ?? {};
      metaMap[revisionId] = {
        label: updates.label !== undefined ? updates.label : current.label,
        note: updates.note !== undefined ? updates.note : current.note,
      };
      const newDesc = buildDescriptionWithMeta(fileData.description, metaMap);
      await this.driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id`, {
        method: 'PATCH',
        body: JSON.stringify({ description: newDesc }),
      });
    }
  }

  async deleteRevision(fileId: string, revisionId: string): Promise<void> {
    const revs = await this.listRevisions(fileId);
    if (revs.length <= 1) {
      throw new Error('Die einzige verbleibende Version kann nicht gelöscht werden.');
    }
    await this.driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revisionId)}`,
      { method: 'DELETE' }
    );
    this.blobCache.delete(`${fileId}:${revisionId}`);
    this.revisionCountCache.set(fileId, revs.length - 1);
  }

  async restoreRevision(
    fileId: string,
    revisionId: string,
    onProgress?: (percent: number) => void
  ): Promise<TrackVersion[]> {
    const [versions, blob] = await Promise.all([
      this.listRevisions(fileId),
      this.fetchAudioBlob(fileId, revisionId),
    ]);
    const target = versions.find((v) => v.id === revisionId);
    const filename = target?.originalFilename || 'restored-track.wav';
    const file = new File([blob], filename, { type: blob.type || 'audio/wav' });
    return this.uploadNewVersion(
      fileId,
      file,
      `Wiederhergestellt aus v${target?.versionNumber ?? '?'}`,
      target?.note || '',
      onProgress
    );
  }

  private invalidateBlobCache(fileId: string): void {
    for (const key of this.blobCache.keys()) {
      if (key === fileId || key.startsWith(`${fileId}:current`)) {
        this.blobCache.delete(key);
      }
    }
  }

  async fetchAudioBlob(fileId: string, revisionId?: string): Promise<Blob> {
    const cacheKey = `${fileId}:${revisionId ?? 'current'}`;
    const cached = this.blobCache.get(cacheKey);
    if (cached) {
      // Refresh LRU order
      this.blobCache.delete(cacheKey);
      this.blobCache.set(cacheKey, cached);
      return cached;
    }

    const url = revisionId
      ? `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revisionId)}?alt=media`
      : `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`;

    const token = await this.ensureValidToken();
    let res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      const nextToken = await this.refreshSilently();
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${nextToken}` },
      });
    }

    if (!res.ok) {
      throw new Error(`Audio konnte nicht geladen werden (${res.status}).`);
    }

    const blob = await res.blob();
    if (this.blobCache.size >= 15) {
      const oldestKey = this.blobCache.keys().next().value;
      if (oldestKey) this.blobCache.delete(oldestKey);
    }
    this.blobCache.set(cacheKey, blob);
    return blob;
  }

  private mapDriveComment(trackId: string, raw: RawDriveComment): TrackComment {
    const decoded = decodeCommentContent(raw.content ?? '');
    return {
      id: raw.id,
      trackId,
      content: decoded.text,
      startTime: decoded.startTime,
      endTime: decoded.endTime,
      versionNumber: decoded.versionNumber,
      authorName: raw.author?.displayName || 'Google Drive Nutzer',
      authorPhoto: raw.author?.photoLink,
      createdTime: raw.createdTime ?? new Date().toISOString(),
      modifiedTime: raw.modifiedTime ?? raw.createdTime ?? new Date().toISOString(),
      resolved: Boolean(raw.resolved),
    };
  }

  async listComments(fileId: string): Promise<TrackComment[]> {
    const res = await this.driveFetch<{ comments?: RawDriveComment[] }>(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/comments?fields=${encodeURIComponent(
        `comments(${COMMENT_FIELDS})`
      )}&includeDeleted=false&pageSize=100`
    );
    return (res.comments ?? [])
      .filter((c) => !c.deleted)
      .map((c) => this.mapDriveComment(fileId, c));
  }

  async addComment(fileId: string, input: CreateCommentInput): Promise<TrackComment> {
    const encoded = encodeCommentContent(input);
    const created = await this.driveFetch<RawDriveComment>(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/comments?fields=${encodeURIComponent(
        COMMENT_FIELDS
      )}`,
      {
        method: 'POST',
        body: JSON.stringify({ content: encoded }),
      }
    );
    return this.mapDriveComment(fileId, created);
  }

  async updateComment(
    fileId: string,
    commentId: string,
    input: CreateCommentInput
  ): Promise<TrackComment> {
    const encoded = encodeCommentContent(input);
    const updated = await this.driveFetch<RawDriveComment>(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/comments/${encodeURIComponent(
        commentId
      )}?fields=${encodeURIComponent(COMMENT_FIELDS)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ content: encoded }),
      }
    );
    return this.mapDriveComment(fileId, updated);
  }

  async setCommentResolved(fileId: string, commentId: string, resolved: boolean): Promise<void> {
    await this.driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/comments/${encodeURIComponent(
        commentId
      )}/replies?fields=id,action`,
      {
        method: 'POST',
        body: JSON.stringify({
          action: resolved ? 'resolve' : 'reopen',
          content: resolved ? 'Als erledigt markiert' : 'Wieder geöffnet',
        }),
      }
    );
  }

  async deleteComment(fileId: string, commentId: string): Promise<void> {
    await this.driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/comments/${encodeURIComponent(
        commentId
      )}`,
      { method: 'DELETE' }
    );
  }

  async getDownloadUrl(fileId: string, revisionId?: string): Promise<string> {
    const blob = await this.fetchAudioBlob(fileId, revisionId);
    return URL.createObjectURL(blob);
  }
}
