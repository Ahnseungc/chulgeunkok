import { SaveQrDesignBody, SaveQrLogoBody } from '@chulgeunkok/domain/qr-card/schema';
import type { PrismaClient } from '@chulgeunkok/db';
import { Controller, Delete, Get, Inject, Param, Put, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { z } from 'zod';

import { deleteQrLogo, getQrDesign, getQrLogo, saveQrDesign, saveQrLogo } from '@/features/qr-card/server/qr-design-service';
import { DB } from '@/server/db.provider';
import { ApiError } from '@/server/http/api-error';
import { UserId } from '@/server/http/user-id.decorator';
import { ZodBody } from '@/server/http/zod-params';

@Controller()
export class QrController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  /** GET /api/v1/stores/:storeId/qr-design — Owner만, 저장 전이면 기본값 (docs/specs/qr-card §6) */
  @Get('api/v1/stores/:storeId/qr-design')
  design(@UserId() userId: string, @Param('storeId') storeId: string) {
    return getQrDesign(this.db, { storeId, actorUserId: userId });
  }

  /** PUT /api/v1/stores/:storeId/qr-design — Owner만 (docs/specs/qr-card §6) */
  @Put('api/v1/stores/:storeId/qr-design')
  saveDesign(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodBody(SaveQrDesignBody) body: z.infer<typeof SaveQrDesignBody>,
  ) {
    return saveQrDesign(this.db, { storeId, actorUserId: userId, body });
  }

  /** GET /api/v1/stores/:storeId/qr-design/logo — Owner만, 이미지 바이트 (docs/specs/qr-card §4.3·§6) */
  @Get('api/v1/stores/:storeId/qr-design/logo')
  async logo(@UserId() userId: string, @Param('storeId') storeId: string, @Res() res: Response) {
    const logo = await getQrLogo(this.db, { storeId, actorUserId: userId });
    if (!logo) throw new ApiError('NOT_FOUND');
    res.status(200).type(logo.mime).set('cache-control', 'no-store').send(Buffer.from(logo.bytes));
  }

  /** PUT /api/v1/stores/:storeId/qr-design/logo — Owner만, body ≈280KB까지 (docs/specs/qr-card §6·§8) */
  @Put('api/v1/stores/:storeId/qr-design/logo')
  saveLogo(
    @UserId() userId: string,
    @Param('storeId') storeId: string,
    @ZodBody(SaveQrLogoBody) body: z.infer<typeof SaveQrLogoBody>,
  ) {
    return saveQrLogo(this.db, { storeId, actorUserId: userId, dataUrl: body.dataUrl });
  }

  /** DELETE /api/v1/stores/:storeId/qr-design/logo — Owner만 (docs/specs/qr-card §6) */
  @Delete('api/v1/stores/:storeId/qr-design/logo')
  deleteLogo(@UserId() userId: string, @Param('storeId') storeId: string) {
    return deleteQrLogo(this.db, { storeId, actorUserId: userId });
  }
}
