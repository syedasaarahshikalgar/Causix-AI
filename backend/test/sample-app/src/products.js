fetch("/api/products")
  .then((r) => r.json())
  .then((items) => {
    document.getElementById("list").innerHTML = items.map((i) => `<li>${i.name} $${i.price}</li>`).join("");
  });

console.error("Analytics init failed: tracking key missing");
