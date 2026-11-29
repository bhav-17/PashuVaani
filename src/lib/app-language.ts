import { useSyncExternalStore } from "react";
import type { LanguageCode } from "@/types/animal";

const KEY = "pashuvaani-language";
const EVENT = "pashuvaani:language-change";

const COPY: Record<Exclude<LanguageCode, "mr" | "pa" | "ta" | "te" | "kn" | "bn">, Record<string, string>> = {
  en: {},
  hi: {
    Overview:"मुख्य पृष्ठ", "Your voice-powered dairy ledger":"आपका आवाज़ से चलने वाला डेयरी रिकॉर्ड", "Just say what happened.":"बस बताइए क्या हुआ।", "Record milk in seconds, then ask PashuVaani to recall what an animal produced yesterday or last week. Your words are understood locally and every change is confirmed before saving.":"कुछ ही सेकंड में दूध दर्ज करें और पूछें कि किसी पशु ने कल या पिछले हफ़्ते कितना दूध दिया। हर बदलाव सहेजने से पहले आपकी पुष्टि ली जाती है।", "Choose an animal":"पशु चुनें", "Any animal":"कोई भी पशु", "Your records, not guesses":"आपके रिकॉर्ड, अनुमान नहीं", "Answers come from saved entries and clearly say when no record exists.":"जवाब सहेजे गए रिकॉर्ड से मिलते हैं और रिकॉर्ड न होने पर यह साफ़ बताया जाता है।", "You stay in control":"नियंत्रण आपके हाथ में", "Check the animal, quantity and date before confirming a new milk entry.":"दूध की नई प्रविष्टि की पुष्टि से पहले पशु, मात्रा और तारीख जाँचें।", Cow:"गाय", Buffalo:"भैंस", Goat:"बकरी", Sheep:"भेड़", Other:"अन्य", "Filter by species":"पशु के प्रकार से छाँटें", "Could not load milk records.":"दूध के रिकॉर्ड लोड नहीं हो सके।", "Every entry saved by speaking, in one simple history.":"बोलकर दर्ज की गई सभी जानकारी एक ही इतिहास में।", "No records available.":"कोई रिकॉर्ड उपलब्ध नहीं है।", "Try clearing your search or switching species filters.":"खोज हटाएँ या पशु का प्रकार बदलें।", "Reset filters":"फ़िल्टर हटाएँ", "Register your first animal to begin tracking daily care.":"दैनिक देखभाल दर्ज करने के लिए अपना पहला पशु पंजीकृत करें।", "No matching animals found":"कोई मेल खाता पशु नहीं मिला", "Herd directory":"पशु सूची", "Registered animals":"पंजीकृत पशु", "Search name, tag, or breed":"नाम, टैग या नस्ल खोजें", "Latest milk":"नवीनतम दूध", "Care tasks":"देखभाल के काम", Age:"उम्र", Clear:"कोई बकाया नहीं", pending:"बाकी", Animals:"पशु", Records:"रिकॉर्ड", Speak:"बोलें",
    "Your farm has a voice now.":"अब आपका खेत बोलेगा।",
    "Record daily milk and recall past entries just by speaking. No forms, no complicated dashboards.":"रोज़ाना दूध की मात्रा बोलकर दर्ज करें और पुरानी जानकारी पूछें। न फॉर्म भरने की ज़रूरत, न जटिल डैशबोर्ड।",
    "Speak to PashuVaani":"पशुवाणी से बात करें", "Speak naturally. We’ll keep the record.":"स्वाभाविक रूप से बोलें। हम रिकॉर्ड रखेंगे।",
    "Animals in your herd":"आपके पशु", "Milk recorded today":"आज दर्ज दूध", "Recorded milk days":"दूध दर्ज किए गए दिन",
    "Your animals":"आपके पशु", Herd:"पशु समूह", "View all":"सभी देखें",
    "Add your first animal to get started.":"शुरू करने के लिए अपना पहला पशु जोड़ें।",
    "Add animal":"पशु जोड़ें", "Saved from your voice notes":"आपकी आवाज़ से सहेजा गया",
    "Recent milk records":"हाल के दूध रिकॉर्ड", History:"इतिहास", "No milk records yet.":"अभी तक दूध का कोई रिकॉर्ड नहीं है।",
    "Record by voice":"बोलकर दर्ज करें", "No milk yet":"अभी दूध दर्ज नहीं", "Try asking":"पूछकर देखें",
    "Your records are unavailable":"आपके रिकॉर्ड उपलब्ध नहीं हैं", "Try again":"फिर कोशिश करें",
    "Herd directory":"पशु सूची", "Registered animals":"पंजीकृत पशु",
    "Each profile holds its own health journal, daily milk record, care schedule, and voice history.":"हर पशु की प्रोफ़ाइल में स्वास्थ्य, रोज़ाना दूध, देखभाल और आवाज़ का इतिहास रहता है।",
    "Register animal":"पशु पंजीकृत करें", "Search name, tag, or breed":"नाम, टैग या नस्ल खोजें",
    "Search animals":"पशु खोजें", All:"सभी", "No matching animals found":"कोई मेल खाता पशु नहीं मिला",
    "Try clearing your search or switching species filters.":"खोज हटाएँ या पशु का प्रकार बदलें।",
    "Register your first animal to begin tracking daily care.":"दैनिक देखभाल दर्ज करने के लिए अपना पहला पशु पंजीकृत करें।",
    "Reset filters":"फ़िल्टर हटाएँ", "Latest milk":"नवीनतम दूध", "Care tasks":"देखभाल के काम",
    Age:"उम्र", Clear:"कोई बकाया नहीं", pending:"बाकी", "Milk records":"दूध के रिकॉर्ड",
    "Your dairy ledger":"आपका डेयरी रिकॉर्ड", "Every entry saved by speaking, in one simple history.":"बोलकर दर्ज की गई सभी जानकारी एक ही इतिहास में।",
    "Today":"आज", "Total recorded":"कुल दर्ज", "Average per recorded day":"प्रति दर्ज दिन औसत",
    "Saved entries":"सहेजी गई प्रविष्टियाँ", "records":"रिकॉर्ड", "recorded days":"दर्ज दिन",
    "Your milk history will appear here.":"आपके दूध के रिकॉर्ड यहाँ दिखाई देंगे।",
    "Speak your first entry":"अपनी पहली प्रविष्टि बोलें", litres:"लीटर", "Back to home":"मुख्य पृष्ठ पर जाएँ",
    "Your voice-powered dairy ledger":"आपका आवाज़ से चलने वाला डेयरी रिकॉर्ड",
    "Just say what happened.":"बस बताइए क्या हुआ।",
    "Record milk in seconds, then ask PashuVaani to recall what an animal produced yesterday or last week. Your words are understood locally and every change is confirmed before saving.":"कुछ ही सेकंड में दूध दर्ज करें और पूछें कि किसी पशु ने कल या पिछले हफ़्ते कितना दूध दिया। हर बदलाव सहेजने से पहले आपकी पुष्टि ली जाती है।",
    "Any animal":"कोई भी पशु", "Your records, not guesses":"आपके रिकॉर्ड, अनुमान नहीं",
    "Answers come from saved entries and clearly say when no record exists.":"जवाब सहेजे गए रिकॉर्ड से मिलते हैं और रिकॉर्ड न होने पर यह साफ़ बताया जाता है।",
    "You stay in control":"नियंत्रण आपके हाथ में",
    "Check the animal, quantity and date before confirming a new milk entry.":"दूध की नई प्रविष्टि की पुष्टि से पहले पशु, मात्रा और तारीख जाँचें।",
  },
  gu: {
    Overview:"ઝાંખી", Cow:"ગાય", Buffalo:"ભેંસ", Goat:"બકરી", Sheep:"ઘેટું", Other:"અન્ય", "Filter by species":"પ્રાણીના પ્રકાર પ્રમાણે ગોઠવો", "Could not load milk records.":"દૂધના રેકોર્ડ લોડ થઈ શક્યા નથી.", "Every entry saved by speaking, in one simple history.":"બોલીને સાચવેલી દરેક નોંધ એક સરળ ઇતિહાસમાં.", "No records available.":"કોઈ રેકોર્ડ ઉપલબ્ધ નથી.", "Try clearing your search or switching species filters.":"શોધ સાફ કરો અથવા પ્રાણીનો પ્રકાર બદલો.", "Reset filters":"ફિલ્ટર સાફ કરો", "Register your first animal to begin tracking daily care.":"દૈનિક સંભાળ નોંધવા માટે તમારું પહેલું પશુ નોંધાવો.", "No matching animals found":"મેળ ખાતા પશુ મળ્યા નથી", "Search name, tag, or breed":"નામ, ટેગ અથવા જાતિ શોધો", "Latest milk":"છેલ્લું દૂધ", "Care tasks":"સંભાળનાં કામ", Age:"ઉંમર", Clear:"બાકી નથી", pending:"બાકી", "Your voice-powered dairy ledger":"તમારો અવાજ આધારિત ડેરી રેકોર્ડ", "Just say what happened.":"શું થયું તે ફક્ત બોલો.", "Record milk in seconds, then ask PashuVaani to recall what an animal produced yesterday or last week. Your words are understood locally and every change is confirmed before saving.":"થોડી જ ક્ષણોમાં દૂધ નોંધો અને ગઈકાલે કે ગયા અઠવાડિયે કેટલું દૂધ મળ્યું તે પૂછો. સાચવતા પહેલાં દરેક ફેરફારની પુષ્ટિ કરવામાં આવે છે.", "Choose an animal":"પશુ પસંદ કરો", "Your records, not guesses":"તમારા રેકોર્ડ, અંદાજ નહીં", "Answers come from saved entries and clearly say when no record exists.":"જવાબો સાચવેલા રેકોર્ડ પરથી મળે છે અને રેકોર્ડ ન હોય તો સ્પષ્ટ જણાવે છે.", "You stay in control":"નિયંત્રણ તમારા હાથમાં", "Check the animal, quantity and date before confirming a new milk entry.":"દૂધની નવી નોંધની પુષ્ટિ કરતાં પહેલાં પશુ, જથ્થો અને તારીખ તપાસો.", Animals:"પશુઓ", Records:"રેકોર્ડ", Speak:"બોલો",
    "Your farm has a voice now.":"હવે તમારા ખેતરનો પોતાનો અવાજ છે.",
    "Record daily milk and recall past entries just by speaking. No forms, no complicated dashboards.":"રોજનું દૂધ બોલીને નોંધો અને જૂની નોંધો વિશે પૂછો. કોઈ ફોર્મ નહીં, કોઈ જટિલ ડેશબોર્ડ નહીં.",
    "Speak to PashuVaani":"પશુવાણી સાથે વાત કરો", "Speak naturally. We’ll keep the record.":"સહજ રીતે બોલો. અમે નોંધ રાખીશું.",
    "Animals in your herd":"તમારા પશુઓ", "Milk recorded today":"આજે નોંધાયેલું દૂધ", "Recorded milk days":"દૂધ નોંધાયેલા દિવસો",
    "Your animals":"તમારા પશુઓ", Herd:"પશુસમૂહ", "View all":"બધા જુઓ",
    "Add your first animal to get started.":"શરૂ કરવા માટે તમારું પહેલું પશુ ઉમેરો.",
    "Add animal":"પશુ ઉમેરો", "Saved from your voice notes":"તમારા અવાજમાંથી સાચવેલી નોંધ",
    "Recent milk records":"તાજેતરના દૂધના રેકોર્ડ", History:"ઇતિહાસ", "No milk records yet.":"હજુ સુધી દૂધનો કોઈ રેકોર્ડ નથી.",
    "Record by voice":"અવાજથી નોંધો", "No milk yet":"હજુ દૂધ નોંધાયું નથી", "Try asking":"આમ પૂછી જુઓ",
    "Your records are unavailable":"તમારા રેકોર્ડ ઉપલબ્ધ નથી", "Try again":"ફરી પ્રયાસ કરો",
    "Herd directory":"પશુઓની યાદી", "Registered animals":"નોંધાયેલા પશુઓ",
    "Each profile holds its own health journal, daily milk record, care schedule, and voice history.":"દરેક પ્રોફાઇલમાં આરોગ્યની નોંધ, દૈનિક દૂધનો રેકોર્ડ, સંભાળનું સમયપત્રક અને અવાજનો ઇતિહાસ છે.",
    "Register animal":"પશુ નોંધાવો", "Search name, tag, or breed":"નામ, ટેગ અથવા જાતિ શોધો",
    "Search animals":"પશુઓ શોધો", All:"બધા", "No matching animals found":"મેળ ખાતા પશુ મળ્યા નથી",
    "Try clearing your search or switching species filters.":"શોધ સાફ કરો અથવા પશુનો પ્રકાર બદલો.",
    "Register your first animal to begin tracking daily care.":"દૈનિક સંભાળ નોંધવા માટે તમારું પહેલું પશુ નોંધાવો.",
    "Reset filters":"ફિલ્ટર સાફ કરો", "Latest milk":"છેલ્લું દૂધ", "Care tasks":"સંભાળનાં કામ",
    Age:"ઉંમર", Clear:"બાકી નથી", pending:"બાકી", "Milk records":"દૂધના રેકોર્ડ",
    "Your dairy ledger":"તમારો ડેરી રેકોર્ડ", "Every entry saved by speaking, in one simple history.":"બોલીને સાચવેલી દરેક નોંધ એક સરળ ઇતિહાસમાં.",
    Today:"આજે", "Total recorded":"કુલ નોંધાયેલું", "Average per recorded day":"દરેક નોંધાયેલા દિવસની સરેરાશ",
    "Saved entries":"સાચવેલી નોંધો", records:"રેકોર્ડ", "recorded days":"નોંધાયેલા દિવસો",
    "Your milk history will appear here.":"તમારા દૂધના રેકોર્ડ અહીં દેખાશે.",
    "Speak your first entry":"તમારી પહેલી નોંધ બોલો", litres:"લિટર", "Back to home":"મુખ્ય પૃષ્ઠ પર પાછા જાઓ",
    "Your voice-powered dairy ledger":"તમારો અવાજ આધારિત ડેરી રેકોર્ડ",
    "Just say what happened.":"શું થયું તે ફક્ત બોલો.",
    "Record milk in seconds, then ask PashuVaani to recall what an animal produced yesterday or last week. Your words are understood locally and every change is confirmed before saving.":"થોડી જ ક્ષણોમાં દૂધ નોંધો અને ગઈકાલે કે ગયા અઠવાડિયે કેટલું દૂધ મળ્યું તે પૂછો. સાચવતા પહેલાં દરેક ફેરફારની પુષ્ટિ કરવામાં આવે છે.",
    "Any animal":"કોઈપણ પશુ", "Your records, not guesses":"તમારા રેકોર્ડ, અંદાજ નહીં",
    "Answers come from saved entries and clearly say when no record exists.":"જવાબો સાચવેલા રેકોર્ડ પરથી મળે છે અને રેકોર્ડ ન હોય તો સ્પષ્ટ જણાવે છે.",
    "You stay in control":"નિયંત્રણ તમારા હાથમાં",
    "Check the animal, quantity and date before confirming a new milk entry.":"દૂધની નવી નોંધની પુષ્ટિ કરતાં પહેલાં પશુ, જથ્થો અને તારીખ તપાસો.",
  },
};

export function getAppLanguage(): LanguageCode {
  if (typeof window === "undefined") return "en";
  const value = window.localStorage.getItem(KEY);
  return value === "hi" || value === "gu" ? value : "en";
}

export function setAppLanguage(language: LanguageCode) {
  window.localStorage.setItem(KEY, language);
  window.dispatchEvent(new Event(EVENT));
  window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue: language }));
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useAppLanguage() {
  const language = useSyncExternalStore(subscribe, getAppLanguage, () => "en");
  const dictionary = COPY[language as keyof typeof COPY] ?? {};
  return {
    language,
    t: (key: string) => dictionary[key] ?? key,
  };
}
