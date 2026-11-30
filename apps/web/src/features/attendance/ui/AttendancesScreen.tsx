'use client';

import { useOnRevive } from '@ahnseungchan/webviewkit';
import { ActionButton, Text } from '@seed-design/react';
import { useState } from 'react';

import type { MemberSummaryDto } from '@chulgeunkok/domain/staff/model/member-types';
import { formatClock, formatDuration, formatLocalDate } from '@chulgeunkok/domain/common/format-time';
import { useApiResource } from '@/shared/lib/useApiResource';
import { CardStaggerList } from '@/shared/motion/CardStaggerList';
import PeriodNav from '@/shared/ui/PeriodNav';

import type { AttendanceListDto, AttendanceRowDto } from '@chulgeunkok/domain/attendance/model/attendance-admin-types';

import AddAttendanceSheet from './AddAttendanceSheet';
import { AppLink } from '@/shared/ui/AppLink';
import InlineAlert from '@/shared/ui/InlineAlert';
import ScreenHeader from '@/shared/ui/ScreenHeader';

const SECOND_MS = 1000;

interface AttendancesScreenProps {
  storeId: string;
  initialMemberId?: string;
  initialStatus?: string;
  initialPeriodStart?: string;
}

/** `/owner/[storeId]/attendances` — 정산 기간 단위 근태 목록 (docs/specs/attendance §8) */
export default function AttendancesScreen({ storeId, initialMemberId, initialStatus, initialPeriodStart }: AttendancesScreenProps) {
  const [periodStart, setPeriodStart] = useState(initialPeriodStart);
  const [memberId, setMemberId] = useState(initialMemberId ?? '');
  const [onlyMissing, setOnlyMissing] = useState(initialStatus === 'MISSING_CLOCK_OUT');
  const [adding, setAdding] = useState(false);
  const query = new URLSearchParams({
    ...(periodStart ? { periodStart } : {}),
    ...(memberId ? { memberId } : {}),
    ...(onlyMissing ? { status: 'MISSING_CLOCK_OUT' } : {}),
  });
  const list = useApiResource<AttendanceListDto>(`/api/v1/stores/${storeId}/attendances?${query}`);
  const members = useApiResource<{ members: MemberSummaryDto[] }>(`/api/v1/stores/${storeId}/members?status=ACTIVE`);
  // 스택에서 되살아나면 보관된 화면을 보여 준 채 최신 목록으로 다시 불러온다
  useOnRevive(() => {
    void list.reload();
    void members.reload();
  });

  return (
    <main className="screen">
      <ScreenHeader backHref={`/owner/${storeId}`} backLabel="매장 홈" title="근태 기록" />
      <Text as="h1" textStyle="t8Bold">
        근태 기록
      </Text>
      {/* 기간은 목록과 같이 오지만 자리는 먼저 잡아, 아래 필터가 밀리지 않게 한다 */}
      <PeriodNav period={list.data?.period ?? null} onChange={setPeriodStart} />
      <div className="filters">
        <select className="native-select" aria-label="직원" value={memberId} onChange={(event) => setMemberId(event.target.value)}>
          <option value="">전체 직원</option>
          {members.data?.members.map((member) => (
            <option key={member.memberId} value={member.memberId}>
              {member.name}
            </option>
          ))}
        </select>
        <ActionButton
          size="small"
          variant={onlyMissing ? 'neutralSolid' : 'neutralWeak'}
          aria-pressed={onlyMissing}
          onClick={() => setOnlyMissing(!onlyMissing)}
        >
          퇴근 누락만
        </ActionButton>
        <ActionButton size="small" variant="neutralWeak" onClick={() => setAdding(true)}>
          근무 추가
        </ActionButton>
      </div>
      <InlineAlert message={list.errorMessage} />
      {list.data && list.data.rows.length === 0 ? (
        <Text as="p" textStyle="t5Regular" color="fg.neutralMuted">
          이 기간에는 기록이 없어요
        </Text>
      ) : null}
      <CardStaggerList
        className="store-list"
        items={list.data?.rows ?? []}
        getKey={(row) => row.id}
        renderItem={(row) => (
          <AppLink className="store-list__item" href={`/owner/${storeId}/attendances/${row.id}`}>
            <div className="member-row">
              <Text textStyle="t5Bold">{row.name}</Text>
              <Text textStyle="t4Regular" color="fg.neutralMuted">
                {formatLocalDate(row.localDate)}
              </Text>
            </div>
            <Text textStyle="t4Regular">{timeRange(row)}</Text>
            <AttendanceBadges row={row} />
          </AppLink>
        )}
      />
      <AddAttendanceSheet
        open={adding}
        storeId={storeId}
        members={members.data?.members ?? []}
        initialMemberId={memberId || undefined}
        onClose={() => setAdding(false)}
        onCreated={list.reload}
      />
    </main>
  );
}

function timeRange(row: AttendanceRowDto): string {
  const start = formatClock(row.clockInAt);
  if (!row.clockOutAt) return `${start} ~`;
  const recognized = row.status === 'CLOSED' ? ` · 인정 ${formatDuration(row.recognizedSeconds * SECOND_MS)}` : '';
  return `${start} ~ ${formatClock(row.clockOutAt)}${recognized}`;
}

const STATUS_BADGE = {
  OPEN: { label: '근무 중', tone: 'positive' },
  MISSING_CLOCK_OUT: { label: '퇴근 누락', tone: 'critical' },
  VOID: { label: '무효', tone: 'neutral' },
  CLOSED: null,
} as const;

export function AttendanceBadges({ row }: { row: AttendanceRowDto }) {
  const badges = [
    STATUS_BADGE[row.status],
    row.outsideArea ? { label: '매장 밖', tone: 'warning' } : null,
    row.breakWaived ? { label: '휴게 못 함', tone: 'neutral' } : null,
    row.breakNotScheduled ? { label: '휴게 미설정', tone: 'neutral' } : null,
    row.revised ? { label: '수정됨', tone: 'neutral' } : null,
  ].filter((badge): badge is { label: string; tone: string } => badge !== null);
  if (badges.length === 0) return null;
  return (
    <div className="badges">
      {badges.map((badge) => (
        <span key={badge.label} className={`badge badge--${badge.tone}`}>
          {badge.label}
        </span>
      ))}
    </div>
  );
}
