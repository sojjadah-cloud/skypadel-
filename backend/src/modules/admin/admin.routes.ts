import { Router } from 'express';
import { noStore } from '../../common/http.js';
import { requireAdmin, requireStaff } from '../auth/auth.middleware.js';
import { dashboardAdmin } from './dashboard.admin.js';
import { bookingsAdmin } from './bookings.admin.js';
import { courtsAdmin } from './courts.admin.js';
import { productsAdmin, categoriesAdmin } from './products.admin.js';
import { ordersAdmin, promotionsAdmin, settingsAdmin, customersAdmin, usersAdmin, auditAdmin } from './misc.admin.js';
import { uploadsRouter } from '../uploads/uploads.routes.js';

/**
 * Every route here requires a signed-in ADMIN or STAFF user. Routes that change prices,
 * catalogue, settings or users additionally require ADMIN (see requireAdmin in each router).
 */
export const adminRouter = Router();
adminRouter.use(noStore, requireStaff);

adminRouter.use('/dashboard', dashboardAdmin);
adminRouter.use('/bookings', bookingsAdmin);
adminRouter.use('/courts', courtsAdmin);
adminRouter.use('/products', productsAdmin);
adminRouter.use('/categories', categoriesAdmin);
adminRouter.use('/orders', ordersAdmin);
adminRouter.use('/promotions', promotionsAdmin);
adminRouter.use('/settings', settingsAdmin);
adminRouter.use('/customers', customersAdmin);
adminRouter.use('/users', usersAdmin);
adminRouter.use('/audit-logs', auditAdmin);
adminRouter.use('/uploads', requireAdmin, uploadsRouter);
