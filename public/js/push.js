// Phone notifications (Web Push). Works on Android/desktop browsers, and on iPhone once the app is added to the Home Screen.
import { VAPID_PUBLIC } from './config.js';

export const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const key = s => { const p = '='.repeat((4 - (s.length % 4)) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const reg = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('Notifications need the app to be opened from its https link.')), 6000))]);

// 'on' | 'off' | 'denied' | 'ios-install' | 'unsupported'
export async function pushState() {
  if (!supported()) return isIOS && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try { const s = await (await reg()).pushManager.getSubscription(); return s && Notification.permission === 'granted' ? 'on' : 'off'; } catch (e) { return 'unsupported'; }
}
export async function turnOnPush(save) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('denied');
  const r = await reg();
  const s = (await r.pushManager.getSubscription()) || (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID_PUBLIC) }));
  await save(s.toJSON());
}
export async function turnOffPush(remove) {
  const s = await (await reg()).pushManager.getSubscription(); if (!s) return;
  try { await remove(s.endpoint); } catch (e) {}
  await s.unsubscribe();
}
// Re-link this device to whoever is logged in now (so personal alerts reach the right person).
export async function resyncPush(save) {
  try { if ((await pushState()) !== 'on') return; const s = await (await reg()).pushManager.getSubscription(); if (s) await save(s.toJSON()); } catch (e) {}
}
