import 'dotenv/config'; import pg from 'pg';
pg.types.setTypeParser(1082, v => v);
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 5 });
export const q = (text, params) => pool.query(text, params).then(r => r.rows);
