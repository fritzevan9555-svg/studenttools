export type RecoveryDownloadInput = {
  filename: string;
  blob: Blob;
};

export type RecoveryDownloadItem = {
  filename: string;
  blob: Blob;
  type: string;
  size: number;
};

type StoredRecoveryDownloadItem = {
  filename: string;
  type: string;
  size: number;
  buffer: ArrayBuffer;
};

type StoredRecoveryDownloadBundle = {
  id: string;
  createdAt: number;
  items: StoredRecoveryDownloadItem[];
};

const DB_NAME = "studenttools-recovery-downloads";
const STORE_NAME = "downloadBundles";

const openDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("Browser storage is unavailable."));
      return;
    }

    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open download storage."));
  });

const waitForTx = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Download storage failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Download storage was aborted."));
  });

export async function saveRecoveryDownloadBundle(items: RecoveryDownloadInput[]) {
  const id = crypto.randomUUID();
  const db = await openDb();
  try {
    const storedItems: StoredRecoveryDownloadItem[] = await Promise.all(
      items.map(async (item) => ({
        filename: item.filename,
        type: item.blob.type || "application/octet-stream",
        size: item.blob.size,
        buffer: await item.blob.arrayBuffer(),
      })),
    );

    const record: StoredRecoveryDownloadBundle = {
      id,
      createdAt: Date.now(),
      items: storedItems,
    };

    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    await waitForTx(tx);
    return id;
  } finally {
    db.close();
  }
}

export async function loadRecoveryDownloadBundle(id: string): Promise<RecoveryDownloadItem[]> {
  const db = await openDb();
  try {
    const record = await new Promise<StoredRecoveryDownloadBundle | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result as StoredRecoveryDownloadBundle | undefined);
      request.onerror = () => reject(request.error ?? new Error("Could not read saved file."));
    });

    if (!record) throw new Error("This recovered file is no longer available. Please run recovery again.");

    return record.items.map((item) => ({
      filename: item.filename,
      type: item.type,
      size: item.size,
      blob: new Blob([item.buffer], { type: item.type }),
    }));
  } finally {
    db.close();
  }
}

function writePreparingPage(popup: Window) {
  try {
    popup.document.write(`<!doctype html>
      <html><head><title>Preparing download…</title><meta name="viewport" content="width=device-width,initial-scale=1" />
      <style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#08090c;color:#f8fafc;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}main{max-width:28rem;padding:2rem;text-align:center}div{width:2.5rem;height:2.5rem;border-radius:999px;border:3px solid rgba(255,255,255,.18);border-top-color:#f8c85b;margin:0 auto 1rem;animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}p{color:#cbd5e1}</style>
      </head><body><main><div></div><h1>Preparing download…</h1><p>Keep this tab open for a moment.</p></main></body></html>`);
    popup.document.close();
  } catch {
    // Some sandboxed browsers do not allow writing to the popup. Navigation below still works.
  }
}

export async function openRecoverySavePage(items: RecoveryDownloadInput[]) {
  const popup = window.open("", "_blank");
  if (popup) writePreparingPage(popup);

  const id = await saveRecoveryDownloadBundle(items);
  const url = new URL(window.location.href);
  url.searchParams.set("recoverySave", id);

  if (popup) {
    popup.location.replace(url.toString());
  }

  return { url: url.toString(), popupOpened: Boolean(popup) };
}