import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Sparkles,
  Plus,
  ArrowRight,
  FilterX,
  AlertTriangle,
  FileText,
  CheckCircle2,
} from 'lucide-react';

import { useQueueStorage } from './hooks/useQueueStorage';
import Sidebar from './components/layout/Sidebar';
import Navbar from './components/layout/Navbar';
import MobileNav from './components/layout/MobileNav';
import StatsCards from './components/dashboard/StatsCards';
import InProgressShelf from './components/dashboard/InProgressShelf';
import CategoryBreakdown from './components/dashboard/CategoryBreakdown';
import FilterBar from './components/filters/FilterBar';
import ItemCard from './components/items/ItemCard';
import ItemListItem from './components/items/ItemListItem';
import ItemDetailModal from './components/items/ItemDetailModal';
import AddItemModal from './components/items/AddItemModal';
import AuthModal from './components/auth/AuthModal';
import NotepadView from './components/notepad/NotepadView';
import Button from './components/common/Button';
import KeyboardShortcutsOverlay from './components/common/KeyboardShortcutsOverlay';
import useAuth from './hooks/useAuth';

export default function App() {
  const { user, isAuthenticated } = useAuth();
  const {
    items,
    setItems,
    isCorrupted,
    isLoading: isQueueLoading,
  } = useQueueStorage();

  const [currentView, setCurrentView] = useState(() => {
    try {
      const saved = localStorage.getItem('queueme_current_view');
      return ['dashboard', 'queue', 'notepad'].includes(saved) ? saved : 'dashboard';
    } catch {
      return 'dashboard';
    }
  }); // 'dashboard' | 'queue' | 'notepad'

  useEffect(() => {
    try {
      localStorage.setItem('queueme_current_view', currentView);
    } catch {
      // Ignore storage errors
    }
  }, [currentView]);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [authPrompt, setAuthPrompt] = useState('');
  const [pendingItem, setPendingItem] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);

  const handleOpenAuth = (mode = 'login', prompt = '') => {
    setAuthPrompt(prompt);
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  // Filters & Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'

  // Dynamic counts for sidebar and stats
  const counts = useMemo(() => {
    return {
      total: items.length,
      queued: items.filter((i) => i.status === 'queued').length,
      in_progress: items.filter((i) => i.status === 'in_progress').length,
      completed: items.filter((i) => i.status === 'completed').length,
      movie: items.filter((i) => i.type === 'movie').length,
      video: items.filter((i) => i.type === 'video').length,
      article: items.filter((i) => i.type === 'article').length,
      book: items.filter((i) => i.type === 'book').length,
      course: items.filter((i) => i.type === 'course').length,
      audio: items.filter((i) => i.type === 'audio').length,
    };
  }, [items]);

  // Filtered & Sorted items
  const filteredItems = useMemo(() => {
    return items
      .filter((item) => {
        // Search & tag query filter (handles # prefix, case, and whitespace consistently)
        if (searchQuery.trim()) {
          const rawQ = searchQuery.toLowerCase().trim();
          const isTagSearch = rawQ.startsWith('#');
          const cleanQ = isTagSearch ? rawQ.slice(1).trim() : rawQ;

          if (isTagSearch) {
            // Specifically match tags when query starts with #
            if (!cleanQ) {
              if (!item.tags || item.tags.length === 0) return false;
            } else {
              const matchTag = (item.tags || []).some((t) => {
                const normalizedTag = (t || '').toLowerCase().trim().replace(/^#/, '').trim();
                if (normalizedTag === cleanQ || normalizedTag.includes(cleanQ)) return true;
                const words = normalizedTag.split(/[\s-_/]+/);
                return normalizedTag.startsWith(cleanQ) || words.some((w) => w.startsWith(cleanQ));
              });
              if (!matchTag) {
                return false;
              }
            }
          } else {
            // General query: match title, creator, platform, or tags
            const matchTitle = (item.title || '').toLowerCase().includes(cleanQ);
            const matchCreator = (item.creator || '').toLowerCase().includes(cleanQ);
            const matchPlatform = (item.platform || '').toLowerCase().includes(cleanQ);
            const matchTags = (item.tags || []).some((t) => {
              const normalizedTag = (t || '').toLowerCase().trim().replace(/^#/, '').trim();
              return normalizedTag.includes(cleanQ);
            });
            if (!matchTitle && !matchCreator && !matchPlatform && !matchTags) {
              return false;
            }
          }
        }

        // Category filter
        if (selectedCategory !== 'all' && item.type !== selectedCategory) {
          return false;
        }

        // Status filter
        if (statusFilter !== 'all' && item.status !== statusFilter) {
          return false;
        }

        // Priority filter
        if (priorityFilter !== 'all' && item.priority !== priorityFilter) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'title') {
          return (a.title || '').localeCompare(b.title || '');
        }
        if (sortBy === 'priority') {
          const priorityWeight = { high: 3, medium: 2, low: 1 };
          return (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0);
        }
        if (sortBy === 'progress') {
          return (b.progress || 0) - (a.progress || 0);
        }
        // default: recent (by addedDate desc) with deterministic tie-breaking
        const dateDiff = (b.addedDate || '').localeCompare(a.addedDate || '');
        if (dateDiff !== 0) return dateDiff;
        return (b.id || '').localeCompare(a.id || '');
      });
  }, [items, searchQuery, selectedCategory, statusFilter, priorityFilter, sortBy]);

  // Pure helper to synchronize status, progress and progressLabel
  const getUpdatedStatusItem = (item, newStatus) => {
    let updatedProgress = item.progress;
    let updatedLabel = item.progressLabel;

    if (newStatus === 'completed') {
      updatedProgress = 100;
      updatedLabel = 'Finished';
    } else if (newStatus === 'queued') {
      updatedProgress = 0;
      updatedLabel = 'Not started';
    } else if (newStatus === 'in_progress') {
      if (updatedProgress === 0 || updatedProgress === 100 || typeof updatedProgress !== 'number') {
        updatedProgress = 25;
      }
      updatedLabel = `In progress (${updatedProgress}%)`;
    }

    return {
      ...item,
      status: newStatus,
      progress: updatedProgress,
      progressLabel: updatedLabel,
    };
  };

  // Handlers
  const handleAddItem = (newItem) => {
    if (!isAuthenticated) {
      setPendingItem(newItem);
      setIsAddModalOpen(false);
      handleOpenAuth(
        'login',
        `Sign in or create an account to save "${newItem.title}" to your queue.`
      );
      return false;
    }
    setItems((prev) => [newItem, ...prev]);
    return true;
  };

  // Auto-save any pending item once the user finishes signing in and their queue has loaded
  useEffect(() => {
    if (!isAuthenticated || isQueueLoading || !pendingItem) return;

    const timer = setTimeout(() => {
      const itemToSave = pendingItem;
      setPendingItem(null);
      setAuthPrompt('');
      setItems((prev) => [itemToSave, ...prev]);
      setToastMessage(`Saved "${itemToSave.title}" to your queue!`);
    }, 0);

    return () => clearTimeout(timer);
  }, [isAuthenticated, isQueueLoading, pendingItem, setItems]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const handleStatusChange = (itemId, newStatus) => {
    setItems((prev) =>
      prev.map((item) => (item.id === itemId ? getUpdatedStatusItem(item, newStatus) : item))
    );
    setSelectedItem((prev) => (prev && prev.id === itemId ? getUpdatedStatusItem(prev, newStatus) : prev));
  };

  const handleUpdateItem = (updatedItem) => {
    setItems((prev) =>
      prev.map((item) => (item.id === updatedItem.id ? updatedItem : item))
    );
    setSelectedItem((prev) => (prev && prev.id === updatedItem.id ? updatedItem : prev));
  };

  const handleDeleteItem = (itemId) => {
    setItems((prev) => prev.filter((item) => item.id !== itemId));
    setSelectedItem(null);
  };

  const handleStatSelect = (statusTarget) => {
    setCurrentView('queue');
    setStatusFilter(statusTarget);
    setSelectedCategory('all');
    setPriorityFilter('all');
  };

  const handleCategorySelect = (categoryId) => {
    setCurrentView('queue');
    setSelectedCategory(categoryId);
    setStatusFilter('all');
    setPriorityFilter('all');
  };

  const handleSelectTag = (tag) => {
    if (!tag) return;
    const cleanTag = tag.trim().replace(/^#/, '').trim();
    if (!cleanTag) return;
    const currentCleanQuery = searchQuery.trim().replace(/^#/, '').trim().toLowerCase();
    if (searchQuery.trim().startsWith('#') && currentCleanQuery === cleanTag.toLowerCase()) {
      setSearchQuery('');
    } else {
      setSearchQuery(`#${cleanTag}`);
    }
    setCurrentView('queue');
    setSelectedCategory('all');
    setStatusFilter('all');
    setPriorityFilter('all');
    setSelectedItem(null);
  };

  // Global keyboard shortcuts — inactive when a text input / textarea is focused
  const isTypingInField = useCallback(() => {
    const tag = document.activeElement?.tagName;
    const editable = document.activeElement?.isContentEditable;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || editable;
  }, []);

  useEffect(() => {
    const handleGlobalKey = (e) => {
      // Never fire when modals with their own Esc handlers are open
      if (isTypingInField()) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      switch (e.key) {
        case 'n':
        case 'N':
          e.preventDefault();
          if (!selectedItem && !isAddModalOpen && !isAuthModalOpen) {
            setIsAddModalOpen(true);
          }
          break;
        case '1':
          e.preventDefault();
          setCurrentView('dashboard');
          break;
        case '2':
          e.preventDefault();
          setCurrentView('queue');
          break;
        case '3':
          e.preventDefault();
          setCurrentView('notepad');
          break;
        case 'g':
        case 'G':
          e.preventDefault();
          setViewMode('grid');
          break;
        case 'l':
        case 'L':
          e.preventDefault();
          setViewMode('list');
          break;
        case '?':
          e.preventDefault();
          setIsShortcutsOpen((prev) => !prev);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [isTypingInField, selectedItem, isAddModalOpen, isAuthModalOpen, isAuthenticated]);

  return (
    <div className="flex h-screen w-full bg-zinc-950 text-zinc-100 overflow-hidden font-sans">
      {/* Collapsible Desktop Sidebar */}
      <Sidebar
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        currentView={currentView}
        setCurrentView={setCurrentView}
        selectedCategory={selectedCategory}
        setSelectedCategory={setSelectedCategory}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        counts={counts}
        onOpenAuth={handleOpenAuth}
      />

      {/* Mobile Drawer Navigation */}
      <MobileNav
        isOpen={isMobileNavOpen}
        onClose={() => setIsMobileNavOpen(false)}
        currentView={currentView}
        setCurrentView={setCurrentView}
        selectedCategory={selectedCategory}
        setSelectedCategory={setSelectedCategory}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        counts={counts}
        onOpenAuth={handleOpenAuth}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-radial from-zinc-900/30 to-zinc-950">
        {/* Top Navbar */}
        <Navbar
          onOpenMobileNav={() => setIsMobileNavOpen(true)}
          onOpenAddItem={() => setIsAddModalOpen(true)}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
          onOpenAuth={handleOpenAuth}
          searchQuery={searchQuery}
          setSearchQuery={(query) => {
            setSearchQuery(query);
            if (query.trim() && currentView !== 'queue') {
              setCurrentView('queue');
            }
          }}
          viewMode={viewMode}
          setViewMode={setViewMode}
          currentView={currentView}
          setCurrentView={setCurrentView}
          counts={counts}
        />

        {/* Malformed Data Safe Warning Banner */}
        {isCorrupted && (
          <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg shadow-amber-950/20">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-amber-200">
                  Unparseable LocalStorage data detected in 'queueme_items_v1'
                </p>
                <p className="text-xs text-amber-300/80">
                  Falling back to an empty queue. Your stored data has been kept intact without overwriting.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* View Container */}
        {currentView === 'notepad' ? (
          <NotepadView onOpenAuth={handleOpenAuth} />
        ) : (
          <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
            {/* DASHBOARD VIEW */}
            {currentView === 'dashboard' && (
            <div className="space-y-8 max-w-7xl mx-auto">
              {/* Productivity Welcome Banner */}
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-500/10 via-zinc-900 to-zinc-900/90 dark:from-indigo-950/70 dark:via-zinc-900/90 dark:to-zinc-900/80 border border-indigo-500/20 px-5 py-4 sm:px-6 sm:py-5 backdrop-blur-md shadow-lg">
                {/* Background glow decoration */}
                <div className="absolute -right-10 -bottom-10 w-52 h-52 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute right-1/3 -top-10 w-40 h-40 bg-violet-500/10 rounded-full blur-2xl pointer-events-none" />

                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h1 className="text-xl sm:text-2xl font-extrabold text-zinc-100 tracking-tight">
                        {user?.name ? `Ready to dive in, ${user.name.split(' ')[0]}?` : 'Ready to dive in?'}
                      </h1>
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-xs font-semibold shrink-0">
                        <Sparkles className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                        <span>Backlog & Reading Hub</span>
                      </div>
                    </div>
                    <p className="font-serif text-xs sm:text-sm text-zinc-400 leading-snug">
                      {isAuthenticated ? (
                        <>
                          You have <span className="text-indigo-700 dark:text-indigo-400 font-bold">{counts.in_progress} items in progress</span> and{' '}
                          <span className="text-zinc-100 font-bold">{counts.queued} pending items</span> in your personal queue.
                        </>
                      ) : (
                        'Sign in to synchronize and access your personal watchlist, books, and articles across devices.'
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                    {!isAuthenticated && (
                      <>
                        <Button
                          id="dashboard-signup-cta-btn"
                          variant="primary"
                          size="sm"
                          className="whitespace-nowrap"
                          onClick={() => handleOpenAuth('register')}
                        >
                          Sign Up Free
                        </Button>
                        <Button
                          id="dashboard-signin-cta-btn"
                          variant="secondary"
                          size="sm"
                          className="whitespace-nowrap"
                          onClick={() => handleOpenAuth('login')}
                        >
                          Sign In
                        </Button>
                      </>
                    )}
                    <Button
                      id="dashboard-explore-queue-btn"
                      variant={isAuthenticated ? 'secondary' : 'ghost'}
                      size="sm"
                      className="whitespace-nowrap"
                      onClick={() => setCurrentView('queue')}
                      iconRight={ArrowRight}
                    >
                      Explore Queue
                    </Button>
                    <Button
                      id="dashboard-open-notepad-btn"
                      variant="secondary"
                      size="sm"
                      className="whitespace-nowrap"
                      onClick={() => setCurrentView('notepad')}
                      icon={FileText}
                    >
                      Notepad
                    </Button>
                    <Button
                      id="dashboard-add-item-btn"
                      variant={isAuthenticated ? 'primary' : 'secondary'}
                      size="sm"
                      className="whitespace-nowrap"
                      onClick={() => setIsAddModalOpen(true)}
                      icon={Plus}
                    >
                      Add Item
                    </Button>
                  </div>
                </div>
              </div>

              {/* Statistics Cards */}
              <StatsCards
                counts={counts}
                onSelectStatus={handleStatSelect}
                activeStatus={statusFilter}
              />

              {/* Continue Consuming Shelf (In-Progress Items) */}
              <InProgressShelf
                items={items}
                onSelectItem={(item) => setSelectedItem(item)}
                onStatusChange={handleStatusChange}
              />

              {/* Category Breakdown */}
              <CategoryBreakdown
                counts={counts}
                onSelectCategory={handleCategorySelect}
                selectedCategory={selectedCategory}
              />

              {/* Recently Added Shelf */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-zinc-100 tracking-tight">
                      Recently Added to Backlog
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Latest movies, articles, and reading material queued up
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentView('queue');
                      setStatusFilter('all');
                      setSelectedCategory('all');
                      setPriorityFilter('all');
                      setSearchQuery('');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors cursor-pointer"
                  >
                    <span>View all ({counts.total})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {items.slice(0, 4).map((item) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      onSelect={(item) => setSelectedItem(item)}
                      onStatusChange={handleStatusChange}
                      onSelectTag={handleSelectTag}
                      activeTag={searchQuery}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* FULL QUEUE BACKLOG VIEW */}
          {currentView === 'queue' && (
            <div className="space-y-6 max-w-7xl mx-auto">
              {/* Header Title & Breadcrumb */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold text-zinc-100 tracking-tight flex items-center gap-2">
                    <span>Queue Backlog</span>
                    {selectedCategory !== 'all' && (
                      <span className="text-sm font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 capitalize">
                        {selectedCategory}
                      </span>
                    )}
                  </h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Search, filter, and organize your watchlist and reading backlog
                  </p>
                </div>

                <Button
                  id="queue-add-btn"
                  variant="primary"
                  size="sm"
                  onClick={() => setIsAddModalOpen(true)}
                  icon={Plus}
                >
                  Add Item
                </Button>
              </div>

              {/* Filter & Search Bar */}
              <FilterBar
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                selectedCategory={selectedCategory}
                setSelectedCategory={setSelectedCategory}
                statusFilter={statusFilter}
                setStatusFilter={setStatusFilter}
                priorityFilter={priorityFilter}
                setPriorityFilter={setPriorityFilter}
                sortBy={sortBy}
                setSortBy={setSortBy}
                viewMode={viewMode}
                setViewMode={setViewMode}
                totalFiltered={filteredItems.length}
                totalItems={items.length}
              />

              {/* Items Display: Grid or List */}
              {filteredItems.length > 0 ? (
                viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {filteredItems.map((item) => (
                      <ItemCard
                        key={item.id}
                        item={item}
                        onSelect={(item) => setSelectedItem(item)}
                        onStatusChange={handleStatusChange}
                        onSelectTag={handleSelectTag}
                        activeTag={searchQuery}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredItems.map((item) => (
                      <ItemListItem
                        key={item.id}
                        item={item}
                        onSelect={(item) => setSelectedItem(item)}
                        onStatusChange={handleStatusChange}
                        onSelectTag={handleSelectTag}
                        activeTag={searchQuery}
                      />
                    ))}
                  </div>
                )
              ) : (
                /* Empty State */
                <div className="p-12 text-center rounded-3xl bg-zinc-900/40 border border-zinc-800/80 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-zinc-800/80 text-zinc-400 flex items-center justify-center mx-auto border border-zinc-700/60">
                    <FilterX className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-zinc-100">No items match your criteria</h3>
                    <p className="text-xs text-zinc-400 max-w-sm mx-auto mt-1">
                      Try resetting your search query or filters, or add a new item directly to your queue.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory('all');
                        setStatusFilter('all');
                        setPriorityFilter('all');
                      }}
                    >
                      Clear Filters
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setIsAddModalOpen(true)}
                      icon={Plus}
                    >
                      Add New Item
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      )}
      </div>

      {/* Item Details Modal */}
      <ItemDetailModal
        item={selectedItem}
        isOpen={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        onStatusChange={handleStatusChange}
        onUpdateItem={handleUpdateItem}
        onDeleteItem={handleDeleteItem}
        onSelectTag={handleSelectTag}
        activeTag={searchQuery}
      />

      {/* Add Item Modal */}
      {isAddModalOpen && (
        <AddItemModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onAddItem={handleAddItem}
          defaultType={
            currentView === 'queue' && selectedCategory !== 'all'
              ? selectedCategory
              : 'movie'
          }
        />
      )}

      {/* Authentication Modal */}
      <AuthModal
        key={authModalMode}
        isOpen={isAuthModalOpen}
        onClose={(didAuthenticate) => {
          setIsAuthModalOpen(false);
          if (!didAuthenticate) {
            setPendingItem(null);
            setAuthPrompt('');
          }
        }}
        initialMode={authModalMode}
        promptMessage={authPrompt}
      />

      {/* Deferred Save Confirmation Toast */}
      {toastMessage && (
        <div
          id="deferred-save-toast"
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-zinc-900 border border-emerald-500/30 text-xs font-medium text-zinc-100 shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Keyboard Shortcuts Help Overlay — press ? to open */}
      <KeyboardShortcutsOverlay
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />
    </div>
  );
}