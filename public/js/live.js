// Real backend: Firebase Auth (WhatsApp code via Cloud Functions), Firestore, Storage.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithCustomToken, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js';
import { getStorage, ref as sref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';
import { firebaseConfig, REGION } from './config.js';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = fs.getFirestore(app);
const storage = getStorage(app);
const fns = getFunctions(app, REGION);
export { fs, onAuthStateChanged, signOut };

export async function sendCode(phone) { const r = await httpsCallable(fns, 'sendCode')({ phone }); return r.data.phone; }
export async function verifyCode(phone, code) {
  const r = await httpsCallable(fns, 'verifyCode')({ phone, code });
  await signInWithCustomToken(auth, r.data.token);
  return r.data.isAdmin;
}
export async function uploadPhoto(file) {
  const r = sref(storage, `photos/${Date.now()}-${file.name.replace(/[^\w.-]/g, '_')}`);
  await uploadBytes(r, file, { contentType: file.type });
  return getDownloadURL(r);
}
