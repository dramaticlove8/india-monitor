import type { Bilingual, Lang } from '../data/types';
import { esc } from '../lib/html';
import { pick, t } from '../lib/i18n';

// Placeholder text for the footer pages. Final text is written in week 7.

interface Info {
  title: Bilingual;
  paragraphs: Bilingual[];
}

const PAGES: Record<string, Info> = {
  sources: {
    title: { en: 'Our sources', hi: 'हमारे स्रोत' },
    paragraphs: [
      { en: 'We collect news from public feeds of news outlets, Press Information Bureau releases and official disaster alerts.', hi: 'हम समाचार संस्थानों की सार्वजनिक फ़ीड, पत्र सूचना कार्यालय की विज्ञप्तियों और आधिकारिक आपदा चेतावनियों से ख़बरें लेते हैं।' },
      { en: 'Every story shows its source and a link. We write our own short summary and never copy articles or photos.', hi: 'हर ख़बर के साथ उसका स्रोत और लिंक होता है। हम अपना छोटा सार लिखते हैं और लेख या तस्वीरें कभी कॉपी नहीं करते।' },
      { en: 'This sample page uses made-up sources. The full list will appear here before launch.', hi: 'यह नमूना पेज काल्पनिक स्रोतों का इस्तेमाल करता है। पूरी सूची लॉन्च से पहले यहां दी जाएगी।' },
    ],
  },
  corrections: {
    title: { en: 'Corrections', hi: 'सुधार' },
    paragraphs: [
      { en: 'If we get something wrong, we correct it in public and show the time of the correction.', hi: 'अगर हमसे कोई ग़लती होती है, तो हम उसे सबके सामने सुधारते हैं और सुधार का समय दिखाते हैं।' },
      { en: 'We aim to fix reported mistakes within one hour.', hi: 'हमारी कोशिश है कि बताई गई ग़लती एक घंटे के अंदर ठीक हो।' },
    ],
  },
  privacy: {
    title: { en: 'Privacy policy', hi: 'निजता नीति' },
    paragraphs: [
      { en: 'India Monitor has no accounts and does not ask for your personal details.', hi: 'इंडिया मॉनिटर में कोई अकाउंट नहीं है और यह आपकी निजी जानकारी नहीं मांगता।' },
      { en: 'Your language choice is saved only on your own device.', hi: 'आपकी भाषा की पसंद केवल आपके अपने डिवाइस पर सहेजी जाती है।' },
    ],
  },
  contact: {
    title: { en: 'Contact', hi: 'संपर्क' },
    paragraphs: [
      { en: 'Contact details will be added before launch.', hi: 'संपर्क की जानकारी लॉन्च से पहले जोड़ी जाएगी।' },
    ],
  },
};

export function infoPage(page: string, lang: Lang): string {
  const info = PAGES[page];
  if (!info) return `<a class="back" href="#/">${esc(t('back', lang))}</a><p class="empty">${esc(t('notFound', lang))}</p>`;
  return `
    <a class="back" href="#/">${esc(t('back', lang))}</a>
    <article class="card prose">
      <h1>${esc(pick(info.title, lang))}</h1>
      ${info.paragraphs.map((p) => `<p>${esc(pick(p, lang))}</p>`).join('')}
    </article>`;
}
