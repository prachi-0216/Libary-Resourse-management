/* ========================================================
   STATE & DOM ELEMENTS
======================================================== */
let appConfig = null;
let currentCustomer = null;

// Modal & Forms
const authContainer = document.getElementById("auth-container");
const authTabs = document.querySelectorAll(".auth-tab");
const loginTab = document.getElementById("login-tab");
const registerTab = document.getElementById("register-tab");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");

// Customer Bar
const customerInfoBar = document.getElementById("customer-info");
const customerNameDisplay = document.getElementById("customer-name");
const customerIdDisplay = document.getElementById("customer-id");
const logoutBtn = document.getElementById("logout-btn");

// Cupboard Visualizer Controls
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

const cupboards = [
  document.querySelector(".cupboard.c1"),
  document.querySelector(".cupboard.c2"),
  document.querySelector(".cupboard.c3")
];

/* ========================================================
   NOTIFICATION TOAST HELPER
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
  setTimeout(() => {
    toast.style.display = "none";
  }, 4000);
}

/* ========================================================
   LOAD CONFIG & CUSTOMERS
======================================================== */
async function loadConfig() {
  try {
    const res = await fetch("config.json?t=" + Date.now());
    if (!res.ok) throw new Error("Could not load config.json");
    appConfig = await res.json();
  } catch (err) {
    console.warn("Using fallback configuration", err);
    appConfig = {
      config: { minHeight: 250, maxHeight: 600, minWidth: 120, maxWidth: 300 },
      customers: []
    };
  }

  // Restore active customer session if exists
  const savedUser = localStorage.getItem("current_customer");
  if (savedUser) {
    const parsedUser = JSON.parse(savedUser);
    const exists = appConfig.customers.find((c) => c.id === parsedUser.id || c.email === parsedUser.email);
    if (exists) {
      loginSuccess(exists);
    }
  }
}

/* ========================================================
   SAVE CUSTOMER DATA DIRECTLY TO CONFIG.JSON
======================================================== */
async function saveCustomerData(newCustomer) {
  try {
    const res = await fetch("/api/save-customer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newCustomer)
    });

    const result = await res.json();
    if (!res.ok || !result.success) {
      throw new Error(result.error || "Could not save customer data.");
    }

    const savedCustomer = result.customer || newCustomer;
    const existingIdx = appConfig.customers.findIndex(
      (customer) => customer.id === savedCustomer.id
    );
    if (existingIdx !== -1) appConfig.customers[existingIdx] = savedCustomer;
    else appConfig.customers.push(savedCustomer);

    showNotification("Data successfully written to config.json!", "success");
    return true;
  } catch (err) {
    showNotification(`Could not save customer data: ${err.message}`, "error");
    return false;
  }
}

/* ========================================================
   TAB SWITCHING & AUTHENTICATION
======================================================== */
authTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    authTabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");

    const target = tab.dataset.tab;
    if (target === "login") {
      loginTab.classList.add("active");
      registerTab.classList.remove("active");
    } else {
      registerTab.classList.add("active");
      loginTab.classList.remove("active");
    }
  });
});

// Login submission
loginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const phone = document.getElementById("login-phone").value.trim();

  const found = appConfig.customers.find(
    (c) => c.email.toLowerCase() === email && c.phone.replace(/\D/g, "").endsWith(phone.slice(-10))
  );

  if (found) {
    loginSuccess(found);
    showNotification("Login successful!", "success");
  } else {
    showNotification("Account not found. Please register.", "error");
  }
});

// Registration submission
registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const name = document.getElementById("register-name").value.trim();
  const email = document.getElementById("register-email").value.trim().toLowerCase();
  const phone = document.getElementById("register-phone").value.trim();

  if (name.length < 2) {
    showNotification("Name must be at least 2 characters.", "error");
    return;
  }
  if (!/^[0-9]{10}$/.test(phone)) {
    showNotification("Phone must be exactly 10 digits.", "error");
    return;
  }

  // Duplicate Check
  const duplicate = appConfig.customers.find((c) => c.email.toLowerCase() === email);
  if (duplicate) {
    showNotification("This email is already registered. Please login.", "error");
    return;
  }

  const newCustomer = {
    id: "CUST_" + Date.now(),
    name: name,
    email: email,
    phone: phone,
    createdAt: new Date().toISOString(),
    settings: {
      cupboards: Number(cupboardsInput.value) || 1,
      height: Number(heightInput.value) || 270,
      width: Number(widthInput.value) || 160,
      shelves: Number(shelvesInput.value) || 2,
      doorType: doorTypeSelect.value || "solid",
      doorState: document.querySelector('input[name="doorState"]:checked')?.value || "open",
      updatedAt: new Date().toISOString()
    }
  };

  if (await saveCustomerData(newCustomer)) {
    registerForm.reset();
    loginSuccess(newCustomer);
  }
});

function loginSuccess(customer) {
  currentCustomer = customer;
  localStorage.setItem("current_customer", JSON.stringify(customer));

  authContainer.style.display = "none";
  customerInfoBar.style.display = "flex";
  customerNameDisplay.textContent = customer.name;
  customerIdDisplay.textContent = customer.id;

  // Restore settings if present
  if (customer.settings) {
    cupboardsInput.value = customer.settings.cupboards || 1;
    heightInput.value = customer.settings.height || 270;
    widthInput.value = customer.settings.width || 160;
    shelvesInput.value = customer.settings.shelves || 2;
    doorTypeSelect.value = customer.settings.doorType || "solid";
    const radio = document.querySelector(`input[name="doorState"][value="${customer.settings.doorState || "open"}"]`);
    if (radio) radio.checked = true;
  }

  updateCupboardVisualizer();
}

// Logout
logoutBtn.addEventListener("click", () => {
  currentCustomer = null;
  localStorage.removeItem("current_customer");
  customerInfoBar.style.display = "none";
  authContainer.style.display = "flex";
  loginForm.reset();
  registerForm.reset();
});

/* ========================================================
   VISUALIZER LOGIC
======================================================== */
function getMaxShelvesForHeight(height) {
  if (height < 300) return 2;
  if (height < 400) return 4;
  if (height < 500) return 6;
  return 8;
}

function updateCupboardVisualizer() {
  const cupboardCount = parseInt(cupboardsInput.value, 10) || 1;
  const height = parseInt(heightInput.value, 10) || 270;
  const width = parseInt(widthInput.value, 10) || 160;
  const shelvesCount = parseInt(shelvesInput.value, 10) || 2;
  const doorType = doorTypeSelect.value;
  const doorState = document.querySelector('input[name="doorState"]:checked').value;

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

  // Update cupboard CSS properties
  document.documentElement.style.setProperty("--cupboard-height", `${height}px`);
  document.documentElement.style.setProperty("--cupboard-width", `${width}px`);
  appContainer.className = "app door-" + doorType;

  // Render cupboards and shelves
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

  // Sync settings dynamically to customer profile
  if (currentCustomer) {
    currentCustomer.settings = {
      cupboards: cupboardCount,
      height: height,
      width: width,
      shelves: shelvesCount,
      doorType: doorType,
      doorState: doorState,
      updatedAt: new Date().toISOString()
    };
    saveCustomerData(currentCustomer);
  }
}

// Event Listeners for inputs
cupboardsInput.addEventListener("input", updateCupboardVisualizer);
heightInput.addEventListener("input", () => {
  const max = getMaxShelvesForHeight(parseInt(heightInput.value, 10));
  if (parseInt(shelvesInput.value, 10) > max) {
    shelvesInput.value = max;
  }
  updateCupboardVisualizer();
});
shelvesInput.addEventListener("input", updateCupboardVisualizer);
widthInput.addEventListener("input", updateCupboardVisualizer);
doorTypeSelect.addEventListener("change", updateCupboardVisualizer);
document.querySelectorAll('input[name="doorState"]').forEach((r) => {
  r.addEventListener("change", updateCupboardVisualizer);
});

applyRecBtn.addEventListener("click", () => {
  const h = parseInt(heightInput.value, 10) || 270;
  shelvesInput.value = getMaxShelvesForHeight(h);
  updateCupboardVisualizer();
});

// Interactive door click toggle
cupboards.forEach((cb) => {
  cb.addEventListener("click", () => {
    const openRadio = document.getElementById("state-open");
    const closeRadio = document.getElementById("state-close");
    if (openRadio.checked) {
      closeRadio.checked = true;
    } else {
      openRadio.checked = true;
    }
    updateCupboardVisualizer();
  });
});

// Start lifecycle
loadConfig().then(() => {
  updateCupboardVisualizer();
});