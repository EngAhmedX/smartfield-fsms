import React from 'react';
import { useAuth } from '../../context/AuthContext';

interface DynamicSelectProps {
  categoryCode: string;
  value: string;
  onChange: (value: string) => void;
  allOptionLabel?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * Reusable dynamic dropdown bound to System Configuration master data.
 * - Shows only active options for selection.
 * - Preserves inactive/archived options if an existing historical record already uses that value.
 */
export const DynamicSelect: React.FC<DynamicSelectProps> = ({
  categoryCode,
  value,
  onChange,
  allOptionLabel,
  required,
  disabled,
  className = 'w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm',
  ariaLabel,
}) => {
  const { getCategoryOptions } = useAuth();
  const options = getCategoryOptions(categoryCode, allOptionLabel ? null : value);
  const hasExactMatch = !value || options.some((o) => o.name === value);

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      required={required}
      disabled={disabled}
      aria-label={ariaLabel}
      className={className}
    >
      {allOptionLabel && <option value="">{allOptionLabel}</option>}
      {options.map((opt) => (
        <option key={opt.id} value={opt.name}>
          {opt.name}
          {!opt.is_active ? ' (Inactive)' : ''}
        </option>
      ))}
      {!hasExactMatch && value && (
        <option value={value}>{value} (Historical)</option>
      )}
    </select>
  );
};
