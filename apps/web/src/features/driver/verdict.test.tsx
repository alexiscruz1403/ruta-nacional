import { type ScanResponse } from '@boleteria/shared';
import { render, screen } from '@testing-library/react';
import { Verdict } from './verdict';

const ticket: NonNullable<ScanResponse['ticket']> = {
  ticketId: 'ticket-1',
  code: 'TK-ABC123',
  purchaseCode: 'BL-ABC123',
  seatNumber: 14,
  firstName: 'Valentina',
  lastName: 'Ruiz',
  docType: 'DNI',
  docNumber: '40111222',
  fromOrder: 2,
  toOrder: 4,
  origin: 'Rosario',
  destination: 'Córdoba',
  boardingStatus: 'PENDING',
  boardedAt: null,
  boardedStopOrder: null,
  alightedAt: null,
  cancelledAt: null,
  trip: { id: 't2', lineCode: 'L1', departureAt: '2026-12-18T10:30:00Z' },
  boardedStop: null,
};

const scan = (result: ScanResponse['result'], over: Partial<typeof ticket> = {}): ScanResponse => ({
  result,
  scannedAt: '2026-12-17T10:00:00Z',
  ticket: result === 'INVALID' ? null : { ...ticket, ...over },
});

describe('Verdict', () => {
  it('shows the seat and the passenger when the ticket is valid', () => {
    render(<Verdict scan={scan('OK')} currentStop="Rosario" />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Puede subir');
    expect(alert).toHaveTextContent('14');
    expect(alert).toHaveTextContent('Valentina Ruiz');
    expect(alert).toHaveTextContent('DNI 40111222');
  });

  it('tells where the passenger gets on when it is another stop', () => {
    render(<Verdict scan={scan('WRONG_STOP')} currentStop="Retiro" />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Otra parada.*Sube enRosario.*Estás enRetiro/,
    );
  });

  it('shows when and where an already boarded ticket got on', () => {
    render(
      <Verdict
        scan={scan('ALREADY_BOARDED', {
          boardedAt: '2026-12-17T10:21:00Z',
          boardedStop: 'Rosario',
        })}
        currentStop="Rosario"
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Ya embarcó.*07:21 en Rosario/);
  });

  it('shows the trip of a ticket for another trip', () => {
    render(<Verdict scan={scan('WRONG_TRIP')} currentStop="Rosario" />);
    expect(screen.getByRole('alert')).toHaveTextContent(/Otro viaje.*L1 del .* a las 07:30/);
  });

  it('explains an invalid QR', () => {
    render(<Verdict scan={scan('INVALID')} currentStop="Rosario" />);
    expect(screen.getByRole('alert')).toHaveTextContent(/QR no válido.*firma no coincide/);
  });

  it('explains a ticket code typed by hand that does not exist', () => {
    render(<Verdict scan={scan('INVALID')} currentStop="Rosario" byCode />);
    expect(screen.getByRole('alert')).toHaveTextContent(/Código no válido.*bien escrito/);
  });
});
