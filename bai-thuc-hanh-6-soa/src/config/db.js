const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString:
    process.env.REPORTING_DB_URL ||
    'postgres://report_user:report_password@localhost:5433/reporting_db',
});

pool.on('error', (err) => {
  console.error('[DB Error] Unexpected idle client error:', err);
});

module.exports = pool;
