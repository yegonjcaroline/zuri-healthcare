import React, { useEffect, useState } from "react";
import { Activity, CalendarDays, Check, Clock3, LogOut, Plus, Stethoscope, Users, X } from "lucide-react";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const request = async (path, token, options = {}) => {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Something went wrong.");
  return data;
};

function Auth({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "register") await request("/auth/register", null, {
        method: "POST", body: JSON.stringify(form)
      });
      const result = await request("/auth/login", null, {
        method: "POST", body: JSON.stringify({ email: form.email, password: form.password })
      });
      onLogin(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-brand"><span className="brand-mark"><Activity size={21} /></span>Zuri <b>Healthcare</b></div>
      <section className="auth-card">
        <p className="eyebrow">CARE, CONNECTED</p>
        <h1>{mode === "login" ? "Welcome back" : "Create your patient account"}</h1>
        <p className="muted">A clearer path to better care.</p>
        {error && <div className="notice error">{error}</div>}
        <form onSubmit={submit} className="form-stack">
          {mode === "register" && <label>Full name<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>}
          <label>Email address<input required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
          <label>Password<input required type="password" minLength="8" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></label>
         <button
  className="primary wide rounded-lg px-4 py-3 font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
  disabled={busy}
>
  {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
</button>
        </form>
        <p className="switch-line">
          {mode === "login" ? "New to Zuri?" : "Already have an account?"}
          <button className="text-button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
            {mode === "login" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </section>
      <div className="emergency-contact"><span className="emergency-icon">!</span><span><b>Need urgent help?</b> Contact your local emergency services.</span></div>
      <p className="auth-foot">Your care journey, made simpler.</p>
    </main>
  );
}

function App() {
  const [session, setSession] = useState(() => ({
    token: localStorage.getItem("zuri_token"),
    user: JSON.parse(localStorage.getItem("zuri_user") || "null")
  }));
  const [tab, setTab] = useState("overview");
  const [doctors, setDoctors] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [people, setPeople] = useState([]);
  const [roleFilter, setRoleFilter] = useState("doctor");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [booking, setBooking] = useState({ doctorId: "", appointmentDate: "", reason: "" });
  const [personForm, setPersonForm] = useState({ name: "", email: "", password: "", role: "doctor", specialty: "" });
  const [editing, setEditing] = useState(null);
  const user = session.user;

  function login(result) {
    localStorage.setItem("zuri_token", result.token);
    localStorage.setItem("zuri_user", JSON.stringify(result.user));
    setSession(result);
  }

  function logout() {
    localStorage.removeItem("zuri_token");
    localStorage.removeItem("zuri_user");
    setSession({ token: null, user: null });
  }

  async function load() {
    if (!session.token || !user) return;
    try {
      const list = await request("/appointments", session.token);
      setAppointments(list);
      if (user.role === "patient") setDoctors(await request("/doctors", session.token));
      if (user.role === "admin") {
        setPeople(await request(`/admin/users?role=${roleFilter}`, session.token));
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); }, [session.token, user?.role, roleFilter]);

  if (!session.token || !user) return <Auth onLogin={login} />;

  async function act(fn, success) {
    setError(""); setNotice("");
    try { await fn(); setNotice(success); await load(); }
    catch (err) { setError(err.message); }
  }

  async function book(event) {
    event.preventDefault();
    await act(() => request("/appointments", session.token, {
      method: "POST", body: JSON.stringify(booking)
    }), "Appointment request sent.");
    setBooking({ doctorId: "", appointmentDate: "", reason: "" });
  }

  async function updateStatus(id, status) {
    const path = user.role === "admin" ? `/admin/appointments/${id}/status` : `/appointments/${id}/status`;
    await act(() => request(path, session.token, {
      method: "PATCH", body: JSON.stringify({ status })
    }), `Appointment ${status}.`);
  }

  async function savePerson(event) {
    event.preventDefault();
    const method = editing ? "PUT" : "POST";
    const path = editing ? `/admin/users/${editing.id}` : "/admin/users";
    await act(() => request(path, session.token, {
      method, body: JSON.stringify(personForm)
    }), editing ? "User updated." : "User added.");
    setEditing(null);
    setPersonForm({ name: "", email: "", password: "", role: roleFilter, specialty: "" });
  }

  function editPerson(person) {
    setEditing(person);
    setPersonForm({ name: person.name, email: person.email, role: person.role, specialty: person.specialty || "", password: "" });
  }

  const nav = user.role === "patient"
    ? [["overview", "Overview"], ["book", "Book appointment"], ["appointments", "My appointments"]]
    : user.role === "doctor"
      ? [["overview", "Overview"], ["appointments", "Appointments"]]
      : [["overview", "Overview"], ["users", "Manage users"], ["appointments", "All appointments"]];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="side-brand"><span className="brand-mark"><Activity size={20} /></span><span>Zuri <b>Healthcare</b></span></div>
        <div className="nav-label">WORKSPACE</div>
        <nav>{nav.map(([key, label]) => <button key={key} className={tab === key ? "nav-item active" : "nav-item"} onClick={() => setTab(key)}>{label}</button>)}</nav>
        <div className="side-bottom">
          <div className="profile"><div className="avatar">{user.name?.[0]?.toUpperCase()}</div><div><b>{user.name}</b><small>{user.role}</small></div></div>
          <button className="logout" onClick={logout}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <span>Good day, {user.name?.split(" ")[0]}</span>
          <button className="top-signout" onClick={logout}><LogOut size={15} /> Sign out</button>
          <div className="role-pill">{user.role}</div>
        </header>
        <div className="emergency-banner"><span className="emergency-icon">!</span><span><b>Need urgent care?</b> For emergencies, contact your local emergency services.</span></div>
        <div className="content">
          <section className="dashboard-hero">          <p className="eyebrow">ZURI HEALTHCARE / {tab.toUpperCase()}</p>
          <h1>{tab === "overview" ? "Your care overview" : tab === "book" ? "Book an appointment" : tab === "users" ? "Manage users" : "Appointments"}</h1>
          <p className="muted">{user.role === "patient" ? "Stay connected to your care, all in one place." : user.role === "doctor" ? "Review and manage your patient requests." : "Keep your care team and appointments organized."}</p>
          </section>

          {notice && <div className="notice success">{notice}</div>}
          {error && <div className="notice error">{error}</div>}

          {tab === "overview" && <>
            <div className="stat-grid">
              <Stat icon={<CalendarDays />} label="Total appointments" value={appointments.length} />
              <Stat icon={<Clock3 />} label="Awaiting response" value={appointments.filter(a => a.status === "pending").length} />
              {user.role === "patient" && <Stat icon={<Stethoscope />} label="Available doctors" value={doctors.length} />}
              {user.role === "admin" && <Stat icon={<Users />} label="Care team & patients" value={people.length} />}
            </div>
            <section className="panel"><div className="panel-head"><div><h2>Recent appointments</h2><p>Your latest activity</p></div><button className="text-button" onClick={() => setTab("appointments")}>View all →</button></div><AppointmentTable items={appointments.slice(0, 5)} user={user} onStatus={updateStatus} /></section>
          </>}

          {tab === "book" && <section className="panel booking-panel"><h2>Request a visit</h2><p>Choose a doctor and tell them what you need.</p>
            <form className="form-stack" onSubmit={book}>
              <label>Doctor<select required value={booking.doctorId} onChange={e => setBooking({ ...booking, doctorId: e.target.value })}><option value="">Select a doctor</option>{doctors.map(d => <option value={d.id} key={d.id}>{d.name}{d.specialty ? ` · ${d.specialty}` : ""}</option>)}</select></label>
              <label>Date and time<input required type="datetime-local" min={new Date(Date.now() + 60000).toISOString().slice(0, 16)} value={booking.appointmentDate} onChange={e => setBooking({ ...booking, appointmentDate: e.target.value })} /></label>
              <label>Reason for visit<textarea required rows="4" value={booking.reason} onChange={e => setBooking({ ...booking, reason: e.target.value })} placeholder="Briefly describe how we can help" /></label>
              <button className="primary">Send request</button>
            </form>
          </section>}

          {tab === "appointments" && <section className="panel"><div className="panel-head"><div><h2>{user.role === "patient" ? "My appointments" : user.role === "doctor" ? "Your assigned appointments" : "All appointments"}</h2><p>Appointment requests and their current status</p></div></div><AppointmentTable items={appointments} user={user} onStatus={updateStatus} onDelete={id => act(() => request(`/admin/appointments/${id}`, session.token, { method: "DELETE" }), "Appointment deleted.")} /></section>}

          {tab === "users" && user.role === "admin" && <div className="admin-grid">
            <section className="panel">
              <div className="panel-head"><div><h2>{editing ? "Edit user" : "Add a user"}</h2><p>Admin-created accounts can sign in straight away.</p></div></div>
              <form className="form-stack" onSubmit={savePerson}>
                <label>Account type<select value={personForm.role} onChange={e => { setRoleFilter(e.target.value); setPersonForm({ ...personForm, role: e.target.value }); }}><option value="doctor">Doctor</option><option value="patient">Patient</option></select></label>
                <label>Full name<input required value={personForm.name} onChange={e => setPersonForm({ ...personForm, name: e.target.value })} /></label>
                <label>Email<input required type="email" value={personForm.email} onChange={e => setPersonForm({ ...personForm, email: e.target.value })} /></label>
                {personForm.role === "doctor" && <label>Specialty<input value={personForm.specialty} onChange={e => setPersonForm({ ...personForm, specialty: e.target.value })} placeholder="e.g. Family medicine" /></label>}
                <label>Password{editing && <small className="inline-help">Leave blank to keep the current password.</small>}<input required={!editing} minLength="8" type="password" value={personForm.password} onChange={e => setPersonForm({ ...personForm, password: e.target.value })} /></label>
                <button className="primary">{editing ? "Save changes" : "Add user"}</button>
                {editing && <button type="button" className="secondary" onClick={() => { setEditing(null); setPersonForm({ name: "", email: "", password: "", role: roleFilter, specialty: "" }); }}>Cancel edit</button>}
              </form>
            </section>
            <section className="panel">
              <div className="panel-head"><div><h2>{roleFilter === "doctor" ? "Doctors" : "Patients"}</h2><p>{people.length} accounts</p></div><select className="filter-select" value={roleFilter} onChange={e => setRoleFilter(e.target.value)}><option value="doctor">Doctors</option><option value="patient">Patients</option></select></div>
              <div className="people-list">{people.map(person => <div className="person-row" key={person.id}><div className="avatar">{person.name[0]}</div><div className="person-info"><b>{person.name}</b><small>{person.email}{person.specialty ? ` · ${person.specialty}` : ""}</small></div><button className="small-button" onClick={() => editPerson(person)}>Edit</button><button className="icon-button danger" title="Delete user" onClick={() => { if (confirm(`Delete ${person.name} and their appointments?`)) act(() => request(`/admin/users/${person.id}`, session.token, { method: "DELETE" }), "User deleted."); }}><X size={16} /></button></div>)}</div>
            </section>
          </div>}
        </div>
        <footer className="app-footer"><b>Zuri Healthcare</b><span>Care with clarity and compassion.</span></footer>
      </main>
    </div>
  );
}

function Stat({ icon, label, value }) {
  return <div className="stat-card"><div className="stat-icon">{icon}</div><span>{label}</span><strong>{value}</strong></div>;
}

function AppointmentTable({ items, user, onStatus, onDelete }) {
  if (!items.length) return <div className="empty"><CalendarDays size={26} /><b>No appointments yet</b><span>New requests will appear here.</span></div>;
  return <div className="table-wrap"><table><thead><tr><th>Patient</th><th>Doctor</th><th>Date & time</th><th>Reason</th><th>Status</th>{(user.role === "doctor" || user.role === "admin") && <th>Action</th>}</tr></thead><tbody>
    {items.map(a => <tr key={a.id}><td>{a.patient_name}</td><td>{a.doctor_name}{a.doctor_specialty && <small className="cell-sub">{a.doctor_specialty}</small>}</td><td>{new Date(a.appointment_date).toLocaleString()}</td><td className="reason">{a.reason}</td><td><span className={`status ${a.status}`}>{a.status}</span></td>
      {(user.role === "doctor" || user.role === "admin") && <td><div className="actions">
        {a.status === "pending" && user.role === "doctor" && <><button className="icon-button approve" title="Approve" onClick={() => onStatus(a.id, "approved")}><Check size={16} /></button><button className="icon-button decline" title="Decline" onClick={() => onStatus(a.id, "declined")}><X size={16} /></button></>}
        {user.role === "admin" && <><select className="status-select" value={a.status} onChange={e => onStatus(a.id, e.target.value)}><option value="pending">Pending</option><option value="approved">Approved</option><option value="declined">Declined</option></select><button className="icon-button danger" title="Delete" onClick={() => onDelete(a.id)}><X size={16} /></button></>}
        {user.role === "doctor" && a.status !== "pending" && <span className="muted">Reviewed</span>}
      </div></td>}
    </tr>)}
  </tbody></table></div>;
}

export default App;