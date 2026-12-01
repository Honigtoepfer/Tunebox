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
import { synthesizeDemoTrack } from '../utils/audioSynth';
import { createDemoReleaseCoverBlob, resizeCoverImage } from '../utils/coverArt';
import { inferAudioMimeType } from '../utils/format';

const DB_NAME = 'tunebox-studio-demo-v1';
const DB_VERSION = 2;
const ROOT_ID = 'demo-root-tunebox';

interface StoredFolder extends FolderItem {
  trashed: boolean;
}

interface StoredTrack {
  id: string;
  name: string;
  parentId: string;
  mimeType: string;
  modifiedTime: string;
  createdTime: string;
  sortOrder: number;
  trashed: boolean;
  title?: string;
  musicalKey?: string;
  bpm?: number | null;
  coverBlobKey?: string | null;
  revisions: Array<{
    id: string;
    modifiedTime: string;
    size: number;
    originalFilename: string;
    keepForever: boolean;
    label: string;
    note: string;
    blobKey: string;
  }>;
}

function openDemoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('folders')) {
        db.createObjectStore('folders', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('tracks')) {
        db.createObjectStore('tracks', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('blobs')) {
        db.createObjectStore('blobs');
      }
      if (!db.objectStoreNames.contains('comments')) {
        const commentStore = db.createObjectStore('comments', { keyPath: 'id' });
        commentStore.createIndex('by_track', 'trackId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export class LocalDemoBackend implements DriveBackend {
  readonly mode = 'demo' as const;
  private seededPromise: Promise<void> | null = null;

  private async ensureSeeded(): Promise<IDBDatabase> {
    const db = await openDemoDb();
    if (!this.seededPromise) {
      this.seededPromise = this.seedIfEmpty(db);
    }
    await this.seededPromise;
    return db;
  }

  private async seedIfEmpty(db: IDBDatabase): Promise<void> {
    const checkTx = db.transaction(['folders', 'tracks'], 'readonly');
    const existingFolders = await reqPromise(checkTx.objectStore('folders').getAll());
    if (existingFolders.length > 0) {
      await this.seedCommentsIfEmpty(db);
      return;
    }

    const now = Date.now();
    const isoOffset = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();

    const fAlbum = 'demo-folder-album';
    const fVocals = 'demo-folder-vocals';
    const fBeats = 'demo-folder-beats';

    const seedFolders: StoredFolder[] = [
      {
        id: fAlbum,
        name: 'Album 2026 – Neon Echoes',
        parentId: ROOT_ID,
        createdTime: isoOffset(4320),
        modifiedTime: isoOffset(25),
        trashed: false,
      },
      {
        id: fVocals,
        name: 'Vocals & Stems',
        parentId: ROOT_ID,
        createdTime: isoOffset(3200),
        modifiedTime: isoOffset(180),
        trashed: false,
      },
      {
        id: fBeats,
        name: 'Beat Skizzen',
        parentId: ROOT_ID,
        createdTime: isoOffset(1900),
        modifiedTime: isoOffset(420),
        trashed: false,
      },
    ];

    const demoCover = await createDemoReleaseCoverBlob();

    const blobs: Record<string, Blob> = {
      'blob-midnight-v1': synthesizeDemoTrack('midnight-v1'),
      'blob-midnight-v2': synthesizeDemoTrack('midnight-v2'),
      'blob-midnight-v3': synthesizeDemoTrack('midnight-v3'),
      'blob-neon-echoes': synthesizeDemoTrack('neon-echoes'),
      'blob-velvet-hook': synthesizeDemoTrack('velvet-hook'),
      'blob-vocal-stem': synthesizeDemoTrack('vocal-stem'),
      'blob-beat-sketch': synthesizeDemoTrack('beat-sketch'),
      'cover-neon-echoes': demoCover,
    };

    const seedTracks: StoredTrack[] = [
      {
        id: 'demo-track-midnight',
        name: 'Midnight_Horizon_Mix_v3.wav',
        title: 'Midnight Horizon',
        parentId: ROOT_ID,
        mimeType: 'audio/wav',
        createdTime: isoOffset(2880),
        modifiedTime: isoOffset(18),
        sortOrder: 0,
        trashed: false,
        musicalKey: 'Am',
        bpm: 112,
        revisions: [
          {
            id: 'rev-midnight-1',
            modifiedTime: isoOffset(2880),
            size: blobs['blob-midnight-v1'].size,
            originalFilename: 'Midnight Horizon_sketch.wav',
            keepForever: true,
            label: 'Piano & Pad Sketch',
            note: 'Erste Akkord-Idee nur mit Rhodes & Sub-Pad (112 BPM)',
            blobKey: 'blob-midnight-v1',
          },
          {
            id: 'rev-midnight-2',
            modifiedTime: isoOffset(720),
            size: blobs['blob-midnight-v2'].size,
            originalFilename: 'Midnight Horizon_drums_v2.wav',
            keepForever: true,
            label: 'Mit Drums & Bass',
            note: 'Punchy Kick, Snare & Sub-Bass hinzugefügt',
            blobKey: 'blob-midnight-v2',
          },
          {
            id: 'rev-midnight-3',
            modifiedTime: isoOffset(18),
            size: blobs['blob-midnight-v3'].size,
            originalFilename: 'Midnight Horizon_master_v3.wav',
            keepForever: true,
            label: 'Final Synth Master',
            note: 'Shimmer-Arpeggio & Stereo-Balance optimiert',
            blobKey: 'blob-midnight-v3',
          },
        ],
      },
      {
        id: 'demo-track-neon',
        name: 'Neon Echoes (Radio Mix).wav',
        title: 'Neon Echoes',
        parentId: ROOT_ID,
        mimeType: 'audio/wav',
        createdTime: isoOffset(1440),
        modifiedTime: isoOffset(95),
        sortOrder: 1,
        trashed: false,
        musicalKey: 'Dm',
        bpm: 118,
        coverBlobKey: 'cover-neon-echoes',
        revisions: [
          {
            id: 'rev-neon-1',
            modifiedTime: isoOffset(95),
            size: blobs['blob-neon-echoes'].size,
            originalFilename: 'Neon Echoes (Radio Mix).wav',
            keepForever: true,
            label: 'Master Export',
            note: '118 BPM – Ready für Mastering-Check',
            blobKey: 'blob-neon-echoes',
          },
        ],
      },
      {
        id: 'demo-track-velvet',
        name: 'Velvet Sky Hook.wav',
        parentId: fAlbum,
        mimeType: 'audio/wav',
        createdTime: isoOffset(1200),
        modifiedTime: isoOffset(60),
        sortOrder: 0,
        trashed: false,
        musicalKey: 'Em',
        bpm: 112,
        revisions: [
          {
            id: 'rev-velvet-1',
            modifiedTime: isoOffset(60),
            size: blobs['blob-velvet-hook'].size,
            originalFilename: 'Velvet Sky Hook.wav',
            keepForever: true,
            label: 'Pre-Mix',
            note: 'Refrain-Arrangement mit Lead-Synth',
            blobKey: 'blob-velvet-hook',
          },
        ],
      },
      {
        id: 'demo-track-vocals',
        name: 'Lead Vocal Harmony Take 4.wav',
        parentId: fVocals,
        mimeType: 'audio/wav',
        createdTime: isoOffset(900),
        modifiedTime: isoOffset(180),
        sortOrder: 0,
        trashed: false,
        musicalKey: 'C',
        bpm: 105,
        revisions: [
          {
            id: 'rev-vocal-1',
            modifiedTime: isoOffset(180),
            size: blobs['blob-vocal-stem'].size,
            originalFilename: 'Lead Vocal Harmony Take 4.wav',
            keepForever: true,
            label: 'Clean Stem',
            note: 'Harmonien ohne Hall – 105 BPM',
            blobKey: 'blob-vocal-stem',
          },
        ],
      },
      {
        id: 'demo-track-beat',
        name: 'Midnight Trap Bounce 96BPM.wav',
        parentId: fBeats,
        mimeType: 'audio/wav',
        createdTime: isoOffset(500),
        modifiedTime: isoOffset(420),
        sortOrder: 0,
        trashed: false,
        musicalKey: 'C#m',
        bpm: 96,
        revisions: [
          {
            id: 'rev-beat-1',
            modifiedTime: isoOffset(420),
            size: blobs['blob-beat-sketch'].size,
            originalFilename: 'Midnight Trap Bounce 96BPM.wav',
            keepForever: true,
            label: 'Rough Bounce',
            note: 'Groove-Skizze für Session am Freitag',
            blobKey: 'blob-beat-sketch',
          },
        ],
      },
    ];

    const writeTx = db.transaction(['folders', 'tracks', 'blobs'], 'readwrite');
    for (const f of seedFolders) {
      writeTx.objectStore('folders').put(f);
    }
    for (const t of seedTracks) {
      writeTx.objectStore('tracks').put(t);
    }
    for (const [k, blob] of Object.entries(blobs)) {
      writeTx.objectStore('blobs').put(blob, k);
    }
    await txDone(writeTx);
    await this.seedCommentsIfEmpty(db);
  }

  private async seedCommentsIfEmpty(db: IDBDatabase): Promise<void> {
    if (!db.objectStoreNames.contains('comments')) return;
    const tx = db.transaction(['comments', 'tracks'], 'readonly');
    const [existingComments, midnight] = await Promise.all([
      reqPromise(tx.objectStore('comments').getAll()) as Promise<TrackComment[]>,
      reqPromise(tx.objectStore('tracks').get('demo-track-midnight')) as Promise<
        StoredTrack | undefined
      >,
    ]);
    if (existingComments.length > 0 || !midnight) return;

    const now = Date.now();
    const isoOffset = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();
    const seedComments: TrackComment[] = [
      {
        id: 'demo-comment-1',
        trackId: 'demo-track-midnight',
        content: 'Rhodes-Einsatz klingt hier super clean — vielleicht +1 dB High-Shelf ab 8 kHz.',
        startTime: 3.2,
        endTime: null,
        versionNumber: 3,
        authorName: 'Studio-Demo',
        createdTime: isoOffset(45),
        modifiedTime: isoOffset(45),
        resolved: false,
      },
      {
        id: 'demo-comment-2',
        trackId: 'demo-track-midnight',
        content: 'In diesem Abschnitt Snare-Reverb etwas kürzer halten, damit die Vocals Platz haben.',
        startTime: 5.5,
        endTime: 9.5,
        versionNumber: 3,
        authorName: 'Studio-Demo',
        createdTime: isoOffset(22),
        modifiedTime: isoOffset(22),
        resolved: false,
      },
      {
        id: 'demo-comment-3',
        trackId: 'demo-track-midnight',
        content: 'Subbass-Balance im Vergleich zu v2 deutlich aufgeräumter!',
        startTime: null,
        endTime: null,
        versionNumber: 3,
        authorName: 'Studio-Demo',
        createdTime: isoOffset(12),
        modifiedTime: isoOffset(12),
        resolved: true,
      },
    ];

    const writeTx = db.transaction('comments', 'readwrite');
    for (const c of seedComments) {
      writeTx.objectStore('comments').put(c);
    }
    await txDone(writeTx);
  }

  async resetDemoData(): Promise<void> {
    const db = await openDemoDb();
    const stores = db.objectStoreNames.contains('comments')
      ? ['folders', 'tracks', 'blobs', 'comments']
      : ['folders', 'tracks', 'blobs'];
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore('folders').clear();
    tx.objectStore('tracks').clear();
    tx.objectStore('blobs').clear();
    if (db.objectStoreNames.contains('comments')) {
      tx.objectStore('comments').clear();
    }
    await txDone(tx);
    this.seededPromise = null;
    await this.ensureSeeded();
  }

  async getRootFolderId(): Promise<string> {
    await this.ensureSeeded();
    return ROOT_ID;
  }

  async getAccountInfo(): Promise<{ user: DriveUser; quota: StorageQuota }> {
    const db = await this.ensureSeeded();
    const tx = db.transaction('tracks', 'readonly');
    const tracks = (await reqPromise(tx.objectStore('tracks').getAll())) as StoredTrack[];
    const usage = tracks.reduce(
      (sum, t) => sum + t.revisions.reduce((rs, r) => rs + r.size, 0),
      0
    );
    return {
      user: {
        displayName: 'Studio-Demo-Modus',
        emailAddress: 'Lokal im Browser gespeichert (IndexedDB)',
      },
      quota: {
        usage,
        limit: 15 * 1024 ** 3,
      },
    };
  }

  async listAllFolders(): Promise<FolderItem[]> {
    const db = await this.ensureSeeded();
    const tx = db.transaction('folders', 'readonly');
    const all = (await reqPromise(tx.objectStore('folders').getAll())) as StoredFolder[];
    return all
      .filter((f) => !f.trashed)
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
      .map(({ trashed: _t, ...rest }) => rest);
  }

  private toTrackItem(t: StoredTrack): TrackItem {
    const current = t.revisions[t.revisions.length - 1];
    const meta: VersionMetaMap = {};
    for (const rev of t.revisions) {
      meta[rev.id] = { label: rev.label, note: rev.note };
    }
    return {
      id: t.id,
      name: t.name,
      title: t.title ?? '',
      parentId: t.parentId,
      mimeType: t.mimeType,
      size: current?.size ?? 0,
      modifiedTime: t.modifiedTime,
      createdTime: t.createdTime,
      versionCount: t.revisions.length,
      sortOrder: t.sortOrder,
      versionMeta: meta,
      musicalKey: t.musicalKey ?? '',
      bpm: t.bpm ?? null,
      coverFileId: t.coverBlobKey ?? null,
    };
  }

  async listFolderContents(folderId: string): Promise<FolderContents> {
    const db = await this.ensureSeeded();
    const tx = db.transaction(['folders', 'tracks'], 'readonly');
    const [allFolders, allTracks] = await Promise.all([
      reqPromise(tx.objectStore('folders').getAll()) as Promise<StoredFolder[]>,
      reqPromise(tx.objectStore('tracks').getAll()) as Promise<StoredTrack[]>,
    ]);

    const folders = allFolders
      .filter((f) => !f.trashed && f.parentId === folderId)
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
      .map(({ trashed: _t, ...rest }) => rest);

    const tracks = allTracks
      .filter((t) => !t.trashed && t.parentId === folderId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'de'))
      .map((t) => this.toTrackItem(t));

    return { folders, tracks };
  }

  async createFolder(name: string, parentId: string): Promise<FolderItem> {
    const db = await this.ensureSeeded();
    const now = new Date().toISOString();
    const folder: StoredFolder = {
      id: uid('demo-folder'),
      name: name.trim(),
      parentId,
      createdTime: now,
      modifiedTime: now,
      trashed: false,
    };
    const tx = db.transaction('folders', 'readwrite');
    tx.objectStore('folders').put(folder);
    await txDone(tx);
    const { trashed: _t, ...item } = folder;
    return item;
  }

  async renameItem(id: string, newName: string): Promise<void> {
    const db = await this.ensureSeeded();
    const tx = db.transaction(['folders', 'tracks'], 'readwrite');
    const folderStore = tx.objectStore('folders');
    const trackStore = tx.objectStore('tracks');
    const folder = (await reqPromise(folderStore.get(id))) as StoredFolder | undefined;
    if (folder) {
      folder.name = newName.trim();
      folder.modifiedTime = new Date().toISOString();
      folderStore.put(folder);
      await txDone(tx);
      return;
    }
    const track = (await reqPromise(trackStore.get(id))) as StoredTrack | undefined;
    if (track) {
      track.name = newName.trim();
      track.modifiedTime = new Date().toISOString();
      trackStore.put(track);
      await txDone(tx);
    }
  }

  async moveItem(id: string, _oldParentId: string, newParentId: string): Promise<void> {
    const db = await this.ensureSeeded();
    const tx = db.transaction(['folders', 'tracks'], 'readwrite');
    const folderStore = tx.objectStore('folders');
    const trackStore = tx.objectStore('tracks');
    const folder = (await reqPromise(folderStore.get(id))) as StoredFolder | undefined;
    if (folder) {
      folder.parentId = newParentId;
      folder.modifiedTime = new Date().toISOString();
      folderStore.put(folder);
      await txDone(tx);
      return;
    }
    const track = (await reqPromise(trackStore.get(id))) as StoredTrack | undefined;
    if (track) {
      track.parentId = newParentId;
      track.modifiedTime = new Date().toISOString();
      trackStore.put(track);
      await txDone(tx);
    }
  }

  private async setTrashedRecursive(id: string, trashed: boolean): Promise<void> {
    const db = await this.ensureSeeded();
    const tx = db.transaction(['folders', 'tracks'], 'readwrite');
    const folderStore = tx.objectStore('folders');
    const trackStore = tx.objectStore('tracks');

    const [allFolders, allTracks] = await Promise.all([
      reqPromise(folderStore.getAll()) as Promise<StoredFolder[]>,
      reqPromise(trackStore.getAll()) as Promise<StoredTrack[]>,
    ]);

    const folderMap = new Map(allFolders.map((f) => [f.id, f]));
    if (folderMap.has(id)) {
      const targetIds = new Set<string>([id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const f of allFolders) {
          if (f.parentId && targetIds.has(f.parentId) && !targetIds.has(f.id)) {
            targetIds.add(f.id);
            changed = true;
          }
        }
      }
      for (const f of allFolders) {
        if (targetIds.has(f.id)) {
          f.trashed = trashed;
          folderStore.put(f);
        }
      }
      for (const t of allTracks) {
        if (targetIds.has(t.parentId)) {
          t.trashed = trashed;
          trackStore.put(t);
        }
      }
    } else {
      const track = allTracks.find((t) => t.id === id);
      if (track) {
        track.trashed = trashed;
        trackStore.put(track);
      }
    }
    await txDone(tx);
  }

  async trashItem(id: string): Promise<void> {
    await this.setTrashedRecursive(id, true);
  }

  async restoreItem(id: string): Promise<void> {
    await this.setTrashedRecursive(id, false);
  }

  async updateTrackOrder(updates: Array<{ id: string; sortOrder: number }>): Promise<void> {
    const db = await this.ensureSeeded();
    const tx = db.transaction('tracks', 'readwrite');
    const store = tx.objectStore('tracks');
    for (const { id, sortOrder } of updates) {
      const track = (await reqPromise(store.get(id))) as StoredTrack | undefined;
      if (track) {
        track.sortOrder = sortOrder;
        store.put(track);
      }
    }
    await txDone(tx);
  }

  async updateTrackMeta(
    fileId: string,
    updates: { title?: string; musicalKey?: string; bpm?: number | null }
  ): Promise<void> {
    const db = await this.ensureSeeded();
    const tx = db.transaction('tracks', 'readwrite');
    const store = tx.objectStore('tracks');
    const track = (await reqPromise(store.get(fileId))) as StoredTrack | undefined;
    if (!track) throw new Error('Track nicht gefunden.');
    if (updates.title !== undefined) {
      track.title = updates.title.trim();
    }
    if (updates.musicalKey !== undefined) {
      track.musicalKey = updates.musicalKey.trim();
    }
    if (updates.bpm !== undefined) {
      track.bpm =
        updates.bpm && Number.isFinite(updates.bpm) && updates.bpm > 0
          ? Math.round(updates.bpm)
          : null;
    }
    track.modifiedTime = new Date().toISOString();
    store.put(track);
    await txDone(tx);
  }

  async uploadCoverImage(fileId: string, file: File): Promise<string> {
    const db = await this.ensureSeeded();
    const resized = await resizeCoverImage(file, 640);
    const newBlobKey = uid('cover');

    const tx = db.transaction(['tracks', 'blobs'], 'readwrite');
    const store = tx.objectStore('tracks');
    const blobStore = tx.objectStore('blobs');
    const track = (await reqPromise(store.get(fileId))) as StoredTrack | undefined;
    if (!track) throw new Error('Track nicht gefunden.');

    const oldKey = track.coverBlobKey;
    track.coverBlobKey = newBlobKey;
    track.modifiedTime = new Date().toISOString();

    blobStore.put(resized, newBlobKey);
    if (oldKey) blobStore.delete(oldKey);
    store.put(track);
    await txDone(tx);
    return newBlobKey;
  }

  async removeCoverImage(fileId: string): Promise<void> {
    const db = await this.ensureSeeded();
    const tx = db.transaction(['tracks', 'blobs'], 'readwrite');
    const store = tx.objectStore('tracks');
    const blobStore = tx.objectStore('blobs');
    const track = (await reqPromise(store.get(fileId))) as StoredTrack | undefined;
    if (!track) return;
    if (track.coverBlobKey) {
      blobStore.delete(track.coverBlobKey);
      track.coverBlobKey = null;
      track.modifiedTime = new Date().toISOString();
      store.put(track);
    }
    await txDone(tx);
  }

  async fetchCoverBlob(fileId: string, coverId?: string | null): Promise<Blob | null> {
    const db = await this.ensureSeeded();
    let blobKey = coverId;
    if (!blobKey) {
      const tx = db.transaction('tracks', 'readonly');
      const track = (await reqPromise(tx.objectStore('tracks').get(fileId))) as
        | StoredTrack
        | undefined;
      blobKey = track?.coverBlobKey ?? null;
    }
    if (!blobKey) return null;
    const tx = db.transaction('blobs', 'readonly');
    const blob = (await reqPromise(tx.objectStore('blobs').get(blobKey))) as Blob | undefined;
    return blob ?? null;
  }

  private async simulateProgress(onProgress?: (percent: number) => void): Promise<void> {
    if (!onProgress) return;
    onProgress(25);
    await new Promise((r) => setTimeout(r, 90));
    onProgress(70);
    await new Promise((r) => setTimeout(r, 90));
    onProgress(100);
  }

  async uploadTrack(
    file: File,
    parentId: string,
    onProgress?: (percent: number) => void
  ): Promise<TrackItem> {
    const db = await this.ensureSeeded();
    await this.simulateProgress(onProgress);

    const now = new Date().toISOString();
    const blobKey = uid('blob');
    const mimeType = inferAudioMimeType(file);
    const track: StoredTrack = {
      id: uid('demo-track'),
      name: file.name,
      parentId,
      mimeType,
      createdTime: now,
      modifiedTime: now,
      sortOrder: Date.now(),
      trashed: false,
      revisions: [
        {
          id: uid('rev'),
          modifiedTime: now,
          size: file.size,
          originalFilename: file.name,
          keepForever: true,
          label: 'Original',
          note: '',
          blobKey,
        },
      ],
    };

    const tx = db.transaction(['tracks', 'blobs'], 'readwrite');
    tx.objectStore('blobs').put(file, blobKey);
    tx.objectStore('tracks').put(track);
    await txDone(tx);

    return this.toTrackItem(track);
  }

  private formatRevisions(track: StoredTrack): TrackVersion[] {
    return track.revisions
      .map((rev, idx) => ({
        id: rev.id,
        versionNumber: idx + 1,
        modifiedTime: rev.modifiedTime,
        size: rev.size,
        originalFilename: rev.originalFilename,
        keepForever: rev.keepForever,
        label: rev.label || (idx === 0 ? 'Original' : `Version ${idx + 1}`),
        note: rev.note,
        isCurrent: idx === track.revisions.length - 1,
      }))
      .reverse();
  }

  async listRevisions(fileId: string): Promise<TrackVersion[]> {
    const db = await this.ensureSeeded();
    const tx = db.transaction('tracks', 'readonly');
    const track = (await reqPromise(tx.objectStore('tracks').get(fileId))) as StoredTrack | undefined;
    if (!track) throw new Error('Track nicht gefunden.');
    return this.formatRevisions(track);
  }

  async uploadNewVersion(
    fileId: string,
    file: File,
    label?: string,
    note?: string,
    onProgress?: (percent: number) => void
  ): Promise<TrackVersion[]> {
    const db = await this.ensureSeeded();
    await this.simulateProgress(onProgress);

    const tx = db.transaction(['tracks', 'blobs'], 'readwrite');
    const trackStore = tx.objectStore('tracks');
    const track = (await reqPromise(trackStore.get(fileId))) as StoredTrack | undefined;
    if (!track) throw new Error('Track nicht gefunden.');

    const now = new Date().toISOString();
    const blobKey = uid('blob');
    const nextNum = track.revisions.length + 1;
    track.revisions.push({
      id: uid('rev'),
      modifiedTime: now,
      size: file.size,
      originalFilename: file.name,
      keepForever: true,
      label: label?.trim() || `Version ${nextNum}`,
      note: note?.trim() || '',
      blobKey,
    });
    track.modifiedTime = now;

    tx.objectStore('blobs').put(file, blobKey);
    trackStore.put(track);
    await txDone(tx);

    return this.formatRevisions(track);
  }

  async updateRevisionMeta(
    fileId: string,
    revisionId: string,
    updates: { label?: string; note?: string; keepForever?: boolean }
  ): Promise<void> {
    const db = await this.ensureSeeded();
    const tx = db.transaction('tracks', 'readwrite');
    const store = tx.objectStore('tracks');
    const track = (await reqPromise(store.get(fileId))) as StoredTrack | undefined;
    if (!track) throw new Error('Track nicht gefunden.');
    const rev = track.revisions.find((r) => r.id === revisionId);
    if (!rev) throw new Error('Version nicht gefunden.');
    if (updates.label !== undefined) rev.label = updates.label;
    if (updates.note !== undefined) rev.note = updates.note;
    if (updates.keepForever !== undefined) rev.keepForever = updates.keepForever;
    store.put(track);
    await txDone(tx);
  }

  async deleteRevision(fileId: string, revisionId: string): Promise<void> {
    const db = await this.ensureSeeded();
    const tx = db.transaction(['tracks', 'blobs'], 'readwrite');
    const store = tx.objectStore('tracks');
    const track = (await reqPromise(store.get(fileId))) as StoredTrack | undefined;
    if (!track) throw new Error('Track nicht gefunden.');
    if (track.revisions.length <= 1) {
      throw new Error('Die einzige verbleibende Version kann nicht gelöscht werden.');
    }
    const idx = track.revisions.findIndex((r) => r.id === revisionId);
    if (idx === -1) return;
    const [removed] = track.revisions.splice(idx, 1);
    tx.objectStore('blobs').delete(removed.blobKey);
    store.put(track);
    await txDone(tx);
  }

  async restoreRevision(
    fileId: string,
    revisionId: string,
    onProgress?: (percent: number) => void
  ): Promise<TrackVersion[]> {
    const db = await this.ensureSeeded();
    await this.simulateProgress(onProgress);

    const tx = db.transaction(['tracks', 'blobs'], 'readwrite');
    const store = tx.objectStore('tracks');
    const blobStore = tx.objectStore('blobs');
    const track = (await reqPromise(store.get(fileId))) as StoredTrack | undefined;
    if (!track) throw new Error('Track nicht gefunden.');
    const targetIdx = track.revisions.findIndex((r) => r.id === revisionId);
    if (targetIdx === -1) throw new Error('Version nicht gefunden.');
    const target = track.revisions[targetIdx];
    const sourceBlob = (await reqPromise(blobStore.get(target.blobKey))) as Blob | undefined;
    if (!sourceBlob) throw new Error('Audio-Daten für diese Version fehlen.');

    const now = new Date().toISOString();
    const newBlobKey = uid('blob');
    track.revisions.push({
      id: uid('rev'),
      modifiedTime: now,
      size: target.size,
      originalFilename: target.originalFilename,
      keepForever: true,
      label: `Wiederhergestellt aus v${targetIdx + 1}`,
      note: target.note,
      blobKey: newBlobKey,
    });
    track.modifiedTime = now;
    blobStore.put(sourceBlob, newBlobKey);
    store.put(track);
    await txDone(tx);

    return this.formatRevisions(track);
  }

  async fetchAudioBlob(fileId: string, revisionId?: string): Promise<Blob> {
    const db = await this.ensureSeeded();
    const tx = db.transaction(['tracks', 'blobs'], 'readonly');
    const track = (await reqPromise(tx.objectStore('tracks').get(fileId))) as StoredTrack | undefined;
    if (!track || track.revisions.length === 0) {
      throw new Error('Audio-Datei nicht gefunden.');
    }
    const targetRev = revisionId
      ? track.revisions.find((r) => r.id === revisionId)
      : track.revisions[track.revisions.length - 1];
    if (!targetRev) {
      throw new Error('Version nicht gefunden.');
    }
    const blob = (await reqPromise(tx.objectStore('blobs').get(targetRev.blobKey))) as
      | Blob
      | undefined;
    if (!blob) {
      throw new Error('Audio-Daten konnten nicht geladen werden.');
    }
    return blob;
  }

  async listComments(fileId: string): Promise<TrackComment[]> {
    const db = await this.ensureSeeded();
    const tx = db.transaction('comments', 'readonly');
    const index = tx.objectStore('comments').index('by_track');
    const list = (await reqPromise(index.getAll(fileId))) as TrackComment[];
    return list.sort(
      (a, b) => new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime()
    );
  }

  async addComment(fileId: string, input: CreateCommentInput): Promise<TrackComment> {
    const db = await this.ensureSeeded();
    const now = new Date().toISOString();
    let start =
      input.startTime !== null && Number.isFinite(input.startTime)
        ? Math.max(0, Number(input.startTime))
        : null;
    let end =
      input.endTime !== null && Number.isFinite(input.endTime)
        ? Math.max(0, Number(input.endTime))
        : null;
    if (start !== null && end !== null) {
      if (end < start) [start, end] = [end, start];
      if (Math.abs(end - start) < 0.2) end = null;
    }

    const comment: TrackComment = {
      id: uid('demo-comment'),
      trackId: fileId,
      content: input.content.trim(),
      startTime: start,
      endTime: end,
      versionNumber: input.versionNumber ?? null,
      authorName: 'Studio-Demo',
      createdTime: now,
      modifiedTime: now,
      resolved: false,
    };

    const tx = db.transaction('comments', 'readwrite');
    tx.objectStore('comments').put(comment);
    await txDone(tx);
    return comment;
  }

  async updateComment(
    _fileId: string,
    commentId: string,
    input: CreateCommentInput
  ): Promise<TrackComment> {
    const db = await this.ensureSeeded();
    const tx = db.transaction('comments', 'readwrite');
    const store = tx.objectStore('comments');
    const existing = (await reqPromise(store.get(commentId))) as TrackComment | undefined;
    if (!existing) throw new Error('Kommentar nicht gefunden.');

    let start =
      input.startTime !== null && Number.isFinite(input.startTime)
        ? Math.max(0, Number(input.startTime))
        : null;
    let end =
      input.endTime !== null && Number.isFinite(input.endTime)
        ? Math.max(0, Number(input.endTime))
        : null;
    if (start !== null && end !== null) {
      if (end < start) [start, end] = [end, start];
      if (Math.abs(end - start) < 0.2) end = null;
    }

    const updated: TrackComment = {
      ...existing,
      content: input.content.trim(),
      startTime: start,
      endTime: end,
      versionNumber:
        input.versionNumber !== undefined ? input.versionNumber : existing.versionNumber,
      modifiedTime: new Date().toISOString(),
    };

    store.put(updated);
    await txDone(tx);
    return updated;
  }

  async setCommentResolved(
    _fileId: string,
    commentId: string,
    resolved: boolean
  ): Promise<void> {
    const db = await this.ensureSeeded();
    const tx = db.transaction('comments', 'readwrite');
    const store = tx.objectStore('comments');
    const existing = (await reqPromise(store.get(commentId))) as TrackComment | undefined;
    if (!existing) throw new Error('Kommentar nicht gefunden.');
    existing.resolved = resolved;
    existing.modifiedTime = new Date().toISOString();
    store.put(existing);
    await txDone(tx);
  }

  async deleteComment(_fileId: string, commentId: string): Promise<void> {
    const db = await this.ensureSeeded();
    const tx = db.transaction('comments', 'readwrite');
    tx.objectStore('comments').delete(commentId);
    await txDone(tx);
  }

  async getDownloadUrl(fileId: string, revisionId?: string): Promise<string> {
    const blob = await this.fetchAudioBlob(fileId, revisionId);
    return URL.createObjectURL(blob);
  }
}
