import { app } from './app.js';
import { env } from './config/env.js';
import { startSmsWorker, stopSmsWorker } from './workers/smsWorker.js';

const PORT = env.PORT;

const server = app.listen(PORT, async () => {
  console.log(`🚀 [সবুজ বাংলা সমবায় সমিতি লিঃ] Backend API server listening on http://localhost:${PORT}`);
  console.log(`📡 Health check available at: http://localhost:${PORT}/api/health`);

  // প্রতি মিনিটের SMS worker ডিফল্টভাবে বন্ধ। লাগলে .env-এ SMS_WORKER_ENABLED=true দিন।
  if (env.SMS_WORKER_ENABLED) {
    try {
      await startSmsWorker();
    } catch (workerErr) {
      console.error('Failed to start SMS worker:', workerErr);
    }
  } else {
    console.log('⏸️ [SMS Worker] বন্ধ আছে (SMS_WORKER_ENABLED=false)।');
  }
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Gracefully shutting down backend server...');
  stopSmsWorker();
  server.close(() => {
    console.log('Server closed. Process terminating.');
    process.exit(0);
  });
});

