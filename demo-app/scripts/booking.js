// Intentional defect: a first-time visitor has no booking in memory.
// Causix can trace the exception to the next property read and propose a rule fix.
const booking = window.__ORBIT_BOOKING__;
const total = booking.total;

// This fallback already handles an empty booking once the unsafe read is fixed.
document.getElementById("booking-total").textContent =
  `₹${Number.isFinite(total) ? total : 0}`;
document.getElementById("booking-status").textContent =
  "No tickets selected yet. Explore an event to get started.";

document.getElementById("apply-code").addEventListener("click", () => {
  const code = document
    .getElementById("campus-code")
    .value.trim()
    .toUpperCase();
  document.getElementById("coupon-feedback").textContent =
    code === "ORBIT10"
      ? "Code recognised! Select tickets before applying your discount."
      : "Try ORBIT10 — this is a demonstration code.";
});
