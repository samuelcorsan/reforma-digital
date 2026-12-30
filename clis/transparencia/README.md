# transparencia-cli y la reutilización de los datos del Portal de la Transparencia

## Finalidad

`transparencia-cli` es una herramienta de línea de comandos y un servidor MCP de solo lectura
para consultar el Portal de la Transparencia de la Administración General del Estado: cuatro
categorías de publicidad activa y las Relaciones de Puestos de Trabajo (RPT).

## Condiciones de reutilización

- Origen de los datos: Portal de la Transparencia de la Administración General del Estado
- Condiciones: <https://transparencia.gob.es/utilidades/aviso-legal/reutilizacion>
- Se permite la reutilización con fines comerciales y no comerciales si se cita la fuente y
  la fecha de la última actualización, y si no se desnaturaliza la información.
- El Portal no participa en este proyecto, ni lo patrocina ni lo apoya.

## Consultas disponibles

- `salaries`: retribuciones brutas anuales de los altos cargos, por puesto y sin nombres.
- `agreements`: convenios y encomiendas de gestión, vigentes o no.
- `revolving-door` y `severance`: actividad privada e indemnizaciones tras el cese.
- `categories` y `ministries`: totales actuales y valores del filtro por departamento.
- `rpt search`, `rpt post`, `rpt vacancies` y `rpt stats`: búsqueda, ficha y recuentos de más
  de 266.000 puestos de personal funcionario y laboral.
- `rpt keys` y `rpt info`: significado de las claves y libros XLSX vigentes.

El servidor (`transparencia mcp`) ofrece ocho herramientas: `transparencia_salaries`,
`transparencia_agreements`, `transparencia_revolving_door`, `transparencia_severance`,
`transparencia_rpt_search_posts`, `transparencia_rpt_get_post`,
`transparencia_rpt_vacancy_summary` y `transparencia_rpt_explain_key`.

## Advertencias sobre los datos

- **Límite de 2.000 filas** en publicidad activa: el Portal recorta sin avisar las
  exportaciones más largas. Un resultado con `truncated: true` está incompleto y no sirve para
  contar, sumar ni ordenar; `portal_total` indica el total real.
- **El estado `V` de un puesto no es una oferta de empleo.** Según el Portal, «no se corresponde
  estrictamente con situaciones jurídicas», y el puesto puede estar ya comprometido.
- **Fechas**: el estado de los puestos no se actualiza entre dos publicaciones trimestrales.
- **Departamentos**: el filtro de publicidad activa omite los pocos registros sin departamento
  actual o antecesor. En las RPT, las agencias figuran separadas de su ministerio.
- **Valores ausentes o ilegibles**: se devuelven como `null`, nunca como cero.

## Uso responsable

La herramienta no cruza categorías por persona, y no debe emplearse para elaborar perfiles
individuales. Las respuestas se conservan en memoria y no se escribe nada en disco. La variable
`TRANSPARENCIA_BASE_URL` solo admite direcciones de bucle local para pruebas.

## Al mover upstream/

Revise que `internal/mcp/`, `internal/portal/` e `internal/rpt/` sigan siendo de solo lectura,
sin cruce de categorías por persona, y que `go.mod` siga con 0 dependencias externas.
Configuración MCP: `{"command": "transparencia", "args": ["mcp"]}`.

## Licencia del software

El código se distribuye bajo licencia MIT, que no modifica las condiciones de los datos.
