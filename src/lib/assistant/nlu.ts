import { addDaysISO, getTodayISO, isValidISODate } from "@/lib/dates";
import { detectLanguageFromText } from "@/lib/languages";
import { detectSeriousSymptom } from "@/lib/validation";
import type {
  Animal,
  HealthCategory,
  LanguageCode,
  ReminderCategory,
} from "@/types/animal";

export interface ParsedUtterance {
  raw: string;
  normalized: string;
  language: LanguageCode;
  intent:
    | "log_health"
    | "log_milk"
    | "create_reminder"
    | "query_today"
    | "query_history"
    | "query_health"
    | "query_milk_trend"
    | "query_reminders"
    | "query_animal_summary"
    | "clarify"
    | "help";
  matchedAnimal: Animal | null;
  date: string;
  historyStartDate?: string;
  historyEndDate?: string;
  quantityLitres: number | null;
  healthCategory: HealthCategory;
  reminderCategory: ReminderCategory;
  extractedTitle: string;
  isSerious: boolean;
}

const HINDI_NAME_ALIASES: Record<string, string[]> = {
  gauri: [
    "गौरी",
    "गोरी",
    "गाउरी",
    "ગૌરી",
    "ਗੌਰੀ",
    "கௌரி",
    "గౌరీ",
    "ಗೌರಿ",
    "গৌরী",
    "gauri",
    "gouri",
    "gowri",
    "gori",
  ],
  lakshmi: [
    "लक्ष्मी",
    "लछमी",
    "લક્ષ્મી",
    "ਲਕਸ਼ਮੀ",
    "லட்சுமி",
    "లక్ష్మి",
    "ಲಕ್ಷ್ಮಿ",
    "লক্ষ্মী",
    "laxmi",
    "lakshmi",
    "lakshmee",
  ],
  kamadhenu: ["कामधेनु", "કામધેનુ", "kamdhenu", "kamadhenu"],
  ganga: ["गंगा", "ગંગા", "ਗੰਗਾ", "கங்கா", "గంగ", "ಗಂಗಾ", "গঙ্গা", "ganga"],
  yamuna: ["यमुना", "યમુના", "yamuna", "jamuna"],
  radha: ["राधा", "રાધા", "ਰਾਧਾ", "ராதா", "రాధ", "ರಾಧಾ", "রাধা", "radha"],
  nandini: ["नंदिनी", "नन्दिनी", "નંદિની", "ನಂದಿನಿ", "nandini", "nandni"],
  kali: ["काली", "કાળી", "ਕਾਲੀ", "காளி", "kali", "kaali"],
  shyama: ["श्यामा", "શ્યામા", "shyama", "shama"],
  moti: ["मोती", "મોતી", "ਮੋਤੀ", "moti"],
};

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "have",
  "has",
  "had",
  "not",
  "was",
  "were",
  "are",
  "she",
  "her",
  "him",
  "his",
  "very",
  "good",
  "well",
  "sorry",
  "worry",
  "story",
  "dairy",
  "carry",
  "hurry",
  "every",
  "more",
  "morning",
  "evening",
  "night",
  "water",
  "grass",
  "green",
  "grain",
  "fodder",
  "today",
  "tomorrow",
  "yesterday",
  "milk",
  "litre",
  "litres",
  "liter",
  "liters",
  "gave",
  "give",
  "giving",
  "eating",
  "properly",
  "remind",
  "reminder",
  "checkup",
  "doctor",
  "vet",
  "cow",
  "buffalo",
  "goat",
  "sheep",
  "what",
  "happened",
  "changed",
  "production",
  "health",
  "fever",
  "aaj",
  "kal",
  "parso",
  "doodh",
  "dudh",
  "chara",
  "khana",
  "nahi",
  "nahin",
  "diya",
  "kya",
  "hua",
  "hai",
  "hain",
  "yaad",
  "dilana",
  "garmi",
  "garam",
]);

function phoneticSkeleton(word: string): string {
  return word
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/(ow|ou|au)/g, "o")
    .replace(/(ee|ea|ie|y)/g, "i")
    .replace(/(aa)/g, "a")
    .replace(/ph/g, "f")
    .replace(/[cq]/g, "k")
    .replace(/w/g, "v")
    .replace(/sh/g, "s")
    .replace(/dh/g, "d")
    .replace(/th/g, "t")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/(.)\1+/g, "$1");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

const SPOKEN_UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  che: 6,
  saat: 7,
  sat: 7,
  aath: 8,
  ath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  barah: 12,
  terah: 13,
  chaudah: 14,
  pandrah: 15,
  solah: 16,
  satrah: 17,
  atharah: 18,
  unnis: 19,
  bees: 20,
  "एक": 1,
  "दो": 2,
  "तीन": 3,
  "चार": 4,
  "पांच": 5,
  "पाँच": 5,
  "छह": 6,
  "छे": 6,
  "सात": 7,
  "आठ": 8,
  "नौ": 9,
  "दस": 10,
  "ग्यारह": 11,
  "बारह": 12,
  "पंद्रह": 15,
  "बीस": 20,
};

/**
 * Normalizes common speech-to-text errors, spoken numbers (English, Hindi, Hinglish),
 * and homophones while preserving original clinical meaning.
 */
export function normalizeAsrTranscript(input: string): string {
  let text = input.trim();

  // Convert regional Indian script digits to ASCII 0-9 (Devanagari, Gujarati, Gurmukhi, Bengali, Telugu, Kannada, Tamil)
  text = text
    .replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[૦-૯]/g, (ch) => String(ch.charCodeAt(0) - 0x0ae6))
    .replace(/[੦-੯]/g, (ch) => String(ch.charCodeAt(0) - 0x0a66))
    .replace(/[০-৯]/g, (ch) => String(ch.charCodeAt(0) - 0x09e6))
    .replace(/[౦-౯]/g, (ch) => String(ch.charCodeAt(0) - 0x0c66))
    .replace(/[೦-೯]/g, (ch) => String(ch.charCodeAt(0) - 0x0ce6))
    .replace(/[௦-௯]/g, (ch) => String(ch.charCodeAt(0) - 0x0be6));

  // Common Indian dairy ASR mishearings
  text = text
    .replace(/\b(the warming|de warming|re-warming|rewarming)\b/gi, "deworming")
    .replace(/\b(wet|bet)\s+(check\s*up|doctor|visit|appointment)\b/gi, "vet $2")
    .replace(/\bcheck\s+up\b/gi, "checkup")
    .replace(/\b(dooth|dud|dood)\b/gi, "doodh")
    .replace(/\b(not eating|stopped eating)\s+father\b/gi, "$1 fodder")
    .replace(/\b(chora|chaara)\b/gi, "chara")
    .replace(/\b(cow|buffalo|goat)\s+zero\s+zero\s+(\d)\b/gi, "$1-00$2")
    .replace(/\b(cow|buffalo|goat)\s+zero\s+(\d{2})\b/gi, "$1-0$2");

  // Homophone "ate" right before a milk unit ("ate litres", "ate leaders")
  text = text.replace(
    /\bate\s+(litres?|liters?|ltrs?|ltr|leaders?|leeters?|litters?|later)\b/gi,
    "8 litres"
  );

  // "X and a half" (English)
  text = text.replace(
    /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen)\s+and\s+a\s+half\b/gi,
    (_m, n: string) => {
      const val = /^\d+$/.test(n) ? Number(n) : SPOKEN_UNITS[n.toLowerCase()];
      return Number.isFinite(val) ? String(val + 0.5) : _m;
    }
  );

  // Hindi/Hinglish half fractions: "साढ़े सात" / "sade saat" / "ढाई" / "डेढ़"
  text = text
    .replace(/\b(dedh|डेढ़)\b/gi, "1.5")
    .replace(/\b(dhai|dhaai|ढाई)\b/gi, "2.5")
    .replace(
      /(?:साढ़े|साढे|sade|sadhe)\s*(\d+|ek|do|teen|char|chaar|paanch|panch|chhe|che|saat|sat|aath|ath|nau|das|gyarah|barah|एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ|दस|ग्यारह|बारह)/gi,
      (_m, n: string) => {
        const val = /^\d+$/.test(n) ? Number(n) : SPOKEN_UNITS[n.toLowerCase()] ?? SPOKEN_UNITS[n];
        return Number.isFinite(val) ? String(val + 0.5) : _m;
      }
    );

  // Spoken numbers immediately before milk/day units
  const spokenKeys = Object.keys(SPOKEN_UNITS)
    .sort((a, b) => b.length - a.length)
    .join("|");
  const unitRegex = new RegExp(
    `(?:^|\\s)(${spokenKeys})(?=\\s+(?:litres?|liters?|ltrs?|ltr|leaders?|leeters?|litters?|later|kg|kilo|milk|doodh|dudh|days?|लीटर|लिटर|दूध|किलो|दिन))`,
    "gi"
  );
  text = text.replace(unitRegex, (match, word: string) => {
    const val = SPOKEN_UNITS[word.toLowerCase()] ?? SPOKEN_UNITS[word];
    return val !== undefined ? match.replace(word, String(val)) : match;
  });

  // Misheard "leaders / leeters / litters / later" right after a number
  text = text.replace(
    /(\d+(?:\.\d+)?)\s*(?:leaders?|leeters?|leaters?|litters?|later)\b/gi,
    "$1 litres"
  );

  // "vacation" when spoken with reminder / animal context -> vaccination
  if (/(remind|tomorrow|today|cow|buffalo|goat|gauri|checkup|shot|dose)/i.test(text)) {
    text = text.replace(/\bvacation\b/gi, "vaccination");
  }

  return text.replace(/\s+/g, " ").trim();
}

export function matchAnimalInText(
  text: string,
  animals: Animal[],
  focusAnimalId?: number
): Animal | null {
  const lower = text.toLowerCase();

  // 1. Exact ear tag match (e.g. COW-001 or "cow 001")
  const compactText = lower.replace(/[\s_-]+/g, "");
  for (const animal of animals) {
    const tagLower = animal.tagNumber.toLowerCase();
    if (
      lower.includes(tagLower) ||
      compactText.includes(tagLower.replace(/[\s_-]+/g, ""))
    ) {
      return animal;
    }
  }

  // 2. Exact name or known Hindi alias match
  for (const animal of animals) {
    const nameLower = animal.name.toLowerCase();
    const escaped = nameLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const nameBoundary = new RegExp(`(?:^|[\\s,.;:!?'"’“”()।])${escaped}(?:$|[\\s,.;:!?'"’“”()।])`, "i");
    if (nameBoundary.test(text)) {
      return animal;
    }
    const aliases = HINDI_NAME_ALIASES[nameLower] ?? [];
    if (aliases.some((alias) => lower.includes(alias.toLowerCase()))) {
      return animal;
    }
  }

  // When the farmer is explicitly on a specific animal's profile/context,
  // honor that animal unless another registered animal was explicitly named above.
  // This prevents loose fuzzy matching on unrelated words from jumping to another animal.
  if (focusAnimalId) {
    const focused = animals.find((a) => a.id === focusAnimalId);
    if (focused) return focused;
  }

  // 3. Fuzzy + phonetic match for ASR misspellings (e.g. "Gory" / "Glory" / "Gowri" -> "Gauri")
  const tokens = text
    .split(/[\s,.;:!?'"’“”()।]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 4 && !STOP_WORDS.has(t.toLowerCase()));

  let bestMatch: { animal: Animal; score: number } | null = null;
  for (const animal of animals) {
    const targetName = animal.name.toLowerCase();
    const targetSkeleton = phoneticSkeleton(targetName);
    if (targetSkeleton.length < 3) continue;

    for (const token of tokens) {
      const tokLower = token.toLowerCase();
      if (/^\d+$/.test(tokLower)) continue;
      const tokSkeleton = phoneticSkeleton(tokLower);
      if (tokSkeleton.length < 3) continue;

      const skelDist = levenshtein(tokSkeleton, targetSkeleton);
      const rawDist = levenshtein(tokLower, targetName);

      if (skelDist === 0) {
        // Exact phonetic hit (e.g., Gory / Gouri / Gowri -> Gauri)
        if (!bestMatch || bestMatch.score > 0) {
          bestMatch = { animal, score: 0 };
        }
      } else if (
        skelDist <= 1 &&
        rawDist <= 2 &&
        tokSkeleton[0] === targetSkeleton[0]
      ) {
        // Close sound-alike with matching starting sound (e.g., Glory -> Gauri)
        const score = skelDist + rawDist * 0.25;
        if (!bestMatch || score < bestMatch.score) {
          bestMatch = { animal, score };
        }
      }
    }
  }

  if (bestMatch) {
    return bestMatch.animal;
  }

  if (animals.length === 1) {
    return animals[0];
  }

  return null;
}

/**
 * Picks the strongest transcript from multiple Web Speech API alternatives
 * by rewarding registered animal matches, numbers, and farm vocabulary.
 */
export function selectBestTranscript(
  primary: string,
  alternatives: string[] | undefined,
  animals: Animal[]
): string {
  const candidates = Array.from(
    new Set([primary, ...(alternatives ?? [])].map((s) => s.trim()).filter(Boolean))
  );
  if (candidates.length <= 1) return primary;

  let best = candidates[0];
  let bestScore = -1;

  for (let idx = 0; idx < candidates.length; idx += 1) {
    const raw = candidates[idx];
    const norm = normalizeAsrTranscript(raw);
    const lower = norm.toLowerCase();
    let score = idx === 0 ? 1.5 : 0; // slight preference for top ASR hypothesis

    // Strong boost for exact animal name / tag match
    for (const a of animals) {
      if (lower.includes(a.name.toLowerCase()) || lower.includes(a.tagNumber.toLowerCase())) {
        score += 5;
      }
      const aliases = HINDI_NAME_ALIASES[a.name.toLowerCase()] ?? [];
      if (aliases.some((al) => lower.includes(al.toLowerCase()))) {
        score += 5;
      }
    }

    // Boost for domain vocabulary
    if (/(milk|doodh|dudh|litres?|liters?|दूध|लीटर)/i.test(norm)) score += 2.5;
    if (/(vaccin|deworm|vet|doctor|checkup|fever|fodder|chara|eating|बुखार|चारा|टीका)/i.test(norm)) {
      score += 2;
    }
    if (/\d+(?:\.\d+)?/.test(norm)) score += 1.5;

    if (score > bestScore) {
      bestScore = score;
      best = raw;
    }
  }

  return best;
}

export function extractDateFromText(
  text: string,
  intentHint: "past_or_today" | "future"
): string {
  const today = getTodayISO();
  const lower = text.toLowerCase();

  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch && isValidISODate(isoMatch[1])) {
    return isoMatch[1];
  }

  if (/\b(day after tomorrow|parso|परसों|परवा|પરમદિવસે|ਪਰਸੋਂ)\b/i.test(text)) {
    return addDaysISO(today, 2);
  }
  if (
    /\b(tomorrow|tmrw)\b/i.test(lower) ||
    /(उद्या|કાલે|ਕੱਲ੍ਹ|நாளை|రేపు|ನಾಳೆ|আগামীকাল)/.test(text)
  ) {
    return addDaysISO(today, 1);
  }
  if (
    /\b(yesterday)\b/i.test(lower) ||
    /(काल|ગઈકાલે|ગયા કાલે|gaikale|gai kale|நேற்று|నిన్న|ನಿನ್ನೆ|গতকাল)/.test(text)
  ) {
    return addDaysISO(today, -1);
  }
  if (/\b(kal)\b/i.test(lower) || /कल/.test(text)) {
    return intentHint === "future"
      ? addDaysISO(today, 1)
      : addDaysISO(today, -1);
  }
  if (
    /\b(next week|agle hafte)\b/i.test(lower) ||
    /अगले हफ्ते|अगले सप्ताह/.test(text)
  ) {
    return addDaysISO(today, 7);
  }
  const inDays = lower.match(/in\s+(\d{1,2})\s+days?/i);
  if (inDays) {
    return addDaysISO(today, Number(inDays[1]));
  }
  const hindiDays = text.match(/(\d{1,2})\s*दिन\s*(बाद|में)/);
  if (hindiDays) {
    return addDaysISO(today, Number(hindiDays[1]));
  }

  return today;
}

function extractMilkLitres(text: string): number | null {
  const patterns = [
    /(\d+(?:\.\d+)?)\s*(?:litres?|liters?|ltrs?|ltr|l\b|लीटर|लिटर|લિટર|ਲੀਟਰ|லிட்டர்|లీటర్లు|లీటర్|ಲೀಟರ್|লিটার)/i,
    /(?:milk|doodh|dudh|दूध|દૂધ|ਦੁੱਧ|பால்|పాలు|ಹಾಲು|দুধ)[^\d]{0,18}(\d+(?:\.\d+)?)/i,
    /(\d+(?:\.\d+)?)\s*(?:kg|kilo|किलो|કિલો|ਕਿਲੋ)\s*(?:milk|doodh|dudh|दूध|દૂધ|ਦੁੱਧ)/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const value = Number.parseFloat(m[1]);
      if (Number.isFinite(value) && value > 0 && value <= 120) {
        return Math.round(value * 100) / 100;
      }
    }
  }
  return null;
}

function detectReminderCategory(text: string): ReminderCategory {
  if (/vaccin|tika|टीका|लसीकरण|રસીકરણ|ਟੀਕਾਕਰਨ|தடுப்பூசி|టీకా|ಲಸಿಕೆ|টিকা/i.test(text))
    return "Vaccination";
  if (/deworm|kide|कीड़े|कृमि|जंतनाशक|કૃમિનાશક/i.test(text)) return "Deworming";
  if (
    /vet|doctor|checkup|check-up|डॉक्टर|चेकअप|चिकित्सक|तपासणी|ડૉક્ટર|ਡਾਕਟਰ|மருத்துவர்|వెటర్నరీ|ಪಶುವೈದ್ಯ|পশুচিকিৎসক/i.test(
      text
    )
  ) {
    return "Veterinary Appointment";
  }
  if (/medicine|dawa|tablet|दवा|औषध|દવા|ਦਵਾਈ|மருந்து|మందు|ಔಷಧ|ওষুধ/i.test(text))
    return "Medicine";
  return "General Care";
}

function detectHealthCategory(text: string): HealthCategory {
  if (/vaccin|tika|टीका|लसीकरण|રસીકરણ|ਟੀਕਾਕਰਨ|தடுப்பூசி|టీకా|ಲಸಿಕೆ|টিকা/i.test(text))
    return "Vaccination";
  if (
    /vet|doctor|checkup|डॉक्टर|चिकित्सक|तपासणी|ડૉક્ટર|ਡਾਕਟਰ|மருத்துவர்|వెటర్నరీ|ಪಶುವೈದ್ಯ|পশুচিকিৎসক/i.test(
      text
    )
  )
    return "Veterinary Visit";
  if (/treat|medicine|injection|dawa|इलाज|दवा|औषध|દવા|ਦਵਾਈ|மருந்து|మందు|ಔಷಧ|ওষুধ/i.test(text))
    return "Treatment";
  if (
    detectSeriousSymptom(text) ||
    /sick|weak|letharg|cough|pain|swollen|fever|eat|appetite|udder|fodder|बीमार|सुस्त|दर्द|सूजन|कमजोर|खा नहीं|नहीं खा|ताप|खात नाही|ખાતી નથી|ਨਹੀਂ ਖਾ|சாப்பிடவில்லை|తినడం లేదు|ತಿನ್ನುತ್ತಿಲ್ಲ|খাচ্ছে না/i.test(
      text
    )
  ) {
    return "Symptoms";
  }
  return "General Observation";
}

function cleanReminderTitle(
  text: string,
  category: ReminderCategory,
  animalName?: string
): string {
  const cleaned = text
    .replace(
      /^(please\s+)?(remind me to|set a reminder to|set reminder for|remember to|schedule)\s+/i,
      ""
    )
    .replace(
      /^(कृपया\s+)?(मुझे\s+)?(याद दिलाना|रिमाइंडर लगाओ|याद दिलाओ)\s*(कि)?\s*/i,
      ""
    )
    .replace(/\b(tomorrow|today|next week|day after tomorrow|kal|aaj)\b/gi, "")
    .replace(/(कल|आज|परसों|की याद दिलाना|याद दिलाना|याद दिलाओ)/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.।,]+$/g, "")
    .trim();

  if (cleaned.length < 4) {
    return animalName ? `${category} for ${animalName}` : category;
  }
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function parseUtterance(
  rawMessage: string,
  animals: Animal[],
  preferredLanguage: LanguageCode,
  focusAnimalId?: number,
  alternatives?: string[]
): ParsedUtterance {
  const chosenRaw = selectBestTranscript(rawMessage, alternatives, animals);
  const normalized = normalizeAsrTranscript(chosenRaw);
  const language = detectLanguageFromText(normalized, preferredLanguage);
  const lower = normalized.toLowerCase();
  const matchedAnimal = matchAnimalInText(normalized, animals, focusAnimalId);

  const isQuestion =
    normalized.includes("?") ||
    /^(what|how|has|have|did|is|are|show|tell|when|any|list|give me)\b/i.test(
      lower
    ) ||
    /(क्या|कैसा|कैसी|कब|कितना|बताओ|दिखाओ|हुआ|बदलाव|काय झाले|बदल|શું થયું|કેટલું|કેટલી|ક્યારે|કેમ|શું|કહો|બતાવો|ફેરફાર|ketlu|ketli|ketla|shu thayu|shu|batavo|kaho|ਕੀ ਹੋਇਆ|ਬਦਲਾਅ|என்ன நடந்தது|மாற்றம்|ఏమైంది|మార్పు|ಏನಾಯಿತು|ಬದಲಾವಣೆ|কী হয়েছে|পরিবর্তন)/.test(
      normalized
    );

  // 1. Reminder creation
  const isReminderCreate =
    /\b(remind|reminder|schedule|don't forget|yaad dilana|yaad dilao)\b/i.test(
      lower
    ) ||
    /(याद दिला|रिमाइंडर|आठवण|યાદ અપાવ|ਯਾਦ ਦਿਵਾ|நினைவூட்டு|గుర్తు చేయండి|ನೆನಪಿಸಿ|মনে করিয়ে)/.test(
      normalized
    );

  if (isReminderCreate && !/^(what|show|list|any|which)\b/i.test(lower)) {
    const reminderCategory = detectReminderCategory(normalized);
    const date = extractDateFromText(normalized, "future");
    return {
      raw: chosenRaw,
      normalized,
      language,
      intent: "create_reminder",
      matchedAnimal,
      date,
      quantityLitres: null,
      healthCategory: "General Observation",
      reminderCategory,
      extractedTitle: cleanReminderTitle(
        normalized,
        reminderCategory,
        matchedAnimal?.name
      ),
      isSerious: false,
    };
  }

  // 2. Queries
  if (
    isQuestion ||
    /\b(summary|history|status|report|overview)\b/i.test(lower)
  ) {
    // "Last week" means the previous seven complete days; "past 7 days"
    // includes today. Keep the range explicit so retrieval never silently
    // falls back to today's records.
    const previousWeek = /\b(last week|previous week|past week|pichhle hafte|pichhle saptah|gaya athvadiye|gaya hafta|pachhla athvadiya)\b|પાછલા અઠવાડિયે|ગયા અઠવાડિયે|ਪਿਛਲੇ ਹਫ਼ਤੇ|கடந்த வாரம்|గత వారం|ಕಳೆದ ವಾರ|গত সপ্তাহ/i.test(normalized);
    const pastSevenDays = /\b(past 7 days|last 7 days|past seven days|last seven days)\b/i.test(normalized);
    if (previousWeek || pastSevenDays) {
      const today = getTodayISO();
      const historyEndDate = previousWeek ? addDaysISO(today, -1) : today;
      const historyStartDate = previousWeek ? addDaysISO(today, -7) : addDaysISO(today, -6);
      return {
        raw: chosenRaw,
        normalized,
        language,
        intent: "query_history",
        matchedAnimal,
        date: historyEndDate,
        historyStartDate,
        historyEndDate,
        quantityLitres: null,
        healthCategory: "General Observation",
        reminderCategory: "General Care",
        extractedTitle: normalized,
        isSerious: false,
      };
    }

    if (
      /(milk|doodh|dudh|production|yield|दूध|દૂધ|દૂધનું|દૂધમાં|દૂધનો|દૂધનું ઉત્પાદન|દૂધ આપ્યું|દૂધ|ਦੁੱਧ|பால்|పాలు|ಹಾಲು|দুধ)/i.test(
        normalized
      ) &&
      /(change|changed|trend|compare|drop|increase|decrease|average|history|बदलाव|कम|ज्यादा|औसत|बदल|ફેરફાર|ਬਦਲਾਅ|மாற்றம்|మార్పు|ಬದಲಾವಣೆ|পরিবর্তন)/i.test(
        normalized
      )
    ) {
      return {
        raw: chosenRaw,
        normalized,
        language,
        intent: "query_milk_trend",
        matchedAnimal,
        date: getTodayISO(),
        quantityLitres: null,
        healthCategory: "General Observation",
        reminderCategory: "General Care",
        extractedTitle: normalized,
        isSerious: false,
      };
    }

    if (
      /(reminder|task|due|schedule|upcoming|overdue|याद|काम)/i.test(normalized)
    ) {
      return {
        raw: chosenRaw,
        normalized,
        language,
        intent: "query_reminders",
        matchedAnimal,
        date: getTodayISO(),
        quantityLitres: null,
        healthCategory: "General Observation",
        reminderCategory: "General Care",
        extractedTitle: normalized,
        isSerious: false,
      };
    }

    if (
      /(happened|today|aaj|आज|આજે|ગઈકાલે|ગયા કાલે|હમણાં|તાજેતરનું|તાજેતરના|તાજેતરની|કેટલું દૂધ આપ્યું|દૂધ આપ્યું|recent|log|activity)/i.test(normalized) &&
      !/(health history|medical history)/i.test(lower)
    ) {
      return {
        raw: chosenRaw,
        normalized,
        language,
        intent: "query_today",
        matchedAnimal,
        date: extractDateFromText(normalized, "past_or_today"),
        quantityLitres: null,
        healthCategory: "General Observation",
        reminderCategory: "General Care",
        extractedTitle: normalized,
        isSerious: false,
      };
    }

    if (
      /(health|sick|symptom|vet|doctor|vaccin|बीमार|स्वास्थ्य|डॉक्टर)/i.test(
        normalized
      )
    ) {
      return {
        raw: chosenRaw,
        normalized,
        language,
        intent: "query_health",
        matchedAnimal,
        date: getTodayISO(),
        quantityLitres: null,
        healthCategory: "General Observation",
        reminderCategory: "General Care",
        extractedTitle: normalized,
        isSerious: false,
      };
    }

    if (/(milk|doodh|dudh|दूध|દૂધ|ਦੁੱਧ|பால்|పాలు|ಹಾಲು|দুধ)/i.test(normalized)) {
      return {
        raw: chosenRaw,
        normalized,
        language,
        intent: "query_milk_trend",
        matchedAnimal,
        date: getTodayISO(),
        quantityLitres: null,
        healthCategory: "General Observation",
        reminderCategory: "General Care",
        extractedTitle: normalized,
        isSerious: false,
      };
    }

    if (matchedAnimal) {
      return {
        raw: chosenRaw,
        normalized,
        language,
        intent: "query_animal_summary",
        matchedAnimal,
        date: getTodayISO(),
        quantityLitres: null,
        healthCategory: "General Observation",
        reminderCategory: "General Care",
        extractedTitle: normalized,
        isSerious: false,
      };
    }
  }

  // 3. Milk recording
  const quantityLitres = extractMilkLitres(normalized);
  if (
    quantityLitres !== null &&
    /(milk|doodh|dudh|litr|liter|दूध|लीटर|लिटर|દૂધ|લિટર|ਦੁੱਧ|ਲੀਟਰ|பால்|லிட்டர்|పాలు|లీటర్|ಹಾಲು|ಲೀಟರ್|দুধ|লিটার|yield|gave|diya|दिया|दिले|આપ્યું|ਦਿੱਤਾ|கொடுத்தாள்|ఇచ్చింది|ಕೊಟ್ಟಿದ್ದಾಳೆ|দিয়েছে)/i.test(
      normalized
    )
  ) {
    return {
      raw: chosenRaw,
      normalized,
      language,
      intent: "log_milk",
      matchedAnimal,
      date: extractDateFromText(normalized, "past_or_today"),
      quantityLitres,
      healthCategory: "General Observation",
      reminderCategory: "General Care",
      extractedTitle: `${quantityLitres} L daily milk yield`,
      isSerious: false,
    };
  }

  // 4. Health observation / symptom logging
  const looksLikeHealth =
    detectSeriousSymptom(normalized) ||
    /(eat|eating|feed|fodder|appetite|fever|cough|limp|weak|sick|letharg|vet|doctor|vaccin|treat|medicine|udder|swollen|bloat|diarrhea|injury|wound|observ|health|chara|bukhar|bimar|चारा|बुखार|बीमार|खा नहीं|नहीं खा|सुस्त|दवा|टीका|चोट|स्वास्थ्य|खात नाही|ताप|ઘાસચારો|ખાતી નથી|ਤਾਵ|ਚਾਰਾ|ਨਹੀਂ ਖਾ|தீவனம்|சாப்பிடவில்லை|మేత|తినడం లేదు|ಮೇವು|ತಿನ್ನುತ್ತಿಲ್ಲ|খাবার|খাচ্ছে না)/i.test(
      normalized
    );

  if (looksLikeHealth) {
    const healthCategory = detectHealthCategory(normalized);
    const isSerious =
      healthCategory === "Symptoms" || detectSeriousSymptom(normalized);
    return {
      raw: chosenRaw,
      normalized,
      language,
      intent: "log_health",
      matchedAnimal,
      date: extractDateFromText(normalized, "past_or_today"),
      quantityLitres: null,
      healthCategory,
      reminderCategory: "General Care",
      extractedTitle:
        normalized.length > 72 ? `${normalized.slice(0, 69)}...` : normalized,
      isSerious,
    };
  }

  if (/\b(help|hi|hello|namaste|नमस्ते|मदद)\b/i.test(normalized)) {
    return {
      raw: chosenRaw,
      normalized,
      language,
      intent: "help",
      matchedAnimal,
      date: getTodayISO(),
      quantityLitres: null,
      healthCategory: "General Observation",
      reminderCategory: "General Care",
      extractedTitle: normalized,
      isSerious: false,
    };
  }

  return {
    raw: chosenRaw,
    normalized,
    language,
    intent: "clarify",
    matchedAnimal,
    date: getTodayISO(),
    quantityLitres: null,
    healthCategory: "General Observation",
    reminderCategory: "General Care",
    extractedTitle: normalized,
    isSerious: false,
  };
}
