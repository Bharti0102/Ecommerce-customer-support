import crypto from 'crypto';

export interface PaymentExecutionResult {
  success: boolean;
  paymentRef?: string;
  failureReason?: string;
}

export class SimulatedPaymentService {
  /**
   * Simulates payment/refund execution without touching real payment rails.
   * Deterministic failure hook: amount ending in .99 with reason containing "FAIL".
   */
  static async execute(
    amount: number,
    _idempotencyKey: string,
    reason = '',
  ): Promise<PaymentExecutionResult> {
    const cents = Math.round((amount % 1) * 100);
    if (cents === 99 && reason.toUpperCase().includes('FAIL')) {
      return {
        success: false,
        failureReason: 'Simulated payment gateway declined the transaction',
      };
    }

    return {
      success: true,
      paymentRef: `SIM-${crypto.randomUUID()}`,
    };
  }
}
