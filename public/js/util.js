// Small helpers shared by both backends.

// Accepts 70628318, 70 628 318, 0370628318, +961 70 628 318, 00961…
export function normPhone(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (!d.startsWith('+')) { d = d.replace(/^0/, ''); d = d.startsWith('961') ? '+' + d : '+961' + d; }
  if (!/^\+\d{8,15}$/.test(d)) throw new Error('Please enter a valid phone number.');
  return d;
}
// The phone number is the username. Firebase needs an email, so we build one from the number.
export const phoneEmail = p => p.replace('+', '') + '@crunchi.app';

// Resize a photo before upload so the app stays fast. Returns a Blob, or a data URL when asked.
export async function shrinkImage(file, max = 1200, asBlob = true) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read this photo.')); i.src = url; });
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  if (!asBlob) return c.toDataURL('image/jpeg', 0.78);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.82));
}
