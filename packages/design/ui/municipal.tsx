import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight';
import { BankIcon } from '@phosphor-icons/react/dist/ssr/Bank';
import { BriefcaseIcon } from '@phosphor-icons/react/dist/ssr/Briefcase';
import { CalendarDotsIcon } from '@phosphor-icons/react/dist/ssr/CalendarDots';
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr/CaretDown';
import { FileTextIcon } from '@phosphor-icons/react/dist/ssr/FileText';
import { FolderOpenIcon } from '@phosphor-icons/react/dist/ssr/FolderOpen';
import { MapTrifoldIcon } from '@phosphor-icons/react/dist/ssr/MapTrifold';
import { MegaphoneSimpleIcon } from '@phosphor-icons/react/dist/ssr/MegaphoneSimple';
import { NotePencilIcon } from '@phosphor-icons/react/dist/ssr/NotePencil';
import { PhoneIcon } from '@phosphor-icons/react/dist/ssr/Phone';
import { PlayIcon } from '@phosphor-icons/react/dist/ssr/Play';
import { UsersIcon } from '@phosphor-icons/react/dist/ssr/Users';
import type { ReactNode } from 'react';

const symbols = {
  calendario: CalendarDotsIcon,
  edificio: BankIcon,
  documento: FileTextIcon,
  carpeta: FolderOpenIcon,
  aviso: MegaphoneSimpleIcon,
  mapa: MapTrifoldIcon,
  telefono: PhoneIcon,
  personas: UsersIcon,
  empleo: BriefcaseIcon,
  tramite: NotePencilIcon,
};

export function Acceso({
  icon,
  href,
  external,
  document,
  children,
}: {
  icon?: keyof typeof symbols | null;
  href: string;
  external?: boolean;
  document?: boolean;
  children: ReactNode;
}) {
  const Symbol = icon ? symbols[icon] : document ? FileTextIcon : null;
  return (
    <a data-slot="municipal-link" href={href} data-document={document || undefined}>
      {Symbol && <Symbol aria-hidden size={24} weight="duotone" />}
      <span>
        {children}
        {external && <ArrowUpRightIcon aria-hidden size={18} />}
      </span>
    </a>
  );
}
export function Video({ id, href, title }: { id: string; href: string; title: string }) {
  return (
    <details data-video={id}>
      <summary>
        {title}
        <PlayIcon size={20} aria-hidden />
      </summary>
      <button type="button" hidden>
        Cargar vídeo de YouTube
      </button>
      <Acceso href={href} external>
        Ver en YouTube
      </Acceso>
    </details>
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
export function Opcion({
  title,
  fact,
  children,
  expanded,
}: {
  title: string;
  fact?: string | null;
  children: ReactNode;
  expanded: boolean;
}) {
  return (
    <details data-slot="municipal-option" open={expanded}>
      <summary>
        <span>{title}</span>
        {fact && <strong>{fact}</strong>}
        <CaretDownIcon aria-hidden size={24} />
      </summary>
      <div>{children}</div>
    </details>
  );
}

export function Entrada({
  summary,
  id,
  href,
  title,
  date,
  children,
}: {
  summary: string;
  id?: string;
  href: string;
  title: string;
  date: string;
  children: ReactNode;
}) {
  return (
    <a id={id} href={href} data-slot="municipal-entry">
      <time dateTime={date}>{children}</time>
      <div>
        <span>{title}</span>
        <p>{summary}</p>
      </div>
    </a>
  );
}
