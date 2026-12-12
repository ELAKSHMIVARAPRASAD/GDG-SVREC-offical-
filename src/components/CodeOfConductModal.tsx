import React, { useEffect } from 'react';
import { ShieldCheck, X } from 'lucide-react';

interface CodeOfConductModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CodeOfConductModal({ isOpen, onClose }: CodeOfConductModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="coc-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#1A73E8]" />
            <h2
              id="coc-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              GDG ON CAMPUS-SVREC — Community Code of Conduct
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Code of Conduct"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <p>
            GDG ON CAMPUS-SVREC (SVR Engineering College, Nandyal) is dedicated to providing a welcoming,
            respectful, and harassment-free learning experience for every student, regardless of
            department, year of study, gender, background, or experience level.
          </p>

          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              Expected Community Behavior
            </h3>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>Be constructive, inclusive, and supportive in workshops, labs, and group chats.</li>
              <li>Respect speakers, student volunteers, faculty advisors, and campus lab equipment.</li>
              <li>Use authentic student details (your own name, email, and roll number) when registering for events.</li>
              <li>Credit teammates and open-source contributors honestly in hackathons and study jams.</li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              Zero Tolerance Policy
            </h3>
            <p>
              Harassment, disruptive conduct, plagiarism during competitions, or sharing other
              students&apos; private contact information without permission will result in removal
              from GDG ON CAMPUS-SVREC events.
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            Need to report a concern? Email the chapter organizers at{' '}
            <a
              href="mailto:gdg@svrec.ac.in"
              className="text-[#1A73E8] font-medium hover:underline"
            >
              gdg@svrec.ac.in
            </a>{' '}
            or speak directly with any GDG ON CAMPUS-SVREC Organizer at the SVR Innovation Lab.
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#1A73E8] hover:bg-[#1557B0] text-white text-sm font-medium transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
