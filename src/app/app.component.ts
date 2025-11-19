import { Component, ViewChild, ElementRef } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CommonModule } from '@angular/common';
import { PdfProcessorService } from './services/pdf-processor.service';
import { ExcelGeneratorService } from './services/excel-generator.service';
import { ExtractedRow } from './models/extracted-data.model';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, CommonModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent {
  title = 'PDF to Excel Converter';
  isProcessing = false;
  errorMessage = '';
  successMessage = '';
  selectedFile: File | null = null;
  extractedData: ExtractedRow[] = [];

  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  constructor(
    private pdfProcessor: PdfProcessorService,
    private excelGenerator: ExcelGeneratorService
  ) {}

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.selectedFile = input.files[0];
      this.errorMessage = '';
      this.successMessage = '';
      this.extractedData = [];
      
      // Validate file type
      if (!this.selectedFile.name.toLowerCase().endsWith('.pdf')) {
        this.errorMessage = 'Please select a valid PDF file.';
        this.selectedFile = null;
      }
    }
  }

  async processFile(): Promise<void> {
    if (!this.selectedFile) {
      this.errorMessage = 'Please select a PDF file.';
      return;
    }

    this.isProcessing = true;
    this.errorMessage = '';
    this.successMessage = '';

    try {
      // Process PDF
      this.extractedData = await this.pdfProcessor.processPdf(this.selectedFile);
      
      if (this.extractedData.length === 0) {
        this.errorMessage = 'No data found in the PDF.';
        return;
      }

      // Generate Excel
      const filename = this.selectedFile.name.replace('.pdf', '_extracted.xlsx');
      this.excelGenerator.generateExcel(this.extractedData, filename);
      
      this.successMessage = `Success! Extracted ${this.extractedData.length} records and generated the Excel file.`;
    } catch (error) {
      console.error('Error processing PDF:', error);
      this.errorMessage = 'Error processing the PDF file. Please verify the document format.';
    } finally {
      this.isProcessing = false;
    }
  }

  reset(): void {
    this.selectedFile = null;
    this.extractedData = [];
    this.errorMessage = '';
    this.successMessage = '';
    this.isProcessing = false;
    
    // Reset the file input value to allow selecting the same file again
    if (this.fileInput) {
      this.fileInput.nativeElement.value = '';
    }
  }
}
