// Default Crunchi content: used by the demo and by "Load default menu" in the admin panel.
// Default content, used by "Load default menu" in the admin panel.
export const DEFAULT_SITE = {
  shopName: 'Crunchi', tagline: 'Beverages & Sweets', hours: '3:00 PM – 12:00 AM', address: 'Deir Qanoun El Nahr',
  whatsapp: '+96170628318', instagram: 'crunchi.lb', open: true, announcement: '',
  pointsPerDollar: 1,
  rewards: [{ points: 50, label: 'Free topping' }, { points: 100, label: 'Free classic crepe' }, { points: 200, label: 'Free waffle + M shake' }],
  birthdayOffer: { title: 'Happy birthday!', desc: 'A free classic crepe on us today. Show your member card at the counter.' },
  colors: { bg: '#0E3B2C', accent: '#F2C230' },
  sendOrdersToWhatsApp: true,
  communityEnabled: true, communityApproval: true,
  communityTitle: 'Crunchi Community', communityIntro: 'Share your favourite order, a photo, or a story. Registered members only.',
  terms: 'By registering you agree that Crunchi stores your name, phone number and birthday to manage your orders, points and offers, and may contact you on WhatsApp about your orders. Posts you share in the community can be shown publicly in the app and in Crunchi marketing. You can ask us to delete your account at any time.',
  sections: [
    { id: 'signatures', title: 'Signatures', subtitle: 'Only at Crunchi.' },
    { id: 'cakes', title: 'Mini cakes & cups', subtitle: '' },
    { id: 'drinks', title: 'Drinks', subtitle: 'Pick a size, then add. Iced coffee available.' }
  ]
};
export const DEFAULT_BUILDER = {
  enabled: true, title: 'Build your sweet',
  bases: [{ name: 'Crepe', price: 5 }, { name: 'Brownie', price: 5.5 }, { name: 'Waffle', price: 7 }, { name: 'Mini Pancakes', price: 7 }],
  tiers: [
    { name: 'Classic', fee: 0, flavors: ['Nutella', 'Strawberry', 'Oreo', 'White Chocolate', 'Dark Chocolate', 'Caramello'] },
    { name: 'Premium', fee: 1, flavors: ['Lotus', 'Kinder', 'Kinder Bueno', 'Milka', 'Cheesecake', 'KitKat', 'Twix', 'Snickers', 'Mars'] },
    { name: 'Gold', fee: 2, flavors: ['Pistachio', 'Belgian Chocolate'] }
  ],
  toppings: [{ name: 'Fresh Strawberry', price: 2 }, { name: 'Mixed Fruits', price: 2 }, { name: 'Banana', price: 1 }, { name: 'Brownie Bits', price: 1 }, { name: 'Oreo Crumble', price: 1 }, { name: 'Kinder ×4', price: 1 }, { name: 'Crème Pâtissière', price: 1 }, { name: 'Whipped Cream', price: 0.5 }]
};
const S3 = (a, b, c) => [{ label: 'S', price: a }, { label: 'M', price: b }, { label: 'L', price: c }];
const SHAKE = [{ label: 'S', price: 4 }, { label: 'M', price: 4.5 }, { label: 'L', price: 5.5 }, { label: 'XL', price: 7 }];
export const DEFAULT_ITEMS = [
  ['signatures', 'Sushi Crepe', 7.5], ['signatures', 'Fettuccine Pistachio', 7.5], ['signatures', 'Fettuccine Kinder', 7],
  ['signatures', 'Triple Choice Crepe', 6.5], ['signatures', 'Cookies with Belgian', 8],
  ['cakes', 'Mini Cake', 4, null, ['Chocolate', 'Tiramisu', 'Strawberry', 'Mango', 'Cheesecake', 'Berries']], ['cakes', 'Pistachio Mini Cake', 4.5],
  ['cakes', 'Brownie & Strawberry Cup', 5.5], ['cakes', 'Brownie & Ice Cream Cup', 4.5],
  ['drinks', 'Milkshake', 4, SHAKE, ['Chocolate', 'Vanilla', 'Caramel', 'Strawberry', 'Mango', 'Strawberry Mango', 'Mixed Berries', 'Cheesecake', 'Oreo', 'Lotus', 'Bueno', 'Pistachio']],
  ['drinks', 'Frappé', 4, SHAKE, ['Classic', 'Caramel', 'Spanish', 'Coffee Lover', 'Mocha', 'Special Chocolate']],
  ['drinks', 'Espresso', 1.5, [{ label: 'Single', price: 1.5 }, { label: 'Double', price: 2 }]],
  ['drinks', 'Americano', 2, S3(2, 2.5, 3.5)], ['drinks', 'Flat White', 2, S3(2, 2.5, 3.5)], ['drinks', 'Cappuccino', 3.5, S3(3.5, 4, 5)],
  ['drinks', 'Nescafé', 3.5, S3(3.5, 4, 5)], ['drinks', 'Café Latte', 4, S3(4, 4.5, 5)], ['drinks', 'Mocha', 4, S3(4, 4.5, 5), ['Mocha', 'White Mocha']],
  ['drinks', 'Hot Chocolate', 4, S3(4, 4.5, 5)],
  ['drinks', 'Smoothie', 4, S3(4, 4.5, 5), ['Mango', 'Mango & Passion', 'Passion', 'Strawberry', 'Mixed Berries', 'Minted Lemonade']],
  ['drinks', 'Fresh Juice', 3.5, S3(3.5, 4, 5), ['Guava', 'Mango', 'Strawberry']],
  ['drinks', 'Mojito', 5, [{ label: '7Up', price: 5 }, { label: 'Perrier', price: 5 }, { label: 'Red Bull', price: 6 }], ['Classic', 'Minted', 'Berries', 'Grenadine', 'Blue Hawaii', 'Coffee']]
].map(([section, name, price, sizes, flavors], i) => ({ section, name, price, sizes: sizes || [], flavors: flavors || [], desc: '', photo: '', active: true, sort: i }));
export const DEFAULT_OFFERS = [
  { title: 'Sweet Duo', desc: 'Any crepe + M milkshake', price: 9, photo: '', active: true, start: '', end: '', sort: 0 },
  { title: 'Coffee Break', desc: 'M coffee + mini cake', price: 7, photo: '', active: true, start: '', end: '', sort: 1 },
  { title: 'Joyful Bites Box', desc: 'Made for sharing', price: 15, photo: '', active: true, start: '', end: '', sort: 2 },
  { title: 'Box + 2 Shakes', desc: 'Joyful Bites Box + 2 M milkshakes', price: 22, photo: '', active: true, start: '', end: '', sort: 3 }
];
