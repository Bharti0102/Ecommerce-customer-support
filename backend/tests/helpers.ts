import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OrderStatus, Role } from '@prisma/client';
import { env } from '../src/config/env';
import { prisma } from '../src/lib/prisma';

export async function cleanDatabase() {
  await prisma.auditLog.deleteMany();
  await prisma.user.deleteMany();
}

export async function createUser(
  role: Role = Role.CUSTOMER,
  overrides: Partial<{ name: string; email: string; password: string }> = {},
) {
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = overrides.password ?? 'TestPass@123';
  const passwordHash = await bcrypt.hash(password, 4);
  const user = await prisma.user.create({
    data: {
      name: overrides.name ?? `User ${unique}`,
      email: overrides.email ?? `user-${unique}@test.local`,
      passwordHash,
      role,
    },
  });
  return { user, password };
}

export function loginTokenFor(user: { id: string; role: Role }): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });
}

export function daysAgo(days: number): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

export async function seedOrder(
  customerId: string,
  overrides: Partial<{
    displayId: string;
    status: OrderStatus;
    deliveryDate: Date | null;
    totalAmount: number;
    items: Array<{ name: string; category: string; qty: number; unitPrice: number }>;
  }> = {},
) {
  const unique = Math.floor(1000 + Math.random() * 9000);
  return prisma.order.create({
    data: {
      displayId: overrides.displayId ?? `ORD-T${unique}-${Date.now().toString().slice(-4)}`,
      customerId,
      status: overrides.status ?? OrderStatus.DELIVERED,
      deliveryDate: overrides.deliveryDate === undefined ? daysAgo(2) : overrides.deliveryDate,
      totalAmount: overrides.totalAmount ?? 2499,
      items: overrides.items ?? [
        { name: 'Wireless Earbuds', category: 'Electronics', qty: 1, unitPrice: 2499 },
      ],
    },
  });
}
