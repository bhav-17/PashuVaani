import {
  SUPPORTED_LANGUAGE_CODES,
  type LanguageCode,
} from "@/types/animal";

export interface LanguageConfig {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  speechLocale: string;
  promptName: string;
  samplePrompts: string[];
  vetSafetyNotice: string;
}

export const LANGUAGES: Record<LanguageCode, LanguageConfig> = {
  en: {
    code: "en",
    label: "English (India)",
    nativeLabel: "English",
    speechLocale: "en-IN",
    promptName: "English",
    samplePrompts: [
      "Today Gauri is not eating properly.",
      "Gauri gave 8 litres of milk today.",
      "Remind me to take Gauri for a veterinary checkup tomorrow.",
      "What happened to Gauri today?",
      "Has Gauri's milk production changed?",
    ],
    vetSafetyNotice:
      "For symptoms like reduced appetite, fever, swelling, or weakness, please consult a qualified local veterinarian promptly. PashuVaani logs your observations and never diagnoses or prescribes medication.",
  },
  hi: {
    code: "hi",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    speechLocale: "hi-IN",
    promptName: "Hindi (Devanagari)",
    samplePrompts: [
      "आज गौरी ठीक से चारा नहीं खा रही है।",
      "गौरी ने आज 8 लीटर दूध दिया।",
      "कल गौरी के डॉक्टर चेकअप की याद दिलाना।",
      "आज गौरी के साथ क्या हुआ?",
      "क्या गौरी के दूध में कोई बदलाव आया है?",
    ],
    vetSafetyNotice:
      "चारा न खाना, बुखार, सूजन या कमजोरी जैसे लक्षणों के लिए कृपया जल्द से जल्द योग्य पशु चिकित्सक (वेट) से संपर्क करें। पशुवाणी केवल आपके रिकॉर्ड सुरक्षित रखती है और दवा या निदान नहीं बताती।",
  },
  mr: {
    code: "mr",
    label: "Marathi",
    nativeLabel: "मराठी",
    speechLocale: "mr-IN",
    promptName: "Marathi",
    samplePrompts: [
      "आज गौरी नीट चारा खात नाहीये.",
      "गौरीने आज 8 लिटर दूध दिले.",
      "उद्या गौरीच्या डॉक्टर तपासणीची आठवण करून द्या.",
      "आज गौरीचे काय झाले?",
      "गौरीच्या दुधात काही बदल झाला आहे का?",
    ],
    vetSafetyNotice:
      "चारा न खाणे, ताप, सूज किंवा अशक्तपणा यासारख्या लक्षणांसाठी कृपया त्वरित पात्र पशुवैद्यकांचा सल्ला घ्या. पशुवाणी फक्त नोंदी जतन करते, औषधे सुचवत नाही.",
  },
  gu: {
    code: "gu",
    label: "Gujarati",
    nativeLabel: "ગુજરાતી",
    speechLocale: "gu-IN",
    promptName: "Gujarati",
    samplePrompts: [
      "આજે ગૌરી બરાબર ઘાસચારો ખાતી નથી.",
      "ગૌરીએ આજે 8 લિટર દૂધ આપ્યું.",
      "કાલે ગૌરીના ડૉક્ટર ચેકઅપની યાદ અપાવજો.",
      "આજે ગૌરી સાથે શું થયું?",
      "ગૌરીના દૂધમાં કોઈ ફેરફાર થયો છે?",
    ],
    vetSafetyNotice:
      "ઘાસચારો ન ખાવો, તાવ, સોજો કે નબળાઈ જેવા લક્ષણો માટે કૃપા કરીને તરત જ યોગ્ય પશુચિકિત્સકનો સંપર્ક કરો. પશુવાણી ફક્ત તમારી નોંધ રાખે છે, દવા આપતી નથી.",
  },
  pa: {
    code: "pa",
    label: "Punjabi",
    nativeLabel: "ਪੰਜਾਬੀ",
    speechLocale: "pa-IN",
    promptName: "Punjabi (Gurmukhi)",
    samplePrompts: [
      "ਅੱਜ ਗੌਰੀ ਠੀਕ ਤਰ੍ਹਾਂ ਚਾਰਾ ਨਹੀਂ ਖਾ ਰਹੀ।",
      "ਗੌਰੀ ਨੇ ਅੱਜ 8 ਲੀਟਰ ਦੁੱਧ ਦਿੱਤਾ।",
      "ਕੱਲ੍ਹ ਗੌਰੀ ਦੇ ਡਾਕਟਰ ਚੈੱਕਅਪ ਦੀ ਯਾਦ ਦਿਵਾਉਣਾ।",
      "ਅੱਜ ਗੌਰੀ ਨਾਲ ਕੀ ਹੋਇਆ?",
      "ਕੀ ਗੌਰੀ ਦੇ ਦੁੱਧ ਵਿੱਚ ਕੋਈ ਬਦਲਾਅ ਆਇਆ ਹੈ?",
    ],
    vetSafetyNotice:
      "ਚਾਰਾ ਨਾ ਖਾਣਾ, ਬੁਖਾਰ, ਸੋਜ ਜਾਂ ਕਮਜ਼ੋਰੀ ਵਰਗੇ ਲੱਛਣਾਂ ਲਈ ਕਿਰਪਾ ਕਰਕੇ ਜਲਦੀ ਯੋਗ ਪਸ਼ੂ ਡਾਕਟਰ ਨਾਲ ਸੰਪਰਕ ਕਰੋ। ਪਸ਼ੂਵਾਣੀ ਸਿਰਫ਼ ਰਿਕਾਰਡ ਸੰਭਾਲਦੀ ਹੈ, ਦਵਾਈ ਨਹੀਂ ਦੱਸਦੀ।",
  },
  ta: {
    code: "ta",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    speechLocale: "ta-IN",
    promptName: "Tamil",
    samplePrompts: [
      "இன்று கௌரி சரியாக தீவனம் சாப்பிடவில்லை.",
      "கௌரி இன்று 8 லிட்டர் பால் கொடுத்தாள்.",
      "நாளை கௌரிக்கு கால்நடை மருத்துவர் பரிசோதனையை நினைவூட்டு.",
      "இன்று கௌரிக்கு என்ன நடந்தது?",
      "கௌரியின் பால் அளவில் மாற்றம் உள்ளதா?",
    ],
    vetSafetyNotice:
      "தீவனம் சாப்பிடாமை, காய்ச்சல், வீக்கம் அல்லது சோர்வு போன்ற அறிகுறிகளுக்கு உடனடியாக தகுதியான கால்நடை மருத்துவரை அணுகவும். பசுவாணி பதிவுகளை மட்டுமே சேமிக்கும்.",
  },
  te: {
    code: "te",
    label: "Telugu",
    nativeLabel: "తెలుగు",
    speechLocale: "te-IN",
    promptName: "Telugu",
    samplePrompts: [
      "ఈరోజు గౌరీ సరిగ్గా మేత తినడం లేదు.",
      "గౌరీ ఈరోజు 8 లీటర్ల పాలు ఇచ్చింది.",
      "రేపు గౌరీ వెటర్నరీ చెకప్ గురించి గుర్తు చేయండి.",
      "ఈరోజు గౌరీకి ఏమైంది?",
      "గౌరీ పాల ఉత్పత్తిలో ఏమైనా మార్పు ఉందా?",
    ],
    vetSafetyNotice:
      "మేత తినకపోవడం, జ్వరం, వాపు లేదా నీరసం వంటి లక్షణాలు ఉంటే వెంటనే అర్హత కలిగిన పశువైద్యుడిని సంప్రదించండి. పశువాణి కేవలం రికార్డులను మాత్రమే భద్రపరుస్తుంది.",
  },
  kn: {
    code: "kn",
    label: "Kannada",
    nativeLabel: "ಕನ್ನಡ",
    speechLocale: "kn-IN",
    promptName: "Kannada",
    samplePrompts: [
      "ಇಂದು ಗೌರಿ ಸರಿಯಾಗಿ ಮೇವು ತಿನ್ನುತ್ತಿಲ್ಲ.",
      "ಗೌರಿ ಇಂದು 8 ಲೀಟರ್ ಹಾಲು ಕೊಟ್ಟಿದ್ದಾಳೆ.",
      "ನಾಳೆ ಗೌರಿಯ ಪಶುವೈದ್ಯ ತಪಾಸಣೆ ನೆನಪಿಸಿ.",
      "ಇಂದು ಗೌರಿಗೆ ಏನಾಯಿತು?",
      "ಗೌರಿಯ ಹಾಲಿನ ಪ್ರಮಾಣದಲ್ಲಿ ಬದಲಾವಣೆ ಆಗಿದೆಯೇ?",
    ],
    vetSafetyNotice:
      "ಮೇವು ತಿನ್ನದಿರುವುದು, ಜ್ವರ, ಊತ ಅಥವಾ ದೌರ್ಬಲ್ಯದಂತಹ ಲಕ್ಷಣಗಳಿಗೆ ದಯವಿಟ್ಟು ತಕ್ಷಣ ಪಶುವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ. ಪಶುವಾಣಿ ದಾಖಲೆಗಳನ್ನು ಮಾತ್ರ ಸಂಗ್ರಹಿಸುತ್ತದೆ.",
  },
  bn: {
    code: "bn",
    label: "Bengali",
    nativeLabel: "বাংলা",
    speechLocale: "bn-IN",
    promptName: "Bengali",
    samplePrompts: [
      "আজ গৌরী ঠিকমতো খাবার খাচ্ছে না।",
      "গৌরী আজ 8 লিটার দুধ দিয়েছে।",
      "আগামীকাল গৌরীর পশুচিকিৎসক দেখানোর কথা মনে করিয়ে দিও।",
      "আজ গৌরীর কী হয়েছে?",
      "গৌরীর দুধের পরিমাণে কি কোনো পরিবর্তন হয়েছে?",
    ],
    vetSafetyNotice:
      "খাবার না খাওয়া, জ্বর, ফোলা বা দুর্বলতার মতো লক্ষণ দেখা দিলে অনুগ্রহ করে দ্রুত যোগ্য পশুচিকিৎসকের পরামর্শ নিন। পশুবাণী কেবল তথ্য সংরক্ষণ করে।",
  },
};

export const LANGUAGE_LIST: LanguageConfig[] = SUPPORTED_LANGUAGE_CODES.map(
  (code) => LANGUAGES[code]
);

export function normalizeLanguageCode(raw: unknown): LanguageCode {
  if (
    typeof raw === "string" &&
    SUPPORTED_LANGUAGE_CODES.includes(raw as LanguageCode)
  ) {
    return raw as LanguageCode;
  }
  return "en";
}

export function getSamplePrompts(
  language: LanguageCode,
  animalName?: string | null
): string[] {
  const name = animalName?.trim();
  if (!name) {
    return LANGUAGES[language].samplePrompts;
  }

  switch (language) {
    case "hi":
      return [
        `आज ${name} ठीक से चारा नहीं खा रही है।`,
        `${name} ने आज 8 लीटर दूध दिया।`,
        `कल ${name} के डॉक्टर चेकअप की याद दिलाना।`,
        `आज ${name} के साथ क्या हुआ?`,
      ];
    case "mr":
      return [
        `आज ${name} नीट चारा खात नाहीये.`,
        `${name} ने आज 8 लिटर दूध दिले.`,
        `उद्या ${name} च्या डॉक्टर तपासणीची आठवण करून द्या.`,
        `आज ${name} चे काय झाले?`,
      ];
    case "gu":
      return [
        `આજે ${name} બરાબર ઘાસચારો ખાતી નથી.`,
        `${name} એ આજે 8 લિટર દૂધ આપ્યું.`,
        `કાલે ${name} ના ડૉક્ટર ચેકઅપની યાદ અપાવજો.`,
        `આજે ${name} સાથે શું થયું?`,
      ];
    case "pa":
      return [
        `ਅੱਜ ${name} ਠੀਕ ਤਰ੍ਹਾਂ ਚਾਰਾ ਨਹੀਂ ਖਾ ਰਹੀ।`,
        `${name} ਨੇ ਅੱਜ 8 ਲੀਟਰ ਦੁੱਧ ਦਿੱਤਾ।`,
        `ਕੱਲ੍ਹ ${name} ਦੇ ਡਾਕਟਰ ਚੈੱਕਅਪ ਦੀ ਯਾਦ ਦਿਵਾਉਣਾ।`,
        `ਅੱਜ ${name} ਨਾਲ ਕੀ ਹੋਇਆ?`,
      ];
    case "ta":
      return [
        `இன்று ${name} சரியாக தீவனம் சாப்பிடவில்லை.`,
        `${name} இன்று 8 லிட்டர் பால் கொடுத்தாள்.`,
        `நாளை ${name} கால்நடை மருத்துவர் பரிசோதனையை நினைவூட்டு.`,
        `இன்று ${name} என்ன நடந்தது?`,
      ];
    case "te":
      return [
        `ఈరోజు ${name} సరిగ్గా మేత తినడం లేదు.`,
        `${name} ఈరోజు 8 లీటర్ల పాలు ఇచ్చింది.`,
        `రేపు ${name} వెటర్నరీ చెకప్ గుర్తు చేయండి.`,
        `ఈరోజు ${name} ఏమైంది?`,
      ];
    case "kn":
      return [
        `ಇಂದು ${name} ಸರಿಯಾಗಿ ಮೇವು ತಿನ್ನುತ್ತಿಲ್ಲ.`,
        `${name} ಇಂದು 8 ಲೀಟರ್ ಹಾಲು ಕೊಟ್ಟಿದ್ದಾಳೆ.`,
        `ನಾಳೆ ${name} ಪಶುವೈದ್ಯ ತಪಾಸಣೆ ನೆನಪಿಸಿ.`,
        `ಇಂದು ${name} ಏನಾಯಿತು?`,
      ];
    case "bn":
      return [
        `আজ ${name} ঠিকমতো খাবার খাচ্ছে না।`,
        `${name} আজ 8 লিটার দুধ দিয়েছে।`,
        `আগামীকাল ${name} এর পশুচিকিৎসক দেখানোর কথা মনে করিয়ে দিও।`,
        `আজ ${name} এর কী হয়েছে?`,
      ];
    default:
      return [
        `Today ${name} is not eating properly.`,
        `${name} gave 8 litres of milk today.`,
        `Remind me to take ${name} for a veterinary checkup tomorrow.`,
        `What happened to ${name} today?`,
      ];
  }
}

export function detectLanguageFromText(
  text: string,
  fallback: LanguageCode = "en"
): LanguageCode {
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu"; // Gujarati
  if (/[\u0A00-\u0A7F]/.test(text)) return "pa"; // Gurmukhi (Punjabi)
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta"; // Tamil
  if (/[\u0C00-\u0C7F]/.test(text)) return "te"; // Telugu
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn"; // Kannada
  if (/[\u0980-\u09FF]/.test(text)) return "bn"; // Bengali
  if (/[\u0900-\u097F]/.test(text)) {
    // Distinguish Marathi vs Hindi when Devanagari script is detected
    if (/(आहे|नाहीये|उद्या|दिले|तपासणी|आठवण|झाले|माझ्या|गाईने)/.test(text)) {
      return "mr";
    }
    return fallback === "mr" ? "mr" : "hi";
  }

  const lower = text.toLowerCase();
  const romanHindiMarkers = [
    "aaj",
    "kal",
    "doodh",
    "dudh",
    "chara",
    "khana",
    "nahi",
    "nahin",
    "bukhar",
    "bimar",
    "yaad",
    "dilana",
    "litr",
    "diya",
    "hai",
    "kya",
    "hua",
  ];
  const matches = romanHindiMarkers.filter((w) => lower.includes(w)).length;
  if (matches >= 2) {
    return fallback === "mr" || fallback === "gu" || fallback === "pa"
      ? fallback
      : "hi";
  }
  return fallback;
}
