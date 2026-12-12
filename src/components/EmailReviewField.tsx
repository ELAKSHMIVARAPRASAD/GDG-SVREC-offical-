import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { isSvrecEmail } from '../lib/firebase';

interface EmailReviewFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  compact?: boolean;
}

export function EmailReviewField({
  id,
  label,
  value,
  onChange,
  placeholder = 'student@svrec.ac.in',
  required = true,
  compact = false,
}: EmailReviewFieldProps) {
  const [reviewOpen, setReviewOpen] = useState(false);

  const trimmed = value.trim();
  const hasSpaces = value !== trimmed || /\s/.test(trimmed);
  const atIndex = trimmed.indexOf('@');
  const localPart = atIndex >= 0 ? trimmed.slice(0, atIndex) : trimmed;
  const domainPart = atIndex >= 0 ? trimmed.slice(atIndex) : '';
  const validDomain = isSvrecEmail(trimmed);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label
          htmlFor={id}
          className="block text-[13px] font-medium text-slate-700 dark:text-slate-300"
        >
          {label}
        </label>
        <button
          type="button"
          onClick={() => setReviewOpen((prev) => !prev)}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-medium transition-colors ${
            reviewOpen
              ? 'bg-[#1D5CE5]/12 text-[#1D5CE5]'
              : 'text-slate-500 dark:text-[#9CA3AF] hover:text-[#1D5CE5]'
          }`}
          aria-expanded={reviewOpen}
        >
          {reviewOpen ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
          <span>{reviewOpen ? 'Hide View' : 'View / Review'}</span>
        </button>
      </div>

      <div className="relative">
        <input
          id={id}
          type="email"
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full pr-10 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5] ${
            compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
          }`}
        />
        <button
          type="button"
          onClick={() => setReviewOpen((prev) => !prev)}
          title={reviewOpen ? 'Hide email review' : 'Review entered email'}
          aria-label={reviewOpen ? 'Hide email review' : 'Review entered email'}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-500 hover:text-[#1D5CE5] dark:text-[#9CA3AF] dark:hover:text-[#1D5CE5]"
        >
          {reviewOpen ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>

      {reviewOpen && (
        <div className="mt-2 p-3 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF]">
              Email Review Check
            </span>
            <span className="font-mono text-slate-500 dark:text-[#9CA3AF]">
              {trimmed.length} chars
            </span>
          </div>

          {trimmed ? (
            <div className="px-2.5 py-2 rounded-sm bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] font-mono text-sm break-all tracking-wide">
              <span className="font-bold text-[#141824] dark:text-[#F5F3EB]">{localPart}</span>
              {domainPart && (
                <span
                  className={
                    validDomain
                      ? 'font-semibold text-[#34A853]'
                      : 'font-semibold text-[#EA4335]'
                  }
                >
                  {domainPart}
                </span>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-[#9CA3AF] italic">
              No email entered yet.
            </div>
          )}

          {trimmed && (
            <div className="flex items-center gap-1.5 text-[11px]">
              {validDomain && !hasSpaces ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#34A853] shrink-0" />
                  <span className="text-[#1E8E3E] dark:text-[#34A853] font-medium">
                    Valid email format — double-check your address before continuing.
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-3.5 h-3.5 text-[#EA4335] shrink-0" />
                  <span className="text-[#EA4335] font-medium">
                    {hasSpaces
                      ? 'Remove spaces from your email address.'
                      : 'Enter a valid email address (e.g. name@gmail.com or @svrec.ac.in).'}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface PasswordToggleInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  compact?: boolean;
  autoComplete?: string;
}

export function PasswordToggleInput({
  id,
  value,
  onChange,
  placeholder = 'Enter password',
  required = true,
  minLength,
  compact = false,
  autoComplete,
}: PasswordToggleInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full pr-10 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5] ${
          compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
        }`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-500 hover:text-[#1D5CE5] dark:text-[#9CA3AF] dark:hover:text-[#1D5CE5]"
      >
        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}
