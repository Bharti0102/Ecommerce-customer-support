import crypto from 'crypto';
import { Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { cleanDatabase, createUser, loginTokenFor, seedOrder } from './helpers';

const app = createApp();

describe('T8 & Security: RBAC, amount tampering, and cross-customer isolation', () => {
  beforeEach(async () => {
    await cleanDatabase();
  });

  it('rejects direct refund amount exceeding order total (amount tampering)', async () => {
    const { user: customer } = await createUser(Role.CUSTOMER);
    const token = loginTokenFor(customer);
    const order = await seedOrder(customer.id, { totalAmount: 2499 });

    const res = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: order.id,
        amount: 50000,
        reason: 'Trying to tamper refund amount beyond order total',
        idempotencyKey: crypto.randomUUID(),
      });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('BUSINESS_RULE');
  });

  it('prevents Customer A from accessing or refunding Customer B order (404)', async () => {
    const { user: customerA } = await createUser(Role.CUSTOMER);
    const { user: customerB } = await createUser(Role.CUSTOMER);
    const tokenA = loginTokenFor(customerA);
    const orderB = await seedOrder(customerB.id, { displayId: 'ORD-B999', totalAmount: 1999 });

    const getRes = await request(app)
      .get(`/api/orders/${orderB.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(getRes.status).toBe(404);

    const refRes = await request(app)
      .post('/api/refunds')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        orderId: orderB.id,
        amount: 1999,
        reason: 'Cross-customer refund attempt',
        idempotencyKey: crypto.randomUUID(),
      });
    expect(refRes.status).toBe(404);
  });

  it('blocks customer from staff escalation and admin user routes (403)', async () => {
    const { user: customer } = await createUser(Role.CUSTOMER);
    const token = loginTokenFor(customer);

    const escRes = await request(app)
      .get('/api/escalations')
      .set('Authorization', `Bearer ${token}`);
    expect(escRes.status).toBe(403);

    const usersRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${token}`);
    expect(usersRes.status).toBe(403);
  });
});
