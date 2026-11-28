export async function exportScanPdf({ scan, bugs, patches }) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  let y = 52;
  const text = (content, size = 11, bold = false) => {
    doc
      .setFont("helvetica", bold ? "bold" : "normal")
      .setFontSize(size)
      .setTextColor(38, 31, 58);
    for (const line of doc.splitTextToSize(String(content ?? ""), 510)) {
      if (y > 776) {
        doc.addPage();
        y = 52;
      }
      doc.text(line, 42, y);
      y += size * 1.5;
    }
    y += 8;
  };
  text(`Causix | Investigation #${scan.number}`, 20, true);
  text(scan.projectName || scan.repoUrl, 12);
  text(
    `${bugs.length} findings | ${patches.filter((p) => p.status === "verified").length} patches verified on separate branches`,
  );
  text(
    "Original source files were not modified. Verification checks specific observable failures; review intended behavior and combined changes before applying.",
  );
  for (const bug of bugs) {
    if (y > 620) {
      doc.addPage();
      y = 52;
    }
    text(`${bug.key}: ${bug.title}`, 13, true);
    text(`${bug.severity} | ${bug.source} | ${bug.status}`);
    text(bug.description);
    if (bug.location)
      text(
        `${bug.location.file}:${bug.location.line || "?"} | ${bug.location.confidence} confidence`,
      );
    if (bug.rootCause) text(bug.rootCause);
    const patch = patches.find((p) => p.bugId === bug.id);
    if (patch) {
      text(`Proposed fix | ${patch.status}`, 11, true);
      text(patch.reason || patch.attempts?.at(-1)?.reason);
      text(patch.diff.slice(0, 5000), 8);
    }
  }
  doc.save(`causix-scan-${scan.number}.pdf`);
}
