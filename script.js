const MY_BOOKING_KEY = "barber-my-booking-v1";
let servicesList = [];

const todayLabel = document.querySelector("#todayLabel");
const bookingForm = document.querySelector("#bookingForm");
const customerName = document.querySelector("#customerName");
const services = document.querySelector("#services");
const currentBooking = document.querySelector("#currentBooking");
const message = document.querySelector("#message");
const clearOldBtn = document.querySelector("#clearOldBtn");
const submitBooking = document.querySelector("#submitBooking");

let bookings = [];
let serverDate = "";
let serverOnline = false;

function loadMyBooking() {
  try {
    return JSON.parse(localStorage.getItem(MY_BOOKING_KEY));
  } catch {
    return null;
  }
}

function saveMyBooking(booking) {
  localStorage.setItem(MY_BOOKING_KEY, JSON.stringify(booking));
}

function removeMyBooking() {
  localStorage.removeItem(MY_BOOKING_KEY);
}

function setMessage(text, type = "") {
  message.textContent = text;
  message.className = `message ${type}`.trim();
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "صار خطأ غير متوقع.");
  }
  return payload;
}

async function loadBookings() {
  const data = await api("/api/bookings");
  bookings = data.bookings;
  servicesList = data.services || servicesList;
  serverDate = data.date;
  serverOnline = true;
  submitBooking.disabled = false;
  todayLabel.textContent = `اليوم: ${data.label}`;

  const myBooking = loadMyBooking();
  if (myBooking && myBooking.date !== serverDate) {
    removeMyBooking();
  }
}

function renderServices() {
  if (services.children.length) {
    return;
  }

  services.innerHTML = "";

  servicesList.forEach((service, index) => {
    const id = `service-${index}`;
    const label = document.createElement("label");
    label.className = "service-option";
    label.htmlFor = id;
    label.innerHTML = `
      <input id="${id}" name="service" type="radio" value="${escapeHtml(service.name)}" ${index === 0 ? "checked" : ""} />
      <span>${escapeHtml(service.name)}</span>
      <strong class="service-price">${escapeHtml(service.price)} د.أ</strong>
    `;
    services.appendChild(label);
  });
}

function renderCurrentBooking() {
  const myBooking = loadMyBooking();
  const stillBooked = myBooking && bookings.some((booking) => booking.id === myBooking.id);

  if (!myBooking || myBooking.date !== serverDate || !stillBooked) {
    removeMyBooking();
    currentBooking.textContent = "لا يوجد رقم دور حالي لهذا اليوم.";
    return;
  }

  currentBooking.innerHTML = `
    <div class="booking-card">
      <div class="queue-number">#${escapeHtml(myBooking.number)}</div>
      <div>الاسم: <strong>${escapeHtml(myBooking.name)}</strong></div>
      <div>الخدمة: <strong>${escapeHtml(myBooking.service)}</strong></div>
      <div>السعر: <strong>${escapeHtml(myBooking.price)} د.أ</strong></div>
      <a class="admin-link secondary-link" href="/ticket.html?id=${encodeURIComponent(myBooking.id)}">فتح صفحة رقمي</a>
    </div>
  `;
}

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

function render() {
  renderServices();
  renderCurrentBooking();
}

async function refresh() {
  await loadBookings();
  render();
}

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = customerName.value.trim();

  if (!name) {
    setMessage("اكتب اسمك قبل تأكيد الحجز.", "error");
    return;
  }

  const selectedService = bookingForm.elements.service?.value;
  if (!selectedService) {
    setMessage("اختار الخدمة المطلوبة.", "error");
    return;
  }

  try {
    const data = await api("/api/bookings", {
      method: "POST",
      body: JSON.stringify({ name, service: selectedService }),
    });

    bookings = data.bookings;
    saveMyBooking(data.booking);
    customerName.value = "";
    render();
    setMessage(`تم تسجيل دورك بنجاح. رقمك: #${data.booking.number}`, "success");
    window.location.href = `/ticket.html?id=${encodeURIComponent(data.booking.id)}`;
  } catch (error) {
    await refresh();
    setMessage(error.message, "error");
  }
});

clearOldBtn.addEventListener("click", async () => {
  await refresh();
  setMessage("تم تحديث حجوزات اليوم.", "success");
});

refresh().catch((error) => {
  serverOnline = false;
  bookings = [];
  submitBooking.disabled = true;
  todayLabel.textContent = "شغّل السيرفر أولاً";
  render();
  setMessage(`السيرفر غير شغال. افتح start.bat واترك النافذة مفتوحة. (${error.message})`, "error");
});
