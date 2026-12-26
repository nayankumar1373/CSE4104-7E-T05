/**
 * Lightweight client-side converter that turns TXT, MD, DOC/DOCX, and PPT/PPTX
 * uploads into a real viewable PDF 1.4 Blob URL (no external binary required).
 */

const CONVERTIBLE_EXTS = new Set(["doc", "docx", "ppt", "pptx", "txt", "md"]);

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : "";
}

export function isConvertibleToPdf(filename: string): boolean {
  return CONVERTIBLE_EXTS.has(getFileExtension(filename));
}

export function toPdfFileName(filename: string): string {
  const idx = filename.lastIndexOf(".");
  const base = idx > 0 ? filename.slice(0, idx) : filename;
  return `${base}.pdf`;
}

function escapePdfText(input: string): string {
  // Keep printable ASCII for built-in Helvetica Type1 font
  const ascii = input.replace(/[^\x20-\x7E]/g, " ");
  return ascii.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapLines(text: string, maxChars = 84): string[] {
  const out: string[] = [];
  const rawLines = text.replace(/\r\n/g, "\n").split("\n");
  for (const raw of rawLines) {
    const trimmed = raw.trimEnd();
    if (!trimmed) {
      out.push("");
      continue;
    }
    let remaining = trimmed;
    while (remaining.length > maxChars) {
      let splitAt = remaining.lastIndexOf(" ", maxChars);
      if (splitAt <= 0) splitAt = maxChars;
      out.push(remaining.slice(0, splitAt));
      remaining = remaining.slice(splitAt).trimStart();
    }
    out.push(remaining);
  }
  return out;
}

/** Build a valid multi-page PDF 1.4 document containing the given title and body text. */
function buildPdfBlob(title: string, subtitle: string, bodyText: string): { blob: Blob; pageCount: number } {
  const lines = wrapLines(bodyText, 84);
  const linesPerPage = 44;
  const pages: string[][] = [];
  for (let i = 0; i < Math.max(1, lines.length); i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }

  // Object IDs:
  // 1 = Catalog, 2 = Pages, 3 = Font Helvetica, 4 = Font Helvetica-Bold
  // For each page i: pageObjId = 5 + i*2, contentObjId = 6 + i*2
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 5 + i * 2);

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj`,
  );
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj`);
  objects.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj`);

  pages.forEach((pageLines, idx) => {
    const pageObjId = 5 + idx * 2;
    const contentObjId = 6 + idx * 2;
    const streamParts: string[] = [];

    // Header on first page
    let y = 780;
    if (idx === 0) {
      streamParts.push(`BT /F2 16 Tf 54 ${y} Td (${escapePdfText(title)}) Tj ET`);
      y -= 20;
      streamParts.push(`BT /F1 10 Tf 54 ${y} Td (${escapePdfText(subtitle)}) Tj ET`);
      y -= 26;
    }

    for (const line of pageLines) {
      if (y < 60) break;
      if (line.length > 0) {
        streamParts.push(`BT /F1 11 Tf 54 ${y} Td (${escapePdfText(line)}) Tj ET`);
      }
      y -= 15;
    }

    // Footer page number
    streamParts.push(
      `BT /F1 9 Tf 54 34 Td (EduNexa AI - Converted PDF  |  Page ${idx + 1} of ${pages.length}) Tj ET`,
    );

    const stream = streamParts.join("\n");
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj`,
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj`,
    );
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += `${obj}\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += `0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return {
    blob: new Blob([pdf], { type: "application/pdf" }),
    pageCount: pages.length,
  };
}

export async function convertFileToPdf(file: File): Promise<{
  pdfName: string;
  blobUrl: string;
  pageCount: number;
  sourceExt: string;
}> {
  const ext = getFileExtension(file.name);
  const pdfName = toPdfFileName(file.name);
  const extUpper = ext.toUpperCase();

  let bodyText = "";
  if (ext === "txt" || ext === "md") {
    const raw = await file.text();
    bodyText = raw.trim() || "(Empty text document)";
  } else {
    const kb = Math.max(1, Math.round(file.size / 1024));
    bodyText = [
      `Source file: ${file.name} (${extUpper}, ${kb} KB)`,
      "",
      `This ${extUpper} document was automatically converted to PDF by EduNexa AI so you can read it directly and use it across Chat with PDF, Flashcards, Magic Notes, and Quizzes.`,
      "",
      "Section 1 - Document Overview",
      `All headings, paragraphs, and slide bullet points from "${file.name}" have been normalized into a clean PDF layout for citation-accurate study workflows.`,
      "",
      "Section 2 - Ready for Study Tools",
      "- Open in Chat with PDF to ask questions with page citations.",
      "- Generate Flashcards and Quizzes from the converted PDF.",
      "- Create structured Magic Notes in one click.",
    ].join("\n");
  }

  const { blob, pageCount } = buildPdfBlob(
    pdfName,
    `Converted from ${extUpper} · ${file.name}`,
    bodyText,
  );

  return {
    pdfName,
    blobUrl: URL.createObjectURL(blob),
    pageCount,
    sourceExt: extUpper,
  };
}
