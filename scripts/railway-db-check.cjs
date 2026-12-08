const { Client } = require('pg');

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('The application database URL is missing.');
  const client = new Client({ connectionString, connectionTimeoutMillis: 15000, query_timeout: 5000 });
  try {
    await client.connect();
    await client.query('SELECT id FROM app.users LIMIT 0');
    await client.query('SELECT avatar_appearance, avatar_version FROM app.user_profiles LIMIT 0');
    const {rows: [permissions]} = await client.query(`
      SELECT has_column_privilege('app.users', 'updated_at', 'UPDATE')
        AND has_column_privilege('app.user_profiles', 'avatar_appearance', 'UPDATE')
        AND has_column_privilege('app.user_profiles', 'avatar_version', 'UPDATE')
        AND has_column_privilege('app.user_profiles', 'updated_at', 'UPDATE') AS can_save_avatar
    `);
    if (!permissions.can_save_avatar) {
      throw Object.assign(new Error('Avatar columns are not writable by the application role.'), {code: 'AVATAR_UPDATE_PRIVILEGE'});
    }
    await client.query('SELECT session_id, last_seen_at FROM app.plaza_presence LIMIT 0');
    const {rows: [presence]} = await client.query(`
      SELECT has_table_privilege('app.plaza_presence', 'INSERT')
        AND has_table_privilege('app.plaza_presence', 'UPDATE') AS can_refresh_presence
    `);
    if (!presence.can_refresh_presence) {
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
