import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Image as ImageIcon, Maximize2, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { AuthUser, GalleryItem } from '../../types';
import {
  ClassicParallaxBanner,
  EditorialStagger,
  EditorialStaggerItem,
  EDITORIAL_EASE,
} from '../MotionPrimitives';
import { AnimatePresence, motion } from 'motion/react';

interface GalleryViewProps {
  user?: AuthUser | null;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}

export function GalleryView({ user, onNotify }: GalleryViewProps) {
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilterState] = useState<'All' | 'Leadership Posters' | 'Campus & Workshops'>(
    () => {
      try {
        const saved = window.sessionStorage.getItem('gdg_svrec_gallery_filter');
        if (
          saved === 'All' ||
          saved === 'Leadership Posters' ||
          saved === 'Campus & Workshops'
        ) {
          return saved;
        }
      } catch {
        // ignore
      }
      return 'All';
    }
  );

  function setFilter(next: 'All' | 'Leadership Posters' | 'Campus & Workshops') {
    setFilterState(next);
    try {
      window.sessionStorage.setItem('gdg_svrec_gallery_filter', next);
    } catch {
      // ignore
    }
  }
  const [lightbox, setLightbox] = useState<GalleryItem | null>(null);

  // Admin Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<GalleryItem | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<'Leadership Posters' | 'Campus & Workshops'>('Campus & Workshops');
  const [formDate, setFormDate] = useState('');
  const [formCaption, setFormCaption] = useState('');
  const [formSrc, setFormSrc] = useState('');
  const [formContain, setFormContain] = useState(false);
  const [saving, setSaving] = useState(false);

  const isAdmin = user?.role === 'admin';

  async function loadGallery() {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: GalleryItem[] }>('/api/gallery');
      setGalleryItems(res.items);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to load gallery.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadGallery();
  }, []);

  useEffect(() => {
    if (!lightbox && !modalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setLightbox(null);
        if (!saving) setModalOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox, modalOpen, saving]);

  function openAddModal() {
    setEditingItem(null);
    setFormTitle('');
    setFormCategory('Campus & Workshops');
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormCaption('');
    setFormSrc('');
    setFormContain(false);
    setModalOpen(true);
  }

  function openEditModal(item: GalleryItem) {
    setEditingItem(item);
    setFormTitle(item.title);
    setFormCategory(item.category);
    setFormDate(item.date);
    setFormCaption(item.caption);
    setFormSrc(item.src);
    setFormContain(Boolean(item.contain));
    setModalOpen(true);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onNotify?.('Please select an image smaller than 5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        title: formTitle.trim(),
        category: formCategory,
        date: formDate.trim(),
        caption: formCaption.trim(),
        src: formSrc.trim(),
        contain: formContain,
      };
      if (editingItem) {
        await apiRequest(`/api/gallery/${editingItem.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify?.(`Updated gallery photo '${payload.title}'.`);
      } else {
        await apiRequest('/api/gallery', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify?.(`Added '${payload.title}' to Photo Gallery.`);
      }
      setModalOpen(false);
      await loadGallery();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to save gallery item.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: GalleryItem) {
    try {
      await apiRequest(`/api/gallery/${item.id}`, { method: 'DELETE' });
      onNotify?.(`Removed '${item.title}' from Photo Gallery.`);
      await loadGallery();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to remove gallery item.', 'error');
    }
  }

  const items =
    filter === 'All'
      ? galleryItems
      : galleryItems.filter((item) => item.category === filter);

  return (
    <div className="space-y-6">
      <ClassicParallaxBanner className="rounded-xl p-1">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#141824] dark:text-[#F5F3EB]">
            <span className="heading-highlight">Photo Gallery &amp; Official Posters</span>
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-[#9CA3AF]">
            Official GDG ON CAMPUS-SVREC leadership posters, SVR Engineering College campus
            highlights, and workshop showcases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="btn-sheen inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Photo</span>
            </button>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', 'Leadership Posters', 'Campus & Workshops'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                  filter === tab
                    ? 'bg-[#1D5CE5] text-white'
                    : 'bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-slate-700 dark:text-[#9CA3AF] hover:text-[#141824] dark:hover:text-[#F5F3EB]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
      </div>
      </ClassicParallaxBanner>

      {loading && galleryItems.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-72 rounded-lg bg-[#DFDCD2]/60 dark:bg-[#172033]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg p-10 text-center text-sm text-slate-600 dark:text-[#9CA3AF]">
          No photos in this category yet.
        </div>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={filter}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.34, ease: EDITORIAL_EASE }}
          >
            <EditorialStagger immediate className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" stagger={0.055}>
              {items.map((item) => (
                <EditorialStaggerItem key={item.id} className="h-full">
                  <article
                    onClick={() => setLightbox(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setLightbox(item);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={`Open ${item.title} in full view`}
                    className="editorial-card h-full group bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] hover:border-[#1D5CE5]/70 rounded-lg overflow-hidden flex flex-col cursor-pointer transition-colors"
                  >
              <div className="relative aspect-[4/3] bg-[#F5F3EB] dark:bg-[#0B101B] border-b border-[#DFDCD2] dark:border-[#1E2638] overflow-hidden flex items-center justify-center">
                <img
                  src={item.src}
                  alt={item.alt}
                  loading="lazy"
                  className={`w-full h-full transition-transform duration-300 group-hover:scale-[1.02] ${
                    item.contain ? 'object-contain p-2 bg-white' : 'object-cover'
                  }`}
                />
                <span className="absolute top-3 right-3 p-1.5 rounded-md bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  <Maximize2 className="w-3.5 h-3.5" />
                </span>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#1D5CE5]">{item.category}</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-[#9CA3AF]">
                      {item.date}
                    </span>
                  </div>
                  <h2 className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB] leading-snug">
                    {item.title}
                  </h2>
                  <p className="text-[13px] text-slate-600 dark:text-[#9CA3AF] leading-relaxed">
                    {item.caption}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#1D5CE5]">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>View full image</span>
                  </div>
                  {isAdmin && (
                    <div
                      className="flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] text-[11px] font-medium text-[#141824] dark:text-[#F5F3EB] hover:border-[#1D5CE5]/60"
                        title="Edit photo"
                      >
                        <Pencil className="w-3 h-3 text-[#1D5CE5]" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        className="p-1.5 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] text-[#EA4335] hover:bg-[#EA4335]/10"
                        title="Delete photo"
                        aria-label={`Delete ${item.title}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
                  </article>
                </EditorialStaggerItem>
              ))}
            </EditorialStagger>
          </motion.div>
        </AnimatePresence>
      )}

      {/* Esc-closable Lightbox Modal & Admin Photo Modal (Portaled to document.body) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            {lightbox && (
              <div
                className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0F1624]/80 backdrop-blur-sm p-4 font-ui-sans"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gallery-lightbox-title"
          onClick={() => setLightbox(null)}
        >
          <div
            className="w-full max-w-3xl bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
              <div className="min-w-0">
                <h2
                  id="gallery-lightbox-title"
                  className="font-display text-base font-semibold text-[#141824] dark:text-[#F5F3EB] truncate"
                >
                  {lightbox.title}
                </h2>
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-[#9CA3AF]">
                  <span className="text-[#1D5CE5] font-medium">{lightbox.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Calendar className="w-3 h-3" />
                    {lightbox.date}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close image preview"
                className="p-2 rounded-md text-slate-500 hover:text-[#141824] dark:hover:text-[#F5F3EB] hover:bg-slate-100 dark:hover:bg-[#1E1E26]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#F5F3EB] dark:bg-[#0B101B] flex items-center justify-center p-4 overflow-auto max-h-[65vh]">
              <img
                src={lightbox.src}
                alt={lightbox.alt}
                className="max-h-[60vh] w-auto object-contain rounded-md"
              />
            </div>

            <div className="px-5 py-4 border-t border-[#DFDCD2] dark:border-[#1E2638] text-sm text-slate-700 dark:text-slate-300">
              {lightbox.caption}
            </div>
          </div>
        </div>
      )}

      {/* Admin Add / Edit Gallery Photo Modal */}
      {modalOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1624]/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] rounded-[18px] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFDCD2] dark:border-[#1E2638]">
              <h3 className="font-serif text-lg text-[#141824] dark:text-[#F5F3EB]">
                {editingItem ? 'Edit Gallery Photo' : 'Add Photo to Gallery'}
              </h3>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-[#172033]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="overflow-y-auto p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#5C606B] dark:text-[#9CA3AF] mb-1">
                  Photo Title
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. GenAI Study Jam Highlights"
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB] focus:outline-none focus:border-[#1D5CE5]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#5C606B] dark:text-[#9CA3AF] mb-1">
                    Category
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) =>
                      setFormCategory(
                        e.target.value as 'Leadership Posters' | 'Campus & Workshops'
                      )
                    }
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  >
                    <option value="Campus & Workshops">Campus &amp; Workshops</option>
                    <option value="Leadership Posters">Leadership Posters</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5C606B] dark:text-[#9CA3AF] mb-1">
                    Date Label
                  </label>
                  <input
                    type="text"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    placeholder="e.g. 12 Dec 2026"
                    className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-[#5C606B] dark:text-[#9CA3AF]">
                    Photo File or Image URL
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-[11px] font-medium cursor-pointer">
                    <Upload className="w-3 h-3" />
                    <span>Upload Photo (≤5 MB)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  required
                  value={formSrc}
                  onChange={(e) => setFormSrc(e.target.value)}
                  placeholder="Paste image URL or upload a file above"
                  className="w-full px-3 py-2 text-sm rounded-md bg-white dark:bg-[#0F1624] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
                {formSrc && (
                  <img
                    src={formSrc}
                    alt="Preview"
                    className="h-28 w-full object-contain rounded-md bg-white border border-[#DFDCD2] dark:border-[#1E2638]"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C606B] dark:text-[#9CA3AF] mb-1">
                  Caption
                </label>
                <textarea
                  rows={2}
                  value={formCaption}
                  onChange={(e) => setFormCaption(e.target.value)}
                  placeholder="Short description shown below the photo"
                  className="w-full px-3 py-2 text-sm rounded-md bg-[#F5F3EB] dark:bg-[#0B101B] border border-[#DFDCD2] dark:border-[#1E2638] text-[#141824] dark:text-[#F5F3EB]"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formContain}
                  onChange={(e) => setFormContain(e.target.checked)}
                />
                <span>Fit full poster without cropping (contain mode)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-full border border-[#DFDCD2] dark:border-[#1E2638] text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-full bg-[#1D5CE5] hover:bg-[#174BB8] text-white text-xs font-medium disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingItem ? 'Save Changes' : 'Add Photo'}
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
