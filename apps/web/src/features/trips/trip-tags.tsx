import {
  BOARDING_STATUS_LABELS,
  type BoardingStatus,
  TRIP_STATUS_LABELS,
  type TripStatus,
} from '@boleteria/shared';
import {
  ArrowDownToLine,
  Bus,
  CalendarDays,
  Check,
  CircleAlert,
  Clock,
  Flag,
  UserX,
  X,
} from 'lucide-react';
import { StatusTag, type Tone } from '@/components/ui/status-tag';

const TRIP_TONES: Record<TripStatus, { tone: Tone; icon: typeof Bus }> = {
  SCHEDULED: { tone: 'neutral', icon: CalendarDays },
  IN_PROGRESS: { tone: 'act', icon: Bus },
  FINISHED: { tone: 'ok', icon: Flag },
  CANCELLED: { tone: 'bad', icon: X },
};

/** Fixed text, tone and icon of each trip state (docs/DESIGN.md §7). */
export function TripStatusTag({ status }: { status: TripStatus }) {
  const { tone, icon } = TRIP_TONES[status];
  return (
    <StatusTag tone={tone} icon={icon}>
      {TRIP_STATUS_LABELS[status]}
    </StatusTag>
  );
}

/** "Sin asignar": warn tag with an icon (docs/DESIGN.md §4.4). */
export function UnassignedTag({ children = 'Sin asignar' }: { children?: string }) {
  return (
    <StatusTag tone="warn" icon={CircleAlert}>
      {children}
    </StatusTag>
  );
}

const BOARDING_TONES: Record<BoardingStatus, { tone: Tone; icon: typeof Bus }> = {
  PENDING: { tone: 'neutral', icon: Clock },
  BOARDED: { tone: 'ok', icon: Check },
  ALIGHTED: { tone: 'info', icon: ArrowDownToLine },
  NO_SHOW: { tone: 'bad', icon: UserX },
};

/** Boarding state of a passenger (docs/DESIGN.md §7, Embarque). */
export function BoardingStatusTag({ status }: { status: BoardingStatus }) {
  const { tone, icon } = BOARDING_TONES[status];
  return (
    <StatusTag tone={tone} icon={icon}>
      {BOARDING_STATUS_LABELS[status]}
    </StatusTag>
  );
}
