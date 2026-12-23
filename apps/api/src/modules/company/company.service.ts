import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type CancellationPolicy,
  type Company,
  type PublicCompany,
  type UpdateCompanyInput,
} from '@boleteria/shared';
import { CacheService } from '../../common/cache/cache.service';
import { type Env } from '../../config/env';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FilesService } from '../files/files.service';
import { AuditService } from '../audit/audit.service';

type CompanyRow = Prisma.CompanySettingsGetPayload<{ include: { logo: true } }>;

@Injectable()
export class CompanyService {
  private readonly logger = new Logger(CompanyService.name);

  private readonly resetsDaily: boolean;

  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly cache: CacheService,
    config: ConfigService<Env, true>,
  ) {
    this.resetsDaily = config.get('DEMO_MODE', { infer: true });
  }

  async get(): Promise<Company> {
    const row = await this.prisma.companySettings.findUnique({
      where: { id: 1 },
      include: { logo: true },
    });
    if (!row) throw new NotFoundException('La empresa todavía no está configurada.');
    return this.toCompany(row);
  }

  /** Contact, hold minutes and cancellation policy for the public site. */
  getPublic(): Promise<PublicCompany> {
    return this.cache.wrap('company', 'public', () => this.loadPublic());
  }

  private async loadPublic(): Promise<PublicCompany> {
    const c = await this.get();
    return {
      resetsDaily: this.resetsDaily,
      legalName: c.legalName,
      tradeName: c.tradeName,
      taxId: c.taxId,
      email: c.email,
      phone: c.phone,
      seatHoldMinutes: c.seatHoldMinutes,
      cancelMinHours: c.cancelMinHours,
      refundPercent: c.refundPercent,
      cancelPolicy: c.cancelPolicy,
    };
  }

  /** Minutes a hold lasts (SPEC §5.4); the default applies before the company is set up. */
  async seatHoldMinutes(): Promise<number> {
    const row = await this.prisma.companySettings.findUnique({
      where: { id: 1 },
      select: { seatHoldMinutes: true },
    });
    return row?.seatHoldMinutes ?? 10;
  }

  /** Hours before departure and % refunded when a buyer cancels (SPEC RF23). */
  async cancellationPolicy(): Promise<CancellationPolicy> {
    const row = await this.prisma.companySettings.findUnique({
      where: { id: 1 },
      select: { cancelMinHours: true, refundPercent: true },
    });
    return {
      cancelMinHours: row?.cancelMinHours ?? 24,
      refundPercent: row?.refundPercent.toFixed(2) ?? '80.00',
    };
  }

  async update(input: UpdateCompanyInput): Promise<Company> {
    if (input.logoFileId) await this.files.requireUploaded(input.logoFileId, 'COMPANY_LOGO');
    const previous = await this.prisma.companySettings.findUnique({ where: { id: 1 } });
    const data = { ...input, refundPercent: input.refundPercent.toFixed(2) };
    const row = await this.prisma.companySettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...data },
      update: data,
      include: { logo: true },
    });
    await this.cache.invalidate('company');

    if (previous) {
      await this.audit.recordChange('company_settings', null, previous, data, null);
    } else {
      await this.audit.record({ action: 'UPDATED', entity: 'company_settings' });
    }

    // The replaced logo is no longer referenced: remove it so the bucket does not fill up.
    const oldLogo = previous?.logoFileId;
    if (oldLogo && input.logoFileId !== undefined && oldLogo !== input.logoFileId) {
      await this.files.remove(oldLogo).catch((error: unknown) => {
        this.logger.warn(`Could not delete the previous logo ${oldLogo}: ${String(error)}`);
      });
    }
    return this.toCompany(row);
  }

  private toCompany(row: CompanyRow): Company {
    return {
      legalName: row.legalName,
      tradeName: row.tradeName,
      taxId: row.taxId,
      email: row.email,
      phone: row.phone,
      logoFileId: row.logoFileId,
      logoUrl: row.logo ? this.files.publicUrl(row.logo) : null,
      seatHoldMinutes: row.seatHoldMinutes,
      cancelMinHours: row.cancelMinHours,
      refundPercent: row.refundPercent.toFixed(2),
      cancelPolicy: row.cancelPolicy,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
