const express = require("express");
const fs = require("fs");
const path = require("path");

/* ========================================================
   FILE PATHS  (relative paths are resolved from this file)
   Priority: environment variable > command-line argument > default
   Example:  node server.js ./data/config.json ./data/alter.json
             DATA_FILE=/x/config.json ALTER_FILE=/x/alter.json node server.js
======================================================== */
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.resolve(__dirname, process.env.DATA_FILE || process.argv[2] || "config.json");
const ALTER_FILE = path.resolve(__dirname, process.env.ALTER_FILE || process.argv[3] || "alter.json");

// The 5 fixed customer fields (id / createdAt / settings are system fields)
const FIELDS = ["name", "email", "phone", "alternatePhone", "requests"];

/* ========================================================
   JSON HELPERS
======================================================== */
function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT" && fallback !== undefined) return fallback;
    throw e;
  }
}

function writeJSON(file, data) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, file); // atomic write
}

function readData() {
  const data = readJSON(DATA_FILE);
  data.customers = data.customers || [];
  return data;
}

function readAlter() {
  const a = readJSON(ALTER_FILE, {});
  return { source: DATA_FILE, alterations: a.alterations || {} };
}

/* ========================================================
   VALIDATION
======================================================== */
function clean(body) {
  const out = {};
  for (const f of FIELDS) {
    if (body[f] !== undefined && body[f] !== null) out[f] = String(body[f]).trim();
  }
  return out;
}

function pick(rec) {
  const out = {};
  for (const f of FIELDS) out[f] = rec[f] === undefined || rec[f] === null ? "" : String(rec[f]);
  return out;
}

function validateRecord(rec, data, selfId) {
  const r = data.validationRules || {};
  const emailRe = new RegExp((r.email && r.email.pattern) || "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
  const phoneRe = new RegExp((r.phone && r.phone.pattern) || "^[0-9]{10}$");
  const min = (r.name && r.name.minLength) || 2;
  const max = (r.name && r.name.maxLength) || 50;

  if (rec.name.length < min || rec.name.length > max)
    return (r.name && r.name.message) || `Name must be between ${min} and ${max} characters`;
  if (!emailRe.test(rec.email)) return (r.email && r.email.message) || "Invalid email format";
  if (!phoneRe.test(rec.phone)) return (r.phone && r.phone.message) || "Phone number must be exactly 10 digits";
  if (rec.alternatePhone && !phoneRe.test(rec.alternatePhone)) return "Alternate number must be exactly 10 digits";
  if (rec.alternatePhone && rec.alternatePhone === rec.phone) return "Alternate number must differ from the primary number";
  if (rec.requests.length > 500) return "Requests must be 500 characters or fewer";

  const dup = data.customers.find(
    (c) => c.id !== selfId && c.email.toLowerCase() === rec.email.toLowerCase()
  );
  if (dup) return "This email is already registered";
  return null;
}

function validateSettings(s, data) {
  const cfg = data.config || {};
  const num = (v) => Number.isInteger(Number(v));
  if (!num(s.cupboards) || s.cupboards < (cfg.minCupboards || 1) || s.cupboards > (cfg.maxCupboards || 3))
    return "Invalid number of cupboards";
  if (!num(s.shelves) || s.shelves < (cfg.minShelves || 1) || s.shelves > (cfg.maxShelves || 10))
    return "Invalid number of shelves";
  if (s.height !== undefined && (!num(s.height) || s.height < (cfg.minHeight || 250) || s.height > (cfg.maxHeight || 600)))
    return "Invalid cupboard height";
  if (s.width !== undefined && (!num(s.width) || s.width < (cfg.minWidth || 120) || s.width > (cfg.maxWidth || 300)))
    return "Invalid cupboard width";
  if (cfg.doorTypes && !cfg.doorTypes.includes(s.doorType)) return "Invalid door type";
  if (cfg.doorStates && !cfg.doorStates.includes(s.doorState)) return "Invalid door state";
  return null;
}

/* ========================================================
   APP
======================================================== */
const app = express();
app.use(express.json());

const bad = (res, msg, code = 400) => res.status(code).json({ success: false, error: msg });
const wrap = (fn) => (req, res) => {
  try {
    fn(req, res);
  } catch (e) {
    console.error(e);
    bad(res, e.message, 500);
  }
};

// Static files (whitelist only, so server.js and alter.json are not exposed as static)
["index.html", "style.css", "style-extra.css", "script.js"].forEach((f) => {
  app.get(f === "index.html" ? ["/", "/index.html"] : "/" + f, (req, res) =>
    res.sendFile(path.join(__dirname, f))
  );
});
app.get("/config.json", (req, res) => {
  res.set("Cache-Control", "no-store");
  const { customers, ...publicConfig } = readData();
  res.json({ ...publicConfig, customers: [] });
});

app.post("/api/customer/login", wrap((req, res) => {
  const data = readData();
  const email = String(req.body.email || "").trim().toLowerCase();
  const phone = String(req.body.phone || "").replace(/\D/g, "");
  if (!email || phone.length !== 10) return bad(res, "Enter a valid email and 10-digit phone number");

  const customer = data.customers.find((entry) =>
    String(entry.email || "").trim().toLowerCase() === email &&
    String(entry.phone || "").replace(/\D/g, "") === phone
  );
  if (!customer) return bad(res, "Account not found. Check your email and phone number.", 401);
  res.json({ success: true, customer });
}));

/* ---------- ADD  ->  config.json ---------- */
app.post("/api/customers", wrap((req, res) => {
  const data = readData();
  const rec = { ...pick({}), ...clean(req.body) };
  const err = validateRecord(rec, data, null);
  if (err) return bad(res, err);

  const now = new Date().toISOString();
  const customer = {
    id: "CUST_" + Date.now(),
    ...rec,
    createdAt: now,
    settings: { ...(data.defaultSettings || {}), ...(req.body.settings || {}), updatedAt: now }
  };
  const sErr = validateSettings(customer.settings, data);
  if (sErr) return bad(res, sErr);

  data.customers.push(customer);
  writeJSON(DATA_FILE, data);
  res.json({ success: true, customer });
}));

/* ---------- UPDATE  ->  config.json ---------- */
app.put("/api/customers/:id", wrap((req, res) => {
  const data = readData();
  const idx = data.customers.findIndex((c) => c.id === req.params.id);
  if (idx === -1) return bad(res, "Customer not found", 404);

  const existing = data.customers[idx];
  const rec = { ...pick(existing), ...clean(req.body) };
  const err = validateRecord(rec, data, existing.id);
  if (err) return bad(res, err);

  const settings = req.body.settings
    ? { ...(existing.settings || data.defaultSettings || {}), ...req.body.settings }
    : existing.settings;
  if (settings) {
    const settingsErr = validateSettings(settings, data);
    if (settingsErr) return bad(res, settingsErr);
  }
  data.customers[idx] = {
    ...existing,
    ...rec,
    ...(settings ? { settings: { ...settings, updatedAt: new Date().toISOString() } } : {}),
    updatedAt: new Date().toISOString()
  };
  writeJSON(DATA_FILE, data);
  res.json({ success: true, customer: data.customers[idx] });
}));

/* ---------- UPDATE cupboard settings  ->  config.json ---------- */
app.put("/api/customers/:id/settings", wrap((req, res) => {
  const data = readData();
  const idx = data.customers.findIndex((c) => c.id === req.params.id);
  if (idx === -1) return bad(res, "Customer not found", 404);

  const s = { ...req.body, updatedAt: new Date().toISOString() };
  const err = validateSettings(s, data);
  if (err) return bad(res, err);

  data.customers[idx].settings = s;
  writeJSON(DATA_FILE, data);
  res.json({ success: true, customer: data.customers[idx] });
}));

/* ---------- DELETE a customer record  ->  config.json ---------- */
app.delete("/api/customers/:id", wrap((req, res) => {
  const data = readData();
  const before = data.customers.length;
  data.customers = data.customers.filter((c) => c.id !== req.params.id);
  if (data.customers.length === before) return bad(res, "Customer not found", 404);
  writeJSON(DATA_FILE, data);

  // remove any altered copy too
  const alter = readAlter();
  if (alter.alterations[req.params.id]) {
    delete alter.alterations[req.params.id];
    writeJSON(ALTER_FILE, alter);
  }
  res.json({ success: true });
}));

/* ---------- ALTER  ->  alter.json ONLY (config.json is never touched) ---------- */
app.post("/api/customers/:id/alter", wrap((req, res) => {
  const data = readData(); // read-only
  const original = data.customers.find((c) => c.id === req.params.id);
  if (!original) return bad(res, "Customer not found", 404);

  const base = pick(original);
  const altered = { ...base, ...clean(req.body) };
  const err = validateRecord(altered, data, original.id);
  if (err) return bad(res, err);

  const alter = readAlter();
  const previous = alter.alterations[original.id];
  const removedFields = [...(previous?.removedFields || [])];
  if (previous?.altered) {
    for (const [key, value] of Object.entries(previous.altered)) {
      if (!FIELDS.includes(key) && !["id", "settings", "createdAt", "updatedAt"].includes(key)) {
        altered[key] = value;
      }
    }
  }
  if (req.body.settings) {
    altered.settings = { ...(original.settings || data.defaultSettings || {}), ...req.body.settings };
    const settingsErr = validateSettings(altered.settings, data);
    if (settingsErr) return bad(res, settingsErr);
  } else if (original.settings || data.defaultSettings) {
    altered.settings = { ...(original.settings || data.defaultSettings) };
  }

  const fieldAction = req.body.fieldAction;
  if (fieldAction?.type === "add") {
    const name = String(fieldAction.name || "").trim();
    if (!/^[a-zA-Z][a-zA-Z0-9 _-]{0,49}$/.test(name) || FIELDS.includes(name) ||
        ["id", "settings", "createdAt", "updatedAt"].includes(name)) {
      return bad(res, "Enter a valid new field name");
    }
    if (Object.prototype.hasOwnProperty.call(altered, name)) return bad(res, "That field already exists");
    const previousDeletion = removedFields.indexOf(`custom.${name}`);
    if (previousDeletion !== -1) removedFields.splice(previousDeletion, 1);
    altered[name] = String(fieldAction.value || "").trim();
  } else if (fieldAction?.type === "delete") {
    const field = String(fieldAction.field || "");
    const customName = field.startsWith("custom.") ? field.slice("custom.".length) : null;
    if (customName) {
      if (!Object.prototype.hasOwnProperty.call(altered, customName)) return bad(res, "Field not found");
      delete altered[customName];
    } else if (field.startsWith("settings.")) {
      const setting = field.slice("settings.".length);
      if (!altered.settings || !Object.prototype.hasOwnProperty.call(altered.settings, setting)) {
        return bad(res, "Field not found");
      }
      delete altered.settings[setting];
    } else {
      if (!FIELDS.includes(field) || !Object.prototype.hasOwnProperty.call(altered, field)) {
        return bad(res, "Field not found");
      }
      delete altered[field];
    }
    if (!removedFields.includes(field)) removedFields.push(field);
  } else if (fieldAction) {
    return bad(res, "Invalid field action");
  }

  for (const field of removedFields) {
    if (field.startsWith("custom.")) delete altered[field.slice("custom.".length)];
    else if (field.startsWith("settings.")) delete altered.settings?.[field.slice("settings.".length)];
    else delete altered[field];
  }

  const changedFields = FIELDS.filter((f) => altered[f] !== base[f]);
  if (altered.settings) {
    const originalSettings = original.settings || data.defaultSettings || {};
    for (const key of new Set([...Object.keys(originalSettings), ...Object.keys(altered.settings)])) {
      if (key !== "updatedAt" && altered.settings[key] !== originalSettings[key]) {
        changedFields.push(`settings.${key}`);
      }
    }
  }
  for (const key of Object.keys(altered)) {
    if (!FIELDS.includes(key) && !["id", "settings", "createdAt", "updatedAt"].includes(key)) {
      changedFields.push(`custom.${key}`);
    }
  }
  for (const field of removedFields) {
    if (!changedFields.includes(field)) changedFields.push(field);
  }
  if (!changedFields.length) return bad(res, "No changes to alter");

  alter.alterations[original.id] = {
    id: original.id,
    altered,
    changedFields,
    removedFields,
    alteredAt: new Date().toISOString()
  };
  writeJSON(ALTER_FILE, alter);
  res.json({ success: true, alteration: alter.alterations[original.id] });
}));

app.get("/api/alter", wrap((req, res) => res.json({ success: true, ...readAlter() })));

app.get("/api/alter/:id", wrap((req, res) => {
  const a = readAlter().alterations[req.params.id] || null;
  res.json({ success: true, alteration: a });
}));

/* ---------- DROP  ->  alter.json (one record, or everything) ---------- */
app.delete("/api/alter/:id", wrap((req, res) => {
  const alter = readAlter();
  if (!alter.alterations[req.params.id]) return bad(res, "No altered data for this customer", 404);
  delete alter.alterations[req.params.id];
  writeJSON(ALTER_FILE, alter);
  res.json({ success: true });
}));

app.delete("/api/alter", wrap((req, res) => {
  writeJSON(ALTER_FILE, { source: DATA_FILE, alterations: {} });
  res.json({ success: true });
}));

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Data file  (add/update/delete): ${DATA_FILE}`);
  console.log(`Alter file (alter/drop)       : ${ALTER_FILE}`);
});
