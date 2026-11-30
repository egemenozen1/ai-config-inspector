import { start } from './server.js';
if (start() !== 'ok') throw new Error('fail');
