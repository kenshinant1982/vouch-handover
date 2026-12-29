import "dotenv/config";
import { createApp, logger } from "./server.js";

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";
createApp().listen(port, host, () => logger.info({ port, host }, "listening"));
