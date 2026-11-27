import 'dotenv/config';
import bcrypt from 'bcryptjs';
import {
  EscalationDecision,
  OrderStatus,
  Priority,
  PrismaClient,
  RefundStatus,
  Role,
  SenderType,
  TicketCategory,
  TicketStatus,
} from '@prisma/client';

const prisma = new PrismaClient();

function daysAgo(days: number): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

async function main() {
  const BCRYPT_COST = 12;

  const usersData = [
    {
      name: 'Admin User',
      email: 'admin@shop.local',
      passwordHash: await bcrypt.hash('Admin@123', BCRYPT_COST),
      role: Role.ADMIN,
    },
    {
      name: 'Support Agent',
      email: 'support@shop.local',
      passwordHash: await bcrypt.hash('Support@123', BCRYPT_COST),
      role: Role.SUPPORT,
    },
    {
      name: 'Priya Sharma',
      email: 'priya@example.com',
      passwordHash: await bcrypt.hash('Customer@123', BCRYPT_COST),
      role: Role.CUSTOMER,
    },
    {
      name: 'Rahul Verma',
      email: 'rahul@example.com',
      passwordHash: await bcrypt.hash('Customer@123', BCRYPT_COST),
      role: Role.CUSTOMER,
    },
    {
      name: 'Ananya Patel',
      email: 'ananya@example.com',
      passwordHash: await bcrypt.hash('Customer@123', BCRYPT_COST),
      role: Role.CUSTOMER,
    },
    {
      name: 'Vikram Nair',
      email: 'vikram@example.com',
      passwordHash: await bcrypt.hash('Customer@123', BCRYPT_COST),
      role: Role.CUSTOMER,
    },
  ];

  const userMap = new Map<string, string>();
  for (const u of usersData) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role },
      create: u,
    });
    userMap.set(user.email, user.id);
  }

  const priyaId = userMap.get('priya@example.com')!;
  const rahulId = userMap.get('rahul@example.com')!;
  const ananyaId = userMap.get('ananya@example.com')!;
  const vikramId = userMap.get('vikram@example.com')!;
  const supportId = userMap.get('support@shop.local')!;

  const ordersData = [
    {
      displayId: 'ORD-1001',
      customerId: priyaId,
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(2),
      totalAmount: 2499,
      items: [{ name: 'Wireless Earbuds', category: 'Electronics', qty: 1, unitPrice: 2499 }],
    },
    {
      displayId: 'ORD-1002',
      customerId: priyaId,
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(30),
      totalAmount: 1899,
      items: [{ name: 'Cotton T-Shirt', category: 'Clothing', qty: 1, unitPrice: 1899 }],
    },
    {
      displayId: 'ORD-1003',
      customerId: rahulId,
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(3),
      totalAmount: 8500,
      items: [{ name: 'Smart Watch', category: 'Electronics', qty: 1, unitPrice: 8500 }],
    },
    {
      displayId: 'ORD-1004',
      customerId: rahulId,
      status: OrderStatus.SHIPPED,
      deliveryDate: null,
      totalAmount: 999,
      items: [{ name: 'Paperback Novel', category: 'Books', qty: 1, unitPrice: 999 }],
    },
    {
      displayId: 'ORD-1005',
      customerId: priyaId,
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(5),
      totalAmount: 4200,
      items: [
        { name: 'Desk Lamp', category: 'Home', qty: 1, unitPrice: 2800 },
        { name: 'Ceramic Mug Set', category: 'Home', qty: 2, unitPrice: 700 },
      ],
    },
    {
      displayId: 'ORD-1006',
      customerId: ananyaId,
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(4),
      totalAmount: 3599,
      items: [{ name: 'Mechanical Keyboard', category: 'Electronics', qty: 1, unitPrice: 3599 }],
    },
    {
      displayId: 'ORD-1007',
      customerId: ananyaId,
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(1),
      totalAmount: 6499,
      items: [{ name: 'Noise-Cancelling Headphones', category: 'Electronics', qty: 1, unitPrice: 6499 }],
    },
    {
      displayId: 'ORD-1008',
      customerId: ananyaId,
      status: OrderStatus.PLACED,
      deliveryDate: null,
      totalAmount: 1499,
      items: [{ name: 'Running Socks (Pack of 3)', category: 'Clothing', qty: 1, unitPrice: 1499 }],
    },
    {
      displayId: 'ORD-1009',
      customerId: vikramId,
      status: OrderStatus.DELIVERED,
      deliveryDate: daysAgo(21),
      totalAmount: 2799,
      items: [{ name: 'Linen Shirt', category: 'Clothing', qty: 1, unitPrice: 2799 }],
    },
    {
      displayId: 'ORD-1010',
      customerId: vikramId,
      status: OrderStatus.CANCELLED,
      deliveryDate: null,
      totalAmount: 1299,
      items: [{ name: 'USB-C Hub', category: 'Electronics', qty: 1, unitPrice: 1299 }],
    },
  ];

  const orderMap = new Map<string, string>();
  for (const o of ordersData) {
    const order = await prisma.order.upsert({
      where: { displayId: o.displayId },
      update: {
        status: o.status,
        deliveryDate: o.deliveryDate,
        totalAmount: o.totalAmount,
        items: o.items,
      },
      create: o,
    });
    orderMap.set(order.displayId, order.id);
  }

  const existingTickets = await prisma.ticket.count();
  if (existingTickets === 0) {
    const t1 = await prisma.ticket.create({
      data: {
        customerId: priyaId,
        orderId: orderMap.get('ORD-1001')!,
        category: TicketCategory.RETURN_REFUND,
        subject: 'Refund for earbuds',
        description: 'Left earbud is cutting out intermittently after two days of use.',
        status: TicketStatus.OPEN,
        priority: Priority.MEDIUM,
        messages: {
          create: [
            {
              senderId: priyaId,
              senderType: SenderType.CUSTOMER,
              content: 'Left earbud is cutting out intermittently after two days of use.',
            },
          ],
        },
      },
    });

    const t2 = await prisma.ticket.create({
      data: {
        customerId: rahulId,
        orderId: orderMap.get('ORD-1003')!,
        category: TicketCategory.RETURN_REFUND,
        subject: 'Return smart watch',
        description: 'Smart watch screen has dead pixels out of the box. Requesting full refund.',
        status: TicketStatus.ESCALATED,
        priority: Priority.HIGH,
        assigneeId: supportId,
        messages: {
          create: [
            {
              senderId: rahulId,
              senderType: SenderType.CUSTOMER,
              content: 'Smart watch screen has dead pixels out of the box. Requesting full refund of ₹8,500.',
            },
            {
              senderType: SenderType.AI,
              content:
                'Order ORD-1003 (₹8,500) is within the 14-day return window, and refunds above ₹5,000 require human review. I have escalated this case to our support team.',
            },
          ],
        },
      },
    });

    await prisma.refund.create({
      data: {
        orderId: orderMap.get('ORD-1003')!,
        ticketId: t2.id,
        amount: 8500,
        reason: 'Smart watch screen has dead pixels out of the box',
        status: RefundStatus.ESCALATED,
        requestedBy: rahulId,
        idempotencyKey: '00000000-0000-4000-8000-000000001003',
      },
    });

    await prisma.escalation.create({
      data: {
        ticketId: t2.id,
        summary: 'High-value refund request (₹8,500) for ORD-1003 Smart Watch exceeds ₹5,000 auto-approval limit.',
        priority: Priority.HIGH,
        assignedToId: supportId,
        decision: EscalationDecision.PENDING,
      },
    });

    await prisma.ticket.create({
      data: {
        customerId: rahulId,
        orderId: orderMap.get('ORD-1004')!,
        category: TicketCategory.ORDER_ISSUE,
        subject: 'Delivery ETA for Paperback Novel',
        description: 'Order ORD-1004 has been in shipped status for three days. When will it arrive?',
        status: TicketStatus.IN_PROGRESS,
        priority: Priority.LOW,
        assigneeId: supportId,
        messages: {
          create: [
            {
              senderId: rahulId,
              senderType: SenderType.CUSTOMER,
              content: 'Order ORD-1004 has been in shipped status for three days. When will it arrive?',
            },
            {
              senderId: supportId,
              senderType: SenderType.STAFF,
              content: 'We have checked with the courier partner and your shipment is out for delivery.',
            },
          ],
        },
        notes: {
          create: [
            {
              authorId: supportId,
              content: 'Courier tracking shows local hub arrival.',
            },
          ],
        },
      },
    });

    await prisma.auditLog.createMany({
      data: [
        {
          userId: priyaId,
          action: 'TICKET_CREATED',
          entity: 'Ticket',
          entityId: t1.id,
          details: { seeded: true },
        },
        {
          userId: rahulId,
          action: 'ESCALATION_CREATED',
          entity: 'Ticket',
          entityId: t2.id,
          details: { seeded: true, amount: 8500 },
        },
      ],
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
