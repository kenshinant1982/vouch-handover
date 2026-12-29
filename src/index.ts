import "dotenv/config";
import { createApp, logger } from "./server.js";

const port = Number(process.env.PORT ?? 3000);
createApp().listen(port, () => logger.info({ port }, "listening"));
