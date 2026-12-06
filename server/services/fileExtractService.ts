import mammoth from 'mammoth';
import { extractText } from 'unpdf';

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

export async function extractResumeFileText(file: Express.Multer.File): Promise<{
  text: string;
  fileType: 'pdf' | 'docx' | 'txt';
}> {
  if (!file || !file.buffer || file.size === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('File exceeds the 8 MB maximum size limit.');
  }

  const lowerName = (file.originalname || '').toLowerCase();
  const isPdf = lowerName.endsWith('.pdf') || file.mimetype === 'application/pdf';
  const isDocx =
    lowerName.endsWith('.docx') ||
    file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const isTxt = lowerName.endsWith('.txt') || file.mimetype === 'text/plain';

  if (!isPdf && !isDocx && !isTxt) {
    throw new Error('Unsupported file type. Please upload a PDF, DOCX, or TXT resume.');
  }

  if (isPdf) {
    const header = file.buffer.subarray(0, 4).toString('ascii');
    if (header !== '%PDF') {
      throw new Error('Invalid PDF file signature. Please upload a valid PDF document.');
    }
    const uint8 = new Uint8Array(file.buffer);
    const result = await extractText(uint8, { mergePages: true });
    const text = (Array.isArray(result.text) ? result.text.join('\n') : String(result.text ?? '')).trim();
    if (text.length < 30) {
      throw new Error(
        'Could not extract selectable text from this PDF (it may be a scanned image). Please upload a text-based PDF/DOCX or paste your resume text.'
      );
    }
    return { text: text.slice(0, 30000), fileType: 'pdf' };
  }

  if (isDocx) {
    // ZIP/DOCX magic bytes: PK\x03\x04
    if (
      file.buffer.length < 4 ||
      file.buffer[0] !== 0x50 ||
      file.buffer[1] !== 0x4b
    ) {
      throw new Error('Invalid DOCX file signature. Please upload a valid Word (.docx) document.');
    }
    const result = await mammoth.extractRawText({ buffer: file.buffer });
    const text = (result.value || '').trim();
    if (text.length < 30) {
      throw new Error('Could not extract sufficient text from this DOCX file.');
    }
    return { text: text.slice(0, 30000), fileType: 'docx' };
  }

  const text = file.buffer.toString('utf-8').trim();
  if (text.length < 30) {
    throw new Error('Text file contains too little content to analyze.');
  }
  return { text: text.slice(0, 30000), fileType: 'txt' };
}
