import { DEVICE_COOKIE } from '@chulgeunkok/app-bridge';
import type { DbClient, DeviceCredential } from '@chulgeunkok/db';

import { generateToken } from '@/server/crypto/generate-token';
import { hashToken } from '@/server/crypto/hash-token';

/** 기기 쿠키 이름은 앱 셸과 같은 정본을 쓴다 (docs/specs/auth §3.2) */
export { DEVICE_COOKIE };

/** 기기를 등록하고 쿠키에 넣을 토큰 원문을 돌려준다. 원문은 DB에 남지 않는다 */
export async function registerDevice(
  db: DbClient,
  input: { userId: string; userAgent: string | null },
): Promise<string> {
  const token = generateToken();
  await db.deviceCredential.create({
    data: { userId: input.userId, tokenHash: hashToken(token), userAgent: input.userAgent },
  });
  return token;
}

/** 그 사람의 기기 전부 폐기. 기기 재등록 시 (docs/specs/auth §3.4). 푸시 토큰도 함께 지운다 (docs/specs/payslip §6) */
export async function revokeUserDevices(db: DbClient, input: { userId: string; now: Date }) {
  await db.pushToken.deleteMany({ where: { userId: input.userId } });
  await db.deviceCredential.updateMany({
    where: { userId: input.userId, revokedAt: null },
    data: { revokedAt: input.now },
  });
}

/** 쿠키 토큰 → userId. 없거나 폐기됐으면 null */
export async function findDeviceUserId(db: DbClient, token: string): Promise<string | null> {
  const device = await db.deviceCredential.findUnique({ where: { tokenHash: hashToken(token) } });
  return device && !device.revokedAt ? device.userId : null;
}

/** 푸시 토큰 등록처럼 기기 id가 필요한 곳용. 폐기됐거나 없으면 null */
export async function findDeviceCredential(db: DbClient, token: string): Promise<DeviceCredential | null> {
  const device = await db.deviceCredential.findUnique({ where: { tokenHash: hashToken(token) } });
  return device && !device.revokedAt ? device : null;
}

/** 로그아웃: 이 기기 하나만 폐기. 이 기기의 푸시 토큰도 지운다 (docs/specs/payslip §6) */
export async function revokeDeviceToken(db: DbClient, input: { token: string; now: Date }) {
  await db.pushToken.deleteMany({ where: { deviceCredential: { tokenHash: hashToken(input.token) } } });
  await db.deviceCredential.updateMany({
    where: { tokenHash: hashToken(input.token), revokedAt: null },
    data: { revokedAt: input.now },
  });
}
