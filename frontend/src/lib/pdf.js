// Bug report as PDF. jsPDF is loaded on demand so it stays out of the main bundle.
export async function exportBugPdf({ bug, patch, scan }) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = 515;
  let y = 56;
  const text = (s, { size = 10, bold = false, color = [20, 23, 26], gap = 6 } = {}) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(...color);
    for (const line of doc.splitTextToSize(String(s ?? ""), W)) {
      if (y > 780) { doc.addPage(); y = 56; }
      doc.text(line, 40, y);
      y += size * 1.35;
    }
    y += gap;
  };
  text("Causix AI · bug report", { size: 9, color: [138, 147, 161] });
  text(`${bug.key}: ${bug.title}`, { size: 16, bold: true });
  text(`${bug.severity.toUpperCase()} · ${bug.type} · ${bug.status}${bug.page ? ` · page ${bug.page}` : ""}${scan ? ` · scan #${scan.number}` : ""}`, { color: [91, 100, 114], gap: 12 });
  text("What happened", { bold: true, size: 11 }); text(bug.description);
  if (bug.rootCause) { text("Root cause", { bold: true, size: 11 }); text(bug.rootCause); }
  if (bug.location) { text("Location", { bold: true, size: 11 }); text(`${bug.location.file}${bug.location.line ? `:${bug.location.line}` : ""} (${bug.location.method}, ${bug.location.confidence} confidence)`); }
  if (bug.stack) { text("Stack", { bold: true, size: 11 }); text(bug.stack.slice(0, 1200), { size: 8 }); }
  if (patch?.diff) { text(`Suggested fix · ${patch.status}`, { bold: true, size: 11 }); text(patch.diff.slice(0, 3000), { size: 8 }); }
  doc.save(`${bug.key}.pdf`);
}
