"use client";

import { useRouter } from "next/navigation";
import { CaretUpDown, GearSix, SignOut } from "@phosphor-icons/react/dist/ssr";
import { authClient } from "@/client/auth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface SidebarUser {
  name: string;
  email: string;
  image: string | null;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** Account trigger at the bottom of the sidebar, with settings and sign out. */
export function AccountMenu({
  user,
  onNavigate,
  className,
}: {
  user: SidebarUser;
  onNavigate?: () => void;
  className?: string;
}) {
  const router = useRouter();

  async function handleSignOut() {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`Account menu for ${user.name}`}
            className={cn(
              "flex h-9 min-w-0 flex-1 items-center gap-2 rounded-xl px-1.5 text-left text-[13px] transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none data-[popup-open]:bg-sidebar-accent md:h-8",
              className
            )}
          />
        }
      >
        <Avatar className="size-6">
          {user.image && <AvatarImage src={user.image} alt="" />}
          <AvatarFallback className="text-[10px]">
            {getInitials(user.name) || "U"}
          </AvatarFallback>
        </Avatar>
        <span className="min-w-0 flex-1 truncate font-medium">{user.name}</span>
        <CaretUpDown className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate font-normal">
            {user.email}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuItem
          onClick={() => {
            onNavigate?.();
            router.push("/settings");
          }}
        >
          <GearSix className="size-4" />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void handleSignOut()}>
          <SignOut className="size-4" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
