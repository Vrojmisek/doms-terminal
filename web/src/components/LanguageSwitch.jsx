import React from 'react';
import { Languages } from 'lucide-react';
import { setLanguage } from '../i18n.js';
import { useLanguage } from '../useLanguage.js';

export function LanguageSwitch({ compact = false }) {
  const language = useLanguage();
  const next = language === 'cs' ? 'en' : 'cs';
  const label = next === 'en' ? 'Switch to English' : 'Přepnout do češtiny';
  return (
    <button type="button" className="language-switch" lang={next}
      title={label} aria-label={label} onClick={() => setLanguage(next)}>
      <Languages size={15} aria-hidden="true" />
      {compact ? next.toUpperCase() : next === 'en' ? 'English' : 'Čeština'}
    </button>
  );
}
