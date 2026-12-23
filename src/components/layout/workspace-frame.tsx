"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { SidebarSimple } from "@phosphor-icons/react/dist/ssr";
import { Sidebar } from "@/components/sidebar/sidebar";
import type { SidebarUser } from "@/components/sidebar/account-menu";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const SIDEBAR_STORAGE_KEY = "syncora.sidebar.collapsed";
const collapsedListeners = new Set<() => void>();

function subscribeCollapsed(listener: () => void) {
  collapsedListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    collapsedListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getCollapsedSnapshot(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getCollapsedServerSnapshot(): boolean {
  return false;
}

function persistCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // Storage can be unavailable in private or restricted contexts.
  }
  for (const listener of collapsedListeners) listener();
}

interface WorkspaceChromeValue {
  sidebarCollapsed: boolean;
  openSidebar: () => void;
  collapseSidebar: () => void;
}

const WorkspaceChromeContext = createContext<WorkspaceChromeValue | null>(null);

function useWorkspaceChrome(): WorkspaceChromeValue {
  const value = useContext(WorkspaceChromeContext);
  if (!value) {
    throw new Error(
      "WorkspaceSidebarTrigger must be used inside WorkspaceFrame"
    );
  }
  return value;
}

/**
 * Sidebar toggle used in workspace top bars. It opens the mobile sheet on
 * small screens and restores a collapsed desktop sidebar on larger ones.
 */
export function WorkspaceSidebarTrigger({ className }: { className?: string }) {
  const { sidebarCollapsed, openSidebar } = useWorkspaceChrome();

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Open sidebar"
      onClick={openSidebar}
      className={cn(
        "size-8 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
        !sidebarCollapsed && "md:hidden",
        className
      )}
    >
      <SidebarSimple className="size-[18px]" />
    </Button>
  );
}

function MobileSidebar({
  workspaceId,
  user,
  open,
  onOpenChange,
}: {
  workspaceId: string;
  user: SidebarUser;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-[280px] gap-0 border-r border-sidebar-border bg-sidebar p-0 sm:max-w-[280px]"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Navigation</SheetTitle>
          <SheetDescription>Pages in this workspace</SheetDescription>
        </SheetHeader>
        <Sidebar
          workspaceId={workspaceId}
          user={user}
          className="max-w-none border-r-0 [&>div:first-child]:pr-11"
          onNavigate={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
}

/**
 * Workspace chrome: desktop sidebar, mobile sidebar sheet, skip link and the
 * main content landmark shared by the workspace and page routes.
 */
export function WorkspaceFrame({
  workspaceId,
  user,
  children,
}: {
  workspaceId: string;
  user: SidebarUser;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const sidebarCollapsed = useSyncExternalStore(
    subscribeCollapsed,
    getCollapsedSnapshot,
    getCollapsedServerSnapshot
  );

  const updateCollapsed = useCallback((collapsed: boolean) => {
    persistCollapsed(collapsed);
  }, []);

  const openSidebar = useCallback(() => {
    const isDesktop =
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 768px)").matches;
    if (isDesktop) {
      updateCollapsed(false);
    } else {
      setMobileOpen(true);
    }
  }, [updateCollapsed]);

  const collapseSidebar = useCallback(() => {
    updateCollapsed(true);
  }, [updateCollapsed]);

  const chrome = useMemo<WorkspaceChromeValue>(
    () => ({ sidebarCollapsed, openSidebar, collapseSidebar }),
    [sidebarCollapsed, openSidebar, collapseSidebar]
  );

  return (
    <WorkspaceChromeContext.Provider value={chrome}>
      <div className="flex h-svh w-full overflow-hidden bg-background">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Skip to content
        </a>

        <div
          className={cn(
            "hidden shrink-0 overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] md:block",
            sidebarCollapsed ? "md:w-0" : "md:w-[260px]"
          )}
        >
          <div className="h-full w-[260px]" inert={sidebarCollapsed}>
            <Sidebar
              workspaceId={workspaceId}
              user={user}
              className="w-[260px] max-w-none border-r border-sidebar-border"
              onCollapse={collapseSidebar}
            />
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <MobileSidebar
            workspaceId={workspaceId}
            user={user}
            open={mobileOpen}
            onOpenChange={setMobileOpen}
          />
          <main
            id="main-content"
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          >
            {children}
          </main>
        </div>
      </div>
    </WorkspaceChromeContext.Provider>
  );
}
