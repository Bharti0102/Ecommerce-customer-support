import { OrderStatus, Prisma, Role } from '@prisma/client';
import { notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { isStaff } from '../middleware/auth';
import { parsePagination } from '../utils/pagination';

export class OrderService {
  static async findOrderByIdOrDisplayId(idOrDisplayId: string) {
    const trimmed = idOrDisplayId.trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed);
    if (isUuid) {
      return prisma.order.findUnique({
        where: { id: trimmed },
        include: {
          customer: { select: { id: true, name: true, email: true } },
          refunds: { orderBy: { createdAt: 'desc' } },
          tickets: { select: { id: true, subject: true, status: true, priority: true, createdAt: true } },
        },
      });
    }
    return prisma.order.findUnique({
      where: { displayId: trimmed.toUpperCase() },
      include: {
        customer: { select: { id: true, name: true, email: true } },
        refunds: { orderBy: { createdAt: 'desc' } },
        tickets: { select: { id: true, subject: true, status: true, priority: true, createdAt: true } },
      },
    });
  }

  static async listOrders(
    requester: { id: string; role: Role },
    query: { status?: OrderStatus; customerSearch?: string; page?: unknown; limit?: unknown },
  ) {
    const { page, limit, skip } = parsePagination(query);
    const where: Prisma.OrderWhereInput = {};

    if (!isStaff(requester.role)) {
      where.customerId = requester.id;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (isStaff(requester.role) && query.customerSearch) {
      const search = query.customerSearch.trim();
      where.OR = [
        { displayId: { contains: search, mode: 'insensitive' } },
        { customer: { name: { contains: search, mode: 'insensitive' } } },
        { customer: { email: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, email: true } },
          refunds: { select: { id: true, status: true, amount: true, createdAt: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.order.count({ where }),
    ]);

    return {
      data: orders.map((o) => ({
        ...o,
        totalAmount: Number(o.totalAmount),
        refunds: o.refunds.map((r) => ({ ...r, amount: Number(r.amount) })),
      })),
      page,
      limit,
      total,
    };
  }

  static async getOrder(idOrDisplayId: string, requester: { id: string; role: Role }) {
    const order = await this.findOrderByIdOrDisplayId(idOrDisplayId);
    if (!order) {
      throw notFound('Order not found');
    }
    if (!isStaff(requester.role) && order.customerId !== requester.id) {
      throw notFound('Order not found');
    }

    return {
      ...order,
      totalAmount: Number(order.totalAmount),
      refunds: order.refunds.map((r) => ({ ...r, amount: Number(r.amount) })),
    };
  }
}
