import pg from 'pg';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { config } from '../src/config.ts';
import { checkPasswordAccount } from '../src/auth-check.ts';
import { authorizedDatabaseTls, databaseOptions, databaseFailure, sessionDatabaseUrl } from '../src/database.ts';
import { registerStandardAccount, RegistrationError } from '../src/registration.ts';

// Run in a controlled owner session. Never accepts a role, user UUID or password
// for the new account; Auth retains and verifies the person's own credentials.
let client: InstanceType<typeof pg.Client> | undefined;
try {
  const mode = process.argv[2];
  if (process.argv.length > 4 || !['check','apply'].includes(mode)) throw new RegistrationError('Use accounts:check or accounts:approve with an optional local account settings file');
  const local = parseEnv(readFileSync('.env','utf8'));
  const account = parseEnv(readFileSync(process.argv[3] || '.env.standard-account','utf8'));
  if (Object.keys(account).some(key=>!['STANDARD_ACCOUNT_EMAIL','STANDARD_ACCOUNT_NAME'].includes(key))) throw new RegistrationError('Account file may contain only STANDARD_ACCOUNT_EMAIL and STANDARD_ACCOUNT_NAME');
  const runtime = config(local);
  if (!decodeURIComponent(sessionDatabaseUrl(runtime.databaseUrl).username).startsWith('postgres.')) throw new RegistrationError('Account approval requires an owner connection; do not widen runtime permissions');
  if (local.AUTH_CHECK_EMAIL?.trim().toLowerCase() !== 'armstrong@gmail.com' || !local.AUTH_CHECK_PASSWORD) throw new RegistrationError('Configure the sole Administrator credentials locally; values withheld');
  const actor = await checkPasswordAccount(runtime.supabaseUrl,runtime.publishableKey,{email:local.AUTH_CHECK_EMAIL,password:local.AUTH_CHECK_PASSWORD});
  client = new pg.Client(databaseOptions(runtime.databaseUrl));
  await client.connect();
  if (!authorizedDatabaseTls(client.connection.stream)) throw new RegistrationError('Account approval requires verified database TLS');
  const result = await registerStandardAccount(client,actor,{gymId:local.REGISTRATION_GYM_ID || '',email:account.STANDARD_ACCOUNT_EMAIL || '',name:account.STANDARD_ACCOUNT_NAME || 'Standard user'},mode==='apply');
  console.log(`Standard user registration: ${result.state}. Role: Standard user. ${mode==='check'?'Read-only review; no account changed.':'Approval committed; existing business records retained.'}`);
} catch (error) {
  console.error(error instanceof RegistrationError ? error.message : databaseFailure(error,'Standard account approval'));
  process.exitCode=2;
} finally { if (client) await client.end(); }
