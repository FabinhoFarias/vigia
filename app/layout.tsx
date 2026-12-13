import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LegacyTokenCleanup } from "@/app/auth/legacy-token-cleanup";
import "./globals.css";

export const metadata: Metadata = {
  title: "VIGIA+ | Vigilância e alerta precoce",
  description:
    "Plataforma de monitoramento territorial, Saúde Única e alerta antecipado de arboviroses.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="flex flex-col ">
        <LegacyTokenCleanup />
        {children}
      </body>
    </html>
  );
}
