// Real backend: Firebase Auth (phone number + password), Firestore, Storage, Cloud Functions.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword, updatePassword, EmailAuthProvider, reauthenticateWithCredential } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js';
import { getStorage, ref as sref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';
import { firebaseConfig, REGION } from './config.js';
import { normPhone, phoneEmail, shrinkImage } from './util.js';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = fs.getFirestore(app);
const storage = getStorage(app);
const fns = getFunctions(app, REGION);
export { fs, onAuthStateChanged, signOut };

const nice = e => {
  const c = (e && e.code) || '';
  if (c.includes('email-already-in-use')) return new Error('This phone number is already registered. Log in instead.');
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return new Error('Wrong phone number or password.');
  if (c.includes('weak-password')) return new Error('Password must be at least 6 characters.');
  if (c.includes('too-many-requests')) return new Error('Too many tries. Wait a few minutes and try again.');
  return e;
};

// Register once: creates the login, then the customer profile (the server adds the member ID).
export async function register({ phone, password, name, birthday, referredBy = '' }) {
  const p = normPhone(phone);
  let cred;
  try { cred = await createUserWithEmailAndPassword(auth, phoneEmail(p), password); } catch (e) { throw nice(e); }
  await fs.setDoc(fs.doc(db, 'customers', cred.user.uid), {
    phone: p, name, birthday: birthday || '', points: 0, birthdayUsedYear: 0, memberId: '',
    termsAccepted: true, referredBy: String(referredBy).slice(0, 12), referralDone: false, createdAt: fs.serverTimestamp()
  });
}
export async function login(phone, password) {
  try { await signInWithEmailAndPassword(auth, phoneEmail(normPhone(phone)), password); } catch (e) { throw nice(e); }
}
export async function changePassword(oldPw, newPw) {
  const u = auth.currentUser;
  try { await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, oldPw)); await updatePassword(u, newPw); } catch (e) { throw nice(e); }
}
// Admin only: give a customer a new temporary password (they forgot theirs).
export async function adminSetPassword(uid, password) { await httpsCallable(fns, 'adminSetPassword')({ uid, password }); }

export async function uploadPhoto(file, folder = 'photos') {
  const blob = await shrinkImage(file, 1200, true);
  const uid = auth.currentUser ? auth.currentUser.uid : 'anon';
  const r = sref(storage, `${folder}/${uid}/${Date.now()}.jpg`);
  await uploadBytes(r, blob, { contentType: 'image/jpeg' });
  return getDownloadURL(r);
}
