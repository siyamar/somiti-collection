import { app } from './app.js';
import { env } from './config/env.js';
import { resetStaleSending } from './services/smsSender.js';
import { ensureSchema } from './db/ensureSchema.js';
import { loadCutoffHour } from './services/businessDay.js';

const PORT = env.PORT;

const server = app.listen(PORT, async () => {
  console.log(`🚀 [সবুজ বাংলা সমবায় সমিতি লিঃ] Backend API server listening on http://localhost:${PORT}`);
  console.log(`📡 Health check available at: http://localhost:${PORT}/api/health`);

  await ensureSchema();
  await loadCutoffHour();

  // SMS নিজে থেকে যায় না — SMS পাতা থেকে বাটন চেপে পাঠাতে হয়।
  await resetStaleSending();
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Gracefully shutting down backend server...');
  server.close(() => {
    console.log('Server closed. Process terminating.');
    process.exit(0);
  });
});

