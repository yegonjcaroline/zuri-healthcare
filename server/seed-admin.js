import "dotenv/config";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";

const db = await mysql.createConnection({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "zuri_healthcare"
});

const name = process.env.ADMIN_NAME || "Zuri Admin";
const email = (process.env.ADMIN_EMAIL || "admin@zurihealthcare.test").toLowerCase();
const password = process.env.ADMIN_PASSWORD;

if (!password || password.length < 8) {
  console.error("Set ADMIN_PASSWORD in .env to at least 8 characters.");
  process.exit(1);
}

const hash = await bcrypt.hash(password, 12);
await db.execute(
  "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'admin') ON DUPLICATE KEY UPDATE name = VALUES(name)",
  [name, email, hash]
);
console.log(`Admin account ready: ${email}`);
await db.end();