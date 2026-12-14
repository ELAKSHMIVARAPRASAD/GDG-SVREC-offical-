import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import {
  DOMAIN_ACCENT,
  DOMAIN_LIST,
  formatShortDate,
  getInitials,
  safeExternalHref,
} from '../../lib/format';
import type { AuthUser, Domain, Member, MemberTitle } from '../../types';
import {
  ClassicParallaxBanner,
  EditorialReveal,
  EditorialStagger,
  EditorialStaggerItem,
} from '../MotionPrimitives';

interface MembersViewProps {
  user: AuthUser | null;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const TITLE_LIST: MemberTitle[] = [
  'Organizer',
  'Core Member',
  'Associate Team',
  'Community Member',
];

const TITLE_PLURAL_LABELS: Record<MemberTitle, string> = {
  Organizer: 'Organizers',
  'Core Member': 'Core Members',
  'Associate Team': 'Associate Team',
  'Community Member': 'Community Members',
};

function getRoleStatusLabel(member: Member): string {
  if (member.tasksAssigned && member.tasksAssigned > 0) {
    return `${member.tasksCompleted}/${member.tasksAssigned} (${member.completionRate}%)`;
  }
  if (member.title === 'Organizer') return 'Chapter Organizer';
  if (member.title === 'Core Member') return 'Core Team Contributor';
  if (member.title === 'Associate Team') return 'Associate Contributor';
  return 'Community Member';
}

export function MembersView({ user, onNotify }: MembersViewProps) {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [slowLoad, setSlowLoad] = useState(false);
  const [search, setSearch] = useState('');
  const [titleFilter, setTitleFilter] = useState<MemberTitle | 'All'>('All');
  const [domainFilter, setDomainFilter] = useState<Domain | 'All'>('All');

  // Clickable member profile modal
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);

  // Admin add/edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [title, setTitle] = useState<MemberTitle>('Core Member');
  const [domain, setDomain] = useState<Domain>('Technical');
  const [department, setDepartment] = useState('SVREC Campus');
  const [year, setYear] = useState('3rd Year');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [bio, setBio] = useState('');

  const isAdmin = user?.role === 'admin';
  const existingAdmin = useMemo(
    () => members.find((m) => m.role === 'admin') ?? null,
    [members]
  );
  const canAssignAdmin = !existingAdmin || (editing !== null && existingAdmin.id === editing.id);

  async function loadMembers() {
    setLoading(true);
    setSlowLoad(false);
    const timer = window.setTimeout(() => setSlowLoad(true), 3000);
    try {
      const res = await apiRequest<{ members: Member[] }>('/api/members');
      setMembers(res.members.filter((m) => m.status === 'active'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load directory.', 'error');
    } finally {
      window.clearTimeout(timer);
      setSlowLoad(false);
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMembers();
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (!modalOpen && !selectedMember) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setModalOpen(false);
        setSelectedMember(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, selectedMember]);

  const filtered = useMemo(() => {
    const tokens = search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return members.filter((m) => {
      if (titleFilter !== 'All' && m.title !== titleFilter) return false;
      if (domainFilter !== 'All' && m.domain !== domainFilter) return false;
      if (tokens.length === 0) return true;

      const searchable = [
        m.name,
        m.role,
        m.role === 'admin' ? 'chapter admin' : '',
        m.title,
        m.domain,
        m.bio,
      ]
        .join(' ')
        .toLowerCase();

      return tokens.every((token) => searchable.includes(token));
    });
  }, [members, search, titleFilter, domainFilter]);

  const hasActiveFilters =
    search.trim().length > 0 || titleFilter !== 'All' || domainFilter !== 'All';

  function resetFilters() {
    setSearch('');
    setTitleFilter('All');
    setDomainFilter('All');
  }

  function openAddModal() {
    setEditing(null);
    setName('');
    setEmail('');
    setRole('member');
    setTitle('Core Member');
    setDomain('Technical');
    setDepartment('SVREC Campus');
    setYear('3rd Year');
    setGithubUrl('');
    setLinkedinUrl('');
    setBio('');
    setModalOpen(true);
  }

  function openEditModal(member: Member) {
    setEditing(member);
    setName(member.name);
    setEmail(member.email ?? '');
    setRole(member.role);
    setTitle(member.title);
    setDomain(member.domain);
    setDepartment(member.department || 'SVREC Campus');
    setYear(member.year);
    setGithubUrl(member.githubUrl);
    setLinkedinUrl(member.linkedinUrl);
    setBio(member.bio);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/members/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name,
            role,
            title,
            domain,
            department: department.trim() || 'SVREC Campus',
            year,
            githubUrl,
            linkedinUrl,
            bio,
          }),
        });
        onNotify(`Updated ${name}'s profile.`);
      } else {
        if (!/^[^\s@]+@svrec\.ac\.in$/i.test(email.trim())) {
          onNotify('Only official @svrec.ac.in email addresses are accepted.', 'error');
          setSaving(false);
          return;
        }
        await apiRequest('/api/members', {
          method: 'POST',
          body: JSON.stringify({
            name,
            email: email.trim().toLowerCase(),
            role,
            title,
            domain,
            department: department.trim() || 'SVREC Campus',
            year,
            githubUrl,
            linkedinUrl,
            bio,
          }),
        });
        onNotify(`Added ${name} to GDG ON CAMPUS-SVREC directory.`);
      }
      setModalOpen(false);
      await loadMembers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save member.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove(member: Member) {
    try {
      await apiRequest(`/api/members/${member.id}`, { method: 'DELETE' });
      onNotify(`Removed ${member.name} from directory.`);
      setSelectedMember((prev) => (prev?.id === member.id ? null : prev));
      await loadMembers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to remove member.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <ClassicParallaxBanner className="rounded-xl p-1">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#141824] dark:text-[#F5F3EB]">
              <span className="heading-highlight">GDG ON CAMPUS-SVREC Team Directory</span>
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-[#9CA3AF]">
              Verified Organizers, Core Team contributors, and community builders across SVR
              Engineering College &amp; CDC, Nandyal.
            </p>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="btn-sheen inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Add Member</span>
            </button>
          )}
        </div>
      </ClassicParallaxBanner>

      {/* Filter Toolbar */}
      <EditorialReveal delay={0.05} className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-4 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search members by name, role, or domain"
              placeholder="Search by name, role, or domain..."
              className="w-full pl-10 pr-9 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
            />
            {search.length > 0 && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-sm text-slate-400 hover:text-[#141824] dark:hover:text-[#F5F3EB] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value as Domain | 'All')}
            aria-label="Filter by track"
            className="px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
          >
            <option value="All">All Tracks</option>
            {DOMAIN_LIST.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={titleFilter}
            onChange={(e) => setTitleFilter(e.target.value as MemberTitle | 'All')}
            aria-label="Filter by role"
            className="px-3.5 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
          >
            <option value="All">All Roles</option>
            {TITLE_LIST.map((t) => (
              <option key={t} value={t}>
                {TITLE_PLURAL_LABELS[t]}
              </option>
            ))}
          </select>
        </div>

        {/* Role Tier & Technical Track Filter Pills + Live Count */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(['All', 'Organizer', 'Core Member', 'Associate Team'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setTitleFilter(tier)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  titleFilter === tier
                    ? 'bg-[#1D5CE5] text-white'
                    : 'bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-slate-700 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                }`}
              >
                {tier === 'All' ? `All Members (${members.length})` : TITLE_PLURAL_LABELS[tier]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(['All', ...DOMAIN_LIST] as const).map((track) => (
                <button
                  key={track}
                  type="button"
                  onClick={() => setDomainFilter(track)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    domainFilter === track
                      ? 'bg-[#141824] dark:bg-[#F5F3EB] text-white dark:text-[#0B101B]'
                      : 'bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-slate-700 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                  }`}
                >
                  {track === 'All' ? 'All Tracks' : track}
                </button>
              ))}
            </div>

            {!loading && (
              <span className="font-mono tabular-nums text-xs text-slate-600 dark:text-[#9CA3AF] whitespace-nowrap">
                Showing {filtered.length} of {members.length}
              </span>
            )}
          </div>
        </div>
      </EditorialReveal>

      {/* Cold-Start Hint Banner */}
      {loading && slowLoad && (
        <div className="px-4 py-3 rounded-lg bg-[#1D5CE5]/10 border border-[#1D5CE5]/30 text-[13px] text-[#1A73E8] dark:text-[#1D5CE5]">
          Waking up the GDG ON CAMPUS-SVREC server — this can take a few seconds on first visit.
        </div>
      )}

      {/* Members Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-56 rounded-lg bg-slate-200 dark:bg-[#1C1C24]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-12 text-center space-y-3">
          <p className="text-sm font-semibold text-[#141824] dark:text-[#F5F3EB]">
            No matching members found
          </p>
          <p className="text-xs text-slate-600 dark:text-[#9CA3AF]">
            Adjust your search query, role, or track filters to view the rest of the SVREC chapter
            team.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E1E26] transition-colors"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <EditorialStagger
          immediate
          key={`${titleFilter}-${domainFilter}-${search}`}
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5"
          stagger={0.045}
        >
          {filtered.map((member) => {
            const ghHref = safeExternalHref(member.githubUrl);
            const liHref = safeExternalHref(member.linkedinUrl);

            return (
              <EditorialStaggerItem key={member.id} className="h-full">
                <article
                  onClick={() => setSelectedMember(member)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedMember(member);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`View full profile for ${member.name}`}
                  className="editorial-card h-full text-left bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] hover:border-[#1D5CE5]/70 rounded-lg p-5 flex flex-col justify-between gap-5 cursor-pointer transition-colors"
                >
                <div className="space-y-3.5">
                  {/* Top identity row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] flex items-center justify-center font-display text-sm font-bold text-[#141824] dark:text-[#F5F3EB] shrink-0">
                        {getInitials(member.name)}
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB] truncate">
                          {member.name}
                        </h2>
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-[#9CA3AF] mt-0.5">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {member.title}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${DOMAIN_ACCENT[member.domain]}`}>
                            {member.domain}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isAdmin && (
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB] hover:bg-slate-100 dark:hover:bg-[#1E1E26] transition-colors"
                          aria-label={`Edit ${member.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {member.id !== user?.id && (
                          <button
                            type="button"
                            onClick={() => handleRemove(member)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-[#EA4335] hover:bg-slate-100 dark:hover:bg-[#1E1E26] transition-colors"
                            aria-label={`Remove ${member.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Track & Year Metadata (Campus-wide SVREC branding — zero department exclusion) */}
                  <div className="text-xs text-slate-600 dark:text-[#9CA3AF] flex flex-wrap items-center gap-x-2">
                    <span>{member.domain} Track</span>
                    <span aria-hidden="true">·</span>
                    <span>{member.year}</span>
                    {member.role === 'admin' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#1D5CE5] font-semibold">Chapter Admin</span>
                      </>
                    )}
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-3">
                    {member.bio}
                  </p>
                </div>

                {/* Footer: Status & Verified Links */}
                <div className="pt-4 border-t border-[#DFDCD2] dark:border-[#1E2638] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-[#9CA3AF]">
                      {member.tasksAssigned && member.tasksAssigned > 0
                        ? 'Deliverable Progress'
                        : 'Chapter Standing'}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#141824] dark:text-[#F5F3EB]">
                      {getRoleStatusLabel(member)}
                    </span>
                  </div>

                  <div
                    className="flex items-center justify-between gap-2 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-4">
                      {ghHref && (
                        <a
                          href={ghHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:text-[#1D5CE5] transition-colors"
                        >
                          <span>GitHub</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {liHref && (
                        <a
                          href={liHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:text-[#1D5CE5] transition-colors"
                        >
                          <span>LinkedIn</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {!ghHref && !liHref && (
                        <span className="text-[#1D5CE5] font-medium">View full profile →</span>
                      )}
                    </div>
                    {member.email && (
                      <span className="font-mono text-xs text-slate-500 dark:text-[#9CA3AF] truncate max-w-[165px]">
                        {member.email}
                      </span>
                    )}
                  </div>
                </div>
              </article>
              </EditorialStaggerItem>
            );
          })}
        </EditorialStagger>
      )}

      {/* Clickable Member Profile Modal & Admin Member Modal (Portaled to document.body) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            {selectedMember && (
              <div
                className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0F1624]/75 backdrop-blur-sm p-4 font-ui-sans"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-profile-title"
          onClick={() => setSelectedMember(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between px-6 py-5 border-b border-[#DFDCD2] dark:border-[#1E2638]">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] flex items-center justify-center font-display text-base font-bold text-[#141824] dark:text-[#F5F3EB] shrink-0">
                  {getInitials(selectedMember.name)}
                </div>
                <div className="min-w-0">
                  <h2
                    id="member-profile-title"
                    className="font-display text-lg font-bold text-[#141824] dark:text-[#F5F3EB] truncate"
                  >
                    {selectedMember.name}
                  </h2>
                  <p className="text-[13px] text-slate-600 dark:text-[#9CA3AF]">
                    {selectedMember.title} ·{' '}
                    <span className={`font-semibold ${DOMAIN_ACCENT[selectedMember.domain]}`}>
                      {selectedMember.domain} Track
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                aria-label="Close member profile"
                className="p-1.5 rounded-md text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB] hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 gap-3 text-[13px]">
                <div className="p-3 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638]">
                  <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">Academic Year</div>
                  <div className="font-semibold text-[#141824] dark:text-[#F5F3EB] mt-0.5">
                    {selectedMember.year}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638]">
                  <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">Standing</div>
                  <div className="font-semibold text-[#141824] dark:text-[#F5F3EB] mt-0.5">
                    {getRoleStatusLabel(selectedMember)}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF]">
                  Bio &amp; Chapter Contributions
                </h3>
                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {selectedMember.bio}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#DFDCD2] dark:border-[#1E2638] text-[13px]">
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-[#9CA3AF]">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Joined {formatShortDate(selectedMember.joinedAt)}</span>
                </span>
                <div className="flex items-center gap-3">
                  {safeExternalHref(selectedMember.githubUrl) && (
                    <a
                      href={safeExternalHref(selectedMember.githubUrl)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#1D5CE5] hover:underline"
                    >
                      <span>GitHub</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {safeExternalHref(selectedMember.linkedinUrl) && (
                    <a
                      href={safeExternalHref(selectedMember.linkedinUrl)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#1D5CE5] hover:underline"
                    >
                      <span>LinkedIn</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedMember(null)}
                    className="px-3.5 py-1.5 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Add/Edit Member Modal */}
      {modalOpen && isAdmin && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0F1624]/75 backdrop-blur-sm p-4 font-ui-sans"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
              <h2 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB]">
                {editing ? `Edit Member — ${editing.name}` : 'Add GDG ON CAMPUS-SVREC Member'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close member form"
                className="p-1.5 rounded-md text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    SVREC Email (@svrec.ac.in)
                  </label>
                  <input
                    type="email"
                    required={!editing}
                    disabled={Boolean(editing)}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="member@svrec.ac.in"
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] disabled:opacity-60 focus:outline-none focus:border-[#1D5CE5]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Chapter Role
                  </label>
                  <select
                    value={title}
                    onChange={(e) => setTitle(e.target.value as MemberTitle)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  >
                    {TITLE_LIST.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Track
                  </label>
                  <select
                    value={domain}
                    onChange={(e) => setDomain(e.target.value as Domain)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  >
                    {DOMAIN_LIST.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Access Level
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'admin' | 'member')}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  >
                    <option value="member">Member</option>
                    <option value="admin" disabled={!canAssignAdmin}>
                      {canAssignAdmin ? 'Admin' : 'Admin (Limit: 1)'}
                    </option>
                  </select>
                  {!canAssignAdmin && existingAdmin && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
                      Only 1 Admin allowed ({existingAdmin.name})
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Campus / Program
                  </label>
                  <input
                    type="text"
                    required
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="SVREC Campus"
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Academic Year
                  </label>
                  <select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  >
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Verified GitHub URL
                  </label>
                  <input
                    type="url"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    placeholder="https://github.com/..."
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Verified LinkedIn URL
                  </label>
                  <input
                    type="url"
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    placeholder="https://linkedin.com/in/..."
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Bio &amp; Responsibilities
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-md bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium transition-colors"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
          </>,
          document.body
        )}
    </div>
  );
}
