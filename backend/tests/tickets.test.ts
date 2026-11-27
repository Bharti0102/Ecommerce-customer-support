import { Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { cleanDatabase, createUser, loginTokenFor, seedOrder } from './helpers';

const app = createApp();

describe('T2: Ticket creation and conversation persistence', () => {
  beforeEach(async () => {
    await cleanDatabase();
  });

  it('creates a ticket, posts messages, and allows owner to retrieve conversation history', async () => {
    const { user: customer } = await createUser(Role.CUSTOMER);
    const { user: staff } = await createUser(Role.SUPPORT);
    const customerToken = loginTokenFor(customer);
    const staffToken = loginTokenFor(staff);

    const order = await seedOrder(customer.id, { displayId: 'ORD-T201' });

    const createRes = await request(app)
      .post('/api/tickets')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        category: 'RETURN_REFUND',
        subject: 'Damaged item received',
        description: 'The earbuds case arrived cracked and will not charge properly.',
        orderId: order.id,
      });

    expect(createRes.status).toBe(201);
    const ticketId = createRes.body.ticket.id;

    const msgRes = await request(app)
      .post(`/api/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ content: 'Attaching details: serial number ends in 9421.' });
    expect([200, 201]).toContain(msgRes.status);

    // Staff adds internal note (must not be visible to customer)
    const noteRes = await request(app)
      .post(`/api/tickets/${ticketId}/notes`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ content: 'Internal QA check passed' });
    expect(noteRes.status).toBe(201);

    const threadRes = await request(app)
      .get(`/api/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(threadRes.status).toBe(200);
    expect(threadRes.body.data.length).toBe(2);
    expect(threadRes.body.data[1].content).toContain('9421');

    const detailRes = await request(app)
      .get(`/api/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.ticket.notes).toBeUndefined();

    // Staff filters, reads notes, transitions OPEN -> IN_PROGRESS -> RESOLVED -> CLOSED
    const staffList = await request(app)
      .get('/api/tickets?search=Damaged&status=OPEN&sort=priority')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffList.status).toBe(200);
    expect(staffList.body.total).toBe(1);

    const notesList = await request(app)
      .get(`/api/tickets/${ticketId}/notes`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(notesList.status).toBe(200);
    expect(notesList.body.data.length).toBe(1);

    const staffReply = await request(app)
      .post(`/api/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ content: 'Replacement approved, closing shortly.' });
    expect(staffReply.status).toBe(201);

    const resolveRes = await request(app)
      .patch(`/api/tickets/${ticketId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'RESOLVED', priority: 'LOW' });
    expect(resolveRes.status).toBe(200);

    // Invalid transition RESOLVED -> OPEN blocked with 422
    const invalidTrans = await request(app)
      .patch(`/api/tickets/${ticketId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'OPEN' });
    expect(invalidTrans.status).toBe(422);

    // Customer cannot post to RESOLVED ticket
    const blockedMsg = await request(app)
      .post(`/api/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ content: 'One more question' });
    expect(blockedMsg.status).toBe(422);
  });
});
