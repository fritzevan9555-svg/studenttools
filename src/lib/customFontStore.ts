/**
 * Local-only custom font storage using IndexedDB.
 * Fonts NEVER leave the device — no network calls.
 */
const DB_NAME = "handtext-fonts";
const STORE = "fonts";

export interface StoredFont {
  id: string;
  name: string;
  data: ArrayBuffer;
  family: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listFonts(): Promise<StoredFont[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result as StoredFont[]);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFont(file: File): Promise<StoredFont> {
  if (!/\.(ttf|otf|woff2?|TTF|OTF|WOFF2?)$/.test(file.name)) {
    throw new Error("Unsupported font format. Use .ttf, .otf, .woff, or .woff2.");
  }
  const data = await file.arrayBuffer();
  const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const family = `Custom-${id}`;
  const stored: StoredFont = { id, name: file.name, data, family };
  const db = await openDb();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(stored);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  await loadFontFace(stored);
  return stored;
}

export async function deleteFont(id: string) {
  const db = await openDb();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function loadFontFace(font: StoredFont) {
  const face = new FontFace(font.family, font.data);
  await face.load();
  (document.fonts as unknown as { add: (f: FontFace) => void }).add(face);
}

export async function loadAllStoredFonts(): Promise<StoredFont[]> {
  const fonts = await listFonts();
  await Promise.all(fonts.map(loadFontFace));
  return fonts;
}
