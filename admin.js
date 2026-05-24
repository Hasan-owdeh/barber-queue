const adminDate = document.querySelector("#adminDate");
const adminSummary = document.querySelector("#adminSummary");
const adminList = document.querySelector("#adminList");
const adminMessage = document.querySelector("#adminMessage");
const refreshAdmin = document.querySelector("#refreshAdmin");
const loginPanel = document.querySelector("#loginPanel");
const adminContent = document.querySelector("#adminContent");
const adminLoginForm = document.querySelector("#adminLoginForm");
const adminPassword = document.querySelector("#adminPassword");
const loginMessage = document.querySelector("#loginMessage");
const logoutAdmin = document.querySelector("#logoutAdmin");
const adminAddForm = document.querySelector("#adminAddForm");
const adminCustomerName = document.querySelector("#adminCustomerName");
const adminService = document.querySelector("#adminService");

let adminBookings = [];
let adminCompletedBookings = [];
let adminServices = [];

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (char) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return map[char];
  });
}

function setAdminMessage(text, type = "") {
  adminMessage.textContent = text;
  adminMessage.className = `message ${type}`.trim();
}

function setLoginMessage(text, type = "") {
  loginMessage.textContent = text;
  loginMessage.className = `message ${type}`.trim();
}

function showAdminContent() {
  loginPanel.hidden = true;
  adminContent.hidden = false;
}

function showLogin() {
  loginPanel.hidden = false;
  adminContent.hidden = true;
}

async function adminApi(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    ...options,
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "صار خطأ غير متوقع.");
  }
  return payload;
}

async function checkAdminSession() {
  try {
    const data = await adminApi("/api/admin/session");
    if (data.authenticated) {
      showAdminContent();
      await loadAdminBookings();
      return;
    }
  } catch {
    // Stay on login.
  }

  showLogin();
}

function renderAdminBookings() {
  const allCashBookings = [...adminBookings, ...adminCompletedBookings];
  const totalCash = allCashBookings.reduce((total, booking) => total + (Number(booking.price) || 0), 0);
  adminSummary.innerHTML = `
    <div>عدد الأدوار اليوم: <strong>${adminBookings.length}</strong></div>
    <div>الأدوار المكتملة: <strong>${adminCompletedBookings.length}</strong></div>
    <div>Total cash today: <strong>${totalCash.toFixed(2)} د.أ</strong></div>
  `;

  if (!adminBookings.length) {
    adminList.innerHTML = `<div class="empty-state">لا يوجد أرقام دور لهذا اليوم.</div>`;
    return;
  }

  const sorted = [...adminBookings].sort((a, b) => Number(a.number) - Number(b.number));
  adminList.innerHTML = sorted
    .map((booking) => {
      return `
        <article class="admin-booking">
          <div class="booking-number">#${escapeHtml(booking.number)}</div>
          <div class="admin-booking-details">
            <strong>${escapeHtml(booking.name)}</strong>
            <span>${escapeHtml(booking.service)}</span>
            <span>${escapeHtml(booking.price)} د.أ</span>
          </div>
          <div class="admin-actions">
            <button class="primary-button compact-button" data-complete-id="${escapeHtml(booking.id)}" type="button">تم</button>
            <button class="danger-button compact-button" data-delete-id="${escapeHtml(booking.id)}" type="button">إلغاء</button>
          </div>
        </article>
      `;
    })
    .join("");

  adminList.querySelectorAll("[data-complete-id]").forEach((button) => {
    button.addEventListener("click", async () => {
      await completeBooking(button.dataset.completeId);
    });
  });

  adminList.querySelectorAll("[data-delete-id]").forEach((button) => {
    button.addEventListener("click", async () => {
      await deleteBooking(button.dataset.deleteId);
    });
  });
}

function renderAdminServices() {
  if (adminService.children.length || !adminServices.length) {
    return;
  }

  adminService.innerHTML = adminServices
    .map((service) => {
      return `<option value="${escapeHtml(service.name)}">${escapeHtml(service.name)} - ${escapeHtml(service.price)} د.أ</option>`;
    })
    .join("");
}

async function loadAdminBookings(showMessage = false) {
  try {
    const data = await adminApi("/api/admin/bookings");
    adminBookings = data.bookings;
    adminCompletedBookings = data.completedBookings || [];
    adminServices = data.services || adminServices;
    adminDate.textContent = `اليوم: ${data.label}`;
    renderAdminServices();
    renderAdminBookings();
    if (showMessage) {
      setAdminMessage("تم تحديث أرقام الدور.", "success");
    }
  } catch (error) {
    setAdminMessage(`تعذر تحميل أرقام الدور: ${error.message}`, "error");
  }
}

async function deleteBooking(id) {
  try {
    const data = await adminApi(`/api/admin/bookings/${id}`, { method: "DELETE" });
    adminBookings = data.bookings;
    adminCompletedBookings = data.completedBookings || [];
    renderAdminBookings();
    setAdminMessage("تم إلغاء رقم الدور، والرقم رجع متاح للدور القادم.", "success");
  } catch (error) {
    setAdminMessage(error.message, "error");
  }
}

async function completeBooking(id) {
  try {
    const data = await adminApi(`/api/admin/bookings/${id}/complete`, { method: "POST" });
    adminBookings = data.bookings;
    adminCompletedBookings = data.completedBookings || [];
    renderAdminBookings();
    setAdminMessage("تم إنهاء الدور، والعد سيكمل من الرقم التالي.", "success");
  } catch (error) {
    setAdminMessage(error.message, "error");
  }
}

refreshAdmin.addEventListener("click", () => {
  loadAdminBookings(true);
});

adminAddForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = adminCustomerName.value.trim();
  const service = adminService.value;

  if (!name || !service) {
    setAdminMessage("اكتب اسم الزبون واختار الخدمة.", "error");
    return;
  }

  try {
    const data = await adminApi("/api/bookings", {
      method: "POST",
      body: JSON.stringify({ name, service }),
    });
    adminBookings = data.bookings;
    adminCompletedBookings = data.completedBookings || [];
    adminCustomerName.value = "";
    await loadAdminBookings();
    setAdminMessage(`تمت إضافة الزبون. رقم الدور: #${data.booking.number}`, "success");
  } catch (error) {
    setAdminMessage(error.message, "error");
  }
});

adminLoginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const data = await adminApi("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ password: adminPassword.value }),
    });

    if (data.authenticated) {
      adminPassword.value = "";
      showAdminContent();
      await loadAdminBookings(true);
      setLoginMessage("");
    }
  } catch (error) {
    setLoginMessage(error.message, "error");
  }
});

logoutAdmin.addEventListener("click", async () => {
  await adminApi("/api/admin/logout", { method: "POST" });
  showLogin();
});

checkAdminSession();
setInterval(() => {
  if (!adminContent.hidden) {
    loadAdminBookings();
  }
}, 5000);
