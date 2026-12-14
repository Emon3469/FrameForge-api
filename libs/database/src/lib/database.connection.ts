import { Logger } from '@nestjs/common';
import { Connection } from 'mongoose';
import { registerQueryMonitoring } from './database.monitoring';

export function setUpMongoDbConnection(connection: Connection, dbname: string, isProduction: boolean) {
    const logger = new Logger('MongoConnection');

    connection.on('connected', () => {
        logger.log(`Connected to MongoDB database: ${dbname}`);
    })
    connection.on('disconnected', () => {
        logger.warn(`Disconnected from MongoDB database: ${dbname}`);
    });
    connection.on('reconnected', () => {
        logger.log(`Reconnected to MongoDB database: ${dbname}`);
    });
    connection.on('error', (err) => {
        logger.error(`MongoDB connection error: ${err.message}`);
    });
    connection.on('close', () => {
        logger.log('MongoDB connection closed');
    });

    if (isProduction) {
        registerQueryMonitoring(connection, logger);
    }

    return connection;
}