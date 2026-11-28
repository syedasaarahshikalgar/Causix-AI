// window.__CART__ is injected by the checkout service, which is missing in this demo.
const cart = window.__CART__;

function renderTotal() {
  document.getElementById("total").textContent = cart.total;
}

renderTotal();

fetch("/api/cart/sync").then((r) => r.json());
