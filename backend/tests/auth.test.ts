import { Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { cleanDatabase, createUser, loginTokenFor } from './helpers';

const app = createApp();

describe('T1: Authentication and access control', () => {
  beforeEach(async () => {
    await cleanDatabase();
  });

  it('blocks unauthenticated access to protected endpoints with 401', async () => {
    const res = await request(app).get('/api/orders');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('registers, logs in, returns /auth/me, and rejects wrong passwords', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Alice Customer',
      email: 'alice@example.com',
      password: 'Password@123',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.email).toBe('alice@example.com');
    expect(reg.body.user.passwordHash).toBeUndefined();
    expect(reg.body.token).toBeTruthy();

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reg.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(reg.body.user.id);

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'WrongPassword',
    });
    expect(badLogin.status).toBe(401);
  });

  it('prevents Customer A from reading Customer B ticket (404) and blocks customer from staff routes (403)', async () => {
    const { user: customerA } = await createUser(Role.CUSTOMER);
    const { user: customerB } = await createUser(Role.CUSTOMER);
    const tokenA = loginTokenFor(customerA);
    const tokenB = loginTokenFor(customerB);

    const created = await request(app)
      .post('/api/tickets')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        category: 'ORDER_ISSUE',
        subject: 'Package missing item',
        description: 'My package arrived today but one item is missing from the box.',
      });
    expect(created.status).toBe(201);
    const ticketBId = created.body.ticket.id;

    // Customer A cannot access Customer B ticket -> 404 (not 403, no existence leak)
    const crossGet = await request(app)
      .get(`/api/tickets/${ticketBId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(crossGet.status).toBe(404);

    // Customer cannot call staff status endpoint -> 403
    const staffOnly = await request(app)
      .patch(`/api/tickets/${ticketBId}/status`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ status: 'IN_PROGRESS' });
    expect(staffOnly.status).toBe(403);
    expect(staffOnly.body.error.code).toBe('FORBIDDEN');
  });
});
