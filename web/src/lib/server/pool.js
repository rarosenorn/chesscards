import "dotenv/config"
import { Pool } from "pg"

export const pool = new Pool();
pool.on("error", err => console.error("idle database connection lost:", err.message));
