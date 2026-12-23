import { useTranslation } from 'react-i18next';
import type { ModuleId } from '@/lib/navModules';

export interface MenuStrings {
  customize: string;
  title: string;
  intro: string;
  close: string;
  done: string;
  showAll: string;
  modules: Record<ModuleId, readonly [name: string, description: string]>;
}

export const MENU_STRINGS: Record<string, MenuStrings> = {
  en: {
    customize: "Customize menu",
    title: "Your menu",
    intro: "Calls, jobs, customers and money are always here. Switch on anything else you use.",
    close: "Close",
    done: "Done",
    showAll: "Show full menu",
    modules: {
      dispatch: ["Dispatch", "Dispatch board, live map and tasks"],
      reports: ["Reports", "Analytics, profit and cash flow"],
      marketing: ["Marketing", "Reviews, email and referrals"],
      equipment: ["Equipment", "Equipment, stock, vehicles and purchasing"],
      team: ["Team", "Team chat, payroll, expenses and time off"],
      ai: ["AI controls", "Call scripts, answer quality and automations"],
    },
  },
  fa: {
    customize: "تنظیم منو",
    title: "منوی شما",
    intro: "تماس‌ها، کارها، مشتریان و امور مالی همیشه اینجاست. هر بخش دیگری را که لازم دارید روشن کنید.",
    close: "بستن",
    done: "تمام",
    showAll: "نمایش منوی کامل",
    modules: {
      dispatch: ["اعزام", "تابلوی اعزام، نقشهٔ زنده و وظایف"],
      reports: ["گزارش‌ها", "تحلیل، سود و جریان نقدی"],
      marketing: ["بازاریابی", "نظرات مشتریان، ایمیل و معرفی‌ها"],
      equipment: ["تجهیزات", "تجهیزات، موجودی، خودروها و خرید"],
      team: ["تیم", "گفت‌وگوی تیم، حقوق، هزینه‌ها و مرخصی"],
      ai: ["کنترل هوش مصنوعی", "متن تماس، کیفیت پاسخ و خودکارسازی"],
    },
  },
  es: {
    customize: "Personalizar menú",
    title: "Tu menú",
    intro: "Llamadas, trabajos, clientes y dinero siempre están aquí. Activa lo demás que uses.",
    close: "Cerrar",
    done: "Listo",
    showAll: "Mostrar menú completo",
    modules: {
      dispatch: ["Despacho", "Panel de despacho, mapa en vivo y tareas"],
      reports: ["Informes", "Análisis, rentabilidad y flujo de caja"],
      marketing: ["Marketing", "Reseñas, correo y recomendaciones"],
      equipment: ["Equipos", "Equipos, inventario, vehículos y compras"],
      team: ["Equipo de trabajo", "Chat, nómina, gastos y ausencias"],
      ai: ["Control de IA", "Guiones, calidad de respuestas y automatizaciones"],
    },
  },
  fr: {
    customize: "Personnaliser le menu",
    title: "Votre menu",
    intro: "Appels, interventions, clients et finances sont toujours là. Activez le reste selon vos besoins.",
    close: "Fermer",
    done: "Terminé",
    showAll: "Afficher le menu complet",
    modules: {
      dispatch: ["Répartition", "Planning, carte en direct et tâches"],
      reports: ["Rapports", "Analyses, rentabilité et trésorerie"],
      marketing: ["Marketing", "Avis, e-mails et parrainages"],
      equipment: ["Équipements", "Équipements, stock, véhicules et achats"],
      team: ["Équipe", "Messagerie, paie, dépenses et congés"],
      ai: ["Contrôle de l’IA", "Scripts, qualité des réponses et automatisations"],
    },
  },
  de: {
    customize: "Menü anpassen",
    title: "Ihr Menü",
    intro: "Anrufe, Aufträge, Kunden und Finanzen sind immer da. Schalten Sie ein, was Sie sonst nutzen.",
    close: "Schließen",
    done: "Fertig",
    showAll: "Vollständiges Menü anzeigen",
    modules: {
      dispatch: ["Disposition", "Plantafel, Live-Karte und Aufgaben"],
      reports: ["Berichte", "Analysen, Gewinn und Cashflow"],
      marketing: ["Marketing", "Bewertungen, E-Mail und Empfehlungen"],
      equipment: ["Ausrüstung", "Geräte, Lager, Fahrzeuge und Einkauf"],
      team: ["Team", "Teamchat, Lohn, Ausgaben und Urlaub"],
      ai: ["KI-Steuerung", "Gesprächsleitfäden, Antwortqualität und Automatisierung"],
    },
  },
  ar: {
    customize: "تخصيص القائمة",
    title: "قائمتك",
    intro: "المكالمات والأعمال والعملاء والمال موجودة دائمًا. فعّل ما تستخدمه غير ذلك.",
    close: "إغلاق",
    done: "تم",
    showAll: "عرض القائمة الكاملة",
    modules: {
      dispatch: ["التوزيع", "لوحة التوزيع والخريطة المباشرة والمهام"],
      reports: ["التقارير", "التحليلات والربح والتدفق النقدي"],
      marketing: ["التسويق", "التقييمات والبريد والإحالات"],
      equipment: ["المعدات", "المعدات والمخزون والمركبات والمشتريات"],
      team: ["الفريق", "دردشة الفريق والرواتب والمصروفات والإجازات"],
      ai: ["التحكم بالذكاء الاصطناعي", "نصوص المكالمات وجودة الرد والأتمتة"],
    },
  },
  hi: {
    customize: "मेनू बदलें",
    title: "आपका मेनू",
    intro: "कॉल, जॉब, ग्राहक और पैसे हमेशा यहाँ रहते हैं। बाकी जो चाहिए, उसे चालू करें।",
    close: "बंद करें",
    done: "हो गया",
    showAll: "पूरा मेनू दिखाएँ",
    modules: {
      dispatch: ["डिस्पैच", "डिस्पैच बोर्ड, लाइव मैप और कार्य"],
      reports: ["रिपोर्ट", "विश्लेषण, मुनाफ़ा और कैश फ़्लो"],
      marketing: ["मार्केटिंग", "रिव्यू, ईमेल और रेफ़रल"],
      equipment: ["उपकरण", "उपकरण, स्टॉक, वाहन और खरीद"],
      team: ["टीम", "टीम चैट, वेतन, खर्च और छुट्टी"],
      ai: ["AI नियंत्रण", "कॉल स्क्रिप्ट, जवाब की गुणवत्ता और ऑटोमेशन"],
    },
  },
  ja: {
    customize: "メニューを調整",
    title: "あなたのメニュー",
    intro: "通話・作業・顧客・お金はいつでもここにあります。ほかに使うものをオンにしてください。",
    close: "閉じる",
    done: "完了",
    showAll: "すべてのメニューを表示",
    modules: {
      dispatch: ["配車", "配車ボード、ライブマップ、タスク"],
      reports: ["レポート", "分析、利益、キャッシュフロー"],
      marketing: ["マーケティング", "レビュー、メール、紹介"],
      equipment: ["機器", "機器、在庫、車両、仕入れ"],
      team: ["チーム", "チャット、給与、経費、休暇"],
      ai: ["AI の管理", "通話スクリプト、応答品質、自動化"],
    },
  },
  zh: {
    customize: "自定义菜单",
    title: "你的菜单",
    intro: "通话、工单、客户和账款始终在这里。按需开启其他功能。",
    close: "关闭",
    done: "完成",
    showAll: "显示完整菜单",
    modules: {
      dispatch: ["派单", "派单看板、实时地图和任务"],
      reports: ["报表", "分析、利润和现金流"],
      marketing: ["营销", "评价、邮件和推荐"],
      equipment: ["设备", "设备、库存、车辆和采购"],
      team: ["团队", "团队聊天、薪资、费用和请假"],
      ai: ["AI 管理", "通话脚本、回答质量和自动化"],
    },
  },
};

export function useMenuStrings(): MenuStrings {
  const { i18n } = useTranslation('dashboard');
  return MENU_STRINGS[(i18n.resolvedLanguage ?? i18n.language ?? 'en').split('-')[0]] ?? MENU_STRINGS.en;
}
