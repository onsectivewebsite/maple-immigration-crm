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
