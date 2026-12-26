import mongoose from 'mongoose';
import config from './config.js';
import { logger } from '../utils/logger.js';

export async function connectDb() {
  try {
    mongoose.set('strictQuery', true);
    await mongoose.connect(config.MONGO_URI, {
      dbName: config.MONGO_DB_NAME,
    });
    logger.info({ dbName: mongoose.connection.name }, 'MongoDB connected');
  } catch (error) {
    logger.error({ err: error.message }, 'Failed to connect to MongoDB');
    process.exit(1);
  }
}

export async function disconnectDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}

export default connectDb;
