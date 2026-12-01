import fs from "node:fs";
import path from "node:path";

const configured = process.env.DATABASE_URL ?? "./data/app.db";
const databasePath = path.resolve(process.cwd(), configured);
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
for (const suffix of ["", "-wal", "-shm"]) {
 const file = `${databasePath}${suffix}`;
 if (fs.existsSync(file)) fs.rmSync(file, { force: true });
}
console.log(`Database kosong disiapkan di ${databasePath}`);
