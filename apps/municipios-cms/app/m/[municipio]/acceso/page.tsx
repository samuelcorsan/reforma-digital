import { project } from '@reforma-digital/municipios/project';
import { inPortal, type PortalParams } from '../../../../session';
import Login from './login';

export default async function Access({ params }: PortalParams) {
  const { municipio } = await params;
  const name = await inPortal(municipio, async (_, origin) => project(municipio, origin).name);
  return <Login municipio={municipio} name={name} />;
}
