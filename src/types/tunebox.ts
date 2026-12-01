export type BackendMode = 'google-drive' | 'demo';

export type SortField =
  | 'name'
  | 'modified'
  | 'size'
  | 'type'
  | 'versions'
  | 'key'
  | 'bpm'
  | 'manual';

export type SortDirection = 'asc' | 'desc';

export type ViewMode = 'list' | 'grid';

export type RepeatMode = 'off' | 'all' | 'one';

export type VersionMetaMap = Record<
  string,
  {
    label?: string;
    note?: string;
  }
>;

export interface FolderItem {
  id: string;
  name: string;
  parentId: string | null;
  modifiedTime: string;
  createdTime: string;
  trackCount?: number;
}

export interface TrackItem {
  id: string;
  name: string;
  title?: string;
  parentId: string;
  mimeType: string;
  size: number;
  modifiedTime: string;
  createdTime: string;
  versionCount: number;
  sortOrder: number;
  versionMeta: VersionMetaMap;
  musicalKey?: string;
  bpm?: number | null;
  coverFileId?: string | null;
}

export interface TrackVersion {
  id: string;
  versionNumber: number;
  modifiedTime: string;
  size: number;
  originalFilename: string;
  keepForever: boolean;
  label: string;
  note: string;
  isCurrent: boolean;
}

export interface TrackComment {
  id: string;
  trackId: string;
  content: string;
  startTime: number | null;
  endTime: number | null;
  versionNumber: number | null;
  authorName: string;
  authorPhoto?: string;
  createdTime: string;
  modifiedTime: string;
  resolved: boolean;
}

export interface CreateCommentInput {
  content: string;
  startTime: number | null;
  endTime: number | null;
  versionNumber?: number | null;
}

export interface DriveUser {
  displayName: string;
  emailAddress: string;
  photoLink?: string;
}

export interface StorageQuota {
  usage: number;
  limit: number;
}

export interface UploadTask {
  id: string;
  batchId: string;
  fileName: string;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'error';
  error?: string;
  targetType: 'new-track' | 'new-version';
  targetFolderId: string;
  targetFolderName: string;
}

export interface FolderContents {
  folders: FolderItem[];
  tracks: TrackItem[];
}

export interface DriveBackend {
  readonly mode: BackendMode;
  getRootFolderId(): Promise<string>;
  getAccountInfo(): Promise<{ user: DriveUser; quota: StorageQuota }>;
  listAllFolders(): Promise<FolderItem[]>;
  listFolderContents(folderId: string): Promise<FolderContents>;
  createFolder(name: string, parentId: string): Promise<FolderItem>;
  renameItem(id: string, newName: string): Promise<void>;
  moveItem(id: string, oldParentId: string, newParentId: string): Promise<void>;
  trashItem(id: string): Promise<void>;
  restoreItem(id: string): Promise<void>;
  updateTrackOrder(updates: Array<{ id: string; sortOrder: number }>): Promise<void>;
  updateTrackMeta(
    fileId: string,
    updates: { title?: string; musicalKey?: string; bpm?: number | null }
  ): Promise<void>;
  uploadCoverImage(fileId: string, file: File): Promise<string>;
  removeCoverImage(fileId: string, coverId?: string | null): Promise<void>;
  fetchCoverBlob(fileId: string, coverId?: string | null): Promise<Blob | null>;
  uploadTrack(
    file: File,
    parentId: string,
    onProgress?: (percent: number) => void
  ): Promise<TrackItem>;
  listRevisions(fileId: string): Promise<TrackVersion[]>;
  uploadNewVersion(
    fileId: string,
    file: File,
    label?: string,
    note?: string,
    onProgress?: (percent: number) => void
  ): Promise<TrackVersion[]>;
  updateRevisionMeta(
    fileId: string,
    revisionId: string,
    updates: { label?: string; note?: string; keepForever?: boolean }
  ): Promise<void>;
  deleteRevision(fileId: string, revisionId: string): Promise<void>;
  restoreRevision(
    fileId: string,
    revisionId: string,
    onProgress?: (percent: number) => void
  ): Promise<TrackVersion[]>;
  listComments(fileId: string): Promise<TrackComment[]>;
  addComment(fileId: string, input: CreateCommentInput): Promise<TrackComment>;
  updateComment(
    fileId: string,
    commentId: string,
    input: CreateCommentInput
  ): Promise<TrackComment>;
  setCommentResolved(fileId: string, commentId: string, resolved: boolean): Promise<void>;
  deleteComment(fileId: string, commentId: string): Promise<void>;
  fetchAudioBlob(fileId: string, revisionId?: string): Promise<Blob>;
  getDownloadUrl(fileId: string, revisionId?: string): Promise<string>;
}
