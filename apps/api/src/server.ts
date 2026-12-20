import { createApp } from "./app.js";

const PORT = Number(process.env.PORT ?? 8000);

const app = createApp();
app.listen(PORT, () => {
  console.info(`DzFarm API listening on http://localhost:${PORT}`);
});
