import dotenv from "dotenv";

dotenv.config();

export const env = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgres://myl_user:myl_password@localhost:5433/myl_deckbuilder",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  mylApiBaseUrl: process.env.MYL_API_BASE_URL ?? "https://api.myl.cl",
} as const;
