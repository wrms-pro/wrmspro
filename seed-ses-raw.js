const { Pool } = require('pg')

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL })
  const client = await pool.connect()
  
  const settings = [
    { key: 'email.provider', value: 'ses' },
    { key: 'ses.accessKeyId', value: process.env.AWS_ACCESS_KEY_ID || '' },
    { key: 'ses.secretAccessKey', value: process.env.AWS_SECRET_ACCESS_KEY || '' },
    { key: 'ses.region', value: 'us-east-1' },
    { key: 'ses.fromEmail', value: 'wrms.admin1@gmail.com' },
    { key: 'ses.fromName', value: 'WRMS Pro' }
  ]

  try {
    for (const setting of settings) {
      if (!setting.value) continue
      
      const query = `
        INSERT INTO "system_settings" ("id", "key", "value") 
        VALUES ($1, $2, $3)
        ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value";
      `
      const id = 'cuid_' + Math.random().toString(36).substring(2) + Date.now().toString(36)
      await client.query(query, [id, setting.key, setting.value])
      console.log(`Upserted ${setting.key}`)
    }
    console.log('SES configuration successfully applied via raw SQL.')
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch(console.error)
