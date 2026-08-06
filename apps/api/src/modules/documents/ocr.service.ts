import { Injectable, Logger } from '@nestjs/common';

/**
 * Text extraction hook. Plain text and simple PDFs are handled in-process; images and
 * scanned PDFs are delegated to AWS Textract in production (configured per tenant region).
 * Returning null simply means "no text layer available" — the AI document assistant then
 * relies on the uploader-supplied metadata.
 */
@Injectable()
export class OcrService {
  private readonly logger = new Logger(OcrService.name);

  async extractText(buffer: Buffer, mimeType: string): Promise<string | null> {
    if (mimeType === 'text/plain') {
      return buffer.toString('utf8').slice(0, 20_000);
    }
    if (mimeType === 'application/pdf') {
      const text = this.extractPdfText(buffer);
      return text && text.length > 40 ? text.slice(0, 20_000) : null;
    }
    if (mimeType.startsWith('image/')) {
      this.logger.debug('Image OCR requires the Textract provider; skipping in this environment');
      return null;
    }
    return null;
  }

  /** Pulls text out of uncompressed PDF text objects — enough for IRCC form printouts. */
  private extractPdfText(buffer: Buffer): string | null {
    const raw = buffer.toString('latin1');
    const matches = raw.match(/\((?:\\.|[^\\()])*\)/g);
    if (!matches) {
      return null;
    }
    const text = matches
      .map((match) => match.slice(1, -1).replace(/\\([()\\])/g, '$1'))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    return text.length ? text : null;
  }
}
