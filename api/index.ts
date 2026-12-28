// Vercel serverless entrypoint. vercel.json rewrites every path to this file.
// Local development uses src/server.ts instead (which calls listen()).
import app from "../src/app";
import "../src/types/express.d";

export default app;
