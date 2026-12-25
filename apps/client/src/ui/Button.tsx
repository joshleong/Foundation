import type { ButtonHTMLAttributes, ReactNode } from "react";
import s from "./primitives.module.css";

export type ButtonVariant = "quiet" | "primary" | "accent" | "agent" | "danger" | "ghost";
export type ButtonSize = "pill" | "control";

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  tip?: string;
  kbd?: string;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  quiet: "",
  primary: s.btnPrimary,
  accent: s.btnAccent,
  agent: s.btnAgent,
  danger: s.btnDanger,
  ghost: s.btnGhost,
};

export function Button({
  variant = "quiet",
  size = "pill",
  tip,
  kbd,
  className,
  type = "button",
  ...rest
}: ButtonProps) {
  const cls = [s.btn, size === "control" ? s.btnControl : "", VARIANT_CLASS[variant], className ?? ""]
    .filter(Boolean)
    .join(" ");
  return <button type={type} className={cls} data-tip={tip} data-kbd={kbd} {...rest} />;
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title" | "aria-label"> {
  label: string;
  tip?: string;
  kbd?: string;
  size?: "sm" | "md";
  active?: boolean;
  children: ReactNode;
}

export function IconButton({
  label,
  tip,
  kbd,
  size = "sm",
  active = false,
  className,
  type = "button",
  children,
  ...rest
}: IconButtonProps) {
  const cls = [s.iconBtn, size === "md" ? s.iconBtnMd : "", active ? s.iconBtnActive : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      type={type}
      className={cls}
      aria-label={label}
      aria-pressed={active || undefined}
      data-tip={tip ?? label}
      data-kbd={kbd}
      {...rest}
    >
      {children}
    </button>
  );
}
