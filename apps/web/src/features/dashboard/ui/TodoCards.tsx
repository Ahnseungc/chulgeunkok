import { Text } from '@seed-design/react';

import type { DashboardDto } from '@chulgeunkok/domain/dashboard/model/dashboard-types';
import { AppLink } from '@/shared/ui/AppLink';

const HEADCOUNT_MISMATCH_DESCRIPTION = {
  MAYBE_FIVE_OR_MORE: '지난달 출근 기록으로는 5인 이상일 수 있어요. 자동으로 바뀌지 않아요',
  MAYBE_UNDER_5: '지난달 출근 기록으로는 5인 미만일 수 있어요. 자동으로 바뀌지 않아요',
} as const;

const HEADCOUNT_CARD_TITLE = '사업장 규모 확인';

interface TodoCardsProps {
  storeId: string;
  todo: DashboardDto['todo'];
}

/**
 * 처리할 일. 정산을 막는 순서대로, 0건은 숨긴다 (docs/specs/dashboard §4).
 */
export default function TodoCards({ storeId, todo }: TodoCardsProps) {
  const membersPath = `/owner/${storeId}/members` as const;
  const missingPath = `/owner/${storeId}/attendances?status=MISSING_CLOCK_OUT` as const;
  const correctionsPath = `/owner/${storeId}/corrections` as const;
  const payslipsPath = todo.payslipDraftPeriodStart
    ? (`/owner/${storeId}/payslips?periodStart=${todo.payslipDraftPeriodStart}` as const)
    : (`/owner/${storeId}/payslips` as const);
  const settingsPath = `/owner/${storeId}/settings` as const;
  const cards = [
    { count: todo.termsMissing, title: '근로조건 필요', description: '근로조건이 없으면 출근할 수 없어요', href: membersPath },
    { count: todo.missingClockOut, title: '퇴근 누락', description: '퇴근 시각을 넣어 주세요', href: missingPath },
    { count: todo.pendingCorrections, title: '수정 요청', description: '직원이 기록 수정을 요청했어요', href: correctionsPath },
    { count: todo.laborReviews ?? 0, title: '확인할 안내', description: '최저임금·휴게·주휴 안내', href: membersPath },
    { count: todo.pendingInvitations, title: '대기 중 초대', description: '아직 수락하지 않은 등록 QR·링크', href: membersPath },
    { count: todo.payslipDrafts ?? 0, title: '명세서 확인', description: '확인하고 직원에게 보내 주세요', href: payslipsPath },
    {
      count: todo.headcountMismatch ? 1 : 0,
      title: HEADCOUNT_CARD_TITLE,
      description: todo.headcountMismatch ? HEADCOUNT_MISMATCH_DESCRIPTION[todo.headcountMismatch] : '',
      href: settingsPath,
    },
  ].filter((card) => card.count > 0);

  if (cards.length === 0) return null;
  return (
    <section className="dash-card" aria-labelledby="todo-heading">
      <Text as="h2" id="todo-heading" textStyle="t6Bold">
        처리할 일
      </Text>
      <ul className="dash-list">
        {cards.map((card) => {
          const content = (
            <>
              <Text textStyle="t5Bold">{card.title === HEADCOUNT_CARD_TITLE ? card.title : `${card.title} ${card.count}건`}</Text>
              <Text textStyle="t4Regular" color="fg.neutralMuted">
                {card.description}
              </Text>
            </>
          );
          return (
            <li key={card.title}>
              {card.href ? (
                <AppLink href={card.href} className="dash-list__row">
                  {content}
                </AppLink>
              ) : (
                <div className="dash-list__row">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
