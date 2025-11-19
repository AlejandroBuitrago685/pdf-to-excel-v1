import { Injectable } from '@angular/core';
import * as pdfjsLib from 'pdfjs-dist';
import { ExtractedRow } from '../models/extracted-data.model';

// Configure PDF.js worker - use local file path
if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
}

@Injectable({
  providedIn: 'root'
})
export class PdfProcessorService {

  constructor() { }

  async processPdf(file: File): Promise<ExtractedRow[]> {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument(arrayBuffer).promise;

    const allRows: ExtractedRow[] = [];
    let currentVsNum = '';
    let currentDocDate = '';

    // Process all pages
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();

      const items = textContent.items as any[];

      // Fecha del documento (cabecera)
      const pageDocDate = this.extractDocDateFromHeader(items);
      if (pageDocDate) {
        currentDocDate = pageDocDate;
      }

      const result = this.extractRowsFromPage(items, currentVsNum);
      currentVsNum = result.lastVsNum;

      for (const row of result.rows) {
        if (row.yourCode && row.quantity && row.quantity > 0) {
          allRows.push({
            vsNum: row.vsNum || currentVsNum,
            docDate: currentDocDate,
            quantity: row.quantity,
            yourCode: row.yourCode
          });
        }
      }
    }

    return allRows;
  }

  private extractDocDateFromHeader(items: any[]): string {
    const headerText = items.map(item => item.str).join(' ');
    const docDateMatch = headerText.match(/Doc\.\s*date\s+(\d{2}\/\d{2}\/\d{4})/i);

    if (docDateMatch) {
      return docDateMatch[1];
    }

    const dateInHeaderMatch = headerText.match(/(\d{2}\/\d{2}\/\d{4})/);
    if (dateInHeaderMatch) {
      return dateInHeaderMatch[1];
    }

    return '';
  }

  /**
   * Recorre la página de arriba a abajo.
   * - "Vs. num." actualiza el Vs. num. actual.
   * - Las líneas con "PZ" meten la cantidad en pendingQuantities.
   * - Las líneas con "Your code XXX" consumen la siguiente cantidad pendiente.
   */
  private extractRowsFromPage(
    items: any[],
    initialVsNum: string
  ): { rows: Partial<ExtractedRow>[]; lastVsNum: string } {
    const rows: Partial<ExtractedRow>[] = [];

    const textElements = items
      .map(item => ({
        text: (item.str || '').trim(),
        y: Math.round(item.transform[5] as number)
      }))
      .filter(el => el.text);

    // Agrupar por Y
    const lineMap = new Map<number, string[]>();

    textElements.forEach(el => {
      let targetY: number | null = null;

      for (const existingY of lineMap.keys()) {
        if (Math.abs(existingY - el.y) <= 5) {
          targetY = existingY;
          break;
        }
      }

      if (targetY === null) {
        targetY = el.y;
        lineMap.set(targetY, []);
      }

      lineMap.get(targetY)!.push(el.text);
    });

    // Líneas de arriba a abajo
    const sortedYs = Array.from(lineMap.keys()).sort((a, b) => b - a);
    const lines: { y: number; text: string }[] = sortedYs.map(y => ({
      y,
      text: lineMap.get(y)!.join(' ')
    }));

    let currentVsNum = initialVsNum;
    const pendingQuantities: { quantity: number; vsNum: string }[] = [];

    for (const line of lines) {
      const lineText = line.text;

      if (this.isHeaderOrNonDataRow(lineText)) {
        continue;
      }

      // Vs. num.
      const vsNumMatch = lineText.match(/Vs\.\s*num\.\s*(\d+)/i);
      if (vsNumMatch) {
        currentVsNum = vsNumMatch[1];
      }

      // Líneas con PZ -> cantidad a la cola
      if (lineText.includes('PZ')) {
        const qtyMatch = lineText.match(/([\d\.,]+)\s*PZ\b/);
        if (qtyMatch) {
          const rawQty = qtyMatch[1];
          const parsed = parseFloat(this.parseNumber(rawQty));
          if (!isNaN(parsed) && parsed > 0) {
            pendingQuantities.push({
              quantity: parsed,
              vsNum: currentVsNum
            });
          }
        }
      }

      // Línea con "Your code XXXX"
      const yourCodeMatch = lineText.match(/Your\s+code[:\s]+([A-Z0-9\-\.]+)/i);
      if (yourCodeMatch) {
        const code = yourCodeMatch[1];

        const pending = pendingQuantities.shift();
        if (pending) {
          rows.push({
            vsNum: pending.vsNum || currentVsNum,
            quantity: pending.quantity,
            yourCode: code
          });
        }
      }
    }

    return {
      rows,
      lastVsNum: currentVsNum
    };
  }

  /**
   * Convierte cadenas del tipo:
   *  - "12.500,00"  ->  "12500.00"
   *  - "12,500.00"  ->  "12500.00"
   *  - "12.500"     ->  "12500"
   *  - "12,500"     ->  "12500"
   */
  private parseNumber(text: string): string {
    let cleaned = text.replace(/\s/g, '');

    const hasComma = cleaned.includes(',');
    const hasDot = cleaned.includes('.');

    if (hasComma && hasDot) {
      // Decidimos formato según qué símbolo aparece antes
      const firstComma = cleaned.indexOf(',');
      const firstDot = cleaned.indexOf('.');

      if (firstComma < firstDot) {
        // Formato "americano": 12,345.67
        // -> quitamos comas, dejamos el punto como decimal
        cleaned = cleaned.replace(/,/g, '');
      } else {
        // Formato "europeo": 12.345,67
        // -> quitamos puntos (miles), cambiamos coma por punto
        cleaned = cleaned.replace(/\./g, '').replace(',', '.');
      }
    } else if (hasComma) {
      // Solo coma
      const parts = cleaned.split(',');
      if (parts[1] && parts[1].length <= 2) {
        // Probable decimal: 123,45
        cleaned = parts[0] + '.' + parts[1];
      } else {
        // Probable miles: 12,500
        cleaned = cleaned.replace(/,/g, '');
      }
    } else if (hasDot) {
      // Solo punto
      const parts = cleaned.split('.');
      if (parts.length === 2 && parts[1].length === 3) {
        // 12.500 -> miles
        cleaned = parts[0] + parts[1];
      } else if (parts.length > 2) {
        // Algo tipo 1.234.567 -> todo miles
        cleaned = cleaned.replace(/\./g, '');
      } // si no, ya es decimal normal
    }

    return cleaned;
  }

  private isHeaderOrNonDataRow(text: string): boolean {
    const skipPatterns = [
      'Art. code',
      'Description',
      'Batch code',
      'No. Packs',
      'CONAI',
      "Driver's signature",
      "Recipient's signature",
      'Notes',
      'Melchioni',
      'SEDE LEGALE',
      'SEDE LOGISTICA',
      'DEL DOCUMENT',
      'Departure warehouse',
      'Payment code',
      'Net weight',
      'Gross weight',
      'Appearance of the goods',
      'Transport date and time',
      'Incoterms',
      'Volume',
      'Pallet n.',
      'Page',
      'Cust. code',
      'Telephone',
      'Payment code and description'
    ];

    return skipPatterns.some(pattern => text.includes(pattern));
  }
}
