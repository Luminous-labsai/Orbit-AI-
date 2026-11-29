import type { LibraryFile } from '../types/orbit';

const BLOB_DB_NAME = 'orbit-file-blobs-v1';
const BLOB_STORE_NAME = 'files';
const BLOB_DB_VERSION = 1;

export interface StoredFilePayload {
  id: string;
  name: string;
  content?: string;
  base64Data?: string;
  mimeType?: string;
  updatedAt: string;
}

function openBlobDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(BLOB_DB_NAME, BLOB_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(BLOB_STORE_NAME)) {
          db.createObjectStore(BLOB_STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLibraryFilePayloads(files: LibraryFile[]): Promise<boolean> {
  const candidates = files.filter((f) => Boolean(f.content || f.base64Data));
  if (candidates.length === 0) return true;
  const db = await openBlobDatabase();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BLOB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(BLOB_STORE_NAME);
      const nowIso = new Date().toISOString();
      for (const file of candidates) {
        const record: StoredFilePayload = {
          id: file.id,
          name: file.name,
          content: file.content,
          base64Data: file.base64Data,
          mimeType: file.mimeType,
          updatedAt: nowIso,
        };
        store.put(record);
      }
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadLibraryFilePayloads(): Promise<Record<string, StoredFilePayload>> {
  const db = await openBlobDatabase();
  if (!db) return {};

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BLOB_STORE_NAME, 'readonly');
      const store = tx.objectStore(BLOB_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const map: Record<string, StoredFilePayload> = {};
        const rows = Array.isArray(req.result) ? (req.result as StoredFilePayload[]) : [];
        for (const row of rows) {
          if (row && typeof row.id === 'string') {
            map[row.id] = row;
          }
        }
        db.close();
        resolve(map);
      };
      req.onerror = () => {
        db.close();
        resolve({});
      };
    } catch {
      db.close();
      resolve({});
    }
  });
}

export async function deleteLibraryFilePayload(fileId: string): Promise<void> {
  const db = await openBlobDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(BLOB_STORE_NAME, 'readwrite');
      tx.objectStore(BLOB_STORE_NAME).delete(fileId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearLibraryFilePayloads(): Promise<void> {
  const db = await openBlobDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(BLOB_STORE_NAME, 'readwrite');
      tx.objectStore(BLOB_STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function hydrateLibraryFilesWithPayloads(
  files: LibraryFile[],
  payloads: Record<string, StoredFilePayload>
): LibraryFile[] {
  if (!payloads || Object.keys(payloads).length === 0) return files;
  return files.map((file) => {
    const stored =
      payloads[file.id] ??
      Object.values(payloads).find(
        (p) => p.name.toLowerCase() === file.name.toLowerCase()
      );
    if (!stored) return file;
    return {
      ...file,
      content: file.content || stored.content,
      base64Data: file.base64Data || stored.base64Data,
      mimeType: file.mimeType || stored.mimeType,
    };
  });
}
