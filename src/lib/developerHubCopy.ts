const en = {
  title: 'Developer & Marketplace Hub', subtitle: 'Apps, installs, API keys, webhooks and audit history for your account.',
  discover: 'Discover', installed: 'Installed', docs: 'Docs', keys: 'API keys', webhooks: 'Webhooks', versions: 'Versions', partner: 'Publish', audit: 'Audit',
  search: 'Search apps', all: 'All', access: 'Access requested', manage: 'Review and install', manageInstalls: 'Manage installs',
  free: 'Free', paid: 'Paid', loading: 'Loading', error: 'Could not load this. Check your connection or access, then try again.', retry: 'Retry',
  empty: 'Nothing here yet.', revoke: 'Revoke', confirm: 'Confirm revoke', cancel: 'Cancel', createKey: 'IP allowlist', revoked: 'Revoked',
  lastUsed: 'Last used', never: 'Never', replay: 'Replay', attempts: 'Attempts', failedOnly: 'Failed only', openLog: 'Open full delivery log',
  noDeprecations: 'No API deprecations are scheduled.', daysLeft: 'days left',
  actionFailed: 'The action failed. Try again.',
  docApi: 'API reference', docQuick: 'Quickstarts', docHooks: 'Webhooks', docBasics: 'API basics', docCli: 'CLI', docLog: 'Changelog',
  runs: 'Recent runs', lastRun: 'Last run', pause: 'Pause', resume: 'Resume', keyName: 'Key name', newKey: 'Create key', copyOnce: 'Copy this key now. It is shown only once.', done: 'Done', rotate: 'Rotate',
  st_active: 'Active', st_paused: 'Paused', st_revoked: 'Revoked', st_pending: 'Pending', st_delivering: 'Delivering', st_delivered: 'Delivered', st_dead: 'Failed',
};
const fa: typeof en = {
  title: 'مرکز توسعه‌دهنده و مارکت‌پلیس', subtitle: 'اپ‌ها، نصب‌ها، کلیدهای API، وب‌هوک‌ها و تاریخچه‌ی ممیزی حساب شما.',
  discover: 'کشف', installed: 'نصب‌شده', docs: 'مستندات', keys: 'کلیدهای API', webhooks: 'وب‌هوک‌ها', versions: 'نسخه‌ها', partner: 'انتشار', audit: 'ممیزی',
  search: 'جستجوی اپ', all: 'همه', access: 'دسترسی‌های درخواستی', manage: 'بررسی و نصب', manageInstalls: 'مدیریت نصب‌ها',
  free: 'رایگان', paid: 'پولی', loading: 'در حال بارگذاری', error: 'بارگذاری نشد. اتصال یا سطح دسترسی را بررسی کنید و دوباره تلاش کنید.', retry: 'تلاش دوباره',
  empty: 'هنوز چیزی اینجا نیست.', revoke: 'لغو', confirm: 'تأیید لغو', cancel: 'انصراف', createKey: 'IP مجاز', revoked: 'لغوشده',
  lastUsed: 'آخرین استفاده', never: 'هرگز', replay: 'ارسال دوباره', attempts: 'تلاش‌ها', failedOnly: 'فقط ناموفق', openLog: 'باز کردن گزارش کامل تحویل',
  noDeprecations: 'هیچ منسوخ‌سازی API برنامه‌ریزی نشده است.', daysLeft: 'روز مانده',
  actionFailed: 'عملیات ناموفق بود. دوباره تلاش کنید.',
  docApi: 'مرجع API', docQuick: 'شروع سریع', docHooks: 'وب‌هوک‌ها', docBasics: 'مبانی API', docCli: 'CLI', docLog: 'تغییرات',
  runs: 'اجراهای اخیر', lastRun: 'آخرین اجرا', pause: 'توقف', resume: 'ادامه', keyName: 'نام کلید', newKey: 'ساخت کلید', copyOnce: 'همین حالا کلید را کپی کنید. فقط یک‌بار نمایش داده می‌شود.', done: 'انجام شد', rotate: 'چرخش',
  st_active: 'فعال', st_paused: 'متوقف', st_revoked: 'لغوشده', st_pending: 'در انتظار', st_delivering: 'در حال ارسال', st_delivered: 'تحویل‌شده', st_dead: 'ناموفق',
};
// Other locales, pipe-separated in the key order of `en`.
const PACKED: Record<string, string> = {
  ar: 'مركز المطورين والمتجر|التطبيقات والمفاتيح وخطافات الويب وسجل التدقيق لحسابك.|استكشاف|المثبّتة|المستندات|مفاتيح API|خطافات الويب|الإصدارات|النشر|التدقيق|ابحث عن تطبيق|الكل|الصلاحيات المطلوبة|مراجعة وتثبيت|إدارة التثبيتات|مجاني|مدفوع|جارٍ التحميل|تعذّر التحميل. تحقق من الاتصال أو الصلاحية ثم أعد المحاولة.|إعادة المحاولة|لا يوجد شيء بعد.|إلغاء المفتاح|تأكيد الإلغاء|تراجع|قائمة IP المسموحة|ملغى|آخر استخدام|أبدًا|إعادة الإرسال|المحاولات|الفاشلة فقط|فتح سجل التسليم الكامل|لا توجد عمليات إيقاف مجدولة للـ API.|يومًا متبقيًا|فشلت العملية. حاول مجددًا.|مرجع API|البدء السريع|خطافات الويب|أساسيات API|سطر الأوامر|سجل التغييرات|عمليات التشغيل الأخيرة|آخر تشغيل|إيقاف مؤقت|استئناف|اسم المفتاح|إنشاء مفتاح|انسخ المفتاح الآن. يظهر مرة واحدة فقط.|تم|تدوير|نشط|متوقف مؤقتًا|ملغى|قيد الانتظار|قيد الإرسال|تم التسليم|فشل',
  de: 'Entwickler- und Marktplatzzentrale|Apps, API-Schlüssel, Webhooks und Audit-Verlauf deines Kontos.|Entdecken|Installiert|Doku|API-Schlüssel|Webhooks|Versionen|Veröffentlichen|Audit|Apps suchen|Alle|Angeforderte Rechte|Prüfen und installieren|Installationen verwalten|Kostenlos|Kostenpflichtig|Wird geladen|Laden fehlgeschlagen. Prüfe Verbindung oder Berechtigung.|Erneut versuchen|Noch nichts vorhanden.|Widerrufen|Widerruf bestätigen|Abbrechen|IP-Freigabeliste|Widerrufen|Zuletzt verwendet|Nie|Erneut senden|Versuche|Nur fehlgeschlagene|Vollständiges Zustellprotokoll|Keine API-Abkündigungen geplant.|Tage übrig|Aktion fehlgeschlagen. Bitte erneut versuchen.|API-Referenz|Schnellstarts|Webhooks|API-Grundlagen|CLI|Änderungsprotokoll|Letzte Läufe|Letzter Lauf|Pausieren|Fortsetzen|Schlüsselname|Schlüssel erstellen|Kopiere den Schlüssel jetzt. Er wird nur einmal angezeigt.|Fertig|Rotieren|Aktiv|Pausiert|Widerrufen|Ausstehend|Wird gesendet|Zugestellt|Fehlgeschlagen',
  es: 'Centro de desarrolladores y marketplace|Apps, claves API, webhooks e historial de auditoría de tu cuenta.|Explorar|Instaladas|Documentación|Claves API|Webhooks|Versiones|Publicar|Auditoría|Buscar apps|Todas|Permisos solicitados|Revisar e instalar|Gestionar instalaciones|Gratis|De pago|Cargando|No se pudo cargar. Revisa la conexión o tus permisos.|Reintentar|Aún no hay nada.|Revocar|Confirmar revocación|Cancelar|Lista de IP permitidas|Revocada|Último uso|Nunca|Reenviar|Intentos|Solo fallidos|Abrir registro completo de entregas|No hay retiradas de API programadas.|días restantes|La acción falló. Inténtalo de nuevo.|Referencia de API|Guías rápidas|Webhooks|Conceptos de API|CLI|Cambios|Ejecuciones recientes|Última ejecución|Pausar|Reanudar|Nombre de la clave|Crear clave|Copia la clave ahora. Solo se muestra una vez.|Listo|Rotar|Activa|En pausa|Revocada|Pendiente|Enviando|Entregado|Fallido',
  fr: 'Espace développeurs et marketplace|Applications, clés API, webhooks et journal d’audit de votre compte.|Découvrir|Installées|Documentation|Clés API|Webhooks|Versions|Publier|Audit|Rechercher une application|Toutes|Autorisations demandées|Examiner et installer|Gérer les installations|Gratuit|Payant|Chargement|Échec du chargement. Vérifiez la connexion ou vos droits.|Réessayer|Rien pour le moment.|Révoquer|Confirmer la révocation|Annuler|Liste d’IP autorisées|Révoquée|Dernière utilisation|Jamais|Renvoyer|Tentatives|Échecs seulement|Ouvrir le journal complet des livraisons|Aucune dépréciation d’API prévue.|jours restants|L’action a échoué. Réessayez.|Référence API|Démarrages rapides|Webhooks|Bases de l’API|CLI|Nouveautés|Exécutions récentes|Dernière exécution|Suspendre|Reprendre|Nom de la clé|Créer une clé|Copiez la clé maintenant. Elle n’est affichée qu’une fois.|Terminé|Renouveler|Active|Suspendue|Révoquée|En attente|En cours d’envoi|Livré|Échec',
  hi: 'डेवलपर और मार्केटप्लेस केंद्र|आपके खाते के ऐप, API कुंजियाँ, वेबहुक और ऑडिट इतिहास।|खोजें|इंस्टॉल किए गए|दस्तावेज़|API कुंजियाँ|वेबहुक|संस्करण|प्रकाशित करें|ऑडिट|ऐप खोजें|सभी|माँगी गई अनुमतियाँ|जाँचें और इंस्टॉल करें|इंस्टॉल प्रबंधित करें|निःशुल्क|सशुल्क|लोड हो रहा है|लोड नहीं हुआ। कनेक्शन या अनुमति जाँचें।|फिर कोशिश करें|अभी कुछ नहीं है।|रद्द करें|रद्द करने की पुष्टि|वापस|अनुमत IP सूची|रद्द की गई|अंतिम उपयोग|कभी नहीं|फिर भेजें|प्रयास|केवल विफल|पूरा डिलीवरी लॉग खोलें|कोई API समाप्ति निर्धारित नहीं है।|दिन शेष|कार्रवाई विफल रही। फिर कोशिश करें।|API संदर्भ|त्वरित शुरुआत|वेबहुक|API की मूल बातें|CLI|परिवर्तन लॉग|हाल के रन|अंतिम रन|रोकें|फिर शुरू करें|कुंजी का नाम|कुंजी बनाएँ|कुंजी अभी कॉपी करें। यह एक ही बार दिखती है।|हो गया|बदलें|सक्रिय|रुका हुआ|रद्द|लंबित|भेजा जा रहा है|पहुँच गया|विफल',
  ja: '開発者・マーケットプレイスハブ|アカウントのアプリ、APIキー、Webhook、監査履歴。|探す|インストール済み|ドキュメント|APIキー|Webhook|バージョン|公開|監査|アプリを検索|すべて|要求される権限|確認してインストール|インストールを管理|無料|有料|読み込み中|読み込めませんでした。接続または権限を確認してください。|再試行|まだ何もありません。|無効化|無効化を確定|キャンセル|IP許可リスト|無効|最終使用|なし|再送|試行回数|失敗のみ|配信ログ全体を開く|予定されているAPIの廃止はありません。|日残り|操作に失敗しました。もう一度お試しください。|APIリファレンス|クイックスタート|Webhook|APIの基本|CLI|変更履歴|最近の実行|前回の実行|一時停止|再開|キー名|キーを作成|今すぐコピーしてください。表示は一度だけです。|完了|ローテーション|有効|一時停止中|無効|待機中|送信中|配信済み|失敗',
  zh: '开发者与应用市场中心|您账户的应用、API 密钥、Webhook 和审计记录。|发现|已安装|文档|API 密钥|Webhook|版本|发布|审计|搜索应用|全部|请求的权限|查看并安装|管理安装|免费|付费|加载中|加载失败。请检查网络或访问权限。|重试|暂无内容。|撤销|确认撤销|取消|IP 白名单|已撤销|上次使用|从未|重新发送|尝试次数|仅看失败|打开完整投递日志|暂无计划中的 API 弃用。|天剩余|操作失败，请重试。|API 参考|快速入门|Webhook|API 基础|命令行|更新日志|最近运行|上次运行|暂停|恢复|密钥名称|创建密钥|请立即复制密钥，仅显示一次。|完成|轮换|启用|已暂停|已撤销|待处理|发送中|已送达|失败',
};
const unpack = (row: string): typeof en => {
  const values = row.split('|');
  return Object.fromEntries(Object.keys(en).map((key, i) => [key, values[i]])) as typeof en;
};
export const developerHubCopy = (lang: string): typeof en => {
  const code = lang.slice(0, 2);
  if (code === 'fa') return fa;
  return PACKED[code] ? unpack(PACKED[code]) : en;
};
