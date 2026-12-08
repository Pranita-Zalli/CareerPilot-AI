import React, { useState, useRef, useEffect } from 'react';
import {
  LayoutDashboard,
  Search,
  FileCheck2,
  FilePenLine,
  Building2,
  MessagesSquare,
  Map,
  Briefcase,
  UserCircle,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Bell,
  Sparkles,
  LogOut,
  Sun,
  Moon,
  Compass,
  ChevronDown,
} from 'lucide-react';
import type {
  AppNotification,
  NavPage,
  ThemeMode,
  UserAccount,
  UserProfile,
} from '../types/career';

interface AppShellProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  user: UserAccount;
  profile: UserProfile;
  theme: ThemeMode;
  onQuickThemeToggle: () => void;
  notifications: AppNotification[];
  assistantOpen: boolean;
  onToggleAssistant: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'jobs', label: 'Smart Job Search', icon: Search },
  { id: 'resume-analyzer', label: 'Resume Analyzer', icon: FileCheck2 },
  { id: 'resume-builder', label: 'Resume Builder', icon: FilePenLine },
  { id: 'company-research', label: 'Company Research', icon: Building2 },
  { id: 'interview-prep', label: 'Interview Prep', icon: MessagesSquare },
  { id: 'career-roadmap', label: 'Career Roadmap', icon: Map },
  { id: 'job-management', label: 'Job Management', icon: Briefcase },
  { id: 'profile', label: 'Profile', icon: UserCircle },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function AppShell({
  activePage,
  onNavigate,
  user,
  profile,
  theme,
  onQuickThemeToggle,
  notifications,
  assistantOpen,
  onToggleAssistant,
  onSignOut,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0];
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  function selectPage(page: NavPage) {
    onNavigate(page);
    setMobileOpen(false);
  }

  return (
    <div className="min-h-screen flex bg-[#F6F7FC] dark:bg-[#0B1020] text-[#182238] dark:text-[#F4F6FF]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen bg-white dark:bg-[#131B2E] border-r border-[#E5E9F2] dark:border-white/10 transition-[width] duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[256px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#E5E9F2] dark:border-white/10">
          <button
            type="button"
            onClick={() => selectPage('dashboard')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-xl cp-btn-primary flex items-center justify-center text-white shrink-0">
              <Compass className="w-4 h-4" />
            </div>
            {!collapsed && (
              <span className="text-[15px] font-bold tracking-tight truncate">CareerPilot AI</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="p-1.5 rounded-lg text-[#66758D] dark:text-[#9AA8C0] hover:bg-[#EEF1F8] dark:hover:bg-[#1B2640] transition-colors cursor-pointer"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectPage(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#6653E8] dark:bg-[#7865F5] text-white'
                    : 'text-[#66758D] dark:text-[#9AA8C0] hover:bg-[#EEF1F8] dark:hover:bg-[#1B2640] hover:text-[#182238] dark:hover:text-[#F4F6FF]'
                } ${collapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E5E9F2] dark:border-white/10">
          <button
            type="button"
            onClick={onToggleAssistant}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
              assistantOpen
                ? 'cp-ai-accent text-white'
                : 'bg-[#EEF1F8] dark:bg-[#1B2640] text-[#182238] dark:text-[#F4F6FF] hover:border-[#7865F5]/40'
            } ${collapsed ? 'justify-center px-2' : ''}`}
            title="AI Career Assistant"
          >
            <Sparkles className="w-4 h-4 shrink-0 text-[#6653E8] dark:text-[#38D9F5]" />
            {!collapsed && <span className="truncate">AI Career Assistant</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] bg-white dark:bg-[#131B2E] h-full flex flex-col border-r border-[#E5E9F2] dark:border-white/10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[#E5E9F2] dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl cp-btn-primary flex items-center justify-center text-white">
                  <Compass className="w-4 h-4" />
                </div>
                <span className="text-[15px] font-bold">CareerPilot AI</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-2 rounded-lg text-[#66758D] dark:text-[#9AA8C0]"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectPage(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#6653E8] dark:bg-[#7865F5] text-white'
                        : 'text-[#66758D] dark:text-[#9AA8C0] hover:bg-[#EEF1F8] dark:hover:bg-[#1B2640]'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-[#F6F7FC]/90 dark:bg-[#0B1020]/90 backdrop-blur-md border-b border-[#E5E9F2] dark:border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl text-[#66758D] dark:text-[#9AA8C0] hover:bg-[#EEF1F8] dark:hover:bg-[#1B2640]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleAssistant}
              className={`inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-opacity cursor-pointer whitespace-nowrap ${
                assistantOpen
                  ? 'cp-ai-accent text-white'
                  : 'cp-btn-primary text-white hover:opacity-95'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">AI Assistant</span>
            </button>

            <button
              type="button"
              onClick={onQuickThemeToggle}
              className="p-2 rounded-xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF] transition-colors cursor-pointer"
              aria-label="Switch theme"
              title="Switch theme"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Notifications Popover */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF] transition-colors cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#7865F5] text-white text-[10px] font-mono tabular-nums flex items-center justify-center">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed left-3 right-3 top-[68px] w-auto sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 sm:max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 shadow-xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-[#E5E9F2] dark:border-white/10 flex items-center justify-between">
                    <span className="text-sm font-semibold">Notifications</span>
                    <span className="text-xs text-[#66758D] dark:text-[#9AA8C0] tabular-nums">
                      {notifications.length} active
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E5E9F2] dark:divide-white/10">
                    {notifications.length === 0 ? (
                      <div className="p-5 text-center text-xs text-[#66758D] dark:text-[#9AA8C0]">
                        No upcoming interview or follow-up alerts right now.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            selectPage(n.page);
                            setNotifOpen(false);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-[#F6F7FC] dark:hover:bg-[#1B2640] transition-colors cursor-pointer"
                        >
                          <p className="text-xs font-semibold text-[#182238] dark:text-[#F4F6FF]">
                            {n.title}
                          </p>
                          <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] mt-0.5 line-clamp-2">
                            {n.subtitle}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Menu */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 hover:border-[#7865F5]/40 transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg cp-btn-primary text-white text-xs font-bold flex items-center justify-center">
                  {initials || 'U'}
                </div>
                <span className="hidden md:inline text-xs font-semibold max-w-[110px] truncate">
                  {user.name}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#66758D] dark:text-[#9AA8C0]" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 shadow-xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-[#E5E9F2] dark:border-white/10">
                    <p className="text-sm font-semibold truncate">{user.name}</p>
                    <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] truncate">{user.email}</p>
                    {profile.target_role && (
                      <p className="text-xs text-[#6653E8] dark:text-[#A78BFA] mt-1 truncate">
                        {profile.target_role}
                      </p>
                    )}
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        selectPage('profile');
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium hover:bg-[#F6F7FC] dark:hover:bg-[#1B2640] cursor-pointer"
                    >
                      <UserCircle className="w-4 h-4 text-[#66758D] dark:text-[#9AA8C0]" />
                      <span>Career Profile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        selectPage('settings');
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium hover:bg-[#F6F7FC] dark:hover:bg-[#1B2640] cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-[#66758D] dark:text-[#9AA8C0]" />
                      <span>Settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onSignOut();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#D63354] dark:text-[#FF7185] hover:bg-[#FF7185]/10 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
