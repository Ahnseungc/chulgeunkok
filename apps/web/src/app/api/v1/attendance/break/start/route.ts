import { startBreak } from '@/features/attendance/server/break-service';
import { db } from '@/server/db';
import { defineRoute } from '@/server/http/define-route';
import { StoreIdQuery } from '@chulgeunkok/domain/common/schema';

/** POST /api/v1/attendance/break/start — docs/specs/attendance/README.md §3.6 */
export const POST = defineRoute({ body: StoreIdQuery }, async ({ body, userId }) =>
  startBreak(db, { userId, storeId: body.storeId, now: new Date() }),
);
