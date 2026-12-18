"use client";

import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode, type SVGProps } from "react";
import { dismissToast, useToasts } from "@/lib/store";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* ---------- icons (stroke, 16px grid) ---------- */

const PATHS = {
  bolt: "M9.5 1.5 3 9h4.5L6.5 14.5 13 7H8.5l1-5.5Z",
  loop: "M2.5 8a5.5 5.5 0 0 1 9.6-3.6L13.5 6M13.5 2.5V6H10M13.5 8a5.5 5.5 0 0 1-9.6 3.6L2.5 10M2.5 13.5V10H6",
  plus: "M8 3v10M3 8h10",
  check: "m3 8.5 3.2 3L13 4.5",
  x: "m4 4 8 8M12 4l-8 8",
  copy: "M5.5 5.5v-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M3.5 5.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z",
  download: "M8 2.5v8m0 0L5 7.5m3 3 3-3M2.5 13.5h11",
  print: "M4.5 5.5v-3h7v3M4.5 11.5h-2v-6h11v6h-2M4.5 9.5h7v4h-7v-4Z",
  share: "M8 10V2.5m0 0L5.5 5M8 2.5 10.5 5M3 8.5v4a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-4",
  search: "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10Zm3.5-1.5 3 3",
  settings: "M2.5 4.5h6m3 0h2m-11 7h2m3 0h6M10 3v3M6 10v3",
  history: "M2.5 8a5.5 5.5 0 1 0 1.7-4L2.5 5.5m0-3v3h3M8 5v3l2 1.5",
  trash: "M3 4.5h10M6.5 4.5v-2h3v2M4.5 4.5l.5 9h6l.5-9M6.8 7v4M9.2 7v4",
  edit: "m9.5 3.5 3 3M2.5 13.5l.7-3.2 7.3-7.3a1.4 1.4 0 0 1 2 0l.5.5a1.4 1.4 0 0 1 0 2l-7.3 7.3-3.2.7Z",
  upload: "M8 10.5v-8m0 0L5 5.5m3-3 3 3M2.5 13.5h11",
  arrow: "M3 8h10m0 0L9 4m4 4-4 4",
  keyboard: "M1.5 4.5h13v7h-13v-7ZM4 7h.01M6.5 7h.01M9 7h.01M11.5 7h.01M5 9.5h6",
  alert: "M8 2 1.5 13.5h13L8 2Zm0 4.5v3.5m0 2v.01",
  flag: "M3.5 14V2.5m0 .5h8l-1.5 3 1.5 3h-8",
  question: "M6 6a2 2 0 1 1 3 1.7c-.6.4-1 .8-1 1.6M8 12v.01M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z",
  mail: "M2 4h12v8.5H2V4Zm0 .5 6 4.5 6-4.5",
  list: "M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01",
  diff: "M4.5 2.5v6m-3-3h6M9 12.5h5.5M11 4l-6 9",
  cpu: "M5 5h6v6H5V5ZM3.5 3.5h9v9h-9v-9ZM6 1.5v2M10 1.5v2M6 12.5v2M10 12.5v2M1.5 6h2M1.5 10h2M12.5 6h2M12.5 10h2",
  file: "M4 1.5h5l3.5 3.5v9.5H4v-13Zm5 0V5h3.5",
  gavel: "m9 2.5 4.5 4.5M7 4.5 11.5 9M10.5 3.5l-3 3M8 9l-5.5 5.5M9.5 14.5h5",
  sparkle: "M8 1.5 9.4 6 14 7.5 9.4 9 8 13.5 6.6 9 2 7.5 6.6 6 8 1.5Z",
  stop: "M4 4h8v8H4V4Z",
  chevron: "m4 6 4 4 4-4",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className, ...rest }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cx("shrink-0", className)} {...rest}>
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" className="shrink-0">
        <rect width="24" height="24" rx="7" className="fill-accent" />
        <path d="M7 12a5 5 0 0 1 8.7-3.3M17 12a5 5 0 0 1-8.7 3.3" fill="none" stroke="#131a04" strokeWidth="2" strokeLinecap="round" />
        <path d="M16.2 5.6v3.4h-3.4M7.8 18.4V15h3.4" fill="none" stroke="#131a04" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>BriefLoop</span>
    </span>
  );
}

/* ---------- buttons ---------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  icon?: IconName;
  kbd?: string;
};

export function Button({ variant = "secondary", size = "md", icon, kbd, className, children, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition duration-150 active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100",
        size === "sm" && "h-8 px-2.5 text-[13px]",
        size === "md" && "h-9 px-3.5 text-sm",
        size === "lg" && "h-11 px-5 text-[15px]",
        variant === "primary" && "bg-accent text-accent-ink shadow-[0_0_0_1px_rgba(200,245,96,0.3),0_8px_24px_-12px_rgba(200,245,96,0.6)] hover:bg-accent-dim disabled:hover:bg-accent",
        variant === "secondary" && "border border-line-strong bg-raised text-fg hover:border-faint hover:bg-hover",
        variant === "ghost" && "text-muted hover:bg-hover hover:text-fg",
        variant === "danger" && "border border-danger/40 bg-danger/10 text-danger hover:bg-danger/20",
        className,
      )}
      {...rest}
    >
      {icon && <Icon name={icon} />}
      {children}
      {kbd && <Kbd className={cx("ml-0.5 hidden sm:inline-flex", variant === "primary" && "border-accent-ink/25 bg-accent-ink/10 text-accent-ink")}>{kbd}</Kbd>}
    </button>
  );
}

export function IconButton({ icon, label, className, ...rest }: { icon: IconName; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-hover hover:text-fg active:scale-95 disabled:opacity-40", className)}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cx("inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong bg-ink px-1 font-mono text-[11px] font-normal text-muted", className)}>{children}</kbd>;
}

/* ---------- badges ---------- */

export function Badge({ tone = "neutral", children, className, title }: { tone?: "neutral" | "accent" | "danger" | "warn" | "outline"; children: ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cx(
        "print-chip inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4",
        tone === "neutral" && "bg-hover text-muted",
        tone === "accent" && "bg-accent/12 text-accent",
        tone === "danger" && "bg-danger/12 text-danger",
        tone === "warn" && "bg-warn/12 text-warn",
        tone === "outline" && "border border-line-strong text-muted",
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ---------- segmented control ---------- */

export function Segmented<T extends string>({ value, options, onChange, label, size = "md" }: { value: T; options: Array<{ value: T; label: string }>; onChange: (value: T) => void; label: string; size?: "sm" | "md" }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-lg border border-line bg-ink p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cx(
            "rounded-md px-2.5 font-medium transition",
            size === "sm" ? "h-7 text-xs" : "h-8 text-[13px]",
            value === option.value ? "bg-hover text-fg shadow-[inset_0_0_0_1px_var(--color-line-strong)]" : "text-faint hover:text-fg",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- modal ---------- */

export function Modal({ title, description, onClose, children, footer, wide }: { title: string; description?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className={cx(
        "no-print m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] animate-rise overflow-hidden rounded-2xl border border-line-strong bg-panel p-0 text-fg shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm",
        wide ? "max-w-2xl" : "max-w-md",
      )}
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          <IconButton icon="x" label="Close" onClick={onClose} className="-mr-2 -mt-1" />
        </header>
        <div className="scroll-thin overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </dialog>
  );
}

/* ---------- toasts ---------- */

export function Toaster() {
  const toasts = useToasts();
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 sm:items-end" role="region" aria-label="Notifications">
      <div aria-live="polite" aria-atomic="false" className="flex w-full max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} role={t.tone === "error" ? "alert" : "status"} className="pointer-events-auto flex animate-rise items-start gap-3 rounded-xl border border-line-strong bg-raised px-3.5 py-3 text-sm shadow-xl">
            <span className={cx("mt-0.5", t.tone === "success" && "text-accent", t.tone === "error" && "text-danger", t.tone === "info" && "text-muted")}>
              <Icon name={t.tone === "success" ? "check" : t.tone === "error" ? "alert" : "sparkle"} />
            </span>
            <p className="wrap-anywhere min-w-0 flex-1">{t.message}</p>
            {t.action && (
              <button
                type="button"
                className="shrink-0 font-medium text-accent hover:underline"
                onClick={() => {
                  t.action?.run();
                  dismissToast(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" aria-label="Dismiss notification" className="shrink-0 text-faint hover:text-fg" onClick={() => dismissToast(t.id)}>
              <Icon name="x" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- misc ---------- */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton h-3.5", className)} aria-hidden="true" />;
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong px-6 py-14 text-center">
      <span className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-raised text-muted">
        <Icon name={icon} width={18} height={18} />
      </span>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function downloadFile(filename: string, content: string | Blob, type = "text/markdown;charset=utf-8") {
  const blob = typeof content === "string" ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
