
import { Pool, type PoolConfig, type QueryResult, type QueryResultRow } from "pg";
import dotenv from "dotenv";

dotenv.config();

const databaseUrl = process.env.DATABASE_URL;

const databaseConfig: PoolConfig = databaseUrl
  ? {
      connectionString: databaseUrl,
      ssl:
        process.env.NODE_ENV === "production"
          ? { rejectUnauthorized: false }
          : undefined,
      connectionTimeoutMillis: 30000,
      idleTimeoutMillis: 30000,
      max: 10,
    }
  : {
      user: process.env.DB_USER,
      host: process.env.DB_HOST,
      database: process.env.DB_DATABASE,
      password: process.env.DB_PASSWORD,
      port: Number(process.env.DB_PORT || 5432),
      ssl:
        process.env.NODE_ENV === "production"
          ? { rejectUnauthorized: false }
          : undefined,
      connectionTimeoutMillis: 30000,
      idleTimeoutMillis: 30000,
      max: 10,
    };

if (
  !databaseUrl &&
  (!process.env.DB_USER ||
    !process.env.DB_HOST ||
    !process.env.DB_DATABASE ||
    !process.env.DB_PASSWORD)
) {
  throw new Error(
    "Database configuration missing. Provide DATABASE_URL or DB_USER, DB_HOST, DB_DATABASE and DB_PASSWORD."
  );
}

export const pool = new Pool(databaseConfig);

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}

export async function DBConnection(): Promise<void> {
  let client;

  try {
    client = await pool.connect();

    await client.query("SELECT 1");

    console.log("PostgreSQL connected successfully.");
  } catch (error) {
    console.error("PostgreSQL connection failed:", error);
    throw error;
  } finally {
    client?.release();
  }
}
