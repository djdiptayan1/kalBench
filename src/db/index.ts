import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL ?? "";

// postgres.js is lazy: no connection is made until a query runs.
const client = postgres(connectionString, {
  prepare: process.env.VERCEL ? false : undefined,
});

export const db = drizzle(client, { schema });
