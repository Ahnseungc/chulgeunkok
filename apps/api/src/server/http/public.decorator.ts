import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'chulgeunkok:public';

/** 세션 없이 부를 수 있는 라우트·컨트롤러. 없으면 `SessionGuard` 가 세션을 요구한다 */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
