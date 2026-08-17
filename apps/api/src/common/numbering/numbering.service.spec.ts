import { Prisma } from '@prisma/client';
import { NumberingService } from './numbering.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('NumberingService', () => {
  function build(sequence: number[]) {
    const values = [...sequence];
    const upsert = jest.fn().mockImplementation(() => Promise.resolve({ value: values.shift() }));
    const prisma = { tenantCounter: { upsert } } as unknown as PrismaService;
    return { service: new NumberingService(prisma), upsert };
  }

  it('pads lead numbers to six digits', async () => {
    const { service, upsert } = build([1, 42]);
    await expect(service.leadNumber('tenant-1')).resolves.toBe('LEAD-000001');
    await expect(service.leadNumber('tenant-1')).resolves.toBe('LEAD-000042');
    expect(upsert).toHaveBeenCalledTimes(2);
  });

  it('uses a separate client sequence', async () => {
    const { service, upsert } = build([7]);
    await expect(service.clientNumber('tenant-1')).resolves.toBe('CL-000007');
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId_name: { tenantId: 'tenant-1', name: 'client' } },
      }),
    );
  });

  it('re-issues numbers when the counter lags behind existing rows', async () => {
    const { service } = build([1, 2, 3]);
    const collision = new Prisma.PrismaClientKnownRequestError('unique', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['tenantId', 'leadNumber'] },
    });
    const create = jest
      .fn()
      .mockRejectedValueOnce(collision)
      .mockRejectedValueOnce(collision)
      .mockImplementation((leadNumber: string) => Promise.resolve({ leadNumber }));

    await expect(service.withNumbers('tenant-1', { client: false }, create)).resolves.toEqual({
      leadNumber: 'LEAD-000003',
    });
    expect(create).toHaveBeenCalledTimes(3);
  });

  it('rethrows unrelated errors instead of retrying', async () => {
    const { service } = build([1]);
    const create = jest.fn().mockRejectedValue(new Error('boom'));
    await expect(service.withNumbers('tenant-1', { client: false }, create)).rejects.toThrow(
      'boom',
    );
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('increments the tenant-scoped counter atomically', async () => {
    const { service, upsert } = build([3]);
    await service.leadNumber('tenant-9');
    expect(upsert).toHaveBeenCalledWith({
      where: { tenantId_name: { tenantId: 'tenant-9', name: 'lead' } },
      create: { tenantId: 'tenant-9', name: 'lead', value: 1 },
      update: { value: { increment: 1 } },
    });
  });
});
