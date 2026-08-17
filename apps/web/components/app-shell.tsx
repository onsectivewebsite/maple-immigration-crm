'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Building2,
  CalendarClock,
  CheckSquare,
  FileSignature,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  PhoneCall,
  Settings,
  Users,
  Workflow as WorkflowIcon,
  X,
} from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { Button, Spinner } from '@/components/ui';
import { cn, initials } from '@/lib/utils';
import type { Role } from '@/lib/types';

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: Role[];
  primary?: boolean;
}

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, primary: true },
  { href: '/leads', label: 'Leads', icon: Users, primary: true },
  { href: '/cases', label: 'Cases', icon: FolderOpen, primary: true },
  { href: '/tasks', label: 'Tasks', icon: CheckSquare, primary: true },
  { href: '/calls', label: 'Calls', icon: PhoneCall },
  { href: '/appointments', label: 'Consultations', icon: CalendarClock },
  { href: '/retainers', label: 'Retainers', icon: FileSignature },
  {
    href: '/workflows',
    label: 'Automations',
    icon: WorkflowIcon,
    roles: ['FIRM_OWNER', 'LAWYER', 'CONSULTANT', 'CASE_MANAGER'],
  },
  { href: '/settings', label: 'Settings', icon: Settings, roles: ['FIRM_OWNER', 'LAWYER'] },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
    if (!loading && user?.role === 'CLIENT') {
      router.replace('/portal');
    }
  }, [user, loading, router]);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const visible = NAV.filter((item) => !item.roles || item.roles.includes(user.role));
  const mobileTabs = visible.filter((item) => item.primary);

  return (
    <div className="min-h-screen bg-muted/30">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-background lg:flex">
        <div className="flex h-14 items-center gap-2 border-b px-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
            M
          </span>
          <span className="truncate text-sm font-semibold">{user.tenant?.name ?? 'Maple CRM'}</span>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {visible.map((item) => (
            <NavLink key={item.href} item={item} active={pathname.startsWith(item.href)} />
          ))}
        </nav>
        <div className="border-t p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-xs font-semibold">
              {initials(user.firstName, user.lastName)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {user.firstName} {user.lastName}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {user.role.replaceAll('_', ' ').toLowerCase()}
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" className="w-full" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background px-4 lg:hidden">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
            M
          </span>
          <span className="truncate text-sm font-semibold">{user.tenant?.name ?? 'Maple CRM'}</span>
        </div>
        <Button variant="ghost" size="icon" aria-label="Menu" onClick={() => setMenuOpen(true)}>
          <Menu className="h-5 w-5" />
        </Button>
      </header>

      {menuOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="ml-auto flex h-full w-72 flex-col bg-background"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex h-14 items-center justify-between border-b px-4">
              <span className="text-sm font-semibold">Menu</span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close menu"
                onClick={() => setMenuOpen(false)}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {visible.map((item) => (
                <NavLink key={item.href} item={item} active={pathname.startsWith(item.href)} />
              ))}
            </nav>
            <div className="border-t p-3">
              <Button variant="outline" className="w-full" onClick={() => void logout()}>
                <LogOut className="h-4 w-4" /> Sign out
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <main className="px-4 pb-24 pt-4 sm:px-6 lg:ml-60 lg:pb-10 lg:pt-6">{children}</main>

      {/* Mobile bottom tabs */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t bg-background lg:hidden">
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center gap-1 py-2 text-xs',
                active ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              <Icon className="h-5 w-5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={cn(
        'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium',
        active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent',
      )}
    >
      <Icon className="h-4 w-4" />
      {item.label}
    </Link>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold sm:text-2xl">
          <Building2 className="hidden h-5 w-5 text-muted-foreground sm:block" />
          {title}
        </h1>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
