import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export function HeaderLoginButton({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <Link
      to="/login"
      className={`focus-ring hidden h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-[14px] text-[15px] leading-5 text-text-primary transition-colors duration-150 hover:bg-bg-tertiary active:scale-[0.98] sm:inline-flex ${className}`}
    >
      {t('cta.login')}
    </Link>
  );
}
