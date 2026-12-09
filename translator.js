// ============================================================
// translator.js — Shared Moroccan Darija & Multi-Language Translator
//
// Provides:
//   1. Moroccan Darija normalization dictionary (darijaMap)
//   2. Instant direct hospitality phrase translations (directPhrases)
//   3. Resilient translation API (serverless /api/translate + direct MyMemory fallback)
//   4. Continuous Speech Recognition helper (Web Speech API) with dialect fallback
//   5. Speech Synthesis (TTS) helper with echo guard
// ============================================================

export const directPhrases = {
  "السلام عليكم": {
    en: "Hello and welcome to our riad!",
    fr: "Bonjour et bienvenue dans notre riad !",
    es: "¡Hola y bienvenido a nuestro riad!",
    de: "Hallo und herzlich willkommen in unserem Riad!",
    it: "Ciao e benvenuto nel nostro riad!",
    ru: "Здравствуйте и добро пожаловать в наш риад!",
    zh: "您好，欢迎光临我们的庭院旅馆！",
    ja: "こんにちは、当リアドへようこそ！",
    pt: "Olá e seja bem-vindo ao nosso riad!",
    nl: "Hallo en welkom in onze riad!",
    tr: "Merhaba, riadımıza hoş geldiniz!"
  },
  "مرحبا بيك": {
    en: "You are very welcome!",
    fr: "Soyez le bienvenu !",
    es: "¡Muy bienvenido!",
    de: "Herzlich willkommen!",
    it: "Benvenuto!",
    nl: "Van harte welkom!"
  },
  "مرحبا بيك في رياض دار النخيل": {
    en: "Welcome to Riad Dar Nakhil!",
    fr: "Bienvenue au Riad Dar Nakhil !",
    es: "¡Bienvenido al Riad Dar Nakhil!",
    de: "Willkommen im Riad Dar Nakhil!",
    it: "Benvenuto al Riad Dar Nakhil!"
  },
  "مرحبا بكم": {
    en: "Welcome everyone!",
    fr: "Bienvenue à tous !",
    es: "¡Bienvenidos a todos!",
    de: "Willkommen an alle!",
    it: "Benvenuti a tutti!"
  },
  "شكرا بزاف": {
    en: "Thank you very much!",
    fr: "Merci beaucoup !",
    es: "¡Muchas gracias!",
    de: "Vielen Dank!",
    it: "Grazie mille!"
  },
  "بسلامة": {
    en: "Goodbye, have a wonderful day!",
    fr: "Au revoir et bonne journée !",
    es: "¡Adiós, que tenga un buen día!",
    de: "Auf Wiedersehen und einen schönen Tag!"
  },
  "بسلامة ونهاركم مبروك": {
    en: "Goodbye and have a blessed day!",
    fr: "Au revoir et bonne journée !",
    es: "¡Adiós y que tenga un feliz día!",
    de: "Auf Wiedersehen und einen schönen Tag!"
  },
  "واش بغيتي أتاي": {
    en: "Would you like some Moroccan mint tea?",
    fr: "Aimeriez-vous du thé à la menthe marocain ?",
    es: "¿Le gustaría té de menta marroquí?",
    de: "Möchten Sie marokkanischen Minztee?"
  },
  "واش بغيتي أتاي منعنع": {
    en: "Would you like some Moroccan mint tea?",
    fr: "Aimeriez-vous du thé à la menthe marocain ?",
    es: "¿Le gustaría té de menta marroquí ?",
    de: "Möchten Sie marokkanischen Minztee?",
    it: "Desidera del tè alla menta marocchino?"
  },
  "الساروت ديال البيت واجد": {
    en: "Your room key is ready!",
    fr: "La clé de votre chambre est prête !",
    es: "¡La llave de su habitación está lista!",
    de: "Ihr Zimmerschlüssel ist fertig!",
    it: "La chiave della sua camera è pronta!"
  },
  "فاش نقدر نعاونك": {
    en: "How can I help you today?",
    fr: "Comment puis-je vous aider aujourd'hui ?",
    es: "¿Cómo puedo ayudarle hoy?",
    de: "Wie kann ich Ihnen heute helfen?",
    it: "Come posso aiutarla oggi?"
  },
  "كولشي مزيان": {
    en: "Is everything going well?",
    fr: "Est-ce que tout va bien ?",
    es: "¿Está todo bien?",
    de: "Ist alles in Ordnung?",
    it: "Va tutto bene?"
  }
};

export const darijaMap = [
  [/مرحبا\s+بيك(وم)?/gi, 'أهلاً وسهلاً بكم'],
  [/مرحبا/gi, 'مرحباً'],
  [/كي\s*داير(ة)?/gi, 'كيف حالك'],
  [/كيدايرين/gi, 'كيف حالكم'],
  [/لا\s*باس(\s+عليك)?/gi, 'هل أنت بخير'],
  [/بخير\s+الحمد\s*لله/gi, 'بخير والحمد لله'],
  [/كولشي\s+مزيان|كلشي\s+مزيان/gi, 'كل شيء على ما يرام'],
  [/صباح\s+الخير/gi, 'صباح الخير'],
  [/مساء\s+الخير/gi, 'مساء الخير'],
  [/تصبح\s+على\s+خير/gi, 'تصبح على خير'],
  [/بسلامة/gi, 'إلى اللقاء مع السلامة'],
  [/نهاركم?\s+مبروك/gi, 'طاب يومكم'],
  [/شكرا\s+بزاف/gi, 'شكراً جزيلاً لك'],
  [/بزاف/gi, 'كثيراً'],
  [/عفاك/gi, 'من فضلك'],
  [/الله\s+يعطيك\s+الصحة/gi, 'شكراً جزيلاً لك'],
  [/سمح\s+ليا|سمحي\s+ليا/gi, 'عذراً المعذرة'],
  [/واخا|صافي/gi, 'حسناً بكل سرور'],
  [/مكاين\s*(حتى\s*)?مشكل|ماكاين\s*مشكل/gi, 'لا توجد أي مشكلة'],
  [/دابا/gi, 'الآن'],
  [/مزيان(ة)?/gi, 'جيد وممتاز'],
  [/زوين(ة)?/gi, 'جميل ورائع'],
  [/فاش\s+نقدر\s+نعاونك/gi, 'كيف يمكنني مساعدتك'],
  [/شحال\s+الثمن|شحال\s+كيدير/gi, 'كم يبلغ السعر والتكاليف'],
  [/شحال/gi, 'كم'],
  [/واش\s+بغيتي/gi, 'هل تريد'],
  [/واش\s+كاين(\s+شي)?/gi, 'هل يوجد متوفر'],
  [/ما\s*كاينش/gi, 'غير متوفر حالياً'],
  [/fin\s+كاين(ة)?|فين\s+كاين(ة)?/gi, 'أين يقع مكان'],
  [/شنو\s+كاين/gi, 'ماذا يوجد'],
  [/شنو\s+بغيتي/gi, 'ماذا تريد'],
  [/شنو/gi, 'ماذا'],
  [/علاش/gi, 'لماذا'],
  [/فوقاش|إمتى/gi, 'متى في أي وقت'],
  [/البيت|بيوت|شمبرة/gi, 'غرفة فندقية'],
  [/خاوي(ة)?/gi, 'شاغرة ومتاحة للحجز'],
  [/عامر(ة)?/gi, 'محجوزة بالكامل'],
  [/الفطور/gi, 'وجبة الإفطار'],
  [/الغدا/gi, 'وجبة الغداء'],
  [/العشا/gi, 'وجبة العشاء'],
  [/أتاي\s+منعنع/gi, 'الشاي المغربي بالنعناع'],
  [/أتاي/gi, 'الشاي المغربي بالنعناع'],
  [/الساروت/gi, 'مفتاح الغرفة'],
  [/واجد(ة)?/gi, 'جاهز'],
  [/الدوش/gi, 'الحمام'],
  [/المسبح/gi, 'حوض السباحة'],
  [/السطاح/gi, 'شرفة السطح البانورامية'],
  [/طاكسي/gi, 'سيارة الأجرة'],
  [/عيط\s+ليا/gi, 'اتصل بي'],
  [/كنهدر/gi, 'أتكلم معك'],
  [/هادا|هاد/gi, 'هذا'],
  [/هادي/gi, 'هذه'],
  [/ديالنا/gi, 'الخاص بنا'],
  [/ديالك/gi, 'الخاص بك'],
  [/ديال/gi, 'خاص بـ']
];

export function normalizeDarija(text) {
  if (!text) return "";
  let s = text.trim();
  darijaMap.forEach(([re, rep]) => {
    s = s.replace(re, rep);
  });
  return s;
}

function stripPunctuation(text) {
  return text.replace(/[؟?!.،,\s]+$/g, '').trim();
}

/**
 * Main translation function
 * Checks exact/normalized direct phrases -> Normalizes Darija -> Calls /api/translate or MyMemory
 */
export async function translateText(text, fromLang = 'ar-MA', toLang = 'en') {
  if (!text || !text.trim()) return "";
  const trimmed = text.trim();

  const baseFrom = fromLang.split('-')[0];
  const baseTo = toLang.split('-')[0];
  if (baseFrom === baseTo) return trimmed;

  // 1. Exact phrase matching (ignoring trailing punctuation)
  const cleanKey = stripPunctuation(trimmed);
  if (directPhrases[cleanKey]) {
    const transMap = directPhrases[cleanKey];
    if (transMap[toLang] || transMap[baseTo]) {
      return transMap[toLang] || transMap[baseTo];
    }
  }

  // 2. Normalize Darija if source is Moroccan
  let queryText = trimmed;
  if (fromLang === 'ar-MA' || fromLang === 'ar') {
    queryText = normalizeDarija(trimmed);
  }

  // 3. Try /api/translate endpoint first
  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: queryText,
        from: baseFrom,
        to: baseTo
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.translated) {
        return data.translated;
      }
    }
  } catch (err) {
    console.warn('[translator] /api/translate unavailable, using direct MyMemory:', err.message);
  }

  // 4. Fallback to direct client-side MyMemory API call
  try {
    const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(queryText)}&langpair=${baseFrom}|${baseTo}`;
    const mmRes = await fetch(mmUrl);
    if (mmRes.ok) {
      const mmData = await mmRes.json();
      const translated = mmData?.responseData?.translatedText;
      if (translated && !translated.startsWith('MYMEMORY WARNING')) {
        return translated;
      }
    }
  } catch (err) {
    console.error('[translator] MyMemory direct call error:', err);
  }

  return queryText;
}

// Track TTS state so SpeechRecognition ignores local speaker playback
let ttsSpeakingUntil = 0;

/**
 * Speech Recognition Wrapper with automatic dialect fallback (ar-MA -> ar-SA -> ar)
 */
export function createSpeechRecognizer({ lang = 'ar-MA', onInterim, onFinal, onError, onStatus }) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    console.warn('[translator] Web Speech Recognition is not supported by this browser.');
    if (typeof onStatus === 'function') onStatus('unsupported');
    return null;
  }

  const fallbackQueue = lang === 'ar-MA' ? ['ar-MA', 'ar-SA', 'ar'] : [lang, lang.split('-')[0]];
  let langIdx = 0;

  const recognizer = new SpeechRecognition();
  recognizer.continuous = true;
  recognizer.interimResults = true;
  recognizer.lang = fallbackQueue[0];

  let active = false;

  recognizer.onstart = () => {
    if (typeof onStatus === 'function') onStatus('listening', recognizer.lang);
  };

  recognizer.onresult = (event) => {
    // Ignore audio picked up while our own TTS is playing
    if (Date.now() < ttsSpeakingUntil) return;

    let interim = '';
    let final = '';

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        final += transcript;
      } else {
        interim += transcript;
      }
    }

    if (interim && typeof onInterim === 'function') {
      onInterim(interim);
    }
    if (final && final.trim() && typeof onFinal === 'function') {
      onFinal(final.trim());
    }
  };

  recognizer.onerror = (event) => {
    if (event.error === 'no-speech' || event.error === 'aborted') return;
    if (event.error === 'language-not-supported' && langIdx + 1 < fallbackQueue.length) {
      langIdx++;
      recognizer.lang = fallbackQueue[langIdx];
      console.warn('[translator] Falling back SpeechRecognition lang to:', recognizer.lang);
      return;
    }
    console.warn('[translator] SpeechRecognition error:', event.error);
    if (typeof onError === 'function') onError(event.error);
  };

  recognizer.onend = () => {
    if (active) {
      setTimeout(() => {
        if (active) {
          try { recognizer.start(); } catch (_) {}
        }
      }, 350);
    } else if (typeof onStatus === 'function') {
      onStatus('stopped');
    }
  };

  return {
    start() {
      active = true;
      try { recognizer.start(); } catch (_) {}
    },
    stop() {
      active = false;
      try { recognizer.stop(); } catch (_) {}
    },
    setLang(newLang) {
      langIdx = 0;
      fallbackQueue.length = 0;
      if (newLang === 'ar-MA') {
        fallbackQueue.push('ar-MA', 'ar-SA', 'ar');
      } else {
        fallbackQueue.push(newLang, newLang.split('-')[0]);
      }
      recognizer.lang = fallbackQueue[0];
      if (active) {
        try { recognizer.stop(); } catch (_) {}
        setTimeout(() => {
          if (active) {
            try { recognizer.start(); } catch (_) {}
          }
        }, 250);
      }
    }
  };
}

/**
 * Text-to-Speech (TTS) with echo protection
 */
export function speakText(text, lang = 'ar') {
  if (!window.speechSynthesis || !text) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === 'ar-MA' ? 'ar-SA' : lang;
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    // Guard against mic picking up speaker output
    ttsSpeakingUntil = Date.now() + 8000;
    utterance.onend = () => {
      ttsSpeakingUntil = Date.now() + 600;
    };
    utterance.onerror = () => {
      ttsSpeakingUntil = 0;
    };

    window.speechSynthesis.speak(utterance);
  } catch (err) {
    ttsSpeakingUntil = 0;
    console.warn('[translator] TTS failed:', err);
  }
}
