import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";

export type ChatSession = {
  id: string;
  title: string;
  messages: string; // JSON string
  created_at: string;
  updated_at: string;
  message_count?: number;
};

export type SessionSummary = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
};

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    const dataDir = path.join(process.cwd(), "data");
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    const dbPath = path.join(dataDir, "conversations.db");
    dbInstance = new DatabaseSync(dbPath);

    // 테이블 생성
    dbInstance.exec(`
      CREATE TABLE IF NOT EXISTS chat_sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        messages TEXT NOT NULL,
        message_count INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 기존 DB 마이그레이션: message_count 컬럼이 없으면 안전하게 추가
    try {
      dbInstance.exec(`ALTER TABLE chat_sessions ADD COLUMN message_count INTEGER DEFAULT 0;`);
    } catch {
      // 이미 컬럼이 존재하면 무시
    }

    // message_count가 0 또는 NULL인 기존 레코드에 대해 1회성 백필(Backfill)
    try {
      const rowsWithoutCount = dbInstance.prepare(`
        SELECT id, messages FROM chat_sessions WHERE message_count IS NULL OR message_count = 0
      `).all() as any[];

      if (rowsWithoutCount && rowsWithoutCount.length > 0) {
        const updateStmt = dbInstance.prepare(`UPDATE chat_sessions SET message_count = ? WHERE id = ?`);
        for (const r of rowsWithoutCount) {
          try {
            const parsed = JSON.parse(r.messages || "[]");
            const cnt = Array.isArray(parsed) ? parsed.length : 0;
            if (cnt > 0) {
              updateStmt.run(cnt, r.id);
            }
          } catch {
            // 파싱 실패 시 패스
          }
        }
      }
    } catch (migErr) {
      console.warn("[DB] message_count 백필 경고:", migErr);
    }
  }

  return dbInstance;
}

export function getAllSessions(): SessionSummary[] {
  const db = getDb();
  // messages 본문(수십 MB)을 조회하지 않고 가벼운 메타데이터 컬럼만 초고속 SELECT
  const query = db.prepare(`
    SELECT 
      id, 
      title, 
      created_at, 
      updated_at,
      message_count
    FROM chat_sessions 
    ORDER BY updated_at DESC
  `);
  
  const rows = query.all() as any[];
  return rows.map(row => ({
    id: row.id,
    title: row.title,
    created_at: row.created_at,
    updated_at: row.updated_at,
    message_count: typeof row.message_count === "number" ? row.message_count : 0
  }));
}

export function getSessionById(id: string): ChatSession | null {
  const db = getDb();
  const query = db.prepare(`SELECT * FROM chat_sessions WHERE id = ?`);
  const row = query.get(id) as any;
  if (!row) return null;

  return {
    id: row.id,
    title: row.title,
    messages: row.messages,
    created_at: row.created_at,
    updated_at: row.updated_at,
    message_count: row.message_count || 0
  };
}

export function saveSession(id: string, title: string, messages: any[]): void {
  const db = getDb();
  const messagesJson = JSON.stringify(messages);
  const count = Array.isArray(messages) ? messages.length : 0;
  
  const query = db.prepare(`
    INSERT INTO chat_sessions (id, title, messages, message_count, updated_at) 
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET 
      title = excluded.title, 
      messages = excluded.messages, 
      message_count = excluded.message_count,
      updated_at = CURRENT_TIMESTAMP
  `);
  query.run(id, title, messagesJson, count);
}

export function deleteSession(id: string): void {
  const db = getDb();
  const query = db.prepare(`DELETE FROM chat_sessions WHERE id = ?`);
  query.run(id);
}
