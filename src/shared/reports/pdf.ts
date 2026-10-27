/**
 * PDF simples dos relatórios (título, seções com tabela e rodapé) com o `pdfkit` e a Helvetica
 * padrão, que cobre os acentos do português. TS puro, sem Nest.
 */
import PDFDocument from "pdfkit";

export interface PdfColumn {
  header: string;
  /** Fração da largura útil; a soma das colunas deve dar 1. */
  width: number;
  align?: "left" | "right";
}

export interface PdfSection {
  title: string;
  columns: PdfColumn[];
  rows: string[][];
  /** Texto quando não há linhas. */
  empty?: string;
}

export interface PdfReport {
  title: string;
  subtitle: string;
  /** Linhas de destaque antes das seções ("Gasto no mês: R$ 1.234,56"). */
  highlights: string[];
  sections: PdfSection[];
  footer: string;
}

const MARGIN = 48;
const ROW_GAP = 4;
const MUTED = "#6b7280";
const TEXT = "#1f2933";
const LINE = "#d1d5db";

export function renderPdf(report: PdfReport, createdAt: Date): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
    info: { Title: report.title, Author: "Guará", CreationDate: createdAt },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const width = doc.page.width - MARGIN * 2;
  const bottom = () => doc.page.height - MARGIN - 24;

  doc.fillColor(TEXT).font("Helvetica-Bold").fontSize(18).text(report.title);
  doc.moveDown(0.2).font("Helvetica").fontSize(10).fillColor(MUTED).text(report.subtitle);
  doc.moveDown(0.8).fillColor(TEXT).fontSize(11);
  for (const line of report.highlights) doc.text(line);

  for (const section of report.sections) {
    doc.moveDown(1.2);
    if (doc.y > bottom() - 60) doc.addPage();
    doc.font("Helvetica-Bold").fontSize(13).fillColor(TEXT).text(section.title, MARGIN);
    doc.moveDown(0.4);
    if (section.rows.length === 0) {
      doc
        .font("Helvetica")
        .fontSize(10)
        .fillColor(MUTED)
        .text(section.empty ?? "—", MARGIN);
      continue;
    }
    const drawRow = (cells: string[], bold: boolean) => {
      doc
        .font(bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(9)
        .fillColor(bold ? MUTED : TEXT);
      const heights = cells.map((value, index) =>
        doc.heightOfString(value, { width: section.columns[index]!.width * width - 6 }),
      );
      const height = Math.max(...heights);
      if (doc.y + height > bottom()) {
        doc.addPage();
        if (!bold)
          drawRow(
            section.columns.map((column) => column.header),
            true,
          );
      }
      const y = doc.y;
      let x = MARGIN;
      cells.forEach((value, index) => {
        const column = section.columns[index]!;
        doc.text(value, x, y, { width: column.width * width - 6, align: column.align ?? "left" });
        x += column.width * width;
      });
      doc.y = y + height + ROW_GAP;
      doc
        .moveTo(MARGIN, doc.y - ROW_GAP / 2)
        .lineTo(MARGIN + width, doc.y - ROW_GAP / 2)
        .strokeColor(LINE)
        .lineWidth(0.5)
        .stroke();
    };
    drawRow(
      section.columns.map((column) => column.header),
      true,
    );
    for (const row of section.rows) drawRow(row, false);
  }

  doc.moveDown(1.5);
  if (doc.y > bottom()) doc.addPage();
  doc.font("Helvetica").fontSize(8).fillColor(MUTED).text(report.footer, MARGIN, doc.y, { width });
  doc.end();
  return done;
}
