const ticketDate = document.querySelector("#ticketDate");
const ticketContent = document.querySelector("#ticketContent");
const ticketMessage = document.querySelector("#ticketMessage");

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

function setTicketMessage(text, type = "") {
  ticketMessage.textContent = text;
  ticketMessage.className = `message ${type}`.trim();
}

async function loadTicket() {
  const id = new URLSearchParams(window.location.search).get("id");

  if (!id) {
    ticketContent.innerHTML = `<div class="empty-state">لا يوجد رقم دور في هذا الرابط.</div>`;
    return;
  }

  try {
    const response = await fetch(`/api/bookings/${encodeURIComponent(id)}`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "لم يتم العثور على رقم الدور.");
    }

    ticketDate.textContent = `اليوم: ${data.label}`;
    ticketContent.innerHTML = `
      <div class="ticket-number">#${escapeHtml(data.booking.number)}</div>
      <div class="ticket-row">الاسم: <strong>${escapeHtml(data.booking.name)}</strong></div>
      <div class="ticket-row">الخدمة: <strong>${escapeHtml(data.booking.service)}</strong></div>
      <div class="ticket-row">السعر: <strong>${escapeHtml(data.booking.price)} د.أ</strong></div>
      <div class="ticket-note">احتفظ بهذه الصفحة لعرض رقمك عند الوصول.</div>
    `;
  } catch (error) {
    ticketContent.innerHTML = `<div class="empty-state">هذا الرقم غير موجود أو تم حذفه من الأدمن.</div>`;
    setTicketMessage(error.message, "error");
  }
}

loadTicket();
