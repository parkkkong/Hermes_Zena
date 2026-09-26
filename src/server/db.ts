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
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
  }

  return dbInstance;
}

export function getAllSessions(): ChatSession[] {
  const db = getDb();
  const query = db.prepare(`
    SELECT 
      id, 
      title, 
      created_at, 
      updated_at,
      messages
    FROM chat_sessions 
    ORDER BY updated_at DESC
  `);
  
  const rows = query.all() as any[];
  return rows.map(row => {
    let count = 0;
    try {
      const parsed = JSON.parse(row.messages);
      count = Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      count = 0;
    }

    return {
      id: row.id,
      title: row.title,
      messages: row.messages,
      created_at: row.created_at,
      updated_at: row.updated_at,
      message_count: count
    };
  });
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
    updated_at: row.updated_at
  };
}

export function saveSession(id: string, title: string, messages: any[]): void {
  const db = getDb();
  const messagesJson = JSON.stringify(messages);
  
  const query = db.prepare(`
    INSERT INTO chat_sessions (id, title, messages, updated_at) 
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET 
      title = excluded.title, 
      messages = excluded.messages, 
      updated_at = CURRENT_TIMESTAMP
  `);
  query.run(id, title, messagesJson);
}

export function deleteSession(id: string): void {
  const db = getDb();
  const query = db.prepare(`DELETE FROM chat_sessions WHERE id = ?`);
  query.run(id);
}
