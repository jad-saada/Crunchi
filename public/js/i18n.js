// English / Arabic for the customer app.
const D = {
  games: ['Games', 'ألعاب'], gamesSub: ['Waiting for your order? Play a quick game while we make it.', 'بانتظار طلبك؟ العب لعبة سريعة ريثما نحضّره.'],
  g_catch: ['Topping Rush', 'مطر الإضافات'], g_catchDesc: ['Slide the crepe to catch the toppings. Dodge the chillies: three and you are out.', 'حرّك الكريب لالتقاط الإضافات. تجنّب الفلفل الحار: ثلاث مرات وتخسر.'],
  g_stack: ['Pancake Tower', 'برج البانكيك'], g_stackDesc: ['Tap to drop each pancake. Line them up to build the tallest stack.', 'اضغط لإسقاط كل بانكيك. رتّبها فوق بعضها لتبني أعلى برج.'],
  g_match: ['Flavor Match', 'طابق النكهات'], g_matchDesc: ['Flip the cards and find the 8 flavor pairs in as few moves as you can.', 'اقلب البطاقات وجد أزواج النكهات الثمانية بأقل عدد من المحاولات.'],
  gPlay: ['Play', 'العب'], gBest: ['Your best: {n}', 'أفضل نتيجة: {n}'], gNoBest: ['Not played yet', 'لم تلعب بعد'],
  gScoreLbl: ['Score', 'النتيجة'], gMovesLbl: ['Moves', 'المحاولات'], gNew: ['New personal best! 🎉', 'رقم قياسي جديد! 🎉'],
  gAgain: ['Play again', 'العب مجدداً'], gShare: ['Challenge a friend on WhatsApp', 'تحدَّ صديقاً على واتساب'], gHungry: ['Hungry now? See the menu', 'جعت؟ شاهد القائمة'],
  gShareMsg: ['I scored {s} in {g} at {shop} 🍓 Can you beat me? {u}', 'سجّلت {s} في لعبة {g} عند {shop} 🍓 هل تستطيع التفوّق عليّ؟ {u}'],
  gCatchTip: ['Touch and slide to start', 'المس واسحب للبدء'], gStackTip: ['Tap to start, tap to drop', 'اضغط للبدء، واضغط للإسقاط'], gPerfect: ['Perfect!', 'ممتاز!'], gCard: ['Card', 'بطاقة'],
  login: ['Log in', 'تسجيل الدخول'], register: ['Register', 'إنشاء حساب'], myCrunchi: ['My Crunchi', 'حسابي'], order: ['Order', 'الطلب'],
  offers: ['Offers', 'العروض'], buildOwn: ['Build your own', 'اصنعها بنفسك'], community: ['Community', 'المجتمع'],
  buildSub: ['Pick a base, pick a flavor, top it up. The price updates as you go.', 'اختر القاعدة والنكهة والإضافات، والسعر يتحدّث تلقائياً.'],
  step1: ['Pick your base', 'اختر القاعدة'], step2: ['Pick your flavor', 'اختر النكهة'], step3: ['Top it up', 'أضف ما تحب'], optional: ['(optional)', '(اختياري)'],
  creation: ['Your creation', 'طلبك الخاص'], addToOrder: ['Add to order', 'أضف إلى الطلب'], add: ['Add', 'أضف'], included: ['included', 'ضمن السعر'], incl: ['incl.', 'ضمناً'],
  flavor: ['Flavor', 'النكهة'], loadingMenu: ['Loading the menu…', 'جارٍ تحميل القائمة…'], menuSoon: ['The menu is being prepared. Check back soon.', 'القائمة قيد التحضير. عُد قريباً.'],
  yourOrder: ['Your order', 'طلبك'], total: ['Total', 'المجموع'], subtotal: ['Subtotal', 'المجموع الفرعي'], deliveryFee: ['Delivery', 'التوصيل'], free: ['Free', 'مجاني'],
  howWant: ['How do you want it?', 'كيف تريد طلبك؟'], pickup: ['Pickup', 'استلام من المحل'], delivery: ['Delivery', 'توصيل'],
  area: ['Delivery area', 'منطقة التوصيل'], chooseArea: ['Choose your area', 'اختر منطقتك'], address: ['Address details', 'تفاصيل العنوان'], addrPh: ['Street, building, floor', 'الشارع، البناية، الطابق'],
  payment: ['Payment', 'الدفع'], cash: ['Cash', 'نقداً'], whish: ['Whish Money', 'Whish Money'], whishRef: ['Whish transaction number (optional)', 'رقم عملية Whish (اختياري)'],
  copy: ['Copy number', 'نسخ الرقم'], copied: ['Copied', 'تم النسخ'],
  notes: ['Notes', 'ملاحظات'], notesPh: ['Less sugar, extra napkins…', 'سكر أقل، محارم إضافية…'],
  placeOrder: ['Place order', 'أرسل الطلب'], loginToOrder: ['Log in or register to order', 'سجّل الدخول أو أنشئ حساباً للطلب'],
  orderNote: ['Browsing is free. To place an order, log in or register once with your phone number.', 'التصفّح متاح للجميع. للطلب، سجّل مرة واحدة برقم هاتفك.'],
  emptyCart: ['Nothing yet. Add something sweet from the menu.', 'لا شيء بعد. أضف شيئاً حلواً من القائمة.'],
  earn: ['Members earn {n} points on this order.', 'يربح الأعضاء {n} نقطة على هذا الطلب.'],
  minOrder: ['Minimum order for delivery is {n}.', 'الحد الأدنى لطلبات التوصيل {n}.'],
  closedBanner: ["We're closed right now. You can browse the menu; ordering opens {t}.", 'نحن مغلقون الآن. يمكنك تصفّح القائمة؛ يبدأ استقبال الطلبات {t}.'],
  openNow: ['Open now · until {t}', 'مفتوح الآن · حتى {t}'], opensAt: ['at {t}', 'الساعة {t}'], opensDay: ['{d} at {t}', '{d} الساعة {t}'], laterTxt: ['later', 'لاحقاً'],
  paused: ['Ordering is paused for a moment. You can still browse the menu.', 'استقبال الطلبات متوقّف مؤقتاً. يمكنك تصفّح القائمة.'],
  received: ['Order received!', 'تم استلام طلبك!'], sendWa: ['Send to Crunchi on WhatsApp', 'أرسل الطلب لكرانشي على واتساب'],
  sendWaNote: ['This sends your order details to our WhatsApp so we can confirm quickly.', 'يرسل تفاصيل طلبك إلى واتساب كرانشي لنؤكّده بسرعة.'], done: ['Done', 'تم'],
  sentText: ['Order #{id} · {t}. Follow its status in My Crunchi.', 'الطلب رقم {id} · {t}. تابع حالته في حسابي.'],
  whishPay: ['Pay {t} by Whish to {n} ({name}) and write #{id} in the note.', 'ادفع {t} عبر Whish إلى {n} ({name}) واكتب ‎#{id}‎ في الملاحظة.'],
  phone: ['Phone number', 'رقم الهاتف'], password: ['Password', 'كلمة المرور'], showPw: ['Show password', 'إظهار كلمة المرور'],
  forgot: ['Forgot your password?', 'نسيت كلمة المرور؟'], forgotWa: ['Message us on WhatsApp', 'راسلنا على واتساب'], forgotEnd: ["and we'll reset it.", 'وسنعيد تعيينها.'],
  yourName: ['Your name', 'اسمك'], phoneUser: ['(this is your username)', '(هذا اسم المستخدم)'], choosePw: ['Choose a password', 'اختر كلمة مرور'], min6: ['(at least 6 characters)', '(٦ أحرف على الأقل)'],
  birthday: ['Birthday', 'تاريخ الميلاد'], bdayHint: ['(optional, for a birthday treat; set once)', '(اختياري، لهدية عيد الميلاد؛ يُحدَّد مرة واحدة)'],
  referredBy: ['Invited by a friend? Their member ID', 'دعاك صديق؟ رقم عضويته'],
  agree: ['I agree to the', 'أوافق على'], terms: ['terms and privacy note', 'الشروط وسياسة الخصوصية'], createAcct: ['Create my account', 'أنشئ حسابي'],
  welcome: ['Welcome', 'أهلاً بك'], welcomeName: ['Welcome, {n}!', 'أهلاً {n}!'],
  errName: ['Please enter your name.', 'الرجاء إدخال اسمك.'], errPw: ['Password must be at least 6 characters.', 'يجب أن تتكوّن كلمة المرور من ٦ أحرف على الأقل.'], errTerms: ['Please accept the terms to register.', 'الرجاء الموافقة على الشروط للتسجيل.'],
  errArea: ['Please choose your delivery area.', 'الرجاء اختيار منطقة التوصيل.'], errAddr: ['Please add your address details.', 'الرجاء إضافة تفاصيل العنوان.'], addFirst: ['Add something first', 'أضف شيئاً أولاً'], closedNow: ["We're closed right now", 'نحن مغلقون الآن'],
  added: ['Added: {n}', 'أُضيف: {n}'], logout: ['Log out', 'تسجيل الخروج'], points: ['points', 'نقطة'], moreTo: ['{n} more points to: {r}', '{n} نقطة إضافية للحصول على: {r}'], claimAny: ['You can claim any reward at the counter!', 'يمكنك استبدال أي مكافأة عند الكاشير!'],
  showCard: ['Show this card at the counter to collect or use points.', 'أبرز هذه البطاقة عند الكاشير لجمع النقاط أو استخدامها.'], rewards: ['Rewards', 'المكافآت'], noRewards: ['No rewards yet.', 'لا مكافآت بعد.'],
  changePw: ['Change password', 'تغيير كلمة المرور'], curPw: ['Current password', 'كلمة المرور الحالية'], newPw: ['New password', 'كلمة المرور الجديدة'], savePw: ['Save new password', 'حفظ كلمة المرور'], pwChanged: ['Password changed', 'تم تغيير كلمة المرور'],
  myOrders: ['My orders', 'طلباتي'], noOrders: ['No orders yet.', 'لا طلبات بعد.'], reorder: ['Reorder', 'اطلب مجدداً'], justNow: ['Just now', 'الآن'], idSoon: ['ID coming…', 'رقم العضوية قيد الإنشاء…'],
  invite: ['Invite friends', 'ادعُ أصدقاءك'], inviteTxt: ['Share your code. When a friend registers with it and their first order is completed, you get {a} points and they get {b}.', 'شارك رمزك. عندما يسجّل صديق به ويكتمل أول طلب له، تحصل على {a} نقطة ويحصل هو على {b}.'],
  shareWa: ['Share on WhatsApp', 'شارك على واتساب'], inviteMsg: ['Join me on the Crunchi app and get {b} bonus points! Use my code {c} when you register: {u}', 'انضم إليّ على تطبيق كرانشي واحصل على {b} نقطة هدية! استخدم رمزي {c} عند التسجيل: {u}'],
  rateTitle: ['How was order #{id}?', 'كيف كان الطلب رقم {id}؟'], rateText: ['Tell us more (optional)', 'أخبرنا أكثر (اختياري)'], shareCom: ['Also share on the community wall', 'شاركه أيضاً على حائط المجتمع'], send: ['Send', 'إرسال'], thanksReview: ['Thank you for your review!', 'شكراً على تقييمك!'], pickStars: ['Tap the stars to rate', 'اضغط على النجوم للتقييم'],
  join: ['Join the conversation', 'انضم إلى المحادثة'], joinTxt: ['Members can post, comment and like. Register once with your phone number.', 'يمكن للأعضاء النشر والتعليق والإعجاب. سجّل مرة واحدة برقم هاتفك.'], loginOrReg: ['Log in or register', 'سجّل الدخول أو أنشئ حساباً'],
  shareMoment: ['Share your Crunchi moment', 'شاركنا لحظتك مع كرانشي'], whatHad: ['What did you have? How was it?', 'ماذا طلبت؟ وكيف كان؟'], rating: ['Your rating (optional)', 'تقييمك (اختياري)'], addPhoto: ['Add a photo (optional)', 'أضف صورة (اختياري)'], post: ['Post', 'انشر'],
  approvalNote: ['Posts appear after a quick check by our team.', 'تظهر المنشورات بعد مراجعة سريعة من فريقنا.'], kindNote: ['Be kind. Posts may be removed if they break the rules.', 'كن لطيفاً. قد تُحذف المنشورات المخالفة.'],
  writeOrPhoto: ['Write something or add a photo', 'اكتب شيئاً أو أضف صورة'], thanksPending: ['Thanks! Your post will appear after approval.', 'شكراً! سيظهر منشورك بعد الموافقة.'], posted: ['Posted!', 'تم النشر!'], addingPhoto: ['Adding photo…', 'جارٍ إضافة الصورة…'],
  pinned: ['Pinned', 'مثبّت'], waiting: ['waiting for approval', 'بانتظار الموافقة'], comments: ['Comments', 'التعليقات'], noComments: ['No comments yet.', 'لا تعليقات بعد.'], writeComment: ['Write a comment…', 'اكتب تعليقاً…'], loginComment: ['Log in to comment', 'سجّل الدخول للتعليق'],
  noPosts: ['No posts yet. Be the first to share!', 'لا منشورات بعد. كن أول من يشارك!'], offerEnded: ['This offer has ended', 'انتهى هذا العرض'], postOfMonth: ['Post of the month', 'منشور الشهر'],
  ago_now: ['just now', 'الآن'], ago_m: ['{n} min ago', 'منذ {n} د'], ago_h: ['{n} h ago', 'منذ {n} س'], ago_d: ['{n} d ago', 'منذ {n} يوم'],
  st_out: ['On its way', 'في الطريق'], editBtn: ['✏️ Change my order ({s}s)', '✏️ عدّل طلبي ({s} ث)'], editOpen: ['Your order is open again. Change it, then tap Place order.', 'طلبك مفتوح من جديد. عدّله ثم اضغط إرسال الطلب.'], promo: ['Promo code', 'كود الخصم'], promoPh: ['Have a code?', 'عندك كود؟'], apply: ['Apply', 'تطبيق'], promoOk: ['Code {c}: {l}', 'الكود {c}: {l}'], discount: ['Discount ({c})', 'خصم ({c})'], promoRemoved: ['Code removed', 'تمت إزالة الكود'], alreadyRated: ['You already rated this order. Thank you!', 'قيّمت هذا الطلب سابقاً. شكراً!'],
  st_new: ['Received', 'تم الاستلام'], st_preparing: ['Preparing', 'قيد التحضير'], st_ready: ['Ready', 'جاهز'], st_completed: ['Completed', 'مكتمل'], st_cancelled: ['Cancelled', 'ملغى'],
  emTitle: ['Add your email · +{n} points', 'أضف بريدك الإلكتروني · +{n} نقطة'], emTxt: ['Verify your email to get {n} bonus points and hear about new offers first.', 'أكّد بريدك الإلكتروني لتحصل على {n} نقطة هدية وتكون أول من يعرف بالعروض الجديدة.'],
  emNeedBtn: ['Verify your email to order', 'أكّد بريدك الإلكتروني لتطلب'], emNeedTxt: ['Before ordering, please verify your email. We send a 6-digit code; it takes a minute.', 'قبل الطلب، أكّد بريدك الإلكتروني. نرسل رمزاً من 6 أرقام؛ يأخذ دقيقة.'],
  emLabel: ['Email address', 'البريد الإلكتروني'], emSend: ['Send code', 'أرسل الرمز'], emCode: ['Code from the email', 'الرمز من البريد'], emConfirm: ['Confirm', 'تأكيد'],
  emSent: ['Code sent. Check your inbox (and spam).', 'تم إرسال الرمز. تفقّد بريدك (والرسائل غير المرغوبة).'], emDone: ['Email verified! +{n} points', 'تم تأكيد البريد! +{n} نقطة'], emVerified: ['Email verified: {e}', 'البريد مؤكَّد: {e}'], emChange: ['Change email', 'تغيير البريد'],
  rsTitle: ['Reset your password', 'إعادة تعيين كلمة المرور'], rsTxt: ['We\'ll email a code to the verified email on your account.', 'سنرسل رمزاً إلى البريد المؤكَّد في حسابك.'],
  rsSend: ['Email me a code', 'أرسل الرمز إلى بريدي'], rsSent: ['Code sent to {e}', 'تم إرسال الرمز إلى {e}'], rsNew: ['New password', 'كلمة المرور الجديدة'], rsSave: ['Set new password', 'احفظ كلمة المرور الجديدة'],
  rsDone: ['Password changed. You are logged in.', 'تم تغيير كلمة المرور وتسجيل دخولك.'], rsNoEmail: ['No verified email? ', 'لا يوجد بريد مؤكَّد؟ '], back: ['Back to log in', 'العودة لتسجيل الدخول'], forgotEmail: ['Reset by email', 'إعادة التعيين عبر البريد'],
  notifs: ['Notifications', 'الإشعارات'], noNotifs: ['Nothing yet. New items, offers, community posts and your points will show up here.', 'لا شيء بعد. ستظهر هنا الأصناف الجديدة والعروض ومنشورات المجتمع ونقاطك.'],
  pushOff: ['Get alerts on your phone for new items, offers, posts and your points.', 'احصل على تنبيهات على هاتفك للأصناف الجديدة والعروض والمنشورات ونقاطك.'], pushTurnOn: ['🔔 Turn on phone notifications', '🔔 فعّل إشعارات الهاتف'],
  pushOn: ['✓ Phone notifications are on for this device.', '✓ إشعارات الهاتف مفعّلة على هذا الجهاز.'], pushTurnOff: ['Turn off', 'إيقاف'],
  pushDenied: ['Notifications are blocked for this site. Allow them in your browser or phone settings.', 'الإشعارات محظورة لهذا الموقع. فعّلها من إعدادات المتصفح أو الهاتف.'],
  pushIos: ['On iPhone: tap Share ⬆️ then "Add to Home Screen", open Crunchi from your Home Screen, and turn notifications on here.', 'على الآيفون: اضغط مشاركة ⬆️ ثم "إضافة إلى الشاشة الرئيسية"، افتح Crunchi من الشاشة الرئيسية وفعّل الإشعارات من هنا.'],
  pushNo: ["This browser can't show notifications. You'll still see them here.", 'هذا المتصفح لا يدعم الإشعارات. ستبقى تظهر هنا.'], pushDone: ['Notifications turned on 🔔', 'تم تفعيل الإشعارات 🔔'],
  soldOut: ['Sold out', 'نفدت الكمية'],
  closedBtn: ['Closed · opens {t}', 'مغلق · نفتح {t}'],
  myAddrs: ['My addresses', 'عناويني'], addAddr: ['+ Add address', '+ أضف عنواناً'], newAddr: ['+ New address', '+ عنوان جديد'], deliverTo: ['Deliver to', 'التوصيل إلى'],
  addrLabel: ['Name this address', 'اسم هذا العنوان'], addrLabelPh: ['Home, Work, Grandma…', 'البيت، العمل، بيت جدّتي…'], noAddrs: ['No saved addresses yet. Save one to order faster.', 'لا عناوين محفوظة بعد. احفظ عنواناً لتطلب أسرع.'],
  useLoc: ['📍 Pin my current location', '📍 حدّد موقعي الحالي'], locing: ['Locating…', 'جارٍ تحديد الموقع…'], locPinned: ['📍 Location pinned', '📍 تم تحديد الموقع'], viewMap: ['View on map', 'عرض على الخريطة'], removePin: ['Remove', 'إزالة'],
  locErr: ["Couldn't get your location. Allow location access and try again.", 'تعذّر تحديد موقعك. اسمح بالوصول إلى الموقع وحاول مجدداً.'],
  saveAddr: ['Save to my addresses', 'احفظ في عناويني'], addrSaved: ['Address saved', 'تم حفظ العنوان'], addrDeleted: ['Address deleted', 'تم حذف العنوان'], delAddrQ: ['Delete this address?', 'حذف هذا العنوان؟'],
  makeDefault: ['Make default', 'اجعله الافتراضي'], dflt: ['Default', 'الافتراضي'], aEdit: ['Edit', 'تعديل'], aDel: ['Delete', 'حذف'], aSave: ['Save address', 'احفظ العنوان'], aCancel: ['Cancel', 'إلغاء'],
  maxAddrs: ['You can save up to 10 addresses.', 'يمكنك حفظ ١٠ عناوين كحد أقصى.'], errLabel: ['Please name this address.', 'الرجاء تسمية هذا العنوان.'], noAreaAny: ['No area', 'بدون منطقة'],
  openDaily: ['Hours', 'الدوام'], callUs: ['WhatsApp / call', 'واتساب / اتصال'], days: [['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']]
};
export let lang = 'en';
try { lang = localStorage.getItem('crunchiLang') || ((navigator.language || '').startsWith('ar') ? 'ar' : 'en'); } catch (e) {}
const i = () => (lang === 'ar' ? 1 : 0);
export function t(key, vars) { const v = D[key]; let s = v ? v[i()] : key; if (vars && typeof s === 'string') for (const [k, x] of Object.entries(vars)) s = s.split('{' + k + '}').join(x); return s; }
// "Crepe / كريب" → the part for the current language (falls back to English)
export const tx = s => { const [en, ar] = String(s ?? '').split(' / '); return lang === 'ar' && ar ? ar.trim() : en.trim(); };
export const en = s => String(s ?? '').split(' / ')[0].trim();
// obj.desc / obj.descAr
export const L = (o, f) => (o ? (lang === 'ar' && o[f + 'Ar'] ? o[f + 'Ar'] : o[f]) || '' : '');
export function setLang(l) { lang = l; try { localStorage.setItem('crunchiLang', l); } catch (e) {} applyLang(); }
export function applyLang() {
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
}
