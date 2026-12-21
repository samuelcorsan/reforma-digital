import { project } from '@reforma-digital/municipios/project';
import { Exit } from '../../exit';

export function Portal({ municipio, origen }: { municipio: string; origen: string }) {
  return (
    <div data-line="">
      <strong>{project(municipio, origen).name}</strong>
      <Exit municipio={municipio} />
    </div>
  );
}
