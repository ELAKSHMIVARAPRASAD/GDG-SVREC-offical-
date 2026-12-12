import React, { useEffect, useState } from 'react';
import { KeyRound, Save, ShieldAlert, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  AdminEventRegistration,
  AdminEventSummary,
  AdminRegisteredAccount,
  AdminWorkSubmission,
  Announcement,
  Domain,
  EventRsvpApprovalStatus,
  MemberStatus,
  MemberTitle,
  ReviewStatus,
  TaskPriority,
  TaskStatus,
} from '../types';

const DOMAINS: Domain[] = ['Organizers', 'Technical', 'Social Media'];
const TITLES: MemberTitle[] = ['Organizer', 'Core Member', 'Associate Team', 'Community Member'];
const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year', 'Passed Out'];
const ACADEMIC_PROGRAMS = [
  'SVREC Campus',
  'Computer Science & Engineering',
  'Artificial Intelligence & ML',
  'Electronics & Communication',
  'Electrical & Electronics',
  'Mechanical Engineering',
  'Civil Engineering',
  'Other Engineering / Campus Program',
];
const TASK_STATUSES: TaskStatus[] = ['Pending', 'In Progress', 'In Review', 'Completed'];
const TASK_PRIORITIES: TaskPriority[] = ['High', 'Medium', 'Low'];
const REVIEW_STATUSES: ReviewStatus[] = ['Pending Review', 'Approved', 'Needs Revision'];

function useEscapeClose(isOpen: boolean, onClose: () => void, disabled = false) {
  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !disabled) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, disabled]);
}

const inputCls =
  'w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]';
const labelCls = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1';

/* =========================================================================
   1. ACCOUNT CREATE / EDIT MODAL
   ========================================================================= */
export function AdminAccountModal({
  account,
  isSelf,
  onClose,
  onSaved,
  onNotify,
}: {
  account: AdminRegisteredAccount | null; // null = create new
  isSelf: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const isEditing = Boolean(account);
  const [name, setName] = useState(account?.name ?? '');
  const [email, setEmail] = useState(account?.email ?? '');
  const [password, setPassword] = useState('');
  const [title, setTitle] = useState<MemberTitle>(account?.title ?? 'Community Member');
  const [domain, setDomain] = useState<Domain>(account?.domain ?? 'Technical');
  const [department, setDepartment] = useState(account?.department ?? 'SVREC Campus');
  const [year, setYear] = useState(account?.year ?? '3rd Year');
  const [status, setStatus] = useState<MemberStatus>(account?.status ?? 'active');
  const [githubUrl, setGithubUrl] = useState(account?.githubUrl ?? '');
  const [linkedinUrl, setLinkedinUrl] = useState(account?.linkedinUrl ?? '');
  const [bio, setBio] = useState(account?.bio ?? '');
  const [saving, setSaving] = useState(false);

  useEscapeClose(true, onClose, saving);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@svrec\.ac\.in$/i.test(email.trim())) {
      onNotify('Only official @svrec.ac.in email addresses are accepted.', 'error');
      return;
    }
    if (!isEditing && password.length > 0 && password.length < 8) {
      onNotify('Initial password must be at least 8 characters (or leave blank to auto-generate).', 'error');
      return;
    }
    setSaving(true);
    try {
      if (isEditing && account) {
        await apiRequest(`/api/members/${account.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            title: isSelf ? account.title : title,
            domain,
            department: department.trim() || 'SVREC Campus',
            year,
            status: isSelf ? 'active' : status,
            githubUrl: githubUrl.trim(),
            linkedinUrl: linkedinUrl.trim(),
            bio: bio.trim(),
          }),
        });
        onNotify(`Updated all details for ${name.trim()}.`);
      } else {
        await apiRequest('/api/members', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            ...(password.trim() ? { password } : {}),
            role: 'member',
            title,
            domain,
            department: department.trim() || 'SVREC Campus',
            year,
            githubUrl: githubUrl.trim(),
            linkedinUrl: linkedinUrl.trim(),
            bio: bio.trim(),
          }),
        });
        onNotify(`Created account for ${name.trim()} (${email.trim().toLowerCase()}).`);
      }
      await onSaved();
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save account.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
          <h3 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
            {isEditing ? `Edit Account — ${account?.name}` : 'Add New @svrec.ac.in Account'}
          </h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelCls}>Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>SVREC Email (@svrec.ac.in)</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@svrec.ac.in"
                className={inputCls}
              />
            </div>
          </div>

          {!isEditing && (
            <div>
              <label className={labelCls}>Initial Login Password (min. 8 characters)</label>
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Set login password for this member"
                className={inputCls}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className={labelCls}>Chapter Role</label>
              <select
                value={title}
                disabled={isSelf}
                onChange={(e) => setTitle(e.target.value as MemberTitle)}
                className={inputCls}
              >
                {TITLES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Track / Domain</label>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value as Domain)}
                className={inputCls}
              >
                {DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Account Status</label>
              <select
                value={status}
                disabled={isSelf}
                onChange={(e) => setStatus(e.target.value as MemberStatus)}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="pending">Pending</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelCls}>Academic Program</label>
              <select
                value={ACADEMIC_PROGRAMS.includes(department) ? department : 'SVREC Campus'}
                onChange={(e) => setDepartment(e.target.value)}
                className={inputCls}
              >
                {ACADEMIC_PROGRAMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Academic Year</label>
              <select value={year} onChange={(e) => setYear(e.target.value)} className={inputCls}>
                {YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelCls}>GitHub URL (optional)</label>
              <input
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/..."
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>LinkedIn URL (optional)</label>
              <input
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/..."
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Member Bio</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Short profile description..."
              className={inputCls}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-xs font-medium"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Account'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   2. RESET PASSWORD MODAL
   ========================================================================= */
export function AdminPasswordResetModal({
  account,
  onClose,
  onSaved,
  onNotify,
}: {
  account: AdminRegisteredAccount;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  useEscapeClose(true, onClose, saving);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) {
      onNotify('Password must be at least 6 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      onNotify('Passwords do not match.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/api/admin/members/${account.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password: newPassword }),
      });
      onNotify(`Password reset for ${account.name} (${account.email}). Active sessions cleared.`);
      await onSaved();
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to reset password.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#FABB05]" />
            <h3 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
              Reset Login Password
            </h3>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-xs space-y-0.5">
            <div className="font-semibold text-[#141824] dark:text-[#F5F3EB]">{account.name}</div>
            <div className="font-mono text-slate-600 dark:text-[#9CA3AF]">{account.email}</div>
          </div>

          <div>
            <label className={labelCls}>New Password (min. 6 characters)</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Confirm New Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className={inputCls}
            />
          </div>

          <p className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
            Passwords are securely salted and hashed on the server. Existing sessions for this user
            will be signed out automatically.
          </p>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-xs font-medium"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{saving ? 'Updating...' : 'Set New Password'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   3. EVENT REGISTRATION EDIT MODAL
   ========================================================================= */
export function AdminRsvpEditModal({
  reg,
  onClose,
  onSaved,
  onNotify,
}: {
  reg: AdminEventRegistration;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [name, setName] = useState(reg.attendeeName);
  const [email, setEmail] = useState(reg.attendeeEmail);
  const [phone, setPhone] = useState(reg.phone);
  const [rollNumber, setRollNumber] = useState(reg.rollNumber);
  const [department, setDepartment] = useState(reg.department);
  const [approvalStatus, setApprovalStatus] = useState<EventRsvpApprovalStatus>(reg.approvalStatus);
  const [saving, setSaving] = useState(false);

  useEscapeClose(true, onClose, saving);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@svrec\.ac\.in$/i.test(email.trim())) {
      onNotify('Attendee email must be a valid @svrec.ac.in address.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/api/events/${reg.eventId}/rsvps/${reg.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          rollNumber: rollNumber.trim().toUpperCase(),
          department: department.trim() || 'SVREC Campus',
          approvalStatus,
        }),
      });
      onNotify(`Updated registration for ${name.trim()}.`);
      await onSaved();
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update registration.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
          <div>
            <h3 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
              Edit Event Registration
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#9CA3AF]">
              {reg.eventTitle} · <span className="font-mono">{reg.id}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelCls}>Attendee Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>SVREC Email (@svrec.ac.in)</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelCls}>Roll Number</label>
              <input
                type="text"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
                placeholder="22AM1A0542"
                className={`${inputCls} font-mono uppercase`}
              />
            </div>
            <div>
              <label className={labelCls}>10-Digit Mobile</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelCls}>Academic Program</label>
              <input
                type="text"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Approval Status</label>
              <select
                value={approvalStatus}
                onChange={(e) => setApprovalStatus(e.target.value as EventRsvpApprovalStatus)}
                className={inputCls}
              >
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="declined">Declined</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-xs font-medium"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Registration'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   4. CAMPUS EVENT CREATE / EDIT MODAL
   ========================================================================= */
export function AdminEventModal({
  event,
  onClose,
  onSaved,
  onNotify,
}: {
  event: AdminEventSummary | null; // null = create new
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const isEditing = Boolean(event);
  const [title, setTitle] = useState(event?.title ?? '');
  const [tagline, setTagline] = useState(event?.tagline ?? '');
  const [date, setDate] = useState(event?.date ?? '');
  const [startTime, setStartTime] = useState(event?.startTime ?? '10:00 IST');
  const [endTime, setEndTime] = useState(event?.endTime ?? '16:00 IST');
  const [venue, setVenue] = useState(event?.venue ?? 'SVR Innovation Auditorium, SVREC, Nandyal');
  const [domain, setDomain] = useState<Domain>(event?.domain ?? 'Technical');
  const [speakerName, setSpeakerName] = useState(event?.speakerName ?? '');
  const [speakerRole, setSpeakerRole] = useState(event?.speakerRole ?? 'GDG ON CAMPUS-SVREC');
  const [capacity, setCapacity] = useState(String(event?.capacity ?? 150));
  const [description, setDescription] = useState(event?.description ?? '');
  const [coverImage, setCoverImage] = useState(
    (event as { coverImage?: string } | null)?.coverImage ?? ''
  );
  const [alsoAddToGallery, setAlsoAddToGallery] = useState(true);
  const [registrationClosed, setRegistrationClosed] = useState(event?.registrationClosed ?? false);
  const [saving, setSaving] = useState(false);

  useEscapeClose(true, onClose, saving);

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onNotify('Please select an image smaller than 5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCoverImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        tagline: tagline.trim(),
        date: date.trim(),
        startTime: startTime.trim(),
        endTime: endTime.trim(),
        venue: venue.trim(),
        domain,
        speakerName: speakerName.trim(),
        speakerRole: speakerRole.trim(),
        capacity: Number(capacity) || 120,
        description: description.trim(),
        coverImage: coverImage.trim() || undefined,
        alsoAddToGallery: !isEditing && Boolean(coverImage.trim()) && alsoAddToGallery,
        registrationClosed,
      };
      if (isEditing && event) {
        await apiRequest(`/api/events/${event.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify(`Updated event '${title.trim()}'.`);
      } else {
        await apiRequest('/api/events', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify(`Published new event '${title.trim()}'.`);
      }
      await onSaved();
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save event.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
          <h3 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
            {isEditing ? `Edit Event — ${event?.title}` : 'Publish New Campus Event'}
          </h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className={labelCls}>Event Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Tagline</label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="One-line summary shown on event cards"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Event Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Track / Domain</label>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value as Domain)}
                className={inputCls}
              >
                {DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Start Time</label>
              <input
                type="text"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>End Time</label>
              <input
                type="text"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Venue</label>
              <input
                type="text"
                required
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Seat Capacity</label>
              <input
                type="number"
                min={10}
                max={2000}
                required
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Speaker Name</label>
              <input
                type="text"
                required
                value={speakerName}
                onChange={(e) => setSpeakerName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Speaker Role / Title</label>
              <input
                type="text"
                value={speakerRole}
                onChange={(e) => setSpeakerRole(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="p-3.5 rounded-lg bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className={labelCls + ' mb-0!'}>Event Cover Photo / Poster (Optional · Up to 5 MB or Link)</label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-[11px] font-medium cursor-pointer">
                <span>Upload Photo (≤5 MB)</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
            </div>
            <input
              type="text"
              value={coverImage}
              onChange={(e) => setCoverImage(e.target.value)}
              placeholder="Paste image URL or upload a photo above"
              className={inputCls}
            />
            {coverImage && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <img
                  src={coverImage}
                  alt="Event cover preview"
                  className="h-16 w-24 object-cover rounded-md border border-[#DFDCD2] dark:border-[#1E2638]"
                />
                {!isEditing && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoAddToGallery}
                      onChange={(e) => setAlsoAddToGallery(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Also add this photo to Photo Gallery</span>
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => setCoverImage('')}
                  className="text-xs text-[#EA4335] hover:underline"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          {isEditing && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={registrationClosed}
                onChange={(e) => setRegistrationClosed(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Close new student registrations for this event</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-xs font-medium"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : isEditing ? 'Save Event' : 'Publish Event'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   5. ANNOUNCEMENT CREATE / EDIT MODAL
   ========================================================================= */
export function AdminAnnouncementModal({
  announcement,
  onClose,
  onSaved,
  onNotify,
}: {
  announcement: Announcement | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const isEditing = Boolean(announcement);
  const [title, setTitle] = useState(announcement?.title ?? '');
  const [message, setMessage] = useState(announcement?.message ?? '');
  const [priority, setPriority] = useState<'Important' | 'General'>(
    announcement?.priority ?? 'Important'
  );
  const [saving, setSaving] = useState(false);

  useEscapeClose(true, onClose, saving);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (isEditing && announcement) {
        await apiRequest(`/api/announcements/${announcement.id}`, {
          method: 'PUT',
          body: JSON.stringify({ title: title.trim(), message: message.trim(), priority }),
        });
        onNotify(`Updated announcement '${title.trim()}'.`);
      } else {
        await apiRequest('/api/announcements', {
          method: 'POST',
          body: JSON.stringify({ title: title.trim(), message: message.trim(), priority }),
        });
        onNotify(`Pinned announcement '${title.trim()}'.`);
      }
      await onSaved();
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save announcement.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
          <h3 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
            {isEditing ? 'Edit Pinned Announcement' : 'New Chapter Announcement'}
          </h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className={labelCls}>Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'Important' | 'General')}
              className={inputCls}
            >
              <option value="Important">Important</option>
              <option value="General">General</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Message</label>
            <textarea
              rows={3}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-xs font-medium"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Pin Announcement'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   6. WORK / TASK EDIT & REVIEW MODAL
   ========================================================================= */
export function AdminTaskEditModal({
  work,
  accounts,
  onClose,
  onSaved,
  onNotify,
}: {
  work: AdminWorkSubmission;
  accounts: AdminRegisteredAccount[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [title, setTitle] = useState(work.title);
  const [description, setDescription] = useState(work.description);
  const [domain, setDomain] = useState<Domain>(work.domain);
  const [assigneeId, setAssigneeId] = useState(work.assigneeId);
  const [priority, setPriority] = useState<TaskPriority>(work.priority);
  const [status, setStatus] = useState<TaskStatus>(work.status);
  const [progress, setProgress] = useState(String(work.progress));
  const [deadline, setDeadline] = useState(work.deadline);
  const [submissionUrl, setSubmissionUrl] = useState(work.submissionUrl);
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>(work.reviewStatus);
  const [reviewFeedback, setReviewFeedback] = useState(work.reviewFeedback);
  const [saving, setSaving] = useState(false);

  useEscapeClose(true, onClose, saving);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/api/tasks/${work.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          domain,
          assigneeId,
          priority,
          status,
          progress: Math.max(0, Math.min(100, Number(progress) || 0)),
          deadline,
          submissionUrl: submissionUrl.trim(),
        }),
      });
      await apiRequest(`/api/tasks/${work.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          reviewStatus,
          reviewFeedback: reviewFeedback.trim(),
        }),
      });
      onNotify(`Updated task & review for '${title.trim()}'.`);
      await onSaved();
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update task.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
          <h3 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
            Edit &amp; Review Deliverable
          </h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
          <div>
            <label className={labelCls}>Task Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className={labelCls}>Assignee</label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className={inputCls}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Domain</label>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value as Domain)}
                className={inputCls}
              >
                {DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className={inputCls}
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className={labelCls}>Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className={inputCls}
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Progress (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={progress}
                onChange={(e) => setProgress(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Deadline</label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Submission URL</label>
            <input
              type="url"
              value={submissionUrl}
              onChange={(e) => setSubmissionUrl(e.target.value)}
              placeholder="https://..."
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-[#DFDCD2] dark:border-[#1E2638]">
            <div>
              <label className={labelCls}>Admin Review Status</label>
              <select
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value as ReviewStatus)}
                className={inputCls}
              >
                {REVIEW_STATUSES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Review Feedback</label>
              <input
                type="text"
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder="Notes for assignee"
                className={inputCls}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] disabled:opacity-60 text-white text-xs font-medium"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Task & Review'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   7. CONFIRM ACTION MODAL (Replaces window.confirm cleanly)
   ========================================================================= */
export function AdminConfirmModal({
  title,
  description,
  confirmLabel,
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEscapeClose(true, onCancel, busy);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => !busy && onCancel()}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <ShieldAlert
            className={`w-5 h-5 shrink-0 mt-0.5 ${danger ? 'text-[#EA4335]' : 'text-[#1D5CE5]'}`}
          />
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
              {title}
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
              {description}
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-md text-xs font-medium text-white disabled:opacity-60 ${
              danger ? 'bg-[#EA4335] hover:bg-[#D33828]' : 'bg-[#1D5CE5] hover:bg-[#174BB8]'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
