import type { Bilingual } from './types';

export interface StateInfo {
  code: string;
  name: Bilingual;
  /** 'state' or 'ut' (union territory). */
  kind: 'state' | 'ut';
  /** Position on the simple tile map (column, row). Roughly follows geography. */
  col: number;
  row: number;
}

// 28 states and 8 union territories.
export const STATES: StateInfo[] = [
  { code: 'JK', name: { en: 'Jammu and Kashmir', hi: 'जम्मू और कश्मीर' }, kind: 'ut', col: 1, row: 0 },
  { code: 'LA', name: { en: 'Ladakh', hi: 'लद्दाख' }, kind: 'ut', col: 2, row: 0 },

  { code: 'CH', name: { en: 'Chandigarh', hi: 'चंडीगढ़' }, kind: 'ut', col: 0, row: 1 },
  { code: 'PB', name: { en: 'Punjab', hi: 'पंजाब' }, kind: 'state', col: 1, row: 1 },
  { code: 'HP', name: { en: 'Himachal Pradesh', hi: 'हिमाचल प्रदेश' }, kind: 'state', col: 2, row: 1 },
  { code: 'UK', name: { en: 'Uttarakhand', hi: 'उत्तराखंड' }, kind: 'state', col: 3, row: 1 },
  { code: 'AR', name: { en: 'Arunachal Pradesh', hi: 'अरुणाचल प्रदेश' }, kind: 'state', col: 7, row: 1 },

  { code: 'RJ', name: { en: 'Rajasthan', hi: 'राजस्थान' }, kind: 'state', col: 0, row: 2 },
  { code: 'HR', name: { en: 'Haryana', hi: 'हरियाणा' }, kind: 'state', col: 1, row: 2 },
  { code: 'DL', name: { en: 'Delhi', hi: 'दिल्ली' }, kind: 'ut', col: 2, row: 2 },
  { code: 'UP', name: { en: 'Uttar Pradesh', hi: 'उत्तर प्रदेश' }, kind: 'state', col: 3, row: 2 },
  { code: 'BR', name: { en: 'Bihar', hi: 'बिहार' }, kind: 'state', col: 4, row: 2 },
  { code: 'SK', name: { en: 'Sikkim', hi: 'सिक्किम' }, kind: 'state', col: 5, row: 2 },
  { code: 'AS', name: { en: 'Assam', hi: 'असम' }, kind: 'state', col: 6, row: 2 },
  { code: 'NL', name: { en: 'Nagaland', hi: 'नागालैंड' }, kind: 'state', col: 7, row: 2 },

  { code: 'GJ', name: { en: 'Gujarat', hi: 'गुजरात' }, kind: 'state', col: 0, row: 3 },
  { code: 'MP', name: { en: 'Madhya Pradesh', hi: 'मध्य प्रदेश' }, kind: 'state', col: 1, row: 3 },
  { code: 'CG', name: { en: 'Chhattisgarh', hi: 'छत्तीसगढ़' }, kind: 'state', col: 2, row: 3 },
  { code: 'JH', name: { en: 'Jharkhand', hi: 'झारखंड' }, kind: 'state', col: 3, row: 3 },
  { code: 'WB', name: { en: 'West Bengal', hi: 'पश्चिम बंगाल' }, kind: 'state', col: 4, row: 3 },
  { code: 'ML', name: { en: 'Meghalaya', hi: 'मेघालय' }, kind: 'state', col: 6, row: 3 },
  { code: 'MN', name: { en: 'Manipur', hi: 'मणिपुर' }, kind: 'state', col: 7, row: 3 },

  { code: 'DH', name: { en: 'Dadra and Nagar Haveli and Daman and Diu', hi: 'दादरा और नगर हवेली और दमन और दीव' }, kind: 'ut', col: 0, row: 4 },
  { code: 'MH', name: { en: 'Maharashtra', hi: 'महाराष्ट्र' }, kind: 'state', col: 1, row: 4 },
  { code: 'TS', name: { en: 'Telangana', hi: 'तेलंगाना' }, kind: 'state', col: 2, row: 4 },
  { code: 'OD', name: { en: 'Odisha', hi: 'ओडिशा' }, kind: 'state', col: 3, row: 4 },
  { code: 'TR', name: { en: 'Tripura', hi: 'त्रिपुरा' }, kind: 'state', col: 6, row: 4 },
  { code: 'MZ', name: { en: 'Mizoram', hi: 'मिज़ोरम' }, kind: 'state', col: 7, row: 4 },

  { code: 'GA', name: { en: 'Goa', hi: 'गोवा' }, kind: 'state', col: 0, row: 5 },
  { code: 'KA', name: { en: 'Karnataka', hi: 'कर्नाटक' }, kind: 'state', col: 1, row: 5 },
  { code: 'AP', name: { en: 'Andhra Pradesh', hi: 'आंध्र प्रदेश' }, kind: 'state', col: 2, row: 5 },

  { code: 'LD', name: { en: 'Lakshadweep', hi: 'लक्षद्वीप' }, kind: 'ut', col: 0, row: 6 },
  { code: 'KL', name: { en: 'Kerala', hi: 'केरल' }, kind: 'state', col: 1, row: 6 },
  { code: 'TN', name: { en: 'Tamil Nadu', hi: 'तमिलनाडु' }, kind: 'state', col: 2, row: 6 },
  { code: 'PY', name: { en: 'Puducherry', hi: 'पुदुच्चेरी' }, kind: 'ut', col: 3, row: 6 },
  { code: 'AN', name: { en: 'Andaman and Nicobar Islands', hi: 'अंडमान और निकोबार द्वीपसमूह' }, kind: 'ut', col: 5, row: 6 },
];

const BY_CODE = new Map(STATES.map((s) => [s.code, s]));

export function getState(code: string): StateInfo | undefined {
  return BY_CODE.get(code);
}
