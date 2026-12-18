import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateUploadInput,
  type FilePurpose,
  type Role,
  type UploadTicket,
} from '@boleteria/shared';
import { type RequestUser } from '../../common/auth/auth-user';
import { type StoredFile } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { type StorageArea } from '../storage/storage-keys';
import { StorageService } from '../storage/storage.service';

interface PurposePolicy {
  area: StorageArea;
  folders: string[];
  mimeTypes: string[];
  roles: Role[];
}

const IMAGES = ['image/jpeg', 'image/png', 'image/webp'];

/** Where each kind of upload goes and who may upload it (SPEC §6.5). Grows with each stage. */
export const PURPOSES: Record<FilePurpose, PurposePolicy> = {
  COMPANY_LOGO: { area: 'public', folders: ['company'], mimeTypes: IMAGES, roles: ['ADMIN'] },
  VEHICLE_PHOTO: {
    area: 'public',
    folders: ['vehicles'],
    mimeTypes: IMAGES,
    roles: ['ADMIN', 'OPERATOR'],
  },
  // Private: they may show passengers or plates. Read through the incident (presigned URL).
  INCIDENT_PHOTO: {
    area: 'private',
    folders: ['incidents'],
    mimeTypes: IMAGES,
    roles: ['ADMIN', 'OPERATOR', 'DRIVER'],
  },
};

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async createUpload(user: RequestUser, input: CreateUploadInput): Promise<UploadTicket> {
    const policy = PURPOSES[input.purpose];
    if (!policy.roles.includes(user.role)) {
      throw new ForbiddenException('No tenés permiso para subir este archivo.');
    }
    if (!policy.mimeTypes.includes(input.mimeType)) {
      throw new BadRequestException('Tipo de archivo no permitido. Usá JPG, PNG o WebP.');
    }
    const { key, uploadUrl } = await this.storage.presignUpload(
      policy.area,
      policy.folders,
      input.mimeType,
      input.size,
    );
    const file = await this.prisma.storedFile.create({
      data: {
        key,
        visibility: policy.area === 'public' ? 'PUBLIC' : 'PRIVATE',
        mimeType: input.mimeType,
        sizeBytes: input.size,
        originalName: input.originalName ?? null,
        uploadedById: user.id,
      },
    });
    return { fileId: file.id, key, uploadUrl };
  }

  /** Checks with HeadObject that the browser really uploaded the object. */
  async confirm(id: string): Promise<{ id: string; url: string | null }> {
    const file = await this.find(id);
    if (file.status === 'UPLOADED') return { id, url: this.publicUrl(file) };
    const head = await this.storage.headObject(file.key);
    if (!head) throw new BadRequestException('El archivo todavía no se subió. Probá de nuevo.');
    if (head.size !== file.sizeBytes) {
      throw new BadRequestException('El archivo subido no coincide con el esperado.');
    }
    const updated = await this.prisma.storedFile.update({
      where: { id },
      data: { status: 'UPLOADED' },
    });
    return { id, url: this.publicUrl(updated) };
  }

  /** Public files: CDN URL. Private ones: short lived presigned GET. */
  async url(id: string): Promise<{ url: string }> {
    const file = await this.find(id);
    if (file.status !== 'UPLOADED') throw new NotFoundException('El archivo no está disponible.');
    if (file.visibility === 'PUBLIC') return { url: this.storage.publicUrl(file.key) };
    return { url: await this.storage.presignDownload(file.key) };
  }

  async remove(id: string): Promise<void> {
    const file = await this.find(id);
    await this.storage.deleteObject(file.key);
    await this.prisma.storedFile.delete({ where: { id } });
  }

  /** Uploaded file of that purpose or throws: used before linking a file to an entity. */
  async requireUploaded(id: string, purpose: FilePurpose): Promise<StoredFile> {
    const file = await this.prisma.storedFile.findUnique({ where: { id } });
    const policy = PURPOSES[purpose];
    if (
      !file ||
      file.status !== 'UPLOADED' ||
      !file.key.startsWith(`${this.storage.prefix}${policy.area}/${policy.folders.join('/')}/`)
    ) {
      throw new BadRequestException('El archivo no existe o todavía no terminó de subirse.');
    }
    return file;
  }

  publicUrl(file: Pick<StoredFile, 'key' | 'visibility' | 'status'>): string | null {
    if (file.visibility !== 'PUBLIC' || file.status !== 'UPLOADED' || !this.storage.isConfigured) {
      return null;
    }
    return this.storage.publicUrl(file.key);
  }

  private async find(id: string): Promise<StoredFile> {
    const file = await this.prisma.storedFile.findUnique({ where: { id } });
    if (!file) throw new NotFoundException('No encontramos el archivo.');
    return file;
  }
}
