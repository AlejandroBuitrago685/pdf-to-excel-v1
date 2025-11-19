import { Injectable } from '@angular/core';
import * as XLSX from 'xlsx';
import { ExtractedRow } from '../models/extracted-data.model';

@Injectable({
  providedIn: 'root'
})
export class ExcelGeneratorService {

  constructor() { }

  generateExcel(data: ExtractedRow[], filename: string = 'extracted_data.xlsx'): void {
    // Prepare data for Excel - Order: Doc Date, Vs. num., Your code, Quantity
    const worksheetData = [
      ['Doc Date', 'Vs. num.', 'Your code', 'Quantity'], // Headers
      ...data.map(row => [
        row.docDate,
        row.vsNum,
        row.yourCode,
        row.quantity
      ])
    ];

    // Create worksheet
    const worksheet = XLSX.utils.aoa_to_sheet(worksheetData);

    // Set column widths
    worksheet['!cols'] = [
      { wch: 12 }, // Doc Date
      { wch: 15 }, // Vs. num.
      { wch: 25 }, // Your code
      { wch: 10 }  // Quantity
    ];

    // Create workbook
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Extracted Data');

    // Generate and download file
    XLSX.writeFile(workbook, filename);
  }
}
