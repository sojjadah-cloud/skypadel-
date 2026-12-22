import { Router } from 'express';
import { prisma } from '../../common/prisma.js';
import { nowInClub, CLUB_TZ } from '../../common/time.js';
import { availabilityForDates } from '../courts/availability.service.js';

export const dashboardAdmin = Router();

const ROLLOVER_HOURS = 6; // a business day runs 06:00 → 06:00 next day so late-night hours count to the evening they belong to

dashboardAdmin.get('/', async (_req, res) => {
  const now = nowInClub();
  const businessToday = now.hour < ROLLOVER_HOURS ? now.minus({ days: 1 }).startOf('day') : now.startOf('day');
  const todayStart = businessToday.plus({ hours: ROLLOVER_HOURS }).toJSDate();
  const todayEnd = businessToday.plus({ days: 1, hours: ROLLOVER_HOURS }).toJSDate();
  const live = { notIn: ['HELD', 'EXPIRED', 'CANCELLED'] as ('HELD' | 'EXPIRED' | 'CANCELLED')[] };

  const [
    totalBookings,
    todayBookings,
    upcomingBookings,
    pendingBookings,
    bookingRevenue,
    totalOrders,
    pendingOrders,
    orderRevenue,
    productUnitsPaid,
    totalCustomers,
    popular,
    lowStock,
    recentBookings,
    recentOrders,
  ] = await Promise.all([
    prisma.booking.count({ where: { status: live } }),
    prisma.booking.count({ where: { status: live, startAt: { gte: todayStart, lt: todayEnd } } }),
    prisma.booking.count({ where: { status: { in: ['PENDING', 'CONFIRMED'] }, startAt: { gt: new Date() } } }),
    prisma.booking.count({ where: { status: 'PENDING' } }),
    // Confirmed revenue = payments actually received. Pending/failed payments are excluded.
    prisma.booking.aggregate({ where: { paymentStatus: 'PAID', status: { not: 'CANCELLED' } }, _sum: { totalBaisa: true } }),
    prisma.order.count({ where: { status: { not: 'CANCELLED' } } }),
    prisma.order.count({ where: { status: 'PENDING' } }),
    prisma.order.aggregate({ where: { paymentStatus: 'PAID', status: { not: 'CANCELLED' } }, _sum: { totalBaisa: true } }),
    prisma.orderItem.aggregate({ where: { order: { paymentStatus: 'PAID', status: { not: 'CANCELLED' } } }, _sum: { quantity: true } }),
    prisma.customer.count(),
    prisma.orderItem.groupBy({
      by: ['productId', 'nameEn', 'nameAr'],
      where: { order: { status: { not: 'CANCELLED' } } },
      _sum: { quantity: true, lineTotalBaisa: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 5,
    }),
    prisma.inventory.findMany({
      where: { quantity: { lte: 3 }, variant: { isActive: true, product: { status: 'ACTIVE' } } },
      include: { variant: { include: { product: { select: { nameEn: true, nameAr: true, slug: true } } } } },
      orderBy: { quantity: 'asc' },
      take: 8,
    }),
    prisma.booking.findMany({
      where: { status: { notIn: ['HELD', 'EXPIRED'] } },
      include: { court: { select: { nameEn: true, nameAr: true } }, customer: { select: { name: true, phone: true } } },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
    prisma.order.findMany({ orderBy: { createdAt: 'desc' }, take: 6, select: { id: true, orderNumber: true, contactName: true, totalBaisa: true, status: true, paymentStatus: true, createdAt: true } }),
  ]);

  // Occupancy: booked hours ÷ bookable hours, for the past 7 and next 7 business days.
  const past = Array.from({ length: 7 }, (_, i) => businessToday.minus({ days: 6 - i }).toISODate()!);
  const next = Array.from({ length: 7 }, (_, i) => businessToday.plus({ days: i }).toISODate()!);
  const { days } = await availabilityForDates([...new Set([...past, ...next])]);
  const occupancy = (dates: string[]) => {
    const slots = days.filter((d) => dates.includes(d.date)).flatMap((d) => d.slots);
    const booked = slots.filter((s) => s.status === 'reserved' || s.status === 'held').length;
    return { bookedHours: booked, totalHours: slots.length, rate: slots.length ? booked / slots.length : 0 };
  };
  // Past slots show as "past", so count booked past hours straight from the slot table.
  const pastStart = businessToday.minus({ days: 6 }).plus({ hours: ROLLOVER_HOURS }).toJSDate();
  const pastBooked = await prisma.bookingSlot.count({
    where: { slotStart: { gte: pastStart, lt: todayEnd }, booking: { status: { in: ['CONFIRMED', 'COMPLETED', 'PENDING', 'NO_SHOW'] } } },
  });
  const pastTotal = days.filter((d) => past.includes(d.date)).reduce((a, d) => a + d.slots.length, 0);

  const series = await prisma.$queryRaw<{ day: string; count: bigint }[]>`
    SELECT to_char(("startAt" AT TIME ZONE ${CLUB_TZ}) - interval '6 hours', 'YYYY-MM-DD') AS day, count(*)::bigint AS count
    FROM "Booking"
    WHERE status NOT IN ('HELD','EXPIRED','CANCELLED') AND "startAt" >= ${pastStart} AND "startAt" < ${todayEnd}
    GROUP BY 1 ORDER BY 1`;

  const [refundDueBookings, refundDueOrders] = await Promise.all([
    prisma.booking.count({ where: { paymentStatus: 'REFUND_DUE' } }),
    prisma.order.count({ where: { paymentStatus: 'REFUND_DUE' } }),
  ]);

  res.json({
    generatedAt: new Date().toISOString(),
    refundDue: { bookings: refundDueBookings, orders: refundDueOrders },
    bookings: {
      total: totalBookings,
      today: todayBookings,
      upcoming: upcomingBookings,
      pending: pendingBookings,
      paidRevenueBaisa: bookingRevenue._sum.totalBaisa ?? 0,
    },
    orders: {
      total: totalOrders,
      pending: pendingOrders,
      paidRevenueBaisa: orderRevenue._sum.totalBaisa ?? 0,
      unitsSoldPaid: productUnitsPaid._sum.quantity ?? 0,
    },
    customers: { total: totalCustomers },
    popularProducts: popular.map((p) => ({
      productId: p.productId,
      nameEn: p.nameEn,
      nameAr: p.nameAr,
      units: p._sum.quantity ?? 0,
      revenueBaisa: p._sum.lineTotalBaisa ?? 0,
    })),
    occupancy: {
      last7: { bookedHours: pastBooked, totalHours: pastTotal, rate: pastTotal ? pastBooked / pastTotal : 0 },
      next7: occupancy(next),
    },
    bookingsPerDay: past.map((d) => ({ date: d, count: Number(series.find((s) => s.day === d)?.count ?? 0) })),
    lowStock: lowStock.map((i) => ({
      variantId: i.variantId,
      sku: i.variant.sku,
      size: i.variant.size,
      product: i.variant.product,
      quantity: i.quantity,
    })),
    recentBookings: recentBookings.map((b) => ({
      id: b.id,
      reference: b.reference,
      status: b.status,
      court: b.court,
      customer: b.customer,
      startAt: b.startAt.toISOString(),
      totalBaisa: b.totalBaisa,
      paymentStatus: b.paymentStatus,
    })),
    recentOrders,
  });
});
