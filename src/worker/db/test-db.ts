// Database SQLite trong bộ nhớ dựng từ đúng migration của D1, dùng cho kiểm thử (không chạy trên Worker).
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export function freshDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON"); // D1 luôn bật kiểm tra khóa ngoại
  const dir = new URL("./migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  return db;
}
