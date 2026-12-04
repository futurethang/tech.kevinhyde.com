/**
 * Serverless entry: the Express app without a listening server.
 * Vercel's Node runtime calls it as a (req, res) handler.
 */
import { createApp } from './server.js';

const { app } = createApp();

export default app;
