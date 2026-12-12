import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type PrismaService } from '../../prisma/prisma.service';
import { type StorageService } from '../storage/storage.service';
import { FilesService } from './files.service';

const file = {
  id: 'f1',
  key: 'boleteria/public/company/a.png',
  visibility: 'PUBLIC',
  status: 'PENDING',
  sizeBytes: 1024,
};

describe('FilesService.confirm', () => {
  const prisma = {
    storedFile: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  };
  const storage = {
    prefix: 'boleteria/',
    isConfigured: true,
    headObject: vi.fn(),
    publicUrl: (key: string) => `https://cdn.test/${key}`,
  };
  const service = new FilesService(
    prisma as unknown as PrismaService,
    storage as unknown as StorageService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.storedFile.findUnique.mockResolvedValue(file);
    prisma.storedFile.update.mockImplementation(({ data }) => ({ ...file, ...data }));
  });

  it('marks the file as uploaded when the object exists with the expected size', async () => {
    storage.headObject.mockResolvedValue({ size: 1024, contentType: 'image/png' });
    await expect(service.confirm('f1')).resolves.toEqual({
      id: 'f1',
      url: 'https://cdn.test/boleteria/public/company/a.png',
    });
    expect(prisma.storedFile.update).toHaveBeenCalledWith({
      where: { id: 'f1' },
      data: { status: 'UPLOADED' },
    });
  });

  it('fails when the object is missing or has another size', async () => {
    storage.headObject.mockResolvedValue(null);
    await expect(service.confirm('f1')).rejects.toBeInstanceOf(BadRequestException);
    storage.headObject.mockResolvedValue({ size: 99 });
    await expect(service.confirm('f1')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.storedFile.update).not.toHaveBeenCalled();
  });
});
