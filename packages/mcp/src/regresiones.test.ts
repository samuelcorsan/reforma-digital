// @vitest-environment node
// Regresiones de datos incorrectos: respuestas incompletas o ambiguas de la fuente que antes se
// presentaban al usuario como datos válidos. Sin red.
import { describe, expect, it, vi } from 'vitest';
import { indiceNorma } from './boe';
import { datosTabla as datosTablaEustat } from './eustat';
import { datosSerie } from './ine';

describe('respuestas incompletas de la fuente', () => {
  it('no presenta un índice vacío del BOE como una norma sin artículos', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (url) => {
      const path = url instanceof Request ? url.url : url.toString();
      if (path.includes('/metadatos'))
        return Response.json({
          data: [{ titulo: 'Ley', url_html_consolidada: 'https://boe' }],
        });
      return Response.json({ data: [] });
    });
    await expect(indiceNorma(fetchImpl, 'BOE-A-2015-11430')).rejects.toThrow(
      'El BOE no ha devuelto el índice de BOE-A-2015-11430',
    );
  });

  it('conserva los datos del INE si los metadatos de la serie no encajan', async () => {
    const api = vi.fn<typeof fetch>(async (url) => {
      const path = url instanceof Request ? url.url : url.toString();
      if (path.includes('/DATOS_SERIE/'))
        return Response.json({
          COD: 'IPC251856',
          Nombre: 'Nacional. Índice general. Variación anual. ',
          Data: [
            { Fecha: '2025-12-01T00:00:00.000+01:00', Anyo: 2025, T3_Periodo: 'M12', Valor: 2.9 },
          ],
        });
      // 200 con JSON válido, pero sin la publicación que la comprobación necesita.
      return Response.json({ Operacion: { Codigo: 'IPC' } });
    });
    expect(await datosSerie(api, 'IPC251856', 1)).toMatchObject({
      aviso: expect.stringContaining('No se ha podido comprobar'),
      datos: [{ periodo: '2025M12', valor: 2.9 }],
    });
  });

  it('etiqueta cada medida del Eustat cuando la dimensión de contenido tiene varios valores', async () => {
    const meta = {
      title: 'IPC por medida y mes',
      variables: [
        {
          code: 'ContentsCode',
          text: 'medida',
          values: ['V1', 'V2'],
          valueTexts: ['Índice', 'Variación'],
        },
        {
          code: 'periodo',
          text: 'periodo',
          values: ['202609', '202610'],
          valueTexts: ['2026-09', '2026-10'],
          time: true,
        },
      ],
    };
    const tabla = {
      label: 'IPC',
      id: ['ContentsCode', 'periodo'],
      size: [2, 2],
      value: [4.6, 4.8, 100, 200],
      role: { time: ['periodo'], metric: ['ContentsCode'] },
      dimension: {
        ContentsCode: {
          category: { index: { V1: 0, V2: 1 }, label: { V1: 'Índice', V2: 'Variación' } },
        },
        periodo: {
          category: {
            index: { '202609': 0, '202610': 1 },
            label: { '202609': '2026-09', '202610': '2026-10' },
          },
        },
      },
    };
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(meta))
      .mockResolvedValueOnce(Response.json(tabla));
    expect((await datosTablaEustat(fetchImpl, 'PX_ipc.px', 2)).series).toEqual([
      {
        nombre: 'Índice',
        datos: [
          { periodo: '2026-10', valor: 4.8 },
          { periodo: '2026-09', valor: 4.6 },
        ],
      },
      {
        nombre: 'Variación',
        datos: [
          { periodo: '2026-10', valor: 200 },
          { periodo: '2026-09', valor: 100 },
        ],
      },
    ]);
  });
});
