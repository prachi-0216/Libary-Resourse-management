/* ========================================================
   STATE & DOM ELEMENTS
======================================================== */
let appConfig = null;
let currentCustomer = null;
let saveTimer = null;

// Auth
const authContainer = document.getElementById("auth-container");
const authTabs = document.querySelectorAll(".auth-tab");
const loginTab = document.getElementById("login-tab");
const registerTab = document.getElementById("register-tab");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");

// Customer bar
const customerInfoBar = document.getElementById("customer-info");
const customerNameDisplay = document.getElementById("customer-name");
const customerIdDisplay = document.getElementById("customer-id");
const logoutBtn = document.getElementById("logout-btn");
const editBtn = document.getElementById("edit-btn");

// Edit modal
const editModal = document.getElementById("edit-modal");
const editForm = document.getElementById("edit-form");
const editId = document.getElementById("edit-id");
const editName = document.getElementById("edit-name");
const editEmail = document.getElementById("edit-email");
const editPhone = document.getElementById("edit-phone");
const editAltPhone = document.getElementById("edit-alt-phone");
const editRequests = document.getElementById("edit-requests");
const editCupboards = document.getElementById("edit-cupboards");
const editHeight = document.getElementById("edit-height");
const editWidth = document.getElementById("edit-width");
const editShelves = document.getElementById("edit-shelves");
const editDoorType = document.getElementById("edit-door-type");
const alterBtn = document.getElementById("alter-btn");
const dropBtn = document.getElementById("drop-btn");
const deleteBtn = document.getElementById("delete-btn");
const editClose = document.getElementById("edit-close");
const alterView = document.getElementById("alter-view");
const alterFieldAction = document.getElementById("alter-field-action");
const alterAddFieldControls = document.getElementById("alter-add-field-controls");
const alterDeleteFieldControls = document.getElementById("alter-delete-field-controls");
const alterNewFieldName = document.getElementById("alter-new-field-name");
const alterNewFieldValue = document.getElementById("alter-new-field-value");
const alterDeleteField = document.getElementById("alter-delete-field");

// Visualizer controls
const appContainer = document.querySelector(".app");
const cupboardsInput = document.getElementById("cupboards-input");
const heightInput = document.getElementById("height-input");
const shelvesInput = document.getElementById("shelves-input");
const widthInput = document.getElementById("width-input");
const doorTypeSelect = document.getElementById("door-type-input");
const shelfBadge = document.getElementById("shelf-recommendation-badge");
const applyRecBtn = document.getElementById("apply-recommendation-btn");
const warningContainer = document.getElementById("warning-container");
const warningMsg = warningContainer ? warningContainer.querySelector(".warning-message") : null;
const customCupboardFields = document.getElementById("custom-cupboard-fields");
const customCupboardFieldsList = document.getElementById("custom-cupboard-fields-list");

const cupboards = [
  document.querySelector(".cupboard.c1"),
  document.querySelector(".cupboard.c2"),
  document.querySelector(".cupboard.c3")
];

/* ========================================================
   HELPERS
======================================================== */
function showNotification(text, type = "info") {
  let toast = document.getElementById("message-container");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "message-container";
    document.body.appendChild(toast);
  }
  toast.className = type;
  toast.textContent = text;
  toast.style.display = "block";
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (toast.style.display = "none"), 4000);
}

// One place for all server calls. Throws with the server's error message.
async function api(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error("Server not reachable. Run 'npm start' first.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const error = new Error(data.error || "Request failed");
    error.status = res.status;
    throw error;
  }
  return data;
}

// Keep the in-memory list, current user and localStorage in sync
function syncCustomer(customer) {
  const idx = appConfig.customers.findIndex((c) => c.id === customer.id);
  if (idx !== -1) appConfig.customers[idx] = customer;
  else appConfig.customers.push(customer);
  currentCustomer = customer;
  localStorage.setItem("current_customer", JSON.stringify(customer));
  customerNameDisplay.textContent = customer.name;
  customerIdDisplay.textContent = customer.id;
}

/* ========================================================
   LOAD CONFIG
======================================================== */
async function loadConfig() {
  try {
    const res = await fetch("/config.json?t=" + Date.now());
    if (!res.ok) throw new Error("Could not load config.json");
    appConfig = await res.json();
  } catch (err) {
    console.warn("Using fallback configuration", err);
    appConfig = {
      config: { minHeight: 250, maxHeight: 600, minWidth: 120, maxWidth: 300 },
      customers: []
    };
  }

  const savedUser = localStorage.getItem("current_customer");
  if (savedUser) {
    let parsed;
    try {
      parsed = JSON.parse(savedUser);
    } catch {
      localStorage.removeItem("current_customer");
      return;
    }
    try {
      const { customer } = await api("POST", "/api/customer/login", {
        email: parsed.email,
        phone: parsed.phone
      });
      loginSuccess(customer);
    } catch (err) {
      if (err.status === 401) localStorage.removeItem("current_customer");
    }
  }
}

/* ========================================================
   TAB SWITCHING & AUTH
======================================================== */
authTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    authTabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    const isLogin = tab.dataset.tab === "login";
    loginTab.classList.toggle("active", isLogin);
    registerTab.classList.toggle("active", !isLogin);
  });
});

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const phone = document.getElementById("login-phone").value.trim();

  try {
    const { customer } = await api("POST", "/api/customer/login", { email, phone });
    loginSuccess(customer);
    showNotification("Login successful!", "success");
  } catch (err) {
    showNotification(err.message, "error");
  }
});

// ADD -> config.json
registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const payload = {
    name: document.getElementById("register-name").value,
    email: document.getElementById("register-email").value.toLowerCase(),
    phone: document.getElementById("register-phone").value,
    alternatePhone: document.getElementById("register-alt-phone").value,
    requests: document.getElementById("register-requests").value,
    settings: currentSettings()
  };

  try {
    const { customer } = await api("POST", "/api/customers", payload);
    appConfig.customers.push(customer);
    registerForm.reset();
    loginSuccess(customer);
    showNotification("Customer added!", "success");
  } catch (err) {
    showNotification(err.message, "error");
  }
});

function loginSuccess(customer) {
  currentCustomer = customer;
  localStorage.setItem("current_customer", JSON.stringify(customer));

  authContainer.style.display = "none";
  customerInfoBar.style.display = "flex";
  customerNameDisplay.textContent = customer.name;
  customerIdDisplay.textContent = customer.id;

  if (customer.settings) {
    cupboardsInput.value = customer.settings.cupboards || 1;
    heightInput.value = customer.settings.height || 270;
    widthInput.value = customer.settings.width || 160;
    shelvesInput.value = customer.settings.shelves || 2;
    doorTypeSelect.value = customer.settings.doorType || "solid";
    const radio = document.querySelector(
      `input[name="doorState"][value="${customer.settings.doorState || "open"}"]`
    );
    if (radio) radio.checked = true;
  }

  updateCupboardVisualizer(false); // restoring settings must not trigger a save
  loadCustomCupboardFields();
}

logoutBtn.addEventListener("click", logout);

function logout() {
  currentCustomer = null;
  localStorage.removeItem("current_customer");
  customerInfoBar.style.display = "none";
  editModal.style.display = "none";
  renderCustomCupboardFields(null);
  authContainer.style.display = "flex";
  loginForm.reset();
  registerForm.reset();
}

/* ========================================================
   EDIT: UPDATE / ALTER / DROP / DELETE
======================================================== */
function editValues() {
  return {
    name: editName.value,
    email: editEmail.value.toLowerCase(),
    phone: editPhone.value,
    alternatePhone: editAltPhone.value,
    requests: editRequests.value,
    settings: {
      cupboards: Number(editCupboards.value),
      height: Number(editHeight.value),
      width: Number(editWidth.value),
      shelves: Number(editShelves.value),
      doorType: editDoorType.value,
      doorState: currentSettings().doorState
    }
  };
}

function openEditModal() {
  if (!currentCustomer) return;
  editId.textContent = currentCustomer.id;
  editName.value = currentCustomer.name || "";
  editEmail.value = currentCustomer.email || "";
  editPhone.value = currentCustomer.phone || "";
  editAltPhone.value = currentCustomer.alternatePhone || "";
  editRequests.value = currentCustomer.requests || "";
  editCupboards.value = cupboardsInput.value;
  editHeight.value = heightInput.value;
  editWidth.value = widthInput.value;
  editShelves.value = shelvesInput.value;
  editDoorType.value = doorTypeSelect.value;
  editModal.style.display = "flex";
  loadAlterView();
}

function closeEditModal() {
  editModal.style.display = "none";
}

editBtn.addEventListener("click", openEditModal);
editClose.addEventListener("click", closeEditModal);
editModal.addEventListener("click", (e) => {
  if (e.target === editModal) closeEditModal();
});

// UPDATE -> config.json (change existing values or add new ones)
editForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const { customer } = await api("PUT", `/api/customers/${currentCustomer.id}`, editValues());
    syncCustomer(customer);
    cupboardsInput.value = customer.settings.cupboards;
    heightInput.value = customer.settings.height;
    widthInput.value = customer.settings.width;
    shelvesInput.value = customer.settings.shelves;
    doorTypeSelect.value = customer.settings.doorType;
    updateCupboardVisualizer(false);
    showNotification("Updated successfully", "success");
  } catch (err) {
    showNotification(err.message, "error");
  }
});

// ALTER -> alter.json only (config.json stays untouched)
async function saveAlteration(fieldAction) {
  try {
    await api("POST", `/api/customers/${currentCustomer.id}/alter`, {
      ...editValues(),
      ...(fieldAction ? { fieldAction } : {})
    });
    showNotification("Alteration saved", "success");
    await loadAlterView();
  } catch (err) {
    showNotification(err.message, "error");
  }
}

alterBtn.addEventListener("click", () => saveAlteration());
alterFieldAction.addEventListener("change", () => {
  alterAddFieldControls.hidden = alterFieldAction.value !== "add";
  alterDeleteFieldControls.hidden = alterFieldAction.value !== "delete";
});

document.getElementById("add-alter-field").addEventListener("click", () => {
  const name = alterNewFieldName.value.trim();
  if (!name || !alterNewFieldValue.value.trim()) {
    showNotification("Enter a field name and value", "error");
    return;
  }
  saveAlteration({ type: "add", name, value: alterNewFieldValue.value.trim() });
});

document.getElementById("delete-alter-field").addEventListener("click", () => {
  if (!alterDeleteField.value) {
    showNotification("Choose a field to delete", "error");
    return;
  }
  saveAlteration({ type: "delete", field: alterDeleteField.value });
});

// DROP -> removes this customer's altered data from alter.json
dropBtn.addEventListener("click", async () => {
  if (!confirm("Drop the altered data for this customer ")) return;
  try {
    await api("DELETE", `/api/alter/${currentCustomer.id}`);
    showNotification("Altered data dropped ", "success");
    loadAlterView();
  } catch (err) {
    showNotification(err.message, "error");
  }
});

// DELETE -> removes the customer record from config.json
deleteBtn.addEventListener("click", async () => {
  if (!confirm("Delete this customer ? This cannot be undone.")) return;
  try {
    await api("DELETE", `/api/customers/${currentCustomer.id}`);
    appConfig.customers = appConfig.customers.filter((c) => c.id !== currentCustomer.id);
    showNotification("Customer deleted ", "success");
    logout();
  } catch (err) {
    showNotification(err.message, "error");
  }
});

const FIELD_LABELS = {
  name: "Full Name",
  email: "Email",
  phone: "Phone",
  alternatePhone: "Alternate Number",
  requests: "Requests",
  "settings.cupboards": "Number of Cupboards",
  "settings.height": "Cupboard Height",
  "settings.width": "Cupboard Width",
  "settings.shelves": "Number of Shelves",
  "settings.doorType": "Type of Doors",
  "settings.doorState": "Door State"
};

async function loadAlterView() {
  alterView.textContent = "";
  try {
    const { alteration } = await api("GET", `/api/alter/${currentCustomer.id}`);
    renderCustomCupboardFields(alteration);
    const alteredData = alteration ? alteration.altered : currentCustomer;
    alterDeleteField.textContent = "";
    Object.keys(FIELD_LABELS).forEach((key) => {
      const [section, field] = key.split(".");
      const value = field ? alteredData[section]?.[field] : alteredData[key];
      if (value === undefined) return;
      const option = document.createElement("option");
      option.value = key;
      option.textContent = FIELD_LABELS[key];
      alterDeleteField.appendChild(option);
    });
    Object.keys(alteredData).forEach((key) => {
      if (FIELD_LABELS[key] || ["id", "settings", "createdAt", "updatedAt"].includes(key)) return;
      const option = document.createElement("option");
      option.value = `custom.${key}`;
      option.textContent = key;
      alterDeleteField.appendChild(option);
    });

    if (!alteration) {
      const p = document.createElement("div");
      p.className = "empty";
      p.textContent = "No altered data for this customer.";
      alterView.appendChild(p);
      return;
    }

    const table = document.createElement("table");
    alteration.changedFields.forEach((key) => {
      const tr = document.createElement("tr");
      if (alteration.changedFields.includes(key)) tr.className = "changed";
      const k = document.createElement("td");
      const v = document.createElement("td");
      const customName = key.startsWith("custom.") ? key.slice("custom.".length) : null;
      const [section, field] = key.split(".");
      const value = customName
        ? alteration.altered[customName]
        : field
          ? alteration.altered[section]?.[field]
          : alteration.altered[key];
      k.textContent = customName || FIELD_LABELS[key] || key;
      v.textContent = alteration.removedFields?.includes(key)
        ? "(deleted)"
        : value === undefined || value === ""
          ? "-"
          : String(value);
      tr.append(k, v);
      table.appendChild(tr);
    });
    alterView.appendChild(table);

    const stamp = document.createElement("div");
    stamp.className = "stamp";
    stamp.textContent = `Altered: ${new Date(alteration.alteredAt).toLocaleString()} (highlighted rows differ from config.json)`;
    alterView.appendChild(stamp);
  } catch (err) {
    alterView.textContent = err.message;
  }
}

function renderCustomCupboardFields(alteration) {
  customCupboardFieldsList.textContent = "";
  const removedFields = alteration?.removedFields || [];
  const fieldNames = [...new Set((alteration?.changedFields || [])
    .filter((field) => field.startsWith("custom.") && !removedFields.includes(field))
    .map((field) => field.slice("custom.".length)))];

  fieldNames.forEach((name) => {
    if (!Object.prototype.hasOwnProperty.call(alteration.altered, name)) return;
    const group = document.createElement("div");
    group.className = "control-group custom-setting-field";
    const label = document.createElement("label");
    label.textContent = name;
    const value = document.createElement("div");
    value.className = "custom-setting-value";
    value.textContent = String(alteration.altered[name]);
    group.append(label, value);
    customCupboardFieldsList.appendChild(group);
  });

  customCupboardFields.hidden = customCupboardFieldsList.childElementCount === 0;
}

async function loadCustomCupboardFields() {
  if (!currentCustomer) {
    renderCustomCupboardFields(null);
    return;
  }
  try {
    const { alteration } = await api("GET", `/api/alter/${currentCustomer.id}`);
    renderCustomCupboardFields(alteration);
  } catch {
    renderCustomCupboardFields(null);
  }
}

/* ========================================================
   VISUALIZER LOGIC
======================================================== */
function getMaxShelvesForHeight(height) {
  if (height < 300) return 2;
  if (height < 400) return 4;
  if (height < 500) return 6;
  return 8;
}

function currentSettings() {
  return {
    cupboards: parseInt(cupboardsInput.value, 10) || 1,
    height: parseInt(heightInput.value, 10) || 270,
    width: parseInt(widthInput.value, 10) || 160,
    shelves: parseInt(shelvesInput.value, 10) || 2,
    doorType: doorTypeSelect.value,
    doorState: document.querySelector('input[name="doorState"]:checked').value
  };
}

function updateCupboardVisualizer(save = true) {
  const cupboardCount = parseInt(cupboardsInput.value, 10) || 1;
  const height = parseInt(heightInput.value, 10) || 270;
  const width = parseInt(widthInput.value, 10) || 160;
  const shelvesCount = parseInt(shelvesInput.value, 10) || 2;
  const doorType = doorTypeSelect.value;

  const maxAllowed = getMaxShelvesForHeight(height);
  shelfBadge.textContent = `Range ${height < 300 ? "250-299" : height < 400 ? "300-399" : height < 500 ? "400-499" : "500-600"}px: Max ${maxAllowed} Shelves`;
  shelvesInput.max = maxAllowed;

  if (warningContainer && warningMsg) {
    if (shelvesCount > maxAllowed) {
      warningContainer.style.display = "block";
      warningMsg.textContent = `Warning: Height ${height}px supports maximum ${maxAllowed} shelves.`;
    } else {
      warningContainer.style.display = "none";
    }
  }

  document.documentElement.style.setProperty("--cupboard-height", `${height}px`);
  document.documentElement.style.setProperty("--cupboard-width", `${width}px`);
  appContainer.className = "app door-" + doorType;

  cupboards.forEach((c, idx) => {
    if (idx < cupboardCount) {
      c.style.display = "block";

      const linesContainer = c.querySelector(".shelves-lines");
      linesContainer.innerHTML = "";
      for (let s = 0; s < shelvesCount; s++) {
        const div = document.createElement("div");
        div.className = "shelf-divider";
        linesContainer.appendChild(div);
      }

      const flapsContainer = c.querySelector(".flaps");
      flapsContainer.innerHTML = "";
      for (let f = 0; f < shelvesCount; f++) {
        const flap = document.createElement("div");
        flap.className = "flap";
        flapsContainer.appendChild(flap);
      }
    } else {
      c.style.display = "none";
    }
  });

  if (save && currentCustomer) scheduleSettingsSave();
}

// UPDATE cupboard settings -> config.json (debounced so typing doesn't spam the server)
function scheduleSettingsSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    if (!currentCustomer) return;
    try {
      const { customer } = await api("PUT", `/api/customers/${currentCustomer.id}/settings`, currentSettings());
      syncCustomer(customer);
    } catch (err) {
      showNotification(err.message, "error");
    }
  }, 500);
}

cupboardsInput.addEventListener("input", () => updateCupboardVisualizer());
heightInput.addEventListener("input", () => {
  const max = getMaxShelvesForHeight(parseInt(heightInput.value, 10));
  if (parseInt(shelvesInput.value, 10) > max) shelvesInput.value = max;
  updateCupboardVisualizer();
});
shelvesInput.addEventListener("input", () => updateCupboardVisualizer());
widthInput.addEventListener("input", () => updateCupboardVisualizer());
doorTypeSelect.addEventListener("change", () => updateCupboardVisualizer());
document.querySelectorAll('input[name="doorState"]').forEach((r) => {
  r.addEventListener("change", () => updateCupboardVisualizer());
});

applyRecBtn.addEventListener("click", () => {
  const h = parseInt(heightInput.value, 10) || 270;
  shelvesInput.value = getMaxShelvesForHeight(h);
  updateCupboardVisualizer();
});

// Click a cupboard to toggle open/close
cupboards.forEach((cb) => {
  cb.addEventListener("click", () => {
    const openRadio = document.getElementById("state-open");
    const closeRadio = document.getElementById("state-close");
    if (openRadio.checked) closeRadio.checked = true;
    else openRadio.checked = true;
    updateCupboardVisualizer();
  });
});

// Start
loadConfig().then(() => updateCupboardVisualizer(false));
