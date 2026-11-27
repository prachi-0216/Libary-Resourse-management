const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 3001;
const CONFIG_FILE = path.join(__dirname, "config.json");

const mimeTypes = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json"
};

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url.startsWith("/api/alter-customer/") && req.method === "GET") {
    const id = decodeURIComponent(req.url.split("/").pop());
    const alterFile = path.join(__dirname, "alter.json");
    let alterations = {};
    try { alterations = JSON.parse(fs.readFileSync(alterFile, "utf8")); } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true, alteration: alterations[id] || null }));
    return;
  }

  if (req.url.startsWith("/api/alter-customer/") && req.method === "DELETE") {
    const id = decodeURIComponent(req.url.split("/").pop());
    const alterFile = path.join(__dirname, "alter.json");
    let alterations = {};
    try { alterations = JSON.parse(fs.readFileSync(alterFile, "utf8")); } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    delete alterations[id];
    fs.writeFileSync(alterFile, JSON.stringify(alterations, null, 2), "utf8");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true }));
    return;
  }

  if (req.url.startsWith("/api/delete-customer/") && req.method === "DELETE") {
    const id = decodeURIComponent(req.url.split("/").pop());
    const currentData = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
    const before = currentData.customers.length;
    currentData.customers = currentData.customers.filter((customer) => customer.id !== id);
    if (before === currentData.customers.length) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: false, error: "Customer not found." }));
      return;
    }

    if (req.url.startsWith("/api/alter-customer/") && req.method === "POST") {
      const id = decodeURIComponent(req.url.split("/").pop());
      let body = "";
      req.on("data", (chunk) => { body += chunk.toString(); });
      req.on("end", () => {
        try {
          const payload = JSON.parse(body);
          const currentData = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
          const customer = currentData.customers.find((entry) => entry.id === id);
          if (!customer) throw new Error("Customer not found.");
          const alterFile = path.join(__dirname, "alter.json");
          let alterations = {};
          try { alterations = JSON.parse(fs.readFileSync(alterFile, "utf8")); } catch (error) {
            if (error.code !== "ENOENT") throw error;
          }
          const altered = { ...(alterations[id]?.altered || {}), name: payload.name, email: payload.email, phone: payload.phone, alternatePhone: payload.alternatePhone, requests: payload.requests, settings: payload.settings };
          if (payload.fieldAction?.type === "add") {
            const field = String(payload.fieldAction.name || "").trim();
            if (!/^[a-zA-Z][a-zA-Z0-9 _-]{0,49}$/.test(field)) throw new Error("Enter a valid new field name.");
            altered[field] = String(payload.fieldAction.value || "").trim();
          }
          if (payload.fieldAction?.type === "delete") delete altered[payload.fieldAction.field];
          const changedFields = Object.keys(altered).filter((key) => key !== "settings" && altered[key] !== customer[key]);
          alterations[id] = { id, altered, changedFields, removedFields: [], alteredAt: new Date().toISOString() };
          fs.writeFileSync(alterFile, JSON.stringify(alterations, null, 2), "utf8");
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: true, alteration: alterations[id] }));
        } catch (error) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: false, error: error.message }));
        }
      });
      return;
    }
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(currentData, null, 2), "utf8");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true }));
    return;
  }

  // POST Endpoint to append/update customer in config.json
  if (req.method === "POST" && req.url === "/api/save-customer") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString();
    });

    req.on("end", () => {
      try {
        const payload = JSON.parse(body);

        // Read current config.json from disk
        const currentData = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));

        if (!currentData.customers) {
          currentData.customers = [];
        }

        if (!payload || !payload.id || !payload.email) {
          throw new Error("Customer ID and email are required.");
        }
        const rules = currentData.validationRules || {};
        const name = String(payload.name || "").trim();
        const email = String(payload.email || "").trim().toLowerCase();
        const phone = String(payload.phone || "").trim();
        const alternatePhone = String(payload.alternatePhone || "").trim();
        if (name.length < (rules.name?.minLength || 2) || name.length > (rules.name?.maxLength || 50)) {
          throw new Error(rules.name?.message || "Name must be between 2 and 50 characters.");
        }
        if (!(new RegExp(rules.email?.pattern || "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")).test(email)) {
          throw new Error(rules.email?.message || "Invalid email format.");
        }
        if (!(new RegExp(rules.phone?.pattern || "^[0-9]{10}$")).test(phone)) {
          throw new Error(rules.phone?.message || "Phone number must be exactly 10 digits.");
        }
        if (alternatePhone && !/^[0-9]{10}$/.test(alternatePhone)) {
          throw new Error("Alternate number must be exactly 10 digits.");
        }
        if (alternatePhone && alternatePhone === phone) {
          throw new Error("Alternate number must differ from the primary number.");
        }
        payload.name = name;
        payload.email = email;
        payload.phone = phone;
        payload.alternatePhone = alternatePhone;
        payload.requests = String(payload.requests || "").trim();
        if (payload.requests.length > 500) throw new Error("Requests must be 500 characters or fewer.");

        currentData.customers = currentData.customers || [];
        const normalizedEmail = String(payload.email).trim().toLowerCase();
        const existingIndex = currentData.customers.findIndex(
          (customer) => customer.id === payload.id
        );
        const duplicateEmail = currentData.customers.find(
          (customer) => String(customer.email || "").trim().toLowerCase() === normalizedEmail
        );
        if (duplicateEmail && duplicateEmail.id !== payload.id) {
          res.writeHead(409, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: false, error: "This email is already registered." }));
          return;
        }

        if (req.method === "DELETE" && req.url.startsWith("/api/delete-customer/")) {
          const id = decodeURIComponent(req.url.split("/").pop());
          try {
            const currentData = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
            const before = currentData.customers.length;
            currentData.customers = currentData.customers.filter((customer) => customer.id !== id);
            if (before === currentData.customers.length) throw new Error("Customer not found.");
            fs.writeFileSync(CONFIG_FILE, JSON.stringify(currentData, null, 2), "utf8");
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true }));
          } catch (error) {
            res.writeHead(error.message === "Customer not found." ? 404 : 500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, error: error.message }));
          }
          return;
        }

        if (req.url.startsWith("/api/alter-customer/") && ["GET", "POST", "DELETE"].includes(req.method)) {
          const id = decodeURIComponent(req.url.split("/").pop());
          const alterFile = path.join(__dirname, "alter.json");
          const readAlter = () => {
            try { return JSON.parse(fs.readFileSync(alterFile, "utf8")); } catch (error) {
              if (error.code === "ENOENT") return {};
              throw error;
            }
          };
          const writeAlter = (data) => fs.writeFileSync(alterFile, JSON.stringify(data, null, 2), "utf8");
          if (req.method === "GET") {
            const alterations = readAlter();
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, alteration: alterations[id] || null }));
            return;
          }
          if (req.method === "DELETE") {
            const alterations = readAlter();
            delete alterations[id];
            writeAlter(alterations);
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true }));
            return;
          }
          let body = "";
          req.on("data", (chunk) => { body += chunk.toString(); });
          req.on("end", () => {
            try {
              const payload = JSON.parse(body);
              const currentData = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
              const customer = currentData.customers.find((entry) => entry.id === id);
              if (!customer) throw new Error("Customer not found.");
              const alterations = readAlter();
              const previous = alterations[id] || { altered: {}, changedFields: [], removedFields: [] };
              const altered = { ...previous.altered, name: payload.name, email: payload.email, phone: payload.phone, alternatePhone: payload.alternatePhone, requests: payload.requests, settings: payload.settings };
              if (payload.fieldAction?.type === "add") {
                const field = String(payload.fieldAction.name || "").trim();
                if (!/^[a-zA-Z][a-zA-Z0-9 _-]{0,49}$/.test(field) || ["id", "settings", "createdAt", "updatedAt"].includes(field)) throw new Error("Enter a valid new field name.");
                altered[field] = String(payload.fieldAction.value || "").trim();
              }
              if (payload.fieldAction?.type === "delete") {
                const field = String(payload.fieldAction.field || "");
                delete altered[field];
                if (field.startsWith("settings.")) delete altered.settings[field.slice(9)];
              }
              const changedFields = Object.keys(altered).flatMap((key) => key === "settings"
                ? Object.keys(altered.settings || {}).filter((setting) => altered.settings[setting] !== customer.settings?.[setting]).map((setting) => `settings.${setting}`)
                : altered[key] !== customer[key] ? [key] : []);
              alterations[id] = { id, altered, changedFields, removedFields: [], alteredAt: new Date().toISOString() };
              writeAlter(alterations);
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ success: true, alteration: alterations[id] }));
            } catch (error) {
              res.writeHead(400, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ success: false, error: error.message }));
            }
          });
          return;
        }

        if (existingIndex !== -1) {
          const existing = currentData.customers[existingIndex];
          currentData.customers[existingIndex] = {
            ...existing,
            ...payload,
            id: existing.id,
            createdAt: existing.createdAt || payload.createdAt
          };
        } else {
          currentData.customers.push(payload);
        }

        const temporaryFile = CONFIG_FILE + ".tmp";
        fs.writeFileSync(temporaryFile, JSON.stringify(currentData, null, 2), "utf8");
        fs.renameSync(temporaryFile, CONFIG_FILE);

        console.log(`[SAVED] Customer record saved: ${payload.email}`);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          success: true,
          message: "Customer written to config.json",
          customer: existingIndex !== -1 ? currentData.customers[existingIndex] : payload
        }));
      } catch (err) {
        console.error("Failed to write to config.json:", err);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  // Serve static files
  const cleanUrl = req.url.split("?")[0];
  const filePath = path.join(__dirname, cleanUrl === "/" ? "index.html" : cleanUrl);
  const ext = path.extname(filePath);
  const contentType = mimeTypes[ext] || "text/plain";

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("404 Not Found");
    } else {
      res.writeHead(200, { "Content-Type": contentType });
      res.end(content);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Customer data file: ${CONFIG_FILE}`);
});