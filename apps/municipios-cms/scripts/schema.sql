-- La base de la primera versión solo admitía un municipio. Conserva sus claves e historial.
DO $$
DECLARE tabla text;
BEGIN
 -- El alta de otro portal solo necesita los permisos, sin bloquear tablas en uso.
 IF to_regclass('public.portales') IS NOT NULL THEN RETURN; END IF;

 IF to_regclass('public.instalacion') IS NOT NULL THEN
   IF NOT EXISTS (SELECT 1 FROM instalacion WHERE municipio=current_setting('app.municipio')) THEN
     RAISE EXCEPTION 'Migra primero el municipio de la instalación original';
   END IF;
   ALTER TABLE instalacion RENAME TO portales;
   ALTER TABLE portales DROP COLUMN unica, ADD PRIMARY KEY(municipio);
   ALTER TABLE portales ADD COLUMN origen text, ADD COLUMN dominio text UNIQUE,
     ADD COLUMN solicitada bigint NOT NULL DEFAULT 0, ADD COLUMN pendiente timestamptz;
   UPDATE portales SET origen=current_setting('app.origen'), dominio=current_setting('app.dominio'), pendiente=now();
   ALTER TABLE portales ALTER COLUMN origen SET NOT NULL, ALTER COLUMN dominio SET NOT NULL;
   ALTER TABLE revisiones ADD COLUMN municipio text NOT NULL DEFAULT current_setting('app.municipio') REFERENCES portales(municipio),
     DROP CONSTRAINT revisiones_pkey, ADD PRIMARY KEY(municipio,slug,version);
   ALTER TABLE archivos ADD COLUMN municipio text NOT NULL DEFAULT current_setting('app.municipio') REFERENCES portales(municipio),
     DROP CONSTRAINT archivos_pkey, ADD PRIMARY KEY(municipio,filename);
 ELSE
   CREATE TABLE portales (
    municipio text PRIMARY KEY, origen text NOT NULL, dominio text UNIQUE NOT NULL, generada jsonb,
    solicitada bigint NOT NULL DEFAULT 0, pendiente timestamptz
   );
   CREATE TABLE revisiones (
    municipio text NOT NULL DEFAULT current_setting('app.municipio') REFERENCES portales(municipio),
    slug text NOT NULL, version integer NOT NULL, action text NOT NULL CHECK(action IN ('borrador','publicar','retirar')),
    body jsonb NOT NULL, author text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(municipio,slug,version)
   );
   CREATE TABLE archivos (
    municipio text NOT NULL DEFAULT current_setting('app.municipio') REFERENCES portales(municipio),
    filename text NOT NULL, metadata jsonb NOT NULL, data bytea NOT NULL, created timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(municipio,filename)
   );
 END IF;
 CREATE INDEX por_publicar ON portales(pendiente) WHERE pendiente IS NOT NULL;
 FOREACH tabla IN ARRAY ARRAY['user','account','session','verification','rateLimit'] LOOP
   EXECUTE format('ALTER TABLE %I ADD COLUMN municipio text NOT NULL DEFAULT current_setting(''app.municipio'') REFERENCES portales(municipio)',tabla);
 END LOOP;
 ALTER TABLE "user" DROP CONSTRAINT IF EXISTS user_email_key;
 ALTER TABLE "rateLimit" DROP CONSTRAINT IF EXISTS "rateLimit_key_key";
 CREATE UNIQUE INDEX limite_municipal ON "rateLimit"(municipio,key);
 CREATE UNIQUE INDEX correo_municipal ON "user"(municipio,email);
 CREATE UNIQUE INDEX usuario_municipal ON "user"(municipio,id);
 FOREACH tabla IN ARRAY ARRAY['account','session'] LOOP
   EXECUTE format('ALTER TABLE %I ADD CONSTRAINT cuenta_municipal FOREIGN KEY(municipio,"userId") REFERENCES "user"(municipio,id) ON DELETE CASCADE',tabla);
 END LOOP;
 FOREACH tabla IN ARRAY ARRAY['revisiones','archivos','user','account','session','verification','rateLimit'] LOOP
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tabla);
   EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tabla);
   EXECUTE format('CREATE POLICY municipal ON %I USING (municipio=current_setting(''app.municipio'',true)) WITH CHECK (municipio=current_setting(''app.municipio'',true))',tabla);
 END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON "user","account","session","verification","rateLimit" TO municipios_app;
GRANT SELECT, INSERT ON revisiones, archivos TO municipios_app;
GRANT SELECT, UPDATE (solicitada,pendiente,generada) ON portales TO municipios_app;
