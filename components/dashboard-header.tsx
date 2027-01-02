"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, LogOut, PencilLine } from "lucide-react";
import Image from "next/image";
import { riskColors } from "@/components/territorios/risk-colors";
import { roleLabels, type Role } from "@/app/shared/identidade/permissions";
import { getRouteLabel } from "@/app/shared/plataforma/route-labels";

function ProfileActions({
  role,
  userName,
  onLogout,
}: {
  role: Role;
  userName: string;
  onLogout: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };

    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  const initials =
    userName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => Array.from(part)[0] ?? "")
      .join("")
      .toLocaleUpperCase("pt-BR") || "U";

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((open) => !open)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        aria-controls="profile-actions-panel"
        aria-label={`Abrir opções do perfil de ${userName}`}
        className="flex min-h-10 items-center gap-2 rounded-full p-0.5 text-left hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:rounded-lg sm:pl-2"
      >
        <span className="hidden min-w-0 text-right sm:block">
          <span className="block truncate text-xs font-semibold text-slate-900">
            {userName}
          </span>
          <span className="block text-[11px] text-slate-500">
            {roleLabels[role]}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-white text-xs font-bold text-brand-primary shadow-sm"
        >
          {initials}
        </span>
      </button>

      {menuOpen && (
        <>
          <ProfileActionsMenu
            id="profile-actions-panel"
            onLogout={() => {
              setMenuOpen(false);
              onLogout();
            }}
          />
        </>
      )}
    </div>
  );
}

export function ProfileActionsMenu({
  id,
  onLogout,
}: {
  id: string;
  onLogout: () => void;
}) {
  return (
    <section
      id={id}
      role="menu"
      aria-label="Opções do perfil"
      className="absolute right-0 top-12 z-[210] w-52 overflow-hidden rounded-lg border border-slate-200 bg-white p-1 shadow-xl"
    >
      <Link
        href="/perfil"
        role="menuitem"
        className="flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-primary"
      >
        <PencilLine className="h-4 w-4" aria-hidden="true" />
        Editar perfil
      </Link>
      <button
        type="button"
        role="menuitem"
        onClick={onLogout}
        className="flex min-h-10 w-full items-center gap-2 rounded-md px-3 text-left text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-primary"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        Sair da plataforma
      </button>
    </section>
  );
}

export function DashboardHeader({
  role,
  userName,
  onLogout,
}: {
  role: Role;
  userName: string;
  userEmail: string;
  municipalityName?: string;
  municipalityId?: string;
  allowDemoRoleSelection?: boolean;
  onRoleChange: (role: Role) => Promise<void>;
  onLogout: () => void;
}) {
  const [showNotifications, setShowNotifications] = useState(false);
  const pathname = usePathname() ?? "/";
  const title = getRouteLabel(pathname);
  return (
    <header className="sticky top-0 z-[300] flex h-16 items-center justify-between gap-3 border-b border-color-border bg-white px-3 sm:z-[100] sm:h-[clamp(4rem,8vh,5.5rem)] sm:max-h-[5.5rem] sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-slate-200 bg-white p-1 md:hidden">
          <Image
            src="/brandingPrefeioturaLagoaDeItaenga/logoQuadrada.png"
            alt="Prefeitura de Lagoa de Itaenga"
            width={44}
            height={44}
            className="h-full w-full rounded-full object-contain"
            style={{ width: "100%", height: "100%" }}
          />
        </div>
        <h1 className="min-w-0 truncate text-base font-bold text-slate-800 sm:text-[20px] md:text-[24px]">
          {title}
        </h1>
      </div>
      <div className="flex shrink-0 items-center gap-2 md:gap-4">
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowNotifications((visible) => !visible)}
            aria-expanded={showNotifications}
            aria-label="Abrir central de alertas críticos"
            className="relative grid h-10 w-10 place-items-center rounded-full border border-slate-300 bg-white text-slate-700 shadow-sm hover:border-brand-primary hover:text-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            <Bell className="h-5 w-5" aria-hidden="true" />
            <span
              className="absolute right-2 top-2 h-2 w-2 rounded-full"
              style={{ backgroundColor: riskColors.Crítico.foreground }}
            />
          </button>
          {showNotifications && (
            <section className="fixed left-3 right-3 top-18 z-200 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-12 sm:w-88 sm:max-h-none sm:overflow-visible">
              <h2 className="text-sm font-semibold text-slate-950">
                {role === "AGENTE_CAMPO"
                  ? "Alerta da microárea"
                  : "Alertas críticos"}
              </h2>
              <p className="mt-3 text-sm text-slate-700">
                Risco crítico · Centro
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Aumento projetado de notificações para a semana 42.
              </p>
            </section>
          )}
        </div>
        <ProfileActions role={role} userName={userName} onLogout={onLogout} />
      </div>
    </header>
  );
}
