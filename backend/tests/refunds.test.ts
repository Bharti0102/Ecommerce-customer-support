import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { OrderStatus, Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { SimulatedPaymentService } from '../src/services/payment.simulated';
import { RETURN_WINDOW_DAYS } from '../src/services/refund.service';
import { cleanDatabase, createUser, daysAgo, loginTokenFor, seedOrder } from './helpers';

const app = createApp();

describe('T4-T7, T9-T10: Refunds business rules, idempotency, escalation, failure & policy sync', () => {
  beforeEach(async () => {
    await cleanDatabase();
  });

  it('T4: processes eligible refund <= ₹5,000 and creates exactly one PROCESSED row with SIM- ref', async () => {
    const { user: priya } = await createUser(Role.CUSTOMER);
    const token = loginTokenFor(priya);
    const order = await seedOrder(priya.id, {
      displayId: 'ORD-1001',
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(2),
      totalAmount: 2499,
    });

    const res = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: order.id,
        amount: 2499,
        reason: 'Earbuds left channel not working properly',
        idempotencyKey: crypto.randomUUID(),
      });

    expect(res.status).toBe(201);
    expect(res.body.refund.status).toBe('PROCESSED');
    expect(res.body.refund.paymentRef).toMatch(/^SIM-/);

    const count = await prisma.refund.count({ where: { orderId: order.id } });
    expect(count).toBe(1);
  });

  it('T5: rejects expired return window (30 days ago) with 422 BUSINESS_RULE and no PROCESSED refund', async () => {
    const { user: priya } = await createUser(Role.CUSTOMER);
    const token = loginTokenFor(priya);
    const order = await seedOrder(priya.id, {
      displayId: 'ORD-1002',
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(30),
      totalAmount: 1899,
    });

    const res = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: order.id,
        amount: 1899,
        reason: 'Size is slightly tight after washing',
        idempotencyKey: crypto.randomUUID(),
      });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('BUSINESS_RULE');
    expect(res.body.error.message.toLowerCase()).toContain('window');

    const processedCount = await prisma.refund.count({
      where: { orderId: order.id, status: 'PROCESSED' },
    });
    expect(processedCount).toBe(0);
  });

  it('T6: escalates refund > ₹5,000 instead of auto-processing; staff approval executes refund', async () => {
    const { user: rahul } = await createUser(Role.CUSTOMER);
    const { user: staff } = await createUser(Role.SUPPORT);
    const rahulToken = loginTokenFor(rahul);
    const staffToken = loginTokenFor(staff);

    const order = await seedOrder(rahul.id, {
      displayId: 'ORD-1003',
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(3),
      totalAmount: 8500,
    });

    const res = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        orderId: order.id,
        amount: 8500,
        reason: 'Smart watch screen has dead pixels out of box',
        idempotencyKey: crypto.randomUUID(),
      });

    expect(res.status).toBe(201);
    expect(res.body.refund.status).toBe('ESCALATED');
    expect(res.body.refund.paymentRef).toBeNull();
    expect(res.body.escalation).toBeTruthy();

    const escCount = await prisma.escalation.count();
    expect(escCount).toBe(1);

    // Staff approves escalation
    const approveRes = await request(app)
      .patch(`/api/escalations/${res.body.escalation.id}/decision`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ decision: 'APPROVED', internalNote: 'Verified defective unit' });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.escalation.decision).toBe('APPROVED');

    const updatedRefund = await prisma.refund.findUnique({ where: { id: res.body.refund.id } });
    expect(updatedRefund?.status).toBe('PROCESSED');
    expect(updatedRefund?.paymentRef).toMatch(/^SIM-/);
  });

  it('T7: enforces idempotency on duplicate replay and returns 409 on payload mismatch', async () => {
    const { user: customer } = await createUser(Role.CUSTOMER);
    const token = loginTokenFor(customer);
    const order = await seedOrder(customer.id, { totalAmount: 2000 });
    const key = crypto.randomUUID();

    const first = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: order.id,
        amount: 1500,
        reason: 'Partial defect on accessory unit',
        idempotencyKey: key,
      });
    expect(first.status).toBe(201);

    const replay = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: order.id,
        amount: 1500,
        reason: 'Partial defect on accessory unit',
        idempotencyKey: key,
      });
    expect(replay.status).toBe(200);
    expect(replay.body.idempotentReplay).toBe(true);
    expect(replay.body.refund.id).toBe(first.body.refund.id);

    const count = await prisma.refund.count({ where: { idempotencyKey: key } });
    expect(count).toBe(1);

    const mismatch = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: order.id,
        amount: 1800,
        reason: 'Partial defect on accessory unit',
        idempotencyKey: key,
      });
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error.code).toBe('CONFLICT');
  });

  it('T9: marks refund FAILED and returns error without false success if payment simulation fails', async () => {
    const { user: customer } = await createUser(Role.CUSTOMER);
    const token = loginTokenFor(customer);
    const order = await seedOrder(customer.id, { totalAmount: 1500 });

    const spy = vi.spyOn(SimulatedPaymentService, 'execute').mockResolvedValueOnce({
      success: false,
      failureReason: 'Simulated gateway timeout',
    });

    const res = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: order.id,
        amount: 1500,
        reason: 'Testing simulated payment failure path',
        idempotencyKey: crypto.randomUUID(),
      });

    spy.mockRestore();

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('PAYMENT_FAILED');

    const failedRow = await prisma.refund.findFirst({ where: { orderId: order.id } });
    expect(failedRow?.status).toBe('FAILED');
  });

  it('T10: backend RETURN_WINDOW_DAYS matches policy document', () => {
    const policyText = fs.readFileSync(
      path.resolve(process.cwd(), 'policy/return-policy.md'),
      'utf-8',
    );
    expect(policyText).toContain(`${RETURN_WINDOW_DAYS} days`);
  });

  it('rejects non-delivered orders, supports refund list/detail/review, and handles deterministic .99 FAIL hook', async () => {
    const { user: customer } = await createUser(Role.CUSTOMER);
    const { user: staff } = await createUser(Role.SUPPORT);
    const custToken = loginTokenFor(customer);
    const staffToken = loginTokenFor(staff);

    const shipped = await seedOrder(customer.id, {
      displayId: 'ORD-SHIP1',
      status: OrderStatus.SHIPPED,
      deliveryDate: null,
      totalAmount: 999,
    });

    const notDeliveredRes = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        orderId: shipped.id,
        amount: 999,
        reason: 'Trying to refund order before delivery',
        idempotencyKey: crypto.randomUUID(),
      });
    expect(notDeliveredRes.status).toBe(422);

    // Deterministic failure hook (.99 + FAIL)
    const delivered = await seedOrder(customer.id, {
      displayId: 'ORD-FAIL1',
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(1),
      totalAmount: 500,
    });
    const failRes = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        orderId: delivered.id,
        amount: 100.99,
        reason: 'Trigger FAIL deterministic hook',
        idempotencyKey: crypto.randomUUID(),
      });
    expect(failRes.status).toBe(502);

    // Escalated refund reviewed & rejected via /refunds/:id/review + list/get
    const highOrder = await seedOrder(customer.id, {
      displayId: 'ORD-HIGH2',
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(2),
      totalAmount: 7500,
    });
    const escRefund = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        orderId: highOrder.id,
        amount: 7500,
        reason: 'High value item return review',
        idempotencyKey: crypto.randomUUID(),
      });
    expect(escRefund.status).toBe(201);
    const refundId = escRefund.body.refund.id;

    const listRes = await request(app)
      .get('/api/refunds?status=ESCALATED')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.total).toBe(1);

    const getRes = await request(app)
      .get(`/api/refunds/${refundId}`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(getRes.status).toBe(200);

    const rejectRes = await request(app)
      .patch(`/api/refunds/${refundId}/review`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ decision: 'REJECTED', note: 'Missing serial validation' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.refund.status).toBe('REJECTED');
  });
});
