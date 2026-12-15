import mongoose from 'mongoose';

export async function connectDatabase(): Promise<void> {
  const databaseUri = process.env.RETAIL_DATABASE_URI;

  if (!databaseUri) {
    throw new Error('RETAIL_DATABASE_URI is not configured.');
  }

  await mongoose.connect(databaseUri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  });

  console.log('Connected to StorefrontInc database.');
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();

  console.log('Disconnected from StorefrontInc database.');
}

export async function isDatabaseHealthy(): Promise<boolean> {
  const database = mongoose.connection.db;

  if (!database || mongoose.connection.readyState !== 1) {
    return false;
  }

  try {
    await database.command(
      { ping: 1 },
      { timeoutMS: 3000 }
    );

    return true;
  } catch {
    return false;
  }
}