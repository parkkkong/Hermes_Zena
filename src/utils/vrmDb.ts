/**
 * VRM 모델 데이터를 브라우저의 IndexedDB에 저장하고 불러오는 유틸리티
 */
export class VrmDb {
  private static DB_NAME = "ZenaVrmDb";
  private static STORE_NAME = "vrmStore";
  private static KEY = "lastLoadedVrm";

  private static openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(this.STORE_NAME)) {
          db.createObjectStore(this.STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  private static notifyVrmUpdated(): void {
    if (typeof window === "undefined") return;
    const updatedAt = Date.now();
    try {
      window.localStorage.setItem("zena_vrm_updated_at", String(updatedAt));
    } catch (_) {}
    if ("BroadcastChannel" in window) {
      try {
        const ch = new BroadcastChannel("zena_agent_bus");
        ch.postMessage({ type: "VRM_UPDATED", updatedAt });
        ch.close();
      } catch (_) {}
    }
  }

  /**
   * VRM 모델 파일(Blob)을 저장합니다.
   */
  public static async saveVrm(blob: Blob): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(this.STORE_NAME, "readwrite");
      const store = transaction.objectStore(this.STORE_NAME);
      const request = store.put(blob, this.KEY);
      request.onsuccess = () => {
        this.notifyVrmUpdated();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * 저장된 VRM 모델 파일(Blob)을 가져옵니다.
   */
  public static async loadVrm(): Promise<Blob | null> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(this.STORE_NAME, "readonly");
      const store = transaction.objectStore(this.STORE_NAME);
      const request = store.get(this.KEY);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * 저장된 VRM 모델 파일을 삭제(초기화)합니다.
   */
  public static async deleteVrm(): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(this.STORE_NAME, "readwrite");
      const store = transaction.objectStore(this.STORE_NAME);
      const request = store.delete(this.KEY);
      request.onsuccess = () => {
        this.notifyVrmUpdated();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }
}
