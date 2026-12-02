import { type ReactNode } from "react";

export function Range({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (n: number) => void;
}) {
  return (
    <label className="reader-range">
      <span>
        {label}{" "}
        <strong className="reader-range-val">
          {value}
          {unit}
        </strong>
      </span>
      <div>
        <small>
          {min}
          {unit}
        </small>
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <small>
          {max}
          {unit}
        </small>
      </div>
    </label>
  );
}

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      className="reader-switch"
      onClick={onChange}
    >
      <span>{label}</span>
      <i />
    </button>
  );
}
