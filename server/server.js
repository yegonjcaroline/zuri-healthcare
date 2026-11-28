import "dotenv/config";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mysql from "mysql2/promise";

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));
app.use(express.json());

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "zuri_healthcare",
  waitForConnections: true,
  connectionLimit: 10
});

function auth(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ message: "Sign in to continue." });

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Your session has expired. Sign in again." });
  }
}

function allow(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: "You don’t have permission to do that." });
    }
    next();
  };
}

const safeUser = ({ id, name, email, role, specialty }) => ({
  id, name, email, role, specialty
});

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name?.trim() || !email?.trim() || !password || password.length < 8) {
      return res.status(400).json({ message: "Enter your name, email, and a password of at least 8 characters." });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const hash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'patient')",
      [name.trim(), normalizedEmail, hash]
    );
    res.status(201).json({ message: "Patient account created.", id: result.insertId });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "That email is already registered." });
    console.error(error);
    res.status(500).json({ message: "Could not create account." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    const [rows] = await pool.execute("SELECT * FROM users WHERE email = ?", [email || ""]);
    const user = rows[0];

    if (!user || !(await bcrypt.compare(req.body.password || "", user.password))) {
      return res.status(401).json({ message: "Email or password is incorrect." });
    }

    const token = jwt.sign(
      { id: user.id, role: user.role, name: user.name },
      process.env.JWT_SECRET,
      { expiresIn: "8h" }
    );
    res.json({ token, user: safeUser(user) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not sign in." });
  }
});

app.get("/api/auth/me", auth, async (req, res) => {
  const [rows] = await pool.execute(
    "SELECT id, name, email, role, specialty FROM users WHERE id = ?",
    [req.user.id]
  );
  if (!rows[0]) return res.status(404).json({ message: "Account not found." });
  res.json({ user: rows[0] });
});

app.get("/api/doctors", auth, async (_req, res) => {
  const [rows] = await pool.execute(
    "SELECT id, name, specialty FROM users WHERE role = 'doctor' ORDER BY name"
  );
  res.json(rows);
});

app.post("/api/appointments", auth, allow("patient"), async (req, res) => {
  const { doctorId, appointmentDate, reason } = req.body;
  const date = new Date(appointmentDate);

  if (!doctorId || !appointmentDate || Number.isNaN(date.getTime()) || !reason?.trim()) {
    return res.status(400).json({ message: "Choose a doctor, date, and reason for the appointment." });
  }
  if (date <= new Date()) return res.status(400).json({ message: "Choose a future date and time." });

  try {
    const [doctors] = await pool.execute(
      "SELECT id FROM users WHERE id = ? AND role = 'doctor'",
      [doctorId]
    );
    if (!doctors.length) return res.status(400).json({ message: "That doctor was not found." });

    await pool.execute(
      "INSERT INTO appointments (patient_id, doctor_id, appointment_date, reason) VALUES (?, ?, ?, ?)",
      [req.user.id, doctorId, date, reason.trim()]
    );
    res.status(201).json({ message: "Appointment request sent." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not book appointment." });
  }
});

app.get("/api/appointments", auth, async (req, res) => {
  let sql = `
    SELECT a.id, a.appointment_date, a.reason, a.status,
           p.id AS patient_id, p.name AS patient_name, p.email AS patient_email,
           d.id AS doctor_id, d.name AS doctor_name, d.specialty AS doctor_specialty
    FROM appointments a
    JOIN users p ON p.id = a.patient_id
    JOIN users d ON d.id = a.doctor_id
  `;
  const params = [];

  if (req.user.role === "patient") {
    sql += " WHERE a.patient_id = ?";
    params.push(req.user.id);
  } else if (req.user.role === "doctor") {
    sql += " WHERE a.doctor_id = ?";
    params.push(req.user.id);
  }

  sql += " ORDER BY a.appointment_date DESC";
  const [rows] = await pool.execute(sql, params);
  res.json(rows);
});

app.patch("/api/appointments/:id/status", auth, allow("doctor"), async (req, res) => {
  const { status } = req.body;
  if (!["approved", "declined"].includes(status)) {
    return res.status(400).json({ message: "Choose approved or declined." });
  }

  const [result] = await pool.execute(
    "UPDATE appointments SET status = ? WHERE id = ? AND doctor_id = ? AND status = 'pending'",
    [status, req.params.id, req.user.id]
  );
  if (!result.affectedRows) return res.status(404).json({ message: "Pending appointment not found." });
  res.json({ message: `Appointment ${status}.` });
});

app.get("/api/admin/users", auth, allow("admin"), async (req, res) => {
  const role = req.query.role;
  if (!["patient", "doctor"].includes(role)) {
    return res.status(400).json({ message: "Choose patient or doctor." });
  }
  const [rows] = await pool.execute(
    "SELECT id, name, email, role, specialty, created_at FROM users WHERE role = ? ORDER BY name",
    [role]
  );
  res.json(rows);
});

app.post("/api/admin/users", auth, allow("admin"), async (req, res) => {
  const { name, email, password, role, specialty } = req.body;
  if (!name?.trim() || !email?.trim() || !password || password.length < 8 ||
      !["patient", "doctor"].includes(role)) {
    return res.status(400).json({ message: "Provide name, email, role, and a password of at least 8 characters." });
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      "INSERT INTO users (name, email, password, role, specialty) VALUES (?, ?, ?, ?, ?)",
      [name.trim(), email.trim().toLowerCase(), hash, role, role === "doctor" ? (specialty?.trim() || null) : null]
    );
    res.status(201).json({ id: result.insertId, message: "User added." });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "That email is already registered." });
    console.error(error);
    res.status(500).json({ message: "Could not add user." });
  }
});

app.put("/api/admin/users/:id", auth, allow("admin"), async (req, res) => {
  const { name, email, specialty, password } = req.body;
  if (!name?.trim() || !email?.trim()) {
    return res.status(400).json({ message: "Name and email are required." });
  }
  try {
    const [rows] = await pool.execute(
      "SELECT id, role FROM users WHERE id = ? AND role IN ('patient', 'doctor')",
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ message: "User not found." });

    const fields = [name.trim(), email.trim().toLowerCase(),
      rows[0].role === "doctor" ? (specialty?.trim() || null) : null];
    let sql = "UPDATE users SET name = ?, email = ?, specialty = ?";
    if (password) {
      if (password.length < 8) return res.status(400).json({ message: "Password must be at least 8 characters." });
      sql += ", password = ?";
      fields.push(await bcrypt.hash(password, 12));
    }
    sql += " WHERE id = ?";
    fields.push(req.params.id);
    await pool.execute(sql, fields);
    res.json({ message: "User updated." });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "That email is already registered." });
    console.error(error);
    res.status(500).json({ message: "Could not update user." });
  }
});

app.delete("/api/admin/users/:id", auth, allow("admin"), async (req, res) => {
  const [result] = await pool.execute(
    "DELETE FROM users WHERE id = ? AND role IN ('patient', 'doctor')",
    [req.params.id]
  );
  if (!result.affectedRows) return res.status(404).json({ message: "User not found." });
  res.json({ message: "User and their appointments deleted." });
});

app.patch("/api/admin/appointments/:id/status", auth, allow("admin"), async (req, res) => {
  const { status } = req.body;
  if (!["pending", "approved", "declined"].includes(status)) {
    return res.status(400).json({ message: "Invalid appointment status." });
  }
  const [result] = await pool.execute(
    "UPDATE appointments SET status = ? WHERE id = ?",
    [status, req.params.id]
  );
  if (!result.affectedRows) return res.status(404).json({ message: "Appointment not found." });
  res.json({ message: "Appointment updated." });
});

app.delete("/api/admin/appointments/:id", auth, allow("admin"), async (req, res) => {
  const [result] = await pool.execute("DELETE FROM appointments WHERE id = ?", [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: "Appointment not found." });
  res.json({ message: "Appointment deleted." });
});

const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`Zuri Healthcare API listening on port ${port}`));