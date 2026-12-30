import type { Project } from "./starterKits";

/**
 * Clickers saved in this browser. One with a picture can take half a megabyte, so about ten
 * would fill localStorage. IndexedDB is kept in the same place but has far more room.
 * The list is stored apart from the projects, so showing it doesn't read every picture.
 */
export type SavedClicker = { id: string; name: string; savedAt: number; preview?: string };

const LIST = "list", PROJECTS = "projects";

function connect() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("clicker-labs", 1); // throws where storage is blocked
    request.onupgradeneeded = () => {
      request.result.createObjectStore(LIST, { keyPath: "id" });
      request.result.createObjectStore(PROJECTS);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Runs one transaction over both stores and resolves once it is really stored. */
async function run<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T>) {
  const db = await connect();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction([LIST, PROJECTS], mode);
      const request = work(tx);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Newest first. */
export async function listSaved() {
  const items = await run<SavedClicker[]>("readonly", tx => tx.objectStore(LIST).getAll());
  return items.sort((a, b) => b.savedAt - a.savedAt);
}

/** Saving under the same id replaces that clicker. */
export async function putSaved(item: SavedClicker, project: Project) {
  await run("readwrite", tx => {
    tx.objectStore(LIST).put(item);
    return tx.objectStore(PROJECTS).put(project, item.id);
  });
}

/** Not validated: read it with readKitItem, as an older version may have stored it. */
export const getSaved = (id: string) => run<unknown>("readonly", tx => tx.objectStore(PROJECTS).get(id));

export async function deleteSaved(id: string) {
  await run("readwrite", tx => {
    tx.objectStore(LIST).delete(id);
    return tx.objectStore(PROJECTS).delete(id);
  });
}
