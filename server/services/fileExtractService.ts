import mammoth from 'mammoth';
import { extractText } from 'unpdf';
import { withPromiseTimeout } from './aiService';

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_EXTRACTED_CHARS = 30000;
const PARSE_TIMEOUT_MS = 15000;

export class FileValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'FileValidationError';
    this.statusCode = statusCode;
  }
}

export function normalizeExtractedResumeText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function countAlphanumericChars(text: string): number {
  const matches = text.match(/[a-zA-Z0-9]/g);
  return matches ? matches.length : 0;
}

export async function extractResumeFileText(file: Express.Multer.File): Promise<{
  text: string;
  fileType: 'pdf' | 'docx' | 'txt';
}> {
  if (!file || !file.buffer || file.size === 0) {
    throw new FileValidationError('Uploaded file is empty. Please choose a non-empty PDF, DOCX, or TXT resume.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new FileValidationError('File exceeds the 8 MB maximum size limit.');
  }

  const lowerName = (file.originalname || '').toLowerCase().trim();
  if (lowerName.endsWith('.doc') && !lowerName.endsWith('.docx')) {
    throw new FileValidationError(
      'Legacy .doc files are not supported. Please save your resume as .docx or .pdf and upload again.'
    );
  }

  const isPdf = lowerName.endsWith('.pdf') || file.mimetype === 'application/pdf';
  const isDocx =
    lowerName.endsWith('.docx') ||
    file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const isTxt = lowerName.endsWith('.txt') || file.mimetype === 'text/plain';

  if (!isPdf && !isDocx && !isTxt) {
    throw new FileValidationError('Unsupported file type. Please upload a PDF, DOCX, or TXT resume.');
  }

  if (isPdf) {
    // Allow optional leading whitespace/BOM before %PDF header (common in some PDF generators)
    const headerSlice = file.buffer.subarray(0, 1024).toString('ascii');
    if (!headerSlice.includes('%PDF-')) {
      throw new FileValidationError('Invalid PDF file signature. Please upload a valid PDF document.');
    }

    let rawText = '';
    try {
      const uint8 = new Uint8Array(file.buffer);
      const result = await withPromiseTimeout(
        extractText(uint8, { mergePages: true }),
        PARSE_TIMEOUT_MS,
        'PDF text extraction'
      );
      rawText = Array.isArray(result.text) ? result.text.join('\n') : String(result.text ?? '');
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      if (msg.includes('password') || msg.includes('encrypted')) {
        throw new FileValidationError(
          'This PDF is password-protected or encrypted. Please upload an unlocked PDF, a DOCX file, or paste your resume text.'
        );
      }
      if (msg.includes('timed out')) {
        throw new FileValidationError(
          'PDF text extraction took too long. The file may be overly complex or image-heavy. Try exporting a simpler text-based PDF/DOCX or paste your resume text.'
        );
      }
      throw new FileValidationError(
        'Could not read this PDF file (it may be corrupted or unsupported). Please try another PDF/DOCX or paste your resume text.'
      );
    }

    const text = normalizeExtractedResumeText(rawText);
    if (text.length < 30 || countAlphanumericChars(text) < 25) {
      throw new FileValidationError(
        'Could not extract selectable text from this PDF (it appears to be a scanned image or nearly empty). Please upload a text-based PDF/DOCX or paste your resume text.'
      );
    }
    return { text: text.slice(0, MAX_EXTRACTED_CHARS), fileType: 'pdf' };
  }

  if (isDocx) {
    // ZIP/DOCX magic bytes: PK (0x50 0x4B)
    if (file.buffer.length < 4 || file.buffer[0] !== 0x50 || file.buffer[1] !== 0x4b) {
      throw new FileValidationError('Invalid DOCX file signature. Please upload a valid Word (.docx) document.');
    }

    let rawText = '';
    try {
      const result = await withPromiseTimeout(
        mammoth.extractRawText({ buffer: file.buffer }),
        PARSE_TIMEOUT_MS,
        'DOCX text extraction'
      );
      rawText = result.value || '';
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      if (msg.includes('timed out')) {
        throw new FileValidationError(
          'DOCX text extraction took too long. Please try saving a clean copy of the file or paste your resume text.'
        );
      }
      throw new FileValidationError(
        'Could not read this DOCX file (it may be corrupted or not a valid .docx archive). Please upload a valid DOCX/PDF or paste your resume text.'
      );
    }

    const text = normalizeExtractedResumeText(rawText);
    if (text.length < 30 || countAlphanumericChars(text) < 25) {
      throw new FileValidationError(
        'Could not extract sufficient text from this DOCX file (it may only contain images or be nearly empty). Please upload a text-based resume or paste your text.'
      );
    }
    return { text: text.slice(0, MAX_EXTRACTED_CHARS), fileType: 'docx' };
  }

  const text = normalizeExtractedResumeText(file.buffer.toString('utf-8'));
  if (text.length < 30 || countAlphanumericChars(text) < 25) {
    throw new FileValidationError('Text file contains too little resume content to analyze (at least 30 characters required).');
  }
  return { text: text.slice(0, MAX_EXTRACTED_CHARS), fileType: 'txt' };
}
