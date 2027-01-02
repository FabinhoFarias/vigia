"use client";

import { browserApi } from "@/app/api/browser-services";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { CSSProperties } from "react";
import {
  brandPrimaryContrastMode,
  sanitizeBrandPrimaryColor,
} from "@/app/api/contracts";

import { DashboardHeader } from "@/components/dashboard-header";
import { RoleProvider } from "@/components/identidade/rbac-context";
import { RouteAccess } from "@/components/identidade/route-access";
import { DashboardSidebar } from "@/components/dashboard-sidebar";
import {
  canAccessPath,
  getRoleHomeRoute,
  type Role,
} from "@/app/shared/identidade/permissions";
import { navigationItems } from "@/app/shared/plataforma/navigation";

export function dashboardBrandStyle(value: unknown): CSSProperties {
  return {
    "--brand-primary": sanitizeBrandPrimaryColor(value),
  } as CSSProperties;
}

export function DashboardShell({
  children,
  initialRole = "GESTOR",
  userName,
  userEmail,
  municipalityName,
  municipalityId,
  brandPrimaryColor,
  allowDemoRoleSelection = false,
}: {
  children: React.ReactNode;
  initialRole?: Role;
  userName: string;
  userEmail: string;
  municipalityName?: string;
  municipalityId?: string;
  brandPrimaryColor?: string | null;
  allowDemoRoleSelection?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [role, setRole] = useState<Role>(initialRole);
  const safeBrandPrimaryColor = sanitizeBrandPrimaryColor(brandPrimaryColor);
  const brandContrastMode = brandPrimaryContrastMode(safeBrandPrimaryColor);
  const allowedNavigation = navigationItems.filter((item) =>
    canAccessPath(role, item.href),
  );

  const handleLogout = async () => {
    await browserApi.logout();
    window.location.replace("/login?sessao=encerrada");
  };
  const handleRoleChange = async (nextRole: Role) => {
    if (!allowDemoRoleSelection) return;
    if (nextRole === role) return;
    await browserApi.switchRole(nextRole);

    setRole(nextRole);
    // Cada perfil começa em uma tela compatível com suas permissões.
    // Isso evita deixar a demonstração em uma rota que geraria o aviso de acesso restrito.
    const home = getRoleHomeRoute(nextRole);
    if (pathname !== home) router.replace(home);
  };
  const expandSidebar = () => setSidebarExpanded(true);
  const collapseSidebar = () => setSidebarExpanded(false);

  return (
    <div
      className={`dashboard-brand-surface dashboard-brand-contrast-${brandContrastMode} min-h-[100dvh] bg-transparent text-slate-900 md:flex`}
      style={dashboardBrandStyle(safeBrandPrimaryColor)}
    >
      <DashboardSidebar
        pathname={pathname}
        items={allowedNavigation}
        expanded={sidebarExpanded}
        onMouseEnter={expandSidebar}
        onMouseLeave={collapseSidebar}
      />

      <div className="min-w-0 flex-1">
        <DashboardHeader
          role={role}
          userName={userName}
          userEmail={userEmail}
          municipalityName={municipalityName}
          municipalityId={municipalityId}
          allowDemoRoleSelection={allowDemoRoleSelection}
          onRoleChange={handleRoleChange}
          onLogout={handleLogout}
        />

        <main className="w-full min-w-0 px-3 pb-24 pt-4 sm:px-6 sm:py-6 sm:pb-6">
          <RoleProvider role={role}>
            <RouteAccess>
              <div className="w-full min-w-0">{children}</div>
            </RouteAccess>
          </RoleProvider>
        </main>
      </div>
    </div>
  );
}
