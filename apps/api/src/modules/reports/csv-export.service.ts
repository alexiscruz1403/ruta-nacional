import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { dateInBuenosAires } from '@boleteria/shared';
import { type Request, type Response } from 'express';
import { type RequestUser } from '../../common/auth/auth-user';
import { type Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

export type CsvDelivery = { url: string } | { file: Buffer; filename: string };

/**
 * Report CSVs are stored in R2 (`private/reports/<yyyy-mm>/`) and handed out with a presigned
 * URL (SPEC §6.5). Without R2 (local development, tests) the file is sent as it is.
 */
@Injectable()
export class CsvExportService {
  private readonly logger = new Logger(CsvExportService.name);
  private readonly store: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    config: ConfigService<Env, true>,
  ) {
    this.store = storage.isConfigured && config.get('NODE_ENV', { infer: true }) !== 'test';
  }

  /** `name` is the download name without date or extension, like `ventas`. */
  async deliver(name: string, csv: Buffer, user: RequestUser): Promise<CsvDelivery> {
    const today = dateInBuenosAires();
    const filename = `${name}-${today}.csv`;
    if (!this.store) return { file: csv, filename };
    try {
      const key = await this.storage.putObject(
        'private',
        ['reports', today.slice(0, 7)],
        csv,
        'text/csv',
      );
      await this.prisma.storedFile.create({
        data: {
          key,
          visibility: 'PRIVATE',
          mimeType: 'text/csv',
          sizeBytes: csv.length,
          originalName: filename,
          status: 'UPLOADED',
          uploadedById: user.id,
        },
      });
      return { url: await this.storage.presignDownload(key) };
    } catch (error) {
      // The download still works: the file goes straight to the browser.
      this.logger.error(`Could not store the CSV ${filename}: ${(error as Error).message}`);
      return { file: csv, filename };
    }
  }
}

/**
 * Like the ticket PDF: the web fetches with its access token, so it asks for JSON and gets the
 * URL instead of following a cross origin redirect; a plain browser request is redirected.
 */
export function sendCsv(req: Request, res: Response, result: CsvDelivery): void {
  if ('url' in result) {
    if (req.accepts(['text/csv', 'application/json']) === 'application/json') {
      res.status(HttpStatus.OK).json({ url: result.url });
      return;
    }
    res.redirect(HttpStatus.FOUND, result.url);
    return;
  }
  res
    .status(HttpStatus.OK)
    .type('text/csv; charset=utf-8')
    .setHeader('Content-Disposition', `attachment; filename="${result.filename}"`)
    .send(result.file);
}
