import { createApp } from './app.ts';

const PORT = Number(process.env.PORT || 8080);

async function startServer(): Promise<void> {
  const app = await createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lost & Found Detective listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
