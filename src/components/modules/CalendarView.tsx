import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import {
  auth,
  deleteRoadmapItemFromFirestore,
  listRoadmapFromFirestore,
  syncRoadmapItemToFirestore,
} from '../../lib/firebase';
import { CALENDAR_CATEGORY_COLOR, formatShortDate } from '../../lib/format';
import type { AuthUser, CalendarCategory, CalendarItem } from '../../types';

interface CalendarViewProps {
  user: AuthUser | null;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const CATEGORIES: CalendarCategory[] = [
  'Workshops/Events',
  'Core Meetings',
  'Project Deadlines',
  'Hackathons/Milestones',
];

export function CalendarView({ user, onNotify }: CalendarViewProps) {
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewYear, setViewYear] = useState(2026);
  const [viewMonth, setViewMonth] = useState(11); // 0-indexed: 11 = December 2026
  const [selectedDate, setSelectedDate] = useState('2026-12-12');
  const [categoryFilter, setCategoryFilter] = useState<CalendarCategory | 'All'>('All');

  // Admin modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState('2026-12-12');
  const [time, setTime] = useState('10:00 IST');
  const [category, setCategory] = useState<CalendarCategory>('Workshops/Events');
  const [location, setLocation] = useState('SVR Innovation Auditorium');
  const [lead, setLead] = useState('');
  const [description, setDescription] = useState('');

  const isAdmin = user?.role === 'admin';
  const todayIso = new Date().toISOString().slice(0, 10);

  const availableYears = useMemo(() => {
    const set = new Set<number>([2026, 2027, viewYear]);
    for (const item of items) {
      const yr = Number(item.date.slice(0, 4));
      if (yr >= 2024 && yr <= 2035) set.add(yr);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [items, viewYear]);

  async function loadCalendar() {
    setLoading(true);
    try {
      let list: CalendarItem[];
      try {
        const res = await apiRequest<{ items: CalendarItem[] }>('/api/calendar');
        list = res.items;
      } catch (err) {
        try {
          list = await listRoadmapFromFirestore();
        } catch {
          throw err;
        }
      }
      setItems(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load calendar.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCalendar();
  }, [user?.id, user?.role]);

  const filteredItems = useMemo(() => {
    return items.filter((item) =>
      categoryFilter === 'All' ? true : item.category === categoryFilter
    );
  }, [items, categoryFilter]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of filteredItems) {
      const existing = map.get(item.date) ?? [];
      existing.push(item);
      map.set(item.date, existing);
    }
    return map;
  }, [filteredItems]);

  const monthCounts = useMemo(() => {
    const counts = new Array(12).fill(0) as number[];
    for (const item of filteredItems) {
      const [yStr, mStr] = item.date.split('-');
      if (Number(yStr) === viewYear) {
        const idx = Number(mStr) - 1;
        if (idx >= 0 && idx < 12) counts[idx] += 1;
      }
    }
    return counts;
  }, [filteredItems, viewYear]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < firstDay; i += 1) {
      cells.push({ iso: null, day: null });
    }
    for (let d = 1; d <= totalDays; d += 1) {
      const mPadded = String(viewMonth + 1).padStart(2, '0');
      const dPadded = String(d).padStart(2, '0');
      cells.push({ iso: `${viewYear}-${mPadded}-${dPadded}`, day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const selectedDateItems = itemsByDate.get(selectedDate) ?? [];
  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const currentMonthItems = filteredItems.filter((i) => i.date.startsWith(monthPrefix));

  function stepMonth(delta: number) {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setViewMonth(m);
    setViewYear(y);
  }

  function openAddModal(prefillDate?: string) {
    setEditing(null);
    setTitle('');
    setDate(prefillDate || selectedDate);
    setTime('10:00 IST');
    setCategory('Workshops/Events');
    setLocation('SVR Innovation Auditorium, SVREC');
    setLead(user?.name || '');
    setDescription('');
    setModalOpen(true);
  }

  function openEditModal(item: CalendarItem) {
    setEditing(item);
    setTitle(item.title);
    setDate(item.date);
    setTime(item.time);
    setCategory(item.category);
    setLocation(item.location);
    setLead(item.lead);
    setDescription(item.description);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const res = await apiRequest<{ item: CalendarItem }>(`/api/calendar/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ title, date, time, category, location, lead, description }),
        });
        if (auth.currentUser && res.item) {
          await syncRoadmapItemToFirestore(res.item).catch(() => {});
        }
        onNotify('Calendar entry updated.');
      } else {
        const res = await apiRequest<{ item: CalendarItem }>('/api/calendar', {
          method: 'POST',
          body: JSON.stringify({ title, date, time, category, location, lead, description }),
        });
        if (auth.currentUser && res.item) {
          await syncRoadmapItemToFirestore(res.item).catch(() => {});
        }
        onNotify('Added entry to calendar.');
      }
      setSelectedDate(date);
      const [yStr, mStr] = date.split('-');
      setViewYear(Number(yStr));
      setViewMonth(Number(mStr) - 1);
      setModalOpen(false);
      await loadCalendar();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save calendar entry.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: CalendarItem) {
    try {
      await apiRequest(`/api/calendar/${item.id}`, { method: 'DELETE' });
      if (auth.currentUser) {
        await deleteRoadmapItemFromFirestore(item.id).catch(() => {});
      }
      onNotify(`Removed "${item.title}" from calendar.`);
      await loadCalendar();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to remove entry.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Chapter Calendar
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Official GDG ON CAMPUS-SVREC schedule covering workshops, study jams, submission
            deadlines, and campus hackathons.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => openAddModal(selectedDate)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Add Date</span>
          </button>
        )}
      </div>

      {/* Category Filter & Color Legend */}
      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setCategoryFilter('All')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              categoryFilter === 'All'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400'
            }`}
          >
            All Categories
          </button>
          {CATEGORIES.map((cat) => {
            const style = CALENDAR_CATEGORY_COLOR[cat];
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className={`w-2 h-2 rounded-xs ${style.bar}`} aria-hidden="true" />
                <span>{cat}</span>
              </button>
            );
          })}
        </div>

        {/* Year Switcher */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
          {availableYears.map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => setViewYear(yr)}
              className={`px-3 py-1 rounded-md font-mono text-xs font-medium transition-colors ${
                viewYear === yr
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {yr}
            </button>
          ))}
        </div>
      </div>

      {/* 12-Month Quick Navigation Strip */}
      <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2">
        {MONTHS.map((mName, idx) => {
          const isCurrent = idx === viewMonth;
          const count = monthCounts[idx];
          return (
            <button
              key={mName}
              type="button"
              onClick={() => setViewMonth(idx)}
              className={`py-2.5 px-2 rounded-lg border text-center transition-colors ${
                isCurrent
                  ? 'bg-[#1D5CE5]/10 border-[#1D5CE5] text-[#1D5CE5]'
                  : 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="text-xs font-semibold">{mName.slice(0, 3)}</div>
              <div className="font-mono tabular-nums text-[11px] mt-0.5 opacity-80">
                {count} {count === 1 ? 'item' : 'items'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Split: Interactive Calendar Grid + Selected Date Detail Panel */}
      {loading ? (
        <div className="h-96 rounded-xl bg-slate-200 dark:bg-slate-800/60 animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Calendar Grid */}
          <div className="lg:col-span-8 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                {MONTHS[viewMonth]} {viewYear}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stepMonth(-1)}
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepMonth(1)}
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-2">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="py-1.5 text-center text-xs font-medium text-slate-500 dark:text-slate-400"
                >
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.map((cell, idx) => {
                if (!cell.iso || cell.day === null) {
                  return <div key={`empty-${idx}`} className="h-20 sm:h-24 rounded-lg" />;
                }
                const dayEvents = itemsByDate.get(cell.iso) ?? [];
                const isSelected = selectedDate === cell.iso;
                const isToday = cell.iso === todayIso;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(cell.iso!)}
                    className={`h-20 sm:h-24 p-2 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                      isSelected
                        ? 'border-[#1D5CE5] bg-[#1D5CE5]/10'
                        : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`font-mono tabular-nums text-xs font-semibold ${
                          isToday
                            ? 'text-[#1D5CE5]'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {dayEvents.length > 0 && (
                        <div className="flex items-center gap-0.5">
                          {dayEvents.slice(0, 3).map((ev) => (
                            <span
                              key={ev.id}
                              className={`w-1.5 h-1.5 rounded-xs ${CALENDAR_CATEGORY_COLOR[ev.category].bar}`}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-0.5 overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className={`text-[10px] font-medium truncate ${CALENDAR_CATEGORY_COLOR[ev.category].text}`}
                        >
                          {ev.title}
                        </div>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Selected Date Details + Month Highlights */}
          <div className="lg:col-span-4 space-y-5">
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Selected Date</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {formatShortDate(selectedDate)}
                  </div>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openAddModal(selectedDate)}
                    className="text-xs font-medium text-[#1D5CE5] hover:underline whitespace-nowrap"
                  >
                    + Add on date
                  </button>
                )}
              </div>

              {selectedDateItems.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  No events scheduled on {formatShortDate(selectedDate)}. Click another
                  highlighted date or view this month&apos;s schedule below.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {selectedDateItems.map((ev) => {
                    const style = CALENDAR_CATEGORY_COLOR[ev.category];
                    return (
                      <div key={ev.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-semibold ${style.text}`}>
                            {ev.category}
                          </span>
                          {isAdmin && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(ev)}
                                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                                aria-label={`Edit ${ev.title}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(ev)}
                                className="p-1 text-slate-400 hover:text-[#EA4335]"
                                aria-label={`Delete ${ev.title}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {ev.title}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {ev.description}
                        </p>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {ev.time} · {ev.location} · Lead: {ev.lead}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* All entries in active month */}
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {MONTHS[viewMonth]} Schedule ({currentMonthItems.length})
              </h3>
              {currentMonthItems.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No calendar entries recorded in {MONTHS[viewMonth]} {viewYear}.
                </p>
              ) : (
                <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                  {currentMonthItems.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => setSelectedDate(ev.date)}
                      className="w-full py-2.5 text-left hover:opacity-80 transition-opacity flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {ev.title}
                        </div>
                        <div className={`text-[11px] ${CALENDAR_CATEGORY_COLOR[ev.category].text}`}>
                          {ev.category}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                        {ev.date.slice(8)} {MONTHS[viewMonth].slice(0, 3)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Admin Add/Edit Calendar Modal */}
      {modalOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {editing ? 'Edit Calendar Event' : 'Add Calendar Event'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CalendarCategory)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Owner / Lead
                  </label>
                  <input
                    type="text"
                    value={lead}
                    onChange={(e) => setLead(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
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
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add to Calendar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
