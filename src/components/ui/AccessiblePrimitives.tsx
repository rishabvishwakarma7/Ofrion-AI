import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Plus, X } from 'lucide-react';
import { sanitizeExternalUrl } from '../../lib/jobManager';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
  ariaLabel?: string;
  maxWidthClass?: string;
  backdropClassName?: string;
  containerClassName?: string;
  children: React.ReactNode;
}

export const ModalDialog: React.FC<ModalDialogProps> = ({
  open,
  onClose,
  labelledBy,
  ariaLabel,
  maxWidthClass = 'max-w-lg',
  backdropClassName = 'fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4',
  containerClassName = 'rounded-2xl border border-slate-200 bg-white shadow-2xl p-6',
  children,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const rafId = window.requestAnimationFrame(() => {
      containerRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown);
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus();
      }
      previousFocusRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={backdropClassName}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCloseRef.current();
        }
      }}
    >
      <div
        ref={containerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : ariaLabel}
        className={`w-full ${maxWidthClass} ${containerClassName} focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600`}
      >
        {children}
      </div>
    </div>
  );
};

interface PaginationControlsProps {
  safePage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems?: number;
  pageSize?: number;
  itemLabel?: string;
  ariaLabel?: string;
  className?: string;
}

export const PaginationControls: React.FC<PaginationControlsProps> = ({
  safePage,
  totalPages,
  onPageChange,
  totalItems,
  pageSize,
  itemLabel = 'items',
  ariaLabel = 'Pagination navigation',
  className = '',
}) => {
  if (totalPages <= 1) return null;

  const hasRange =
    typeof totalItems === 'number' &&
    typeof pageSize === 'number' &&
    pageSize > 0;
  const startItem = hasRange ? (safePage - 1) * pageSize + 1 : 0;
  const endItem = hasRange ? Math.min(totalItems, safePage * pageSize) : 0;

  return (
    <nav
      aria-label={ariaLabel}
      className={`flex flex-wrap items-center justify-between gap-2 pt-3 text-xs text-slate-600 ${className}`}
    >
      <span>
        {hasRange
          ? `Showing ${startItem}–${endItem} of ${totalItems} ${itemLabel}`
          : `Page ${safePage} of ${totalPages}`}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          disabled={safePage <= 1}
          aria-label="Previous page"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Prev
        </button>
        <span className="tabular-nums font-mono text-[11px] text-slate-600">
          {safePage}/{totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          disabled={safePage >= totalPages}
          aria-label="Next page"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
};

interface TokenTagEditorProps {
  id: string;
  label: string;
  items: string[];
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
  placeholder?: string;
  addButtonLabel?: string;
  emptyText?: string;
  chipClassName?: string;
}

export const TokenTagEditor: React.FC<TokenTagEditorProps> = ({
  id,
  label,
  items,
  onAdd,
  onRemove,
  placeholder = 'Add item...',
  addButtonLabel = 'Add',
  emptyText = 'None added yet.',
  chipClassName = 'border-slate-200 bg-slate-50 text-slate-700',
}) => {
  const [draft, setDraft] = useState('');

  const handleAdd = () => {
    const cleaned = draft.trim();
    if (!cleaned) return;
    onAdd(cleaned);
    setDraft('');
  };

  return (
    <div className="space-y-2.5">
      <label htmlFor={id} className="block text-xs font-semibold text-slate-800">
        {label}
      </label>
      <div className="flex flex-wrap gap-1.5">
        {items.length > 0 ? (
          items.map((item) => (
            <span
              key={item}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${chipClassName}`}
            >
              <span>{item}</span>
              <button
                type="button"
                onClick={() => onRemove(item)}
                aria-label={`Remove ${item}`}
                className="rounded p-0.5 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))
        ) : (
          <span className="text-xs text-slate-500">{emptyText}</span>
        )}
      </div>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder={placeholder}
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-500"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {addButtonLabel}
        </button>
      </div>
    </div>
  );
};

interface ProfileExternalLinksProps {
  portfolioUrl?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  className?: string;
}

export const ProfileExternalLinks: React.FC<ProfileExternalLinksProps> = ({
  portfolioUrl,
  linkedinUrl,
  githubUrl,
  className = '',
}) => {
  const portfolioRes = sanitizeExternalUrl(portfolioUrl || '');
  const linkedinRes = sanitizeExternalUrl(linkedinUrl || '');
  const githubRes = sanitizeExternalUrl(githubUrl || '');

  const safePortfolio = portfolioRes.valid ? portfolioRes.value : '';
  const safeLinkedin = linkedinRes.valid ? linkedinRes.value : '';
  const safeGithub = githubRes.valid ? githubRes.value : '';

  if (!safePortfolio && !safeLinkedin && !safeGithub) {
    return null;
  }

  const linkClass =
    'inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50';

  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {safePortfolio && (
        <a href={safePortfolio} target="_blank" rel="noopener noreferrer" className={linkClass}>
          Portfolio
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      )}
      {safeLinkedin && (
        <a href={safeLinkedin} target="_blank" rel="noopener noreferrer" className={linkClass}>
          LinkedIn
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      )}
      {safeGithub && (
        <a href={safeGithub} target="_blank" rel="noopener noreferrer" className={linkClass}>
          GitHub
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      )}
    </div>
  );
};
