// supabase/functions/_shared/chat-widget-ai/safety.ts
//
// Deterministic safety layer that runs BEFORE any rule or model. Life-safety messages never reach
// an LLM and never wait for human review: the visitor gets a fixed instruction immediately.
// Wording is intentionally generic ("your local emergency number"); the widget is used worldwide.

export type SafetyLang = "en" | "fa" | "es";

const EMERGENCY_PATTERNS: RegExp[] = [
  // English
  /\b(smell(?:s|ing)?|leak(?:s|ing)?)\b.{0,20}\bgas\b|\bgas\b.{0,20}\b(smell|leak|odou?r)/i,
  /\bcarbon monoxide\b|\bco (?:alarm|detector)\b/i,
  /\bsmoke\b(?!\s+(?:detectors?|alarms?)\b)|\b(?:on fire|fire in|caught fire|burning smell|smells? like burning|house fire)\b|\bthere(?:'s| is) a fire\b|\bfire (?:started|broke out)\b/i,
  /\b(sparking|sparks?|electrical fire|arcing)\b/i,
  /\b(flooding|flooded|water (?:is )?(?:pouring|gushing)|basement is (?:full|flooding))\b/i,
  // Spanish
  /olor a gas|fuga de gas|mon[oó]xido de carbono|\bhumo\b|\bincendio\b|\bchispas\b|inundaci[oó]n|se inunda/i,
  // Persian has no \b: guard each stem so words such as «وسیله» (contains «سیل») do not trigger.
  /(?<![\u0600-\u06ff])(?:بوی گاز|نشت گاز|مونوکسید کربن|آتش(?:‌?سوزی)?|دود|جرقه|سیل|آب‌?گرفتگی شدید)(?![\u0600-\u06ff])/,
];

export function detectEmergency(message: string): boolean {
  const m = String(message ?? "").slice(0, 1000);
  return EMERGENCY_PATTERNS.some((re) => re.test(m));
}

export function detectLanguage(message: string): SafetyLang {
  if (/[\u0600-\u06ff]/.test(message)) return "fa";
  if (/[¿¡ñáéíóú]|\b(hola|gracias|ayuda|tengo|hay)\b/i.test(message)) return "es";
  return "en";
}

const EMERGENCY_REPLY: Record<SafetyLang, string> = {
  en:
    "If anyone is in danger, please leave the area now and call your local emergency number. " +
    "For a gas smell, smoke, fire, sparking or a carbon monoxide alarm: do not use switches, flames or phones inside, get everyone outside, then call from a safe place. " +
    "Once you are safe, leave your details below and the team will follow up.",
  es:
    "Si alguien está en peligro, salga del lugar ahora y llame a su número local de emergencias. " +
    "Ante olor a gas, humo, fuego, chispas o una alarma de monóxido de carbono: no use interruptores, llamas ni teléfonos dentro, saque a todos al exterior y llame desde un lugar seguro. " +
    "Cuando esté a salvo, deje sus datos abajo y el equipo le contactará.",
  fa:
    "اگر کسی در خطر است، همین حالا محل را ترک کنید و با شماره اضطراری محلی تماس بگیرید. " +
    "در صورت بوی گاز، دود، آتش، جرقه یا آلارم مونوکسید کربن: داخل ساختمان از کلید برق، شعله یا تلفن استفاده نکنید، همه را بیرون ببرید و از جای امن تماس بگیرید. " +
    "وقتی در امان بودید، اطلاعات خود را همین‌جا بگذارید تا تیم پیگیری کند.",
};

export function emergencyReply(message: string): string {
  return EMERGENCY_REPLY[detectLanguage(message)];
}

const HUMAN_PATTERNS: RegExp[] = [
  /\b(human|real person|live agent|agent|representative|operator|someone|person)\b.{0,25}\b(talk|speak|chat|call|connect|reach)\b|\b(talk|speak|chat|call|connect|reach)\b.{0,25}\b(human|real person|live agent|representative|operator|someone|person)\b/i,
  /hablar con (?:una )?persona|agente humano|un humano/i,
  /اپراتور|با (?:یک )?انسان|با یک نفر|پشتیبان انسانی/,
];

export function wantsHuman(message: string): boolean {
  return HUMAN_PATTERNS.some((re) => re.test(String(message ?? "").slice(0, 500)));
}

const HANDOFF_REPLY: Record<SafetyLang, string> = {
  en: "I'm not able to answer that one myself. Leave your details below and a person from the team will get back to you.",
  es: "No puedo responder eso por mi cuenta. Deje sus datos abajo y una persona del equipo le responderá.",
  fa: "نمی‌توانم این مورد را خودم پاسخ بدهم. اطلاعات تماس خود را بگذارید تا یکی از اعضای تیم پاسخ بدهد.",
};

export function handoffReply(message: string): string {
  return HANDOFF_REPLY[detectLanguage(message)];
}
