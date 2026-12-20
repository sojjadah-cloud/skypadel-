import type { SettingKey, SettingValue } from './settings.schema.js';

/**
 * Starting content. Only the phone number, Instagram account, city and published hours come
 * from the club; everything else is neutral copy the administrator is expected to review in
 * Admin → Content. Nothing here claims facilities, history or achievements.
 */
export const DEFAULT_SETTINGS: { [K in SettingKey]: SettingValue<K> } = {
  site: {
    heroEyebrow: { en: 'Padel Club · Sohar, Oman', ar: 'نادي بادل · صحار، عُمان' },
    heroTitle: { en: 'Play above the ordinary.', ar: 'ارتقِ بتجربة لعبك.' },
    heroSubtitle: {
      en: 'Book your court in seconds, gear up from our store, and play late into the Sohar night.',
      ar: 'احجز ملعبك في ثوانٍ، وجهّز نفسك من متجرنا، والعب حتى ساعات متأخرة من ليل صحار.',
    },
    heroImages: [],
    introTitle: { en: 'A padel club built around the game.', ar: 'نادٍ صُمّم حول اللعبة.' },
    introBody: {
      en: 'SKY PADEL is a padel club in Sohar for players of every level. We rent courts by the hour, stock the equipment you need, and keep booking simple so you can spend your time on court.',
      ar: 'سكاي بادل نادٍ للبادل في صحار لجميع المستويات. نؤجّر الملاعب بالساعة، ونوفّر المعدات التي تحتاجها، ونجعل الحجز بسيطاً لتقضي وقتك في الملعب.',
    },
    approachTitle: { en: 'Sport, together.', ar: 'الرياضة، معاً.' },
    approachBody: {
      en: 'Padel is played in pairs and enjoyed as a community. Bring your partners, meet new ones, and come back for the next match.',
      ar: 'البادل لعبة ثنائية تُستمتع بها مع الآخرين. أحضر شركاءك، وتعرّف على لاعبين جدد، وعُد للمباراة القادمة.',
    },
    experience: [
      {
        key: 'play',
        title: { en: 'Padel courts by the hour', ar: 'ملاعب بادل بالساعة' },
        body: { en: 'Reserve hourly slots from afternoon until late night.', ar: 'احجز فترات بالساعة من العصر حتى وقت متأخر من الليل.' },
        imageUrl: '',
        enabled: true,
      },
      {
        key: 'book',
        title: { en: 'Easy online booking', ar: 'حجز إلكتروني سهل' },
        body: { en: 'See live availability and reserve without a phone call.', ar: 'شاهد التوفر المباشر واحجز دون الحاجة لاتصال.' },
        imageUrl: '',
        enabled: true,
      },
      {
        key: 'gear',
        title: { en: 'Sports equipment', ar: 'معدات رياضية' },
        body: { en: 'Rackets, balls and accessories ready for your game.', ar: 'مضارب وكرات وإكسسوارات جاهزة لمباراتك.' },
        imageUrl: '',
        enabled: true,
      },
      {
        key: 'merch',
        title: { en: 'Club merchandise', ar: 'منتجات النادي' },
        body: { en: 'Wear the SKY PADEL colours on and off the court.', ar: 'ارتدِ ألوان سكاي بادل داخل الملعب وخارجه.' },
        imageUrl: '',
        enabled: true,
      },
    ],
    ctaTitle: { en: 'Your next match starts here.', ar: 'مباراتك القادمة تبدأ هنا.' },
    ctaBody: { en: 'Pick a date, choose your hour, and the court is yours.', ar: 'اختر التاريخ والساعة، والملعب لك.' },
    banners: [],
  },
  contact: {
    phone: '+968 9388 3553',
    whatsapp: '+968 9388 3553',
    email: '',
    instagram: 'https://www.instagram.com/sky.padel/',
    address: { en: 'Sohar, Sultanate of Oman', ar: 'صحار، سلطنة عُمان' },
    mapUrl: '',
    sccoraUrl: '',
  },
  booking: {
    enabled: true,
    slotMinutes: 60,
    holdMinutes: 10,
    maxAdvanceDays: 30,
    maxSlotsPerBooking: 3,
    minPlayers: 2,
    maxPlayers: 4,
    // PROVISIONAL: confirm the club's real cancellation policy in Admin → Booking settings.
    cancellationCutoffHours: 12,
    paymentMode: 'PENDING_CONFIRMATION',
    requireEmail: false,
    policy: {
      en: 'Bookings can be cancelled online up to the cutoff shown before your start time. For later changes, please call the club.',
      ar: 'يمكن إلغاء الحجز إلكترونياً حتى الموعد النهائي الموضّح قبل وقت البدء. للتغييرات بعد ذلك يرجى الاتصال بالنادي.',
    },
  },
  store: {
    enabled: true,
    pickupEnabled: true,
    deliveryEnabled: false,
    deliveryFeeBaisa: 0,
    freeDeliveryThresholdBaisa: null,
    deliveryCities: ['Sohar'],
    cashOnDelivery: true,
    payAtPickup: true,
    onlinePayment: false,
    pickupNote: {
      en: 'Collect your order at the club reception. We will call you when it is ready.',
      ar: 'استلم طلبك من استقبال النادي. سنتصل بك عندما يكون جاهزاً.',
    },
  },
  general: {
    defaultLanguage: 'en',
    enabledLanguages: ['en', 'ar'],
    legalTerms: {
      en: 'These terms are a placeholder. The club must publish its own terms and conditions here before launch.',
      ar: 'هذه الشروط نص مؤقت. يجب على النادي نشر الشروط والأحكام الخاصة به هنا قبل الإطلاق.',
    },
    legalPrivacy: {
      en: 'We collect your name, phone number and (optionally) email to manage bookings and orders. This placeholder policy must be replaced by the club before launch.',
      ar: 'نجمع اسمك ورقم هاتفك وبريدك الإلكتروني (اختياري) لإدارة الحجوزات والطلبات. يجب على النادي استبدال هذه السياسة المؤقتة قبل الإطلاق.',
    },
  },
};
