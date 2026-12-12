import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import {
  auth,
  deleteMeetingFromFirestore,
  listMeetingsFromFirestore,
  syncMeetingToFirestore,
} from '../../lib/firebase';
import { formatShortDate } from '../../lib/format';
import type { AuthUser, MeetingSummary } from '../../types';

interface MeetingsViewProps {
  user: AuthUser | null;
  hasAccess?: boolean;
  onOpenAuth: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function MeetingsView({ user, hasAccess, onOpenAuth, onNotify }: MeetingsViewProps) {
  const [meetings, setMeetings] = useState<MeetingSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  // Admin modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MeetingSummary | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState('2026-11-28');
  const [time, setTime] = useState('16:30 IST');
  const [location, setLocation] = useState('SVREC Innovation Lab, Block-B');
  const [attendeesText, setAttendeesText] = useState('');
  const [discussionText, setDiscussionText] = useState('');
  const [decisionsText, setDecisionsText] = useState('');
  const [actionsText, setActionsText] = useState('');

  const isAdmin = user?.role === 'admin';
  const effectiveAccess = Boolean(isAdmin || hasAccess || user?.meetingsAccess);

  async function loadMeetings() {
    if (!user || !effectiveAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let list: MeetingSummary[];
      try {
        const res = await apiRequest<{ meetings: MeetingSummary[] }>('/api/meetings');
        list = res.meetings;
      } catch (err) {
        if (hasAccess && auth.currentUser) {
          list = await listMeetingsFromFirestore();
        } else {
          throw err;
        }
      }
      setMeetings(list);
      if (list.length > 0 && !list.some((m) => m.id === selectedId)) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load meeting summaries.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMeetings();
  }, [user?.id, user?.role, effectiveAccess]);

  const activeMeeting = meetings.find((m) => m.id === selectedId) ?? meetings[0] ?? null;

  function openNewModal() {
    setEditing(null);
    setTitle('');
    setDate(new Date().toISOString().slice(0, 10));
    setTime('16:30 IST');
    setLocation('SVREC Innovation Lab, Block-B');
    setAttendeesText('Bayatigeri Basavaraju\nTheetla Swathi\nAkarapu Vasanth\nSpandhana\nE. LV Prasad');
    setDiscussionText('');
    setDecisionsText('');
    setActionsText('');
    setModalOpen(true);
  }

  function openEditModal(mtg: MeetingSummary) {
    setEditing(mtg);
    setTitle(mtg.title);
    setDate(mtg.date);
    setTime(mtg.time);
    setLocation(mtg.location);
    setAttendeesText(mtg.attendees.join('\n'));
    setDiscussionText(mtg.discussionPoints.join('\n'));
    setDecisionsText(mtg.decisionsMade.join('\n'));
    setActionsText(mtg.actionItems.join('\n'));
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const splitLines = (s: string) =>
      s
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

    const payload = {
      title,
      date,
      time,
      location,
      attendees: splitLines(attendeesText),
      discussionPoints: splitLines(discussionText),
      decisionsMade: splitLines(decisionsText),
      actionItems: splitLines(actionsText),
    };

    try {
      if (editing) {
        const res = await apiRequest<{ meeting: MeetingSummary }>(`/api/meetings/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        if (auth.currentUser && res.meeting) {
          await syncMeetingToFirestore(res.meeting).catch(() => {});
        }
        onNotify('Meeting minutes updated.');
      } else {
        const res = await apiRequest<{ meeting: MeetingSummary }>('/api/meetings', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (auth.currentUser && res.meeting) {
          await syncMeetingToFirestore(res.meeting).catch(() => {});
        }
        setSelectedId(res.meeting.id);
        onNotify('Meeting summary published.');
      }
      setModalOpen(false);
      await loadMeetings();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save meeting minutes.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(mtg: MeetingSummary) {
    try {
      await apiRequest(`/api/meetings/${mtg.id}`, { method: 'DELETE' });
      if (auth.currentUser) {
        await deleteMeetingFromFirestore(mtg.id).catch(() => {});
      }
      onNotify(`Deleted minutes for "${mtg.title}".`);
      await loadMeetings();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete meeting summary.', 'error');
    }
  }

  if (!user || !effectiveAccess) {
    return (
      <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-10 max-w-2xl mx-auto text-center space-y-4">
        <div className="w-11 h-11 rounded-md bg-slate-100 dark:bg-[#1E1E26] flex items-center justify-center mx-auto text-slate-500">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="font-display text-xl font-bold text-[#141824] dark:text-[#F5F3EB]">
          Meeting Minutes — Enabled GDG ON CAMPUS-SVREC Team Only
        </h2>
        <p className="text-sm text-slate-600 dark:text-[#9CA3AF]">
          {!user
            ? 'Sign in with a verified Organizer, Core Team, or Associate Team account enabled by the Admin to view chapter meeting minutes.'
            : 'Meeting Minutes are restricted to Organizers, Core Team, and Associate Team members enabled by the Chapter Admin in Firebase.'}
        </p>
        {!user && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-5 py-2.5 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-sm font-medium transition-colors"
          >
            Sign In
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Meeting Summaries & Minutes
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Chronological archive of GDG ON CAMPUS-SVREC leadership syncs, decisions, and follow-up
            commitments.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>New Meeting Summary</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-4 h-80 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
          <div className="lg:col-span-8 h-80 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
        </div>
      ) : meetings.length === 0 ? (
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            No meeting summaries recorded yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAdmin
              ? 'Publish your first chapter meeting minutes using the button above.'
              : 'Meeting records published by GDG ON CAMPUS-SVREC Admins will appear here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Chronological Selector Rail */}
          <div className="lg:col-span-4 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800">
            {meetings.map((mtg) => {
              const isSelected = activeMeeting?.id === mtg.id;
              return (
                <button
                  key={mtg.id}
                  type="button"
                  onClick={() => setSelectedId(mtg.id)}
                  className={`w-full text-left p-5 transition-colors space-y-1.5 ${
                    isSelected
                      ? 'bg-slate-100/90 dark:bg-slate-800/70'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">{formatShortDate(mtg.date)}</span>
                    <span className="font-mono tabular-nums">{mtg.attendees.length} present</span>
                  </div>
                  <div
                    className={`font-display text-sm font-semibold leading-snug ${
                      isSelected
                        ? 'text-[#1D5CE5]'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {mtg.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {mtg.location}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Focused Minutes Document */}
          {activeMeeting && (
            <article className="lg:col-span-8 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-7">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <Calendar className="w-3.5 h-3.5" />
                      {formatShortDate(activeMeeting.date)} · {activeMeeting.time}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      {activeMeeting.location}
                    </span>
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                    {activeMeeting.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Recorded by {activeMeeting.createdBy}
                  </p>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(activeMeeting)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(activeMeeting)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#EA4335] hover:bg-[#EA4335]/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Attendees */}
              <div className="space-y-2">
                <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <Users className="w-3.5 h-3.5" />
                  <span>Attendees ({activeMeeting.attendees.length})</span>
                </h3>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {activeMeeting.attendees.join(' · ')}
                </p>
              </div>

              {/* Key Discussion Points */}
              <div className="space-y-2.5">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  01. Key Discussion Points
                </h3>
                <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-5">
                  {activeMeeting.discussionPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>

              {/* Decisions Made */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
                <h3 className="font-display text-sm font-semibold text-[#34A853]">
                  02. Decisions Made
                </h3>
                <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200 leading-relaxed list-disc pl-5">
                  {activeMeeting.decisionsMade.map((dec, i) => (
                    <li key={i}>{dec}</li>
                  ))}
                </ul>
              </div>

              {/* Action Items */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
                <h3 className="font-display text-sm font-semibold text-[#1D5CE5]">
                  03. Action Items & Owners
                </h3>
                <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200 leading-relaxed list-disc pl-5">
                  {activeMeeting.actionItems.map((act, i) => (
                    <li key={i}>{act}</li>
                  ))}
                </ul>
              </div>
            </article>
          )}
        </div>
      )}

      {/* Admin Create/Edit Meeting Modal */}
      {modalOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {editing ? 'Edit Meeting Summary' : 'Publish Meeting Summary'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Meeting Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Time
                  </label>
                  <input
                    type="text"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Attendees (one per line)
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={attendeesText}
                    onChange={(e) => setAttendeesText(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Key Discussion Points (one per line)
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={discussionText}
                    onChange={(e) => setDiscussionText(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Decisions Made (one per line)
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={decisionsText}
                    onChange={(e) => setDecisionsText(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Action Items (one per line)
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={actionsText}
                    onChange={(e) => setActionsText(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium"
                >
                  {saving ? 'Saving...' : editing ? 'Save Minutes' : 'Publish Summary'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
