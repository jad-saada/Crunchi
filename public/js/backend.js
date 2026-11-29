// Picks the backend: real Firebase when js/config.js is filled in, otherwise the on-device demo.
import { firebaseConfig } from './config.js';
export const DEMO = !firebaseConfig.apiKey || firebaseConfig.apiKey.includes('PASTE');
const B = DEMO ? await import('./demo.js') : await import('./live.js');
export const { auth, db, fs, onAuthStateChanged, signOut, register, login, changePassword, adminSetPassword, uploadPhoto } = B;
