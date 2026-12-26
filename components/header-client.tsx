"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileText,
  LayoutDashboard,
  List,
  LogIn,
  Map,
  Plus,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HowToUseDialog } from "@/components/how-to-use-dialog"
import { ContactsDialog } from "@/components/contacts-dialog";
import { BotonDonarEncabezado } from "@/components/donaciones/invitacion-donar";
import { needsPasswordSetup } from "@/lib/authz/guest-account";
import { esRutaDePanel, muestraEncabezadoSuperior } from "@/lib/routes/encabezado";

interface HeaderClientProps {
  user: User | null | undefined;
}

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

/** Último destino de la barra: visitantes inician sesión, invitados ven sus reportes y cuentas su perfil. */
function getAccountNavItem(user: User | null | undefined): NavItem {
  if (!user) {
    return { href: "/auth", label: "Ingresar", icon: LogIn };
  }

  // Los invitados y quienes aún deben crear su contraseña van a «Mis reportes».
  if (user.is_anonymous || needsPasswordSetup(user)) {
    return { href: "/mis-reportes", label: "Mis reportes", icon: FileText };
  }

  return { href: "/dashboard", label: "Cuenta", icon: LayoutDashboard };
}

/**
 * Renderiza la navegación global y ajusta las acciones del encabezado según la ruta.
 *
 * @param props.user - Usuario de la sesión; define el último destino de la barra inferior.
 * @returns El encabezado superior y la barra inferior de vidrio cuando la ruta los muestra.
 */
export function HeaderClient({ user }: HeaderClientProps) {
  const pathname = usePathname();
  const bottomItems: NavItem[] = [
    { href: "/mapa", label: "Mapa", icon: Map },
    { href: "/reportes", label: "Reportes", icon: List },
    { href: "/crear", label: "Crear", icon: Plus },
    { href: "/comunidad", label: "Comunidad", icon: Users },
    getAccountNavItem(user),
  ];
  const itemCrear = bottomItems.find((item) => item.href === "/crear")!;
  const itemsCapsula = bottomItems.filter((item) => item.href !== "/crear");

  const muestraBarraInferior = !esRutaDePanel(pathname) && pathname !== "/";
  const showTopHeader = muestraEncabezadoSuperior(pathname);
  const esRutaDeMapa = pathname === "/mapa" || pathname.startsWith("/mapa/");

  /** Indica si un destino de la barra corresponde a la ruta actual. */
  const isActive = (href: string) => {
    if (href === "/mapa") return pathname === "/" || pathname.startsWith("/mapa");
    if (href === "/reportes") return pathname.startsWith("/reportes") && !pathname.startsWith("/reportes/nuevo");
    if (href === "/crear") return pathname === "/crear" || pathname.startsWith("/reportes/nuevo");
    if (href === "/dashboard") return pathname.startsWith("/dashboard");
    if (href === "/auth") return pathname.startsWith("/auth");
    if (href === "/mis-reportes") return pathname.startsWith("/mis-reportes");
    return pathname === href;
  };
  const indiceActivo = itemsCapsula.findIndex((item) => isActive(item.href));
  const IconoCrear = itemCrear.icon;

  return (
    <>
      {showTopHeader && <div className="h-[calc(3.75rem+env(safe-area-inset-top))] shrink-0 sm:h-[calc(4.75rem+env(safe-area-inset-top))]" aria-hidden="true" />}
      {showTopHeader && (
        <header className="app-header fixed inset-x-0 top-0 z-40 flex min-h-[3.75rem] items-center justify-center bg-transparent px-4 pt-[env(safe-area-inset-top)] sm:min-h-[4.75rem] sm:px-6">
          <Link href="/" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-secondary" aria-label="Reporty, ir al inicio">
            <Image
              src="/logos/logoSinBg.png"
              alt="Reporty"
              width={136}
              height={34}
              className="h-7 w-auto object-contain sm:h-10"
              priority
            />
          </Link>
          <div className="absolute left-2 top-1/2 -translate-y-1/2 sm:left-6">
            <BotonDonarEncabezado actual={pathname.startsWith("/donar")} />
          </div>
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1 sm:right-6 sm:gap-2">
            <ContactsDialog />
            <HowToUseDialog />
          </div>
        </header>
      )}
      {muestraBarraInferior && !esRutaDeMapa && <div aria-hidden="true" className="difuminado-barra" />}
      {muestraBarraInferior && (
        <nav
          aria-label="Navegación principal"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex justify-center px-3 max-[359px]:px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <div className="pointer-events-none flex w-full max-w-[30rem] items-end gap-2 max-[359px]:gap-1">
            <div className="vidrio-liquido pointer-events-auto relative flex h-16 min-w-0 flex-1 items-stretch rounded-full border p-1">
              {indiceActivo >= 0 && (
                <span
                  aria-hidden="true"
                  data-pastilla-nav=""
                  className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/4)] rounded-full bg-[color-mix(in_oklab,var(--foreground)_10%,transparent)] motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ transform: `translateX(${indiceActivo * 100}%)` }}
                />
              )}
              {itemsCapsula.map(({ href, label, icon: Icon }) => {
                const active = isActive(href);

                return (
                  <Link
                    key={label}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    aria-label={label}
                    className="nav-enlace-vidrio relative z-[1] flex min-h-11 min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-0.5 rounded-full px-0 text-center text-[11px] font-semibold leading-[1.05] tracking-[-0.01em] max-[359px]:text-[10px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                  >
                    <Icon className="size-5 shrink-0" aria-hidden="true" />
                    <span className="max-w-full">{label}</span>
                  </Link>
                );
              })}
            </div>
            <Link
              href={itemCrear.href}
              aria-current={isActive(itemCrear.href) ? "page" : undefined}
              aria-label={itemCrear.label}
              className={cn(
                buttonVariants({ variant: "default", size: "icon-xl" }),
                "boton-crear-nav pointer-events-auto flex size-16 shrink-0 flex-col gap-px p-0 text-[11px] font-semibold leading-[1.1] text-primary-foreground",
              )}
            >
              <IconoCrear className="size-5.5 shrink-0" aria-hidden="true" />
              <span>{itemCrear.label}</span>
            </Link>
          </div>
        </nav>
      )}
    </>
  );
}
