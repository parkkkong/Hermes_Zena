import React from "react";
import { IconInfo, IconSearch, IconX } from "./SidebarIcons";

type HeaderProps = {
  title: string;
  count?: number | string;
  badge?: string;
  subtitle?: string;
  action?: React.ReactNode;
};

export const SidebarPanelHeader = ({
  title,
  count,
  badge,
  subtitle,
  action,
}: HeaderProps) => {
  return (
    <div className="px-[16px] pt-[14px] pb-[12px] border-b border-[var(--dsh-border-subtle)] shrink-0">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-[14px] font-bold text-[var(--dsh-text-primary)] tracking-tight truncate">
            {title}
          </h2>
          {count !== undefined && (
            <span className="font-mono text-[11px] px-[7px] py-[1px] rounded-full bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-secondary)] shrink-0">
              {count}
            </span>
          )}
          {badge && (
            <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wider px-[6px] py-[1.5px] rounded-[5px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] text-[var(--dsh-text-muted)] shrink-0">
              {badge}
            </span>
          )}
        </div>
        {action && <div className="shrink-0 flex items-center gap-1.5">{action}</div>}
      </div>
      {subtitle && (
        <p className="text-[11px] text-[var(--dsh-text-secondary)] mt-[4px] leading-snug truncate">
          {subtitle}
        </p>
      )}
    </div>
  );
};

type SearchProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
};

export const SidebarSearchInput = ({
  value,
  onChange,
  placeholder = "검색...",
}: SearchProps) => {
  return (
    <div className="h-[34px] rounded-[10px] bg-[var(--dsh-input-bg)] border border-[var(--dsh-border-subtle)] focus-within:border-[var(--zena-pink-border)] flex items-center px-[10px] gap-2 transition-colors">
      <IconSearch size={14} className="text-[var(--dsh-text-muted)] shrink-0" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="flex-1 min-w-0 text-[12.5px] text-[var(--dsh-text-primary)] placeholder-[var(--dsh-text-muted)] bg-transparent border-none outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="w-[18px] h-[18px] rounded-full flex items-center justify-center text-[var(--dsh-text-muted)] hover:text-[var(--dsh-text-primary)] hover:bg-[var(--dsh-surface-hover)] transition-colors shrink-0"
          title="검색어 지우기"
        >
          <IconX size={12} />
        </button>
      )}
    </div>
  );
};

type EmptyStateProps = {
  icon: React.ReactNode;
  title: string;
  description?: string;
};

export const SidebarEmptyState = ({
  icon,
  title,
  description,
}: EmptyStateProps) => {
  return (
    <div className="flex flex-col items-center justify-center text-center px-4 py-10 gap-2.5">
      <div className="w-[38px] h-[38px] rounded-[11px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] flex items-center justify-center text-[var(--dsh-text-muted)]">
        {icon}
      </div>
      <div className="text-[12.5px] font-semibold text-[var(--dsh-text-secondary)]">
        {title}
      </div>
      {description && (
        <p className="text-[11px] text-[var(--dsh-text-muted)] leading-relaxed max-w-[220px]">
          {description}
        </p>
      )}
    </div>
  );
};

export const PreviewBanner = ({ text }: { text: string }) => {
  return (
    <div className="mx-[12px] mt-[10px] px-[10px] py-[8px] rounded-[10px] bg-[var(--dsh-surface-subtle)] border border-[var(--dsh-border-subtle)] flex items-start gap-2">
      <IconInfo size={13} className="text-[var(--dsh-text-muted)] shrink-0 mt-[1.5px]" />
      <div className="flex items-center flex-wrap gap-1.5 min-w-0">
        <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider px-[5px] py-[1px] rounded-[4px] bg-[var(--dsh-surface-hover)] text-[var(--dsh-text-secondary)] border border-[var(--dsh-border-subtle)] shrink-0">
          PREVIEW
        </span>
        <span className="text-[11px] text-[var(--dsh-text-secondary)] leading-snug">
          {text}
        </span>
      </div>
    </div>
  );
};
