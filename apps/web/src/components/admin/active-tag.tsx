import { CircleCheck, CircleMinus } from 'lucide-react';
import { StatusTag } from '@/components/ui/status-tag';

export function ActiveTag({ active }: { active: boolean }) {
  return active ? (
    <StatusTag tone="ok" icon={CircleCheck}>
      Activo
    </StatusTag>
  ) : (
    <StatusTag tone="neutral" icon={CircleMinus}>
      Inactivo
    </StatusTag>
  );
}
