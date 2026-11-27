import { OrderStatus, Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { cleanDatabase, createUser, daysAgo, loginTokenFor, seedOrder } from './helpers';

const app = createApp();

describe('Orders, Eligibility, Escalations & Health APIs', () => {
  beforeEach(async () => {
    await cleanDatabase();
  });

  it('lists customer-scoped orders vs staff-searchable orders and computes eligibility', async () => {
    const { user: priya } = await createUser(Role.CUSTOMER, {
      name: 'Priya Sharma',
      email: 'priya@test.local',
    });
    const { user: rahul } = await createUser(Role.CUSTOMER, {
      name: 'Rahul Verma',
      email: 'rahul@test.local',
    });
    const { user: staff } = await createUser(Role.SUPPORT);

    const priyaToken = loginTokenFor(priya);
    const staffToken = loginTokenFor(staff);

    const o1 = await seedOrder(priya.id, {
      displayId: 'ORD-1001',
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(2),
      totalAmount: 2499,
    });
    await seedOrder(rahul.id, {
      displayId: 'ORD-1004',
      status: OrderStatus.SHIPPED,
      deliveryDate: null,
      totalAmount: 999,
    });

    const custList = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(custList.status).toBe(200);
    expect(custList.body.total).toBe(1);
    expect(custList.body.data[0].displayId).toBe('ORD-1001');

    const staffList = await request(app)
      .get('/api/orders?status=SHIPPED&customerSearch=Rahul')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffList.status).toBe(200);
    expect(staffList.body.total).toBe(1);
    expect(staffList.body.data[0].displayId).toBe('ORD-1004');

    const detail = await request(app)
      .get(`/api/orders/${o1.id}`)
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.order.displayId).toBe('ORD-1001');

    const elig = await request(app)
      .get(`/api/orders/${o1.id}/eligibility`)
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(elig.status).toBe(200);
    expect(elig.body.eligible).toBe(true);
    expect(elig.body.refundableAmount).toBe(2499);
  });

  it('handles escalation NEEDS_INFO and REJECTED cascades and /api/health', async () => {
    const { user: customer } = await createUser(Role.CUSTOMER);
    const { user: staff } = await createUser(Role.SUPPORT);
    const custToken = loginTokenFor(customer);
    const staffToken = loginTokenFor(staff);

    const ticketRes = await request(app)
      .post('/api/tickets')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        category: 'PAYMENT',
        subject: 'Double charge check',
        description: 'I was charged twice on checkout and need support to review.',
      });
    const ticketId = ticketRes.body.ticket.id;

    const escRes = await request(app)
      .post(`/api/tickets/${ticketId}/escalate`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ summary: 'Customer requested human review', priority: 'HIGH' });
    expect(escRes.status).toBe(201);
    const escId = escRes.body.escalation.id;

    const listEsc = await request(app)
      .get('/api/escalations?decision=PENDING')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(listEsc.status).toBe(200);
    expect(listEsc.body.total).toBe(1);

    const getEsc = await request(app)
      .get(`/api/escalations/${escId}`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(getEsc.status).toBe(200);

    const needsInfo = await request(app)
      .patch(`/api/escalations/${escId}/decision`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ decision: 'NEEDS_INFO', internalNote: 'Please upload bank ref' });
    expect(needsInfo.status).toBe(200);
    expect(needsInfo.body.escalation.decision).toBe('NEEDS_INFO');

    const rejected = await request(app)
      .patch(`/api/escalations/${escId}/decision`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ decision: 'REJECTED', internalNote: 'Only one charge settled' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.escalation.decision).toBe('REJECTED');

    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.db).toBe('connected');
    expect(health.body.aiMode).toBe('mock');
  });
});
