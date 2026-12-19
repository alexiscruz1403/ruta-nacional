import { type AuditLogEntry } from '@boleteria/shared';
import { changeSentence, describeAudit } from './catalog';

const admin = { id: 'u1', fullName: 'Gustavo Ríos', role: 'ADMIN' as const };

function entry(partial: Partial<AuditLogEntry>): AuditLogEntry {
  return {
    id: 'a1',
    action: 'UPDATED',
    entity: 'branches',
    entityId: '7a1c3f6e-0000-4000-8000-000000000001',
    diff: null,
    meta: null,
    user: admin,
    createdAt: '2026-12-08T12:00:00.000Z',
    ...partial,
  };
}

describe('describeAudit', () => {
  it('tells a cancelled trip without sales like the design', () => {
    const s = describeAudit(
      entry({
        action: 'CANCELLED',
        entity: 'trips',
        meta: {
          lineCode: 'L2',
          departureAt: '2026-12-08T12:00:00.000Z',
          reason: 'Paro de transporte',
          purchases: 0,
          refunded: '0.00',
        },
      }),
    );
    expect(s).toMatchObject({
      who: 'Gustavo Ríos',
      role: 'Administrador',
      what: 'Canceló un viaje',
      about: 'Viaje L2 del mar 8 dic a las 09:00',
      href: '/admin/viajes/7a1c3f6e-0000-4000-8000-000000000001',
    });
    expect(s.details).toEqual([
      'Motivo: Paro de transporte.',
      'No tenía boletos vendidos, así que no hubo reintegros.',
    ]);
  });

  it('names automatic processes and links the purchase', () => {
    const s = describeAudit(
      entry({
        action: 'PAID',
        entity: 'purchases',
        user: null,
        meta: { code: 'BL-2HF8LM', total: '52300.00', late: false },
      }),
    );
    expect(s).toMatchObject({
      who: 'Proceso automático',
      role: null,
      what: 'La compra quedó pagada',
      about: 'Compra BL-2HF8LM',
      href: '/admin/compras/BL-2HF8LM',
    });
    expect(s.details).toEqual(['Se acreditaron $ 52.300 en Mercado Pago.']);
  });

  it('turns cash payments and field changes into sentences', () => {
    expect(
      describeAudit(
        entry({
          action: 'CASH_PAYMENT',
          entity: 'purchases',
          meta: { code: 'BL-1', total: '10000.00', amountReceived: '20000.00', change: '10000.00' },
        }),
      ).details,
    ).toEqual(['Cobró $ 10.000 y recibió $ 20.000.', 'Dio $ 10.000 de vuelto.']);

    const edit = describeAudit(
      entry({
        diff: { phone: [null, '0261 400'], name: ['Centro', 'Norte'] },
        meta: { name: 'Norte' },
      }),
    );
    expect(edit.what).toBe('Editó una sucursal');
    expect(edit.about).toBe('Sucursal Norte');
    expect(edit.details).toEqual([
      'El teléfono quedó en 0261 400.',
      'El nombre pasó de Centro a Norte.',
    ]);
  });

  it('reads deactivations from the action, without repeating the state', () => {
    const s = describeAudit(
      entry({ action: 'DEACTIVATED', diff: { active: [true, false] }, meta: { name: 'Centro' } }),
    );
    expect(s.what).toBe('Dio de baja una sucursal');
    expect(s.details).toEqual([]);
  });
});

describe('changeSentence', () => {
  it('formats known values and hides ids and long texts', () => {
    expect(changeSentence('role', 'SELLER', 'OPERATOR')).toBe(
      'El rol pasó de Vendedor a Operaciones.',
    );
    expect(changeSentence('validTo', '2026-12-31', '2027-06-30')).toBe(
      'El fin de la vigencia pasó de 31/12/2026 a 30/06/2027.',
    );
    expect(changeSentence('branchId', 'a', 'b')).toBe('Cambió la sucursal.');
    expect(changeSentence('cancelPolicy', 'x'.repeat(80), 'y'.repeat(80))).toBe(
      'Cambió el texto de la política de cancelación.',
    );
    expect(changeSentence('driver', 'Ramón Acosta', null)).toBe(
      'Quitó el conductor (Ramón Acosta).',
    );
  });
});
