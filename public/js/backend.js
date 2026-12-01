// Picks the backend: Supabase when js/config.js has a project URL (or ?demo is in the address), otherwise the on-device demo.
import { SUPABASE_URL } from './config.js';
const forceDemo = /[?&]demo\b/.test(location.search);
export const DEMO = forceDemo || !SUPABASE_URL;
const B = DEMO ? await import('./demo.js') : await import('./live.js');
export const { auth, db, fs, onAuthStateChanged, signOut, register, login, changePassword, adminSetPassword, uploadPhoto, emailVerify, resetPassword, savePushSub, removePushSub, rpc } = B;
