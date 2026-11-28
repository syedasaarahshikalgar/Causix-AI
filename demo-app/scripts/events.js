const filters = document.querySelectorAll("[data-filter]");
const cards = document.querySelectorAll("[data-category]");

filters.forEach((button) => {
  button.addEventListener("click", () => {
    const category = button.dataset.filter;
    let visible = 0;
    filters.forEach((filter) =>
      filter.setAttribute("aria-pressed", String(filter === button)),
    );
    cards.forEach((card) => {
      card.hidden = category !== "all" && card.dataset.category !== category;
      if (!card.hidden) visible += 1;
    });
    document.getElementById("filter-status").textContent =
      category === "all"
        ? "Showing all 3 experiences."
        : `Showing ${visible} ${category} experience${visible === 1 ? "" : "s"}.`;
  });
});
