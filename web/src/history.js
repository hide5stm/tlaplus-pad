// Internal ID kept for backward compatibility with existing browser data.
const DB_NAME = 'tlaplus-studio';
const DB_VERSION = 1;
const STORE = 'runs';
const LIMIT = 20;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB が利用できません'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('at', 'at');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transaction(db, mode) {
  return db.transaction(STORE, mode).objectStore(STORE);
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveRun(run) {
  const db = await openDb();
  await requestToPromise(transaction(db, 'readwrite').put(run));
  const runs = await listRuns();
  for (const old of runs.slice(LIMIT)) {
    await requestToPromise(transaction(db, 'readwrite').delete(old.id));
  }
  db.close();
  return run;
}

export async function listRuns() {
  const db = await openDb();
  const runs = await requestToPromise(transaction(db, 'readonly').getAll());
  db.close();
  return (runs || []).sort((a, b) => b.at - a.at);
}

export async function deleteRun(id) {
  const db = await openDb();
  await requestToPromise(transaction(db, 'readwrite').delete(id));
  db.close();
}

export async function clearRuns() {
  const db = await openDb();
  await requestToPromise(transaction(db, 'readwrite').clear());
  db.close();
}

export { LIMIT };
