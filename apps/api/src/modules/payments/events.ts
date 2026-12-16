/** Emitted after a purchase is confirmed: the tickets module issues the tickets (SPEC §6.2). */
export const PURCHASE_PAID = 'purchase.paid';
export interface PurchasePaidEvent {
  purchaseId: string;
}

/** Seats that became sold, for the seat map (the Socket.IO gateway subscribes in stage 7). */
export const SEAT_SOLD = 'seat.sold';
