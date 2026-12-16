/**
 * The $ / % switch for a discount. One control for the package discount and
 * the single-session discount, so both read and behave the same.
 */

import type { DiscountMode } from '../../data/package';
import Segmented from './Segmented';

export default function DiscountModeToggle({
  mode,
  onChange,
  testIdPrefix = 'discount',
}: {
  mode: DiscountMode;
  onChange: (mode: DiscountMode) => void;
  testIdPrefix?: string;
}) {
  return (
    <Segmented
      value={mode}
      onChange={onChange}
      options={[
        { value: 'usd', label: '$', testId: `${testIdPrefix}-usd` },
        { value: 'pct', label: '%', testId: `${testIdPrefix}-pct` },
      ]}
    />
  );
}
