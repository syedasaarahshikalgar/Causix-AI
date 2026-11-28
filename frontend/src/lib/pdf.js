// Bug report as PDF. jsPDF is loaded on demand so it stays out of the main bundle.
export async function exportBugPdf({ bug, patch, scan }) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = 515;
  let y = 56;
  const text = (
    s,
    { size = 10, bold = false, color = [20, 23, 26], gap = 6 } = {},
  ) => {
    doc
      .setFont("helvetica", bold ? "bold" : "normal")
      .setFontSize(size)
      .setTextColor(...color);
    for (const line of doc.splitTextToSize(String(s ?? ""), W)) {
      if (y > 780) {
        doc.addPage();
        y = 56;
      }
      doc.text(line, 40, y);
      y += size * 1.35;
    }
    y += gap;
  };
  text("Causix AI · bug report", { size: 9, color: [138, 147, 161] });
  text(`${bug.key}: ${bug.title}`, { size: 16, bold: true });
  text(
    `${bug.severity.toUpperCase()} · ${bug.type} · ${bug.status}${bug.page ? ` · page ${bug.page}` : ""}${scan ? ` · scan #${scan.number}` : ""}`,
    { color: [91, 100, 114], gap: 12 },
  );
  text("What happened", { bold: true, size: 11 });
  text(bug.description);
  if (bug.rootCause) {
    text("Root cause", { bold: true, size: 11 });
    text(bug.rootCause);
  }
  if (bug.location) {
    text("Location", { bold: true, size: 11 });
    text(
      `${bug.location.file}${bug.location.line ? `:${bug.location.line}` : ""} (${bug.location.method}, ${bug.location.confidence} confidence)`,
    );
  }
  if (bug.stack) {
    text("Stack", { bold: true, size: 11 });
    text(bug.stack.slice(0, 1200), { size: 8 });
  }
  if (patch?.diff) {
    text(`Suggested fix · ${patch.status}`, { bold: true, size: 11 });
    text(patch.diff.slice(0, 3000), { size: 8 });
  }
  if (bug.domSnapshot) {
    text("DOM evidence", { bold: true, size: 11 });
    text(bug.domSnapshot.slice(0, 1800), { size: 8 });
  }
  if (bug.consoleLogs?.length) {
    text("Console evidence", { bold: true, size: 11 });
    text(bug.consoleLogs.join("\n").slice(0, 1600), { size: 8 });
  }
  if (bug.networkLogs?.length) {
    text("Network evidence", { bold: true, size: 11 });
    text(JSON.stringify(bug.networkLogs).slice(0, 1600), { size: 8 });
  }
  if (bug.screenshot || bug.evidence) {
    try {
      const uri =
        bug.evidence ||
        (await new Promise(async (resolve, reject) => {
          try {
            const response = await fetch(bug.screenshot);
            if (!response.ok) throw new Error("Screenshot unavailable");
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(await response.blob());
          } catch (err) {
            reject(err);
          }
        }));
      const image = doc.getImageProperties(uri),
        height = Math.min(350, (image.height * W) / image.width);
      if (y + height + 40 > 780) {
        doc.addPage();
        y = 56;
      }
      text("Screenshot at detection", { bold: true, size: 11 });
      doc.addImage(uri, "PNG", 40, y, W, height);
      y += height + 16;
    } catch {
      text("Screenshot could not be embedded; see the HTML report.", {
        size: 9,
      });
    }
  }
  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page);
    doc.setFontSize(8).setTextColor(120, 115, 135);
    doc.text(
      `Causix | Page ${page} of ${doc.getNumberOfPages()} | Review patches before applying`,
      40,
      820,
    );
  }
  doc.save(`${bug.key}.pdf`);
}
