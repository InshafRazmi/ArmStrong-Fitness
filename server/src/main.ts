import pg from "pg";
import { runtimeConfig } from "./config.ts";
import { createApp } from "./app.ts";
import { createVerifier } from "./auth.ts";
import { GymService } from "./business-service.ts";
import { databaseOptions, databaseFailure } from "./database.ts";
import { verifyBusinessReadiness } from "./business-readiness.ts";
import { WebService } from './web-service.ts';
import { verifyWebReadiness } from './web-readiness.ts';
let pool: InstanceType<typeof pg.Pool> | undefined;
let app: ReturnType<typeof createApp> | undefined;
try {
  const c = runtimeConfig();
  pool = new pg.Pool({ ...databaseOptions(c.databaseUrl), max: 10 });
  pool.on("error", (error: unknown) =>
    console.error(databaseFailure(error, "Idle database connection")),
  );
  app = createApp(
    new GymService(pool, c.automaticEnrollment),
    createVerifier(c.supabaseUrl, c.publishableKey),
    c.webOrigins.length ? {service:new WebService(pool),origins:c.webOrigins} : undefined,
  );

  await pool.query("SELECT 1");
  await verifyBusinessReadiness(pool);
  if(c.webOrigins.length)await verifyWebReadiness(pool);
  if (c.automaticEnrollment) {
    const permission = await pool.query("SELECT has_function_privilege(current_user,'armstrong.enroll_desktop(uuid,uuid,text)','EXECUTE') AS allowed, to_regclass('armstrong.production_reset_devices') IS NOT NULL AS reset_ready");
    if (permission.rows[0]?.allowed !== true || permission.rows[0]?.reset_ready !== true) throw new Error('Automatic device enrollment schema or runtime permission is missing');
  }
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, async () => {
      try {
        await app!.close();
        await pool!.end();
      } catch (error) {
        console.error(databaseFailure(error, "API shutdown"));
        process.exitCode = 1;
      }
    });
  await app.listen({ host: c.host, port: c.port });
} catch (error) {
  console.error(databaseFailure(error, "API startup"));
  if (app) {
    try {
      await app.close();
    } catch {}
  }
  if (pool) {
    try {
      await pool.end();
    } catch {}
  }
  process.exitCode = 1;
}
