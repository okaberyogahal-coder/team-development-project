const { Client } = require('pg');

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('The application database URL is missing.');
  const client = new Client({ connectionString, connectionTimeoutMillis: 15000, query_timeout: 5000 });
  try {
    await client.connect();
    const {rows: [check]} = await client.query(`
      SELECT
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'app' AND table_name = 'users' AND column_name = 'id')
          AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'app' AND table_name = 'user_profiles' AND column_name = 'avatar_appearance')
          AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'app' AND table_name = 'user_profiles' AND column_name = 'avatar_version')
          AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'app' AND table_name = 'plaza_presence' AND column_name = 'last_seen_at') AS schema_ok,
        has_column_privilege('app.users', 'updated_at', 'UPDATE')
          AND has_column_privilege('app.user_profiles', 'avatar_appearance', 'UPDATE')
          AND has_column_privilege('app.user_profiles', 'avatar_version', 'UPDATE')
          AND has_column_privilege('app.user_profiles', 'updated_at', 'UPDATE') AS can_save_avatar,
        has_table_privilege('app.plaza_presence', 'INSERT')
          AND has_table_privilege('app.plaza_presence', 'UPDATE') AS can_refresh_presence
    `);
    if (!check?.schema_ok) {
      throw Object.assign(new Error('Required application schema columns are missing.'), {code: 'SCHEMA_MISMATCH'});
    }
    if (!check.can_save_avatar) {
      throw Object.assign(new Error('Avatar columns are not writable by the application role.'), {code: 'AVATAR_UPDATE_PRIVILEGE'});
    }
    if (!check.can_refresh_presence) {
      throw Object.assign(new Error('The application role cannot refresh plaza presence.'), {code: 'PLAZA_PRESENCE_PRIVILEGE'});
    }
    console.log('Railway verified Supabase access for avatars and plaza presence.');
  } finally {
    await client.end();
  }
}

main().catch(error => {
  console.error('Railway database check failed:', error.code || error.name);
  process.exitCode = 1;
});
