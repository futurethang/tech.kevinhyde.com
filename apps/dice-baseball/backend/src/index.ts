import 'dotenv/config';
import { createApp } from './server.js';

const PORT = process.env.PORT || 3000;
const { app } = createApp();

app.listen(PORT, () => {
  console.log(`🎲 Dice Baseball API running on port ${PORT}`);
});
