import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Plus,
  Search,
  Pin,
  FileText,
  AlertCircle,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
} from 'lucide-react';
import useAuth from '../../hooks/useAuth';
import apiService from '../../services/apiService';
import noteDraftService from '../../services/noteDraftService';
import NoteEditor from './NoteEditor';

export default function NotepadView({ onOpenAuth }) {
  const { user, isAuthenticated } = useAuth();
  const userId = user?.id || 'guest';

  // Notes state
  const [notes, setNotes] = useState([]);
  const [activeNoteId, setActiveNoteId] = useState(() => {
    try {
      return localStorage.getItem('queueme_notepad_active_note_id') || 'new';
    } catch {
      return 'new';
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [toastMessage, setToastMessage] = useState(null);
  const [mobileShowEditor, setMobileShowEditor] = useState(false);
  const [pendingDeleteNoteId, setPendingDeleteNoteId] = useState(null);

  // Sliding & resizable desktop sidebar state
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('queueme_notepad_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('queueme_notepad_sidebar_width'));
      return Number.isFinite(saved) && saved >= 220 && saved <= 600 ? saved : 320;
    } catch {
      return 320;
    }
  });
  const [isResizing, setIsResizing] = useState(false);
  const splitContainerRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem('queueme_notepad_sidebar_collapsed', String(isSidebarCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [isSidebarCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem('queueme_notepad_sidebar_width', String(sidebarWidth));
    } catch {
      // Ignore storage errors
    }
  }, [sidebarWidth]);

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const nextWidth = Math.round(Math.min(600, Math.max(220, e.clientX - rect.left)));
      setSidebarWidth(nextWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  // Listen to network online/offline events
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      showToast('Network restored. Ready to sync with cloud.');
    };
    const handleOffline = () => {
      setIsOnline(false);
      showToast('You are offline. Notes are automatically saved to this device.');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [showToast]);

  useEffect(() => {
    try {
      localStorage.setItem('queueme_notepad_active_note_id', activeNoteId);
    } catch {
      // Ignore storage errors
    }
  }, [activeNoteId]);

  // Fetch user notes from API on mount
  useEffect(() => {
    let isCancelled = false;

    async function loadNotes() {
      if (!isAuthenticated) {
        setNotes([]);
        setLoading(false);
        return;
      }

      try {
        const data = await apiService.fetchNotes();
        if (!isCancelled) {
          const fetchedNotes = data || [];
          setNotes(fetchedNotes);
          setActiveNoteId((prevId) => {
            if (prevId !== 'new' && !fetchedNotes.some((n) => n.id === prevId)) {
              return 'new';
            }
            return prevId;
          });
        }
      } catch (err) {
        if (!isCancelled) {
          console.warn('Could not fetch notes from cloud:', err.message);
          showToast('Could not load notes from cloud. Working in offline mode.');
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    loadNotes();

    return () => {
      isCancelled = true;
    };
  }, [isAuthenticated, showToast]);

  const handleStartNewNote = () => {
    setActiveNoteId('new');
    setMobileShowEditor(true);
  };

  const handleSaveNote = async ({ id, title, content, pinned }) => {
    if (id === 'new') {
      const created = await apiService.createNote({
        title,
        content,
        pinned,
      });
      setNotes((prev) => [created, ...prev]);
      setActiveNoteId(created.id);
    } else {
      const updated = await apiService.updateNote(id, {
        title,
        content,
        pinned,
      });
      setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
    }
  };

  const handleDeleteNote = (idToDelete) => {
    if (idToDelete === 'new') {
      noteDraftService.clearDraft(userId, 'new');
      setActiveNoteId('new');
      showToast('Draft cleared');
      return;
    }
    setPendingDeleteNoteId(idToDelete);
  };

  const handleConfirmDeleteNote = async () => {
    if (!pendingDeleteNoteId) return;
    const idToDelete = pendingDeleteNoteId;
    setPendingDeleteNoteId(null);

    try {
      await apiService.deleteNote(idToDelete);
      noteDraftService.clearDraft(userId, idToDelete);
      setNotes((prev) => prev.filter((n) => n.id !== idToDelete));

      if (activeNoteId === idToDelete) {
        setActiveNoteId('new');
      }
      showToast('Note deleted');
    } catch (err) {
      console.error('Failed to delete note:', err);
      showToast('Failed to delete note from cloud');
    }
  };

  const activeNote = notes.find((n) => n.id === activeNoteId) || null;

  // Filter notes based on search query
  const filteredNotes = notes.filter((n) => {
    if (!searchQuery.trim()) return true;
    const term = searchQuery.toLowerCase();
    return (
      n.title?.toLowerCase().includes(term) ||
      n.content?.toLowerCase().includes(term)
    );
  });

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-4rem)] overflow-hidden bg-zinc-950">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-20 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-zinc-900 border border-zinc-700 text-xs font-medium text-zinc-100 shadow-2xl animate-in fade-in slide-in-from-top-2 duration-200">
          <AlertCircle className="w-4 h-4 text-indigo-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Container: 2-Column Split */}
      <div ref={splitContainerRef} className="flex-1 flex overflow-hidden relative">
        {/* Left Column: Sliding & Resizable Notes List & Search */}
        <aside
          style={{
            '--notepad-sidebar-width': isSidebarCollapsed ? '56px' : `${sidebarWidth}px`,
          }}
          className={`w-full md:w-[var(--notepad-sidebar-width)] bg-zinc-950/60 border-r border-zinc-800/80 flex flex-col shrink-0 overflow-hidden ${
            isResizing ? 'transition-none' : 'transition-[width] duration-300 ease-in-out'
          } ${mobileShowEditor ? 'hidden md:flex' : 'flex'}`}
        >
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Header & New Note Button */}
            <div
              className={`border-b border-zinc-800/80 transition-all duration-300 ease-in-out ${
                isSidebarCollapsed ? 'p-2 flex flex-col items-center gap-2' : 'p-4 space-y-3'
              }`}
            >
              <div
                className={`flex items-center w-full transition-all duration-300 ${
                  isSidebarCollapsed ? 'flex-col gap-2' : 'justify-between gap-2'
                }`}
              >
                {!isSidebarCollapsed && (
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-5 h-5 text-indigo-400 shrink-0" />
                    <h1 className="font-bold text-base text-zinc-100 tracking-tight truncate">
                      Notepad
                    </h1>
                  </div>
                )}

                <div
                  className={`flex items-center shrink-0 transition-all duration-300 ${
                    isSidebarCollapsed ? 'flex-col-reverse gap-2' : 'gap-1'
                  }`}
                >
                  <button
                    id="notepad-new-note-btn"
                    type="button"
                    onClick={handleStartNewNote}
                    title="New Note"
                    aria-label="New Note"
                    className={`inline-flex items-center justify-center rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition-all duration-300 ease-in-out cursor-pointer overflow-hidden ${
                      isSidebarCollapsed
                        ? 'p-1.5 scale-90'
                        : sidebarWidth < 265
                        ? 'p-1.5'
                        : 'px-2 py-1'
                    }`}
                  >
                    <Plus
                      className={`shrink-0 transition-all duration-300 ${
                        isSidebarCollapsed ? 'w-3 h-3' : 'w-3.5 h-3.5'
                      }`}
                    />
                    <span
                      className={`whitespace-nowrap overflow-hidden transition-all duration-300 ease-in-out ${
                        isSidebarCollapsed || sidebarWidth < 265
                          ? 'max-w-0 opacity-0 ml-0'
                          : 'max-w-[72px] opacity-100 ml-1'
                      }`}
                    >
                      New Note
                    </span>
                  </button>

                  {isSidebarCollapsed ? (
                    <button
                      id="notepad-expand-sidebar-btn"
                      type="button"
                      onClick={() => setIsSidebarCollapsed(false)}
                      title="Expand notes sidebar"
                      aria-label="Expand notes sidebar"
                      className="hidden md:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 transition-colors cursor-pointer"
                    >
                      <PanelLeftOpen className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      id="notepad-minimize-sidebar-btn"
                      type="button"
                      onClick={() => setIsSidebarCollapsed(true)}
                      title="Minimize notes sidebar"
                      aria-label="Minimize notes sidebar"
                      className="hidden md:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 transition-colors cursor-pointer"
                    >
                      <PanelLeftClose className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Search Input */}
              {!isSidebarCollapsed && (
                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search notes..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-zinc-900/90 border border-zinc-800 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
                  />
                </div>
              )}
            </div>

          {/* Unauthenticated Banner */}
          {!isAuthenticated && !isSidebarCollapsed && (
            <div className="p-3 mx-3 my-2 rounded-xl bg-indigo-950/30 border border-indigo-500/20 text-xs text-indigo-200 flex flex-col gap-1.5">
              <span className="font-semibold text-zinc-100">Local Scratchpad Mode</span>
              <p className="text-[11px] text-zinc-400">
                Sign in to back up and sync your notes to the cloud across devices.
              </p>
              <button
                type="button"
                onClick={() => onOpenAuth && onOpenAuth('login')}
                className="text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 text-left cursor-pointer"
              >
                Sign In / Sign Up &rarr;
              </button>
            </div>
          )}

          {/* Notes List */}
          <div className={`flex-1 overflow-y-auto divide-y divide-zinc-900/60 p-2 space-y-1 ${isSidebarCollapsed ? 'md:hidden' : ''}`}>
            {/* New Unsaved Note Option */}
            <div
              onClick={() => {
                setActiveNoteId('new');
                setMobileShowEditor(true);
              }}
              className={`p-3 rounded-2xl cursor-pointer transition-all ${
                activeNoteId === 'new'
                  ? 'bg-indigo-600/15 border border-indigo-500/30 shadow-sm'
                  : 'hover:bg-zinc-900/60 border border-transparent'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-xs text-zinc-200 truncate">
                  + Current Draft / Scratchpad
                </span>
                {noteDraftService.hasDraft(userId, 'new') && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-400 text-[10px] font-medium border border-amber-500/20 shrink-0">
                    Draft
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-500 line-clamp-1 mt-1">
                Write quick thoughts, draft text, or notes...
              </p>
            </div>

            {loading ? (
              <div className="p-8 text-center text-zinc-500 text-xs flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                <span>Loading notes from cloud...</span>
              </div>
            ) : filteredNotes.length === 0 && activeNoteId !== 'new' ? (
              <div className="p-8 text-center text-zinc-500 text-xs">
                No saved notes found. Click &quot;New Note&quot; to write one!
              </div>
            ) : (
              filteredNotes.map((n) => {
                const isActive = activeNoteId === n.id;
                const hasLocalDraft = noteDraftService.hasDraft(userId, n.id, n);

                return (
                  <div
                    key={n.id}
                    onClick={() => {
                      setActiveNoteId(n.id);
                      setMobileShowEditor(true);
                    }}
                    className={`p-3 rounded-2xl cursor-pointer transition-all ${
                      isActive
                        ? 'bg-indigo-600/15 border border-indigo-500/30 shadow-sm'
                        : 'hover:bg-zinc-900/60 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {n.pinned && (
                          <Pin className="w-3 h-3 text-indigo-700 dark:text-indigo-400 shrink-0 fill-indigo-700 dark:fill-indigo-400" />
                        )}
                        <span className="font-semibold text-xs text-zinc-100 truncate">
                          {n.title || 'Untitled Note'}
                        </span>
                      </div>
                      {hasLocalDraft && (
                        <span
                          title="Contains unsaved changes on this device"
                          className="px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-400 text-[10px] font-semibold border border-amber-500/20 shrink-0"
                        >
                          Unsaved
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 line-clamp-2 mt-1">
                      {n.content || '(Empty note)'}
                    </p>
                    <span className="text-[10px] text-zinc-600 mt-1 block">
                      {new Date(n.updatedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                );
              })
            )}
          </div>
          </div>
        </aside>

        {/* Desktop Drag-to-Resize Slider Handle */}
        {!isSidebarCollapsed && (
          <div
            id="notepad-sidebar-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize notes sidebar"
            title="Drag to resize notes sidebar"
            onMouseDown={(e) => {
              e.preventDefault();
              setIsResizing(true);
            }}
            className="hidden md:flex items-stretch justify-center w-1.5 shrink-0 cursor-col-resize relative z-10 -ml-0.5 group"
          >
            <span
              className={`w-px h-full transition-colors ${
                isResizing
                  ? 'bg-indigo-500/80'
                  : 'bg-transparent group-hover:bg-indigo-500/50'
              }`}
            />
          </div>
        )}

        {/* Right Column: Note Editor */}
        <NoteEditor
          key={`${activeNoteId}-${Boolean(activeNote)}`}
          activeNoteId={activeNoteId}
          activeNote={activeNote}
          userId={userId}
          isAuthenticated={isAuthenticated}
          isOnline={isOnline}
          onSaveNote={handleSaveNote}
          onDeleteNote={handleDeleteNote}
          onBackToList={() => setMobileShowEditor(false)}
          onOpenAuth={onOpenAuth}
          showToast={showToast}
        />
      </div>

      {/* Delete Note Confirmation Modal */}
      {pendingDeleteNoteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-note-confirm-title"
            className="w-full max-w-sm bg-zinc-950 border border-zinc-800 rounded-2xl p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h3 id="delete-note-confirm-title" className="text-base font-bold text-zinc-100">
                  Delete Note?
                </h3>
                <p className="text-xs text-zinc-400">
                  This action cannot be undone.
                </p>
              </div>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed bg-zinc-900/70 p-3 rounded-xl border border-zinc-800/80">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-zinc-100">
                &ldquo;{notes.find((n) => n.id === pendingDeleteNoteId)?.title || 'Untitled Note'}&rdquo;
              </span>
              ?
            </p>

            <div className="flex items-center justify-end gap-2">
              <button
                id="cancel-delete-note-btn"
                type="button"
                onClick={() => setPendingDeleteNoteId(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:text-zinc-100 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/60 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                id="confirm-delete-note-btn"
                type="button"
                onClick={handleConfirmDeleteNote}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 border border-rose-500 shadow-md transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
