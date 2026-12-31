import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { autoClockOutSweep } from '../middleware/autoClockOut.js';
import { billingGate } from '../middleware/billing.js';
import { csvCell } from '../utils/csv.js';
import { buildSummary } from '../services/reports.service.js';
import { recordEvent } from '../services/securityLog.service.js';
import { asyncHandler, HttpError } from '../utils/http.js';

const router = Router();
router.use(requireAuth, requireRole('owner', 'admin', 'manager'), billingGate, autoClockOutSweep);

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function summaryFor(req) {
  const { from, to } = req.query;
  if (typeof from !== 'string' || typeof to !== 'string' || !DATE.test(from) || !DATE.test(to)) {
    throw new HttpError(400, 'from and to (YYYY-MM-DD) are required');
  }
  return buildSummary({ orgId: req.user.organization, from, to });
}

router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    res.json(await summaryFor(req));
  })
);

router.get(
  '/export.csv',
  asyncHandler(async (req, res) => {
    const rows = await summaryFor(req);
    recordEvent(req, { type: 'data_exported', org: req.user.organization, actor: req.user._id, detail: `attendance report, ${rows.length} rows` });
    const header = ['Name', 'Staff ID', 'Department', 'Days present', 'Days late', 'Hours worked', 'Break minutes'];
    const lines = rows.map((r) =>
      [r.name, r.staffId, r.department, r.daysPresent, r.daysLate, r.hoursWorked, r.breakMinutes ?? 0].map(csvCell).join(',')
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="clockam-${req.query.from}_to_${req.query.to}.csv"`);
    res.send([header.map(csvCell).join(','), ...lines].join('\n'));
  })
);

export default router;
