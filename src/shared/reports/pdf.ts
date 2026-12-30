/**
 * PDF simples dos relatórios (título, seções com tabela e rodapé) com o `pdfkit` e a Helvetica
 * padrão, que cobre os acentos do português. TS puro, sem Nest.
 */
import PDFDocument from "pdfkit";
import { EMPTY_LABEL } from "../format";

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
const CELL_GAP = 6;
const FOOTER_SPACE = 24;
/** Uma seção só começa na página se couber o título e algumas linhas. */
const MIN_SECTION_SPACE = 60;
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

  doc.fillColor(TEXT).font("Helvetica-Bold").fontSize(18).text(report.title);
  doc.moveDown(0.2).font("Helvetica").fontSize(10).fillColor(MUTED).text(report.subtitle);
  doc.moveDown(0.8).fillColor(TEXT).fontSize(11);
  for (const line of report.highlights) doc.text(line);

  for (const section of report.sections) drawSection(doc, section);

  doc.moveDown(1.5);
  if (doc.y > contentBottom(doc)) doc.addPage();
  doc.font("Helvetica").fontSize(8).fillColor(MUTED);
  doc.text(report.footer, MARGIN, doc.y, { width: contentWidth(doc) });
  doc.end();
  return done;
}

const contentWidth = (doc: PDFKit.PDFDocument): number => doc.page.width - MARGIN * 2;
const contentBottom = (doc: PDFKit.PDFDocument): number => doc.page.height - MARGIN - FOOTER_SPACE;

function drawSection(doc: PDFKit.PDFDocument, section: PdfSection): void {
  doc.moveDown(1.2);
  if (doc.y > contentBottom(doc) - MIN_SECTION_SPACE) doc.addPage();
  doc.font("Helvetica-Bold").fontSize(13).fillColor(TEXT).text(section.title, MARGIN);
  doc.moveDown(0.4);
  if (section.rows.length === 0) {
    doc.font("Helvetica").fontSize(10).fillColor(MUTED);
    doc.text(section.empty ?? EMPTY_LABEL, MARGIN);
    return;
  }
  drawRow(doc, section, "header");
  for (const cells of section.rows) drawRow(doc, section, cells);
}

/** Uma linha da tabela; se não cabe na página, abre outra e repete o cabeçalho. */
function drawRow(doc: PDFKit.PDFDocument, section: PdfSection, row: string[] | "header"): void {
  const isHeader = row === "header";
  const cells = isHeader ? section.columns.map((column) => column.header) : row;
  const width = contentWidth(doc);
  const setStyle = () =>
    doc
      .font(isHeader ? "Helvetica-Bold" : "Helvetica")
      .fontSize(9)
      .fillColor(isHeader ? MUTED : TEXT);
  const cellWidth = (index: number) => section.columns[index]!.width * width - CELL_GAP;

  setStyle();
  const height = Math.max(
    ...cells.map((text, index) => doc.heightOfString(text, { width: cellWidth(index) })),
  );
  if (doc.y + height > contentBottom(doc)) {
    doc.addPage();
    if (!isHeader) {
      drawRow(doc, section, "header");
      setStyle();
    }
  }

  const y = doc.y;
  let x = MARGIN;
  cells.forEach((text, index) => {
    const column = section.columns[index]!;
    doc.text(text, x, y, { width: cellWidth(index), align: column.align ?? "left" });
    x += column.width * width;
  });
  doc.y = y + height + ROW_GAP;
  const lineY = doc.y - ROW_GAP / 2;
  doc.moveTo(MARGIN, lineY).lineTo(MARGIN + width, lineY);
  doc.strokeColor(LINE).lineWidth(0.5).stroke();
}
