"use client";

import type { ComponentProps } from "react";

import { Input } from "@/components/ui/input";

type DatePickerProps = Pick<
  ComponentProps<typeof Input>,
  "id" | "aria-describedby" | "aria-invalid"
> & {
  value?: string;
  onChange?: (value: string) => void;
  name?: string;
  disabled?: boolean;
};

export function DatePicker({
  value = "",
  onChange,
  name,
  disabled,
  ...accessibilityProps
}: DatePickerProps) {
  return (
    <Input
      disabled={disabled}
      name={name}
      onChange={(event) => onChange?.(event.target.value)}
      type="date"
      value={value}
      {...accessibilityProps}
    />
  );
}
