import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Landmark,
  FileText,
  FolderOpen,
  Megaphone,
  Map,
  Phone,
  Users,
  BriefcaseBusiness,
  ClipboardList,
} from 'lucide-react';
import type { ReactNode } from 'react';

const symbols = {
  calendario: CalendarDays,
  edificio: Landmark,
  documento: FileText,
  carpeta: FolderOpen,
  aviso: Megaphone,
  mapa: Map,
  telefono: Phone,
  personas: Users,
  empleo: BriefcaseBusiness,
  tramite: ClipboardList,
};

export function Acceso({
  icon,
  href,
  children,
}: {
  icon?: keyof typeof symbols | null;
  href: string;
  children: ReactNode;
}) {
  const Symbol = icon ? symbols[icon] : null;
  const Arrow = href.startsWith('/') ? ArrowRight : ArrowUpRight;
  return (
    <a data-slot="municipal-link" href={href}>
      {Symbol && <Symbol aria-hidden size={24} strokeWidth={1.7} />}
      <span>{children}</span>
      <Arrow aria-hidden size={19} />
    </a>
  );
}
export function Aviso({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside data-slot="municipal-notice">
      <h2>{title}</h2>
      <p>{children}</p>
    </aside>
  );
}
export function Entrada({
  href,
  title,
  date,
  children,
}: {
  href: string;
  title: string;
  date: string;
  children: ReactNode;
}) {
  return (
    <a href={href} data-slot="municipal-entry">
      <time dateTime={date}>{children}</time>
      <span>{title}</span>
      <ArrowRight aria-hidden size={20} />
    </a>
  );
}
