# Seguridad y privacidad

## Firewall de la web

La web (`apps/web`) está detrás del firewall de Vercel. Sus reglas viven en el proyecto de Vercel, no en este repositorio. No se copian aquí porque una copia deja de coincidir con la configuración real en cuanto alguien la cambia. Los umbrales y las condiciones exactas tampoco se publican.

- **Límite por IP.** Lo tienen los endpoints públicos que cuestan dinero o cargan una fuente externa: la API y las búsquedas del Congreso, los servidores MCP (una sola regla para `/mcp/*`, así que un servidor nuevo queda cubierto), el buscador de la biblioteca MCP, que llama a un modelo de pago, y `/api/eventos`. El límite no está en el código, así que un endpoint así no muestra nada si no tiene regla.
- **Sin desafío de bots.** La web es pública y la leen también agentes, clientes de la API y buscadores (las guías `.md` de `/developers`, la API del Congreso, `robots.txt`, `sitemap.xml`), así que Bot Protection está apagado y los bots de IA se registran, no se bloquean. Si vuelve un endpoint solo para navegadores, se protege con su propia regla y no con un desafío en todo el dominio. Una regla de bypass desactiva también las reglas que van detrás de ella, así que los límites van antes.
- **Cambios.** Un endpoint público nuevo que llame a un servicio de pago o a una fuente externa necesita su regla antes de mergear. Las reglas se consultan y se cambian con la CLI de Vercel, con acceso al proyecto: `vercel firewall rules list`, `rules add` o `rules update`, `vercel firewall diff` y `vercel firewall publish`. Publicar exige `--confirm-name` y que lo apruebe una persona; un agente prepara el cambio, pero no lo publica por su cuenta.

No incluyas sesiones, documentos personales, tokens reales o datos identificativos en issues, fixtures, logs ni capturas. Para un fallo de seguridad, utiliza el canal privado de reporte del repositorio cuando esté habilitado; evita publicar detalles que expongan datos de usuarios.

El registro de actividades de tratamiento del RGPD está en [docs/proteccion-de-datos.md](docs/proteccion-de-datos.md).

## Municipios

El CMS y PostgreSQL son privados. El servidor público solo recibe la publicación estática. Reserva el subdominio privado `cms.` de cada dominio municipal para su editor. El proxy solo debe aceptar hosts registrados y sustituir las cabeceras reenviadas. Las cuentas y las sesiones son municipales. El rol de aplicación comparte la base con aislamiento por filas. Reserva la conexión de propietario para preparar el esquema o restaurar. El volcado completo contiene datos de todos los municipios. La copia individual cifrada incluye credenciales locales en forma de hashes, cuentas y borradores. Trátala como confidencial, verifica su procedencia y entrega la clave por separado. Revisa antes de publicar los permisos de imagen, el contenido de documentos y los metadatos de los PDF. Nunca subas expedientes ni documentación privada. Para identificarse, firmar o registrar solicitudes se remite a la sede electrónica oficial. Consulta la [guía de operación](docs/municipios/README.md).
