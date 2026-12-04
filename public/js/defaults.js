// Default Crunchi content: used by the demo and by "Load default menu" in the admin panel.
// Names can carry Arabic after " / ", e.g. "Crepe / كريب". Longer texts have a separate …Ar field.
const PH = k => 'https://lzedaryvcgqbivzwyese.supabase.co/storage/v1/object/public/media/catalog/' + k + '.jpg';
export const DEFAULT_SITE = {
  shopName: 'Crunchi', tagline: 'Beverages & Sweets', taglineAr: 'مشروبات وحلويات', address: 'Deir Qanoun El Nahr', addressAr: 'دير قانون النهر',
  whatsapp: '+96170628318', instagram: 'crunchi.lb', open: true, announcement: '', announcementAr: '',
  schedule: { auto: true, days: [0, 1, 2, 3, 4, 5, 6].map(() => ({ closed: false, open: '15:00', close: '00:00' })) },
  payments: { cash: true, whish: true, whishNumber: '+96170628318', whishName: 'Crunchi', whishNote: 'Send the total to our Whish number and write your order number in the note.', whishNoteAr: 'حوّل المبلغ إلى رقم Whish الخاص بنا واكتب رقم طلبك في الملاحظة.' },
  delivery: { enabled: true, minOrder: 0, areas: [{ name: 'Deir Qanoun El Nahr / دير قانون النهر', fee: 0 }] },
  pointsPerDollar: 1,
  rewards: [{ points: 50, label: 'Free topping / إضافة مجانية' }, { points: 100, label: 'Free classic crepe / كريب كلاسيك مجاني' }, { points: 200, label: 'Free waffle + M shake / وافل + ميلك شيك وسط مجاناً' }],
  referral: { enabled: true, referrerPoints: 20, newPoints: 20 },
  postOfMonthPoints: 30,
  birthdayOffer: { title: 'Happy birthday!', titleAr: 'عيد ميلاد سعيد!', desc: 'A free classic crepe on us today. Show your member card at the counter.', descAr: 'كريب كلاسيك مجاني اليوم على حسابنا. أبرز بطاقة العضوية عند الكاشير.' },
  colors: { bg: '#0E3B2C', accent: '#F2C230' },
  sendOrdersToWhatsApp: true,
  communityEnabled: true, communityApproval: true, gamesEnabled: true,
  communityTitle: 'Crunchi Community', communityTitleAr: 'مجتمع كرانشي',
  communityIntro: 'Share your favourite order, a photo, or a story. Registered members only.', communityIntroAr: 'شاركنا طلبك المفضّل أو صورة أو تجربتك. للأعضاء المسجّلين فقط.',
  terms: 'By registering you agree that Crunchi stores your name, phone number and birthday to manage your orders, points and offers, and may contact you on WhatsApp about your orders. Posts you share in the community can be shown publicly in the app and in Crunchi marketing. You can ask us to delete your account at any time.',
  termsAr: 'بالتسجيل، توافق على أن تحتفظ كرانشي باسمك ورقم هاتفك وتاريخ ميلادك لإدارة طلباتك ونقاطك وعروضك، وأن تتواصل معك عبر واتساب بخصوص طلباتك. يمكن عرض ما تنشره في المجتمع بشكل علني في التطبيق وفي إعلانات كرانشي. يمكنك طلب حذف حسابك في أي وقت.',
  sections: [
    { id: 'signatures', title: 'Signatures / الأصناف المميّزة', subtitle: 'Only at Crunchi.', subtitleAr: 'فقط عند كرانشي.' },
    { id: 'cakes', title: 'Mini cakes & cups / ميني كيك وأكواب', subtitle: '', subtitleAr: '' },
    { id: 'drinks', title: 'Drinks / المشروبات', subtitle: 'Pick a size, then add. Iced coffee available.', subtitleAr: 'اختر الحجم ثم أضف. القهوة المثلّجة متوفّرة.' }
  ]
};
export const DEFAULT_BUILDER = {
  enabled: true, title: 'Build your sweet / اصنع حلوتك',
  bases: [{ name: 'Crepe / كريب', photo: PH('crepe'), price: 5 }, { name: 'Brownie / براوني', photo: PH('brownie'), price: 5.5 }, { name: 'Waffle / وافل', photo: PH('waffle'), price: 7 }, { name: 'Mini Pancakes / ميني بانكيك', photo: PH('pancakes'), price: 7 }],
  tiers: [
    { name: 'Classic / كلاسيك', fee: 0, flavors: ['Nutella / نوتيلا', 'Strawberry / فراولة', 'Oreo / أوريو', 'White Chocolate / شوكولا بيضاء', 'Dark Chocolate / شوكولا داكنة', 'Caramello / كاراميلو'] },
    { name: 'Premium / بريميوم', fee: 1, flavors: ['Lotus / لوتس', 'Kinder / كيندر', 'Kinder Bueno / كيندر بوينو', 'Milka / ميلكا', 'Cheesecake / تشيز كيك', 'KitKat / كيت كات', 'Twix / تويكس', 'Snickers / سنيكرز', 'Mars / مارس'] },
    { name: 'Gold / غولد', fee: 2, flavors: ['Pistachio / فستق', 'Belgian Chocolate / شوكولا بلجيكية'] }
  ],
  flavorPhotos: { 'Nutella': PH('fl-hazelnut-choc'), 'Strawberry': PH('fl-strawberry'), 'Oreo': PH('fl-choc-cookies'), 'White Chocolate': PH('fl-white-choc'), 'Dark Chocolate': PH('fl-dark-choc'), 'Caramello': PH('fl-caramel'), 'Lotus': PH('fl-biscuits'), 'Kinder': PH('fl-milk-choc-squares'), 'Kinder Bueno': PH('fl-wafer-bars'), 'Milka': PH('fl-milk-choc-bars'), 'Cheesecake': PH('fl-cheesecake'), 'KitKat': PH('fl-wafers-bucket'), 'Twix': PH('fl-caramel-bars'), 'Snickers': PH('fl-nougat-peanut'), 'Mars': PH('fl-caramel-bars'), 'Pistachio': PH('fl-pistachio'), 'Belgian Chocolate': PH('fl-pralines') },
  toppings: [{ name: 'Fresh Strawberry / فراولة طازجة', photo: PH('fl-strawberry'), price: 2 }, { name: 'Mixed Fruits / فواكه مشكّلة', photo: PH('tp-mixed-fruit'), price: 2 }, { name: 'Banana / موز', photo: PH('tp-banana'), price: 1 }, { name: 'Brownie Bits / قطع براوني', photo: PH('brownie'), price: 1 }, { name: 'Oreo Crumble / فتات أوريو', photo: PH('tp-cookie-crumble'), price: 1 }, { name: 'Kinder ×4 / كيندر ×٤', photo: PH('fl-milk-choc-squares'), price: 1 }, { name: 'Crème Pâtissière / كريم باتيسيير', photo: PH('tp-custard'), price: 1 }, { name: 'Whipped Cream / كريمة مخفوقة', photo: PH('tp-whipped-cream'), price: 0.5 }]
};
const S3 = (a, b, c) => [{ label: 'S', price: a }, { label: 'M', price: b }, { label: 'L', price: c }];
const SHAKE = [{ label: 'S', price: 4 }, { label: 'M', price: 4.5 }, { label: 'L', price: 5.5 }, { label: 'XL', price: 7 }];
const FL = { choc: 'Chocolate / شوكولا', straw: 'Strawberry / فراولة', mango: 'Mango / مانجو', cheese: 'Cheesecake / تشيز كيك', berries: 'Mixed Berries / توت مشكّل', pist: 'Pistachio / فستق', caramel: 'Caramel / كراميل' };
const ITEM_PHOTOS = ['sushi-crepe','crepe','crepe','sushi-crepe','cookies','mini-cakes','mini-cakes','brownie-swirl','icecream-cup','milkshake','frappe','espresso','americano','flat-white','cappuccino','nescafe','latte','mocha','hot-chocolate','smoothie','juice','mojito'];
export const DEFAULT_ITEMS = [
  ['signatures', 'Sushi Crepe / سوشي كريب', 7.5], ['signatures', 'Fettuccine Pistachio / فيتوتشيني فستق', 7.5], ['signatures', 'Fettuccine Kinder / فيتوتشيني كيندر', 7],
  ['signatures', 'Triple Choice Crepe / كريب تريبل تشويس', 6.5], ['signatures', 'Cookies with Belgian / كوكيز مع شوكولا بلجيكية', 8],
  ['cakes', 'Mini Cake / ميني كيك', 4, null, [FL.choc, 'Tiramisu / تيراميسو', FL.straw, FL.mango, FL.cheese, 'Berries / توت']], ['cakes', 'Pistachio Mini Cake / ميني كيك فستق', 4.5],
  ['cakes', 'Brownie & Strawberry Cup / كوب براوني وفراولة', 5.5], ['cakes', 'Brownie & Ice Cream Cup / كوب براوني وآيس كريم', 4.5],
  ['drinks', 'Milkshake / ميلك شيك', 4, SHAKE, [FL.choc, 'Vanilla / فانيلا', FL.caramel, FL.straw, FL.mango, 'Strawberry Mango / فراولة ومانجو', FL.berries, FL.cheese, 'Oreo / أوريو', 'Lotus / لوتس', 'Bueno / بوينو', FL.pist]],
  ['drinks', 'Frappé / فرابيه', 4, SHAKE, ['Classic / كلاسيك', FL.caramel, 'Spanish / سبانيش', 'Coffee Lover / كوفي لوفر', 'Mocha / موكا', 'Special Chocolate / شوكولا سبيشل']],
  ['drinks', 'Espresso / إسبريسو', 1.5, [{ label: 'Single / سنغل', price: 1.5 }, { label: 'Double / دبل', price: 2 }]],
  ['drinks', 'Americano / أمريكانو', 2, S3(2, 2.5, 3.5)], ['drinks', 'Flat White / فلات وايت', 2, S3(2, 2.5, 3.5)], ['drinks', 'Cappuccino / كابتشينو', 3.5, S3(3.5, 4, 5)],
  ['drinks', 'Nescafé / نسكافيه', 3.5, S3(3.5, 4, 5)], ['drinks', 'Café Latte / كافيه لاتيه', 4, S3(4, 4.5, 5)], ['drinks', 'Mocha / موكا', 4, S3(4, 4.5, 5), ['Mocha / موكا', 'White Mocha / وايت موكا']],
  ['drinks', 'Hot Chocolate / شوكولا ساخنة', 4, S3(4, 4.5, 5)],
  ['drinks', 'Smoothie / سموذي', 4, S3(4, 4.5, 5), [FL.mango, 'Mango & Passion / مانجو وباشن', 'Passion / باشن فروت', FL.straw, FL.berries, 'Minted Lemonade / ليموناضة بالنعناع']],
  ['drinks', 'Fresh Juice / عصير طازج', 3.5, S3(3.5, 4, 5), ['Guava / جوافة', FL.mango, FL.straw]],
  ['drinks', 'Mojito / موهيتو', 5, [{ label: '7Up', price: 5 }, { label: 'Perrier', price: 5 }, { label: 'Red Bull', price: 6 }], ['Classic / كلاسيك', 'Minted / بالنعناع', 'Berries / توت', 'Grenadine / غرينادين', 'Blue Hawaii / بلو هاواي', 'Coffee / قهوة']]
].map(([section, name, price, sizes, flavors], i) => ({ section, name, price, sizes: sizes || [], flavors: flavors || [], desc: '', descAr: '', photo: PH(ITEM_PHOTOS[i] || 'crepe'), active: true, sort: i }));
export const DEFAULT_OFFERS = [
  { title: 'Sweet Duo / الثنائي الحلو', desc: 'Any crepe + M milkshake', descAr: 'أي كريب + ميلك شيك وسط', price: 9 },
  { title: 'Coffee Break / استراحة قهوة', desc: 'M coffee + mini cake', descAr: 'قهوة وسط + ميني كيك', price: 7 },
  { title: 'Joyful Bites Box / علبة جويفول بايتس', desc: 'Made for sharing', descAr: 'للمشاركة', price: 15 },
  { title: 'Box + 2 Shakes / العلبة + ٢ ميلك شيك', desc: 'Joyful Bites Box + 2 M milkshakes', descAr: 'علبة جويفول بايتس + ٢ ميلك شيك وسط', price: 22 }
].map((o, i) => ({ ...o, photo: PH(['choc-shake-cookies', 'cappuccino-2', 'mini-cakes', 'strawberry-shake'][i]), active: true, start: '', end: '', sort: i }));
