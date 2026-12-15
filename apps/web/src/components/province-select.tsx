import { ARGENTINE_PROVINCES } from '@boleteria/shared';
import { type ComponentProps } from 'react';
import { Select } from '@/components/ui/field';

/** Select with the Argentine provinces; starts empty so the user has to pick one. */
export function ProvinceSelect(props: ComponentProps<typeof Select>) {
  return (
    <Select {...props}>
      <option value="">Elegí una provincia</option>
      {ARGENTINE_PROVINCES.map((p) => (
        <option key={p} value={p}>
          {p}
        </option>
      ))}
    </Select>
  );
}
