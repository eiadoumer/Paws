import mongoose from 'mongoose';
import { createApp } from './app.js';

const required = ['MONGODB_URI', 'JWT_SECRET'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.join(', ')}. Copy backend/.env.example to backend/.env.`);
  process.exit(1);
}

const connection = await mongoose.createConnection(process.env.MONGODB_URI).asPromise();
const { app, auth } = createApp({
  connection,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '2h',
  clientOrigins: (process.env.CLIENT_ORIGIN || '').split(',').map((origin) => origin.trim()).filter(Boolean),
});
await auth.User.init(); // makes sure the unique email index exists

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => console.log(`Paws API listening on http://localhost:${port}/api`));
