'use client'

import { useState, useEffect } from 'react'
import type { Locale } from '@/lib/i18n'
import styles from './Header.module.css'

/**
 * Where the Feedback button points, per language. Partial rather than a full
 * Record so adding a locale to lib/i18n does not break the build here; a locale
 * with no form of its own falls back to the English one.
 */
const FEEDBACK_URLS: Partial<Record<Locale, string>> = {
  en: 'https://forms.scholarsportal.info/form/borealis-readme-generator-feedba',
  fr: 'https://forms.scholarsportal.info/fr/form/borealis-readme-generator-feedba',
}

const FEEDBACK_FALLBACK = FEEDBACK_URLS.en as string

interface HeaderProps {
  locale?: Locale
  onLocaleChange?: (locale: Locale) => void
}

// Save and export live in the Viewer toolbar, beside the view tabs, so every
// control that acts on the README sits on one row.
export default function Header({ locale = 'en', onLocaleChange }: HeaderProps) {
  const [dark, setDark] = useState<boolean | null>(null)
  const feedbackUrl = FEEDBACK_URLS[locale] || FEEDBACK_FALLBACK

  useEffect(() => {
    const stored = localStorage.getItem('theme')
    if (stored === 'dark') setDark(true)
    else if (stored === 'light') setDark(false)
    else {
      const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
      setDark(systemDark)
    }
  }, [])

  useEffect(() => {
    if (dark === null) return
    if (dark) {
      document.documentElement.classList.add('dark')
      document.documentElement.classList.remove('light')
      localStorage.setItem('theme', 'dark')
    } else {
      document.documentElement.classList.add('light')
      document.documentElement.classList.remove('dark')
      localStorage.setItem('theme', 'light')
    }
  }, [dark])

  return (
    <header className={styles.header}>
      <div className={styles.wordmark}>
        Borealis README Generator
      </div>
      <InfoTooltip />
      <div className={styles.actions}>
        {onLocaleChange && (
          <div className={styles.themeSegment} role="group" aria-label="Language / Langue">
            <button
              className={`${styles.themeBtn} ${locale === 'en' ? styles.themeBtnActive : ''}`}
              onClick={() => onLocaleChange('en')}
              title="English"
              lang="en"
              aria-pressed={locale === 'en'}
            >
              English
            </button>
            <button
              className={`${styles.themeBtn} ${locale === 'fr' ? styles.themeBtnActive : ''}`}
              onClick={() => onLocaleChange('fr')}
              title="Français"
              lang="fr"
              aria-pressed={locale === 'fr'}
            >
              Français
            </button>
          </div>
        )}
        <div className={styles.themeSegment}>
          <button
            className={`${styles.themeBtn} ${!dark ? styles.themeBtnActive : ''}`}
            onClick={() => setDark(false)}
            title="Light mode"
            aria-label="Light mode"
            aria-pressed={!dark}
          >
            <SunIcon />
          </button>
          <button
            className={`${styles.themeBtn} ${dark ? styles.themeBtnActive : ''}`}
            onClick={() => setDark(true)}
            title="Dark mode"
            aria-label="Dark mode"
            aria-pressed={!!dark}
          >
            <MoonIcon />
          </button>
        </div>
        <div className={styles.themeSegment}>
          <a
            className={styles.themeBtn}
            href={feedbackUrl}
            hrefLang={locale}
            target="_blank"
            rel="noopener noreferrer"
            title="Open the feedback form in a new tab"
          >
            Feedback Form <ExternalIcon />
          </a>
        </div>
      </div>
    </header>
  )
}

function InfoTooltip() {
  const [visible, setVisible] = useState(false)
  return (
    <div className={styles.infoWrap}>
      <button
        className={styles.infoBtn}
        onMouseEnter={() => setVisible(true)}
        onMouseLeave={() => setVisible(false)}
        onFocus={() => setVisible(true)}
        onBlur={() => setVisible(false)}
        aria-label="About this tool"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.2"/>
          <path d="M7 6.5V10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
          <circle cx="7" cy="4.5" r="0.7" fill="currentColor"/>
        </svg>
      </button>
      {visible && (
        <div className={styles.tooltip}>
          Generate a README.md for your Borealis dataset. Choose Minimum for essential fields,
          or Advanced to select exactly which sections to include.
        </div>
      )}
    </div>
  )
}

function SunIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
      <circle cx="7" cy="7" r="3" stroke="currentColor" strokeWidth="1.2"/>
      <line x1="7" y1="1" x2="7" y2="2.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
      <line x1="7" y1="11.5" x2="7" y2="13" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
      <line x1="1" y1="7" x2="2.5" y2="7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
      <line x1="11.5" y1="7" x2="13" y2="7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
      <line x1="2.93" y1="2.93" x2="3.99" y2="3.99" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
      <line x1="10.01" y1="10.01" x2="11.07" y2="11.07" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
      <line x1="11.07" y1="2.93" x2="10.01" y2="3.99" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
      <line x1="3.99" y1="10.01" x2="2.93" y2="11.07" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
      <path d="M11.5 8.5A5 5 0 0 1 5.5 2.5a5 5 0 1 0 6 6z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
}

// ── External link icon ────────────────────────────────────────────────────────
// Marks the Feedback button as leaving the app, which matters more than usual
// here: the tool often runs in a window Dataverse opened.

function ExternalIcon() {
  return (
    <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true"
      style={{ display: 'inline-block', marginLeft: 4, verticalAlign: '-1px' }}>
      <path d="M3.5 1H1V9H9V6.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 1H9V4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 1L4.5 5.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}
