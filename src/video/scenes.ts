import {
  VIDEO_CONFIG,
  type LanguageMode,
  type VoiceChoice,
} from '../config';

export type { LanguageMode, VoiceChoice };

export interface CaptionBeat {
  startOffset: number;
  endOffset: number;
  text: string;
}

export interface VideoScene {
  id: string;
  chapterLabel: string;
  navLabel?: string;
  indexLabel: string;
  startTime: number;
  endTime: number;
  imageSrc: string;
  imageAlt: string;
  headline: string;
  subline: string;
  metricCallout: string;
  narrationScript: string;
  audioUrl?: string;
  mediaQuery: string;
  accentTone?: string;
  captions: CaptionBeat[];
  camera: {
    startScale: number;
    endScale: number;
    startX: number;
    endX: number;
    startY: number;
    endY: number;
  };
  isHook?: boolean;
  isOutro?: boolean;
}

export interface ResearchSource {
  title: string;
  uri: string;
}

export interface VerifiedFact {
  label: string;
  value: string;
  detail: string;
}

export interface InteractiveQuiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface MediaAssetItem {
  id: string;
  sceneId: string | null;
  imageUrl: string;
  title: string;
  sourceLabel: string;
  license?: string;
  pageUrl?: string;
  kind: 'bundled' | 'wikimedia' | 'uploaded';
}

export interface VideoProject {
  id: string;
  topic: string;
  title: string;
  subtitle: string;
  seriesLabel: string;
  headlineMetric: string;
  language: LanguageMode;
  voiceName: VoiceChoice;
  researchSummary: string;
  verifiedFacts: VerifiedFact[];
  sources: ResearchSource[];
  quiz: InteractiveQuiz;
  socialCaption: string;
  scenes: VideoScene[];
  totalDuration: number;
  hasVoiceover: boolean;
}

export const VIDEO_WIDTH = VIDEO_CONFIG.width;
export const VIDEO_HEIGHT = VIDEO_CONFIG.height;

const CAMERA_PRESETS = [
  { startScale: 1.0, endScale: 1.09, startX: 0, endX: -0.015, startY: 0.02, endY: -0.02 },
  { startScale: 1.08, endScale: 1.01, startX: 0.025, endX: -0.01, startY: -0.015, endY: 0.015 },
  { startScale: 1.02, endScale: 1.11, startX: -0.01, endX: 0.02, startY: -0.025, endY: 0.03 },
  { startScale: 1.0, endScale: 1.1, startX: 0.015, endX: -0.015, startY: 0.01, endY: -0.015 },
  { startScale: 1.09, endScale: 1.01, startX: -0.01, endX: 0.015, startY: 0.03, endY: -0.02 },
  { startScale: 1.1, endScale: 1.0, startX: 0, endX: 0, startY: -0.02, endY: 0.015 },
];

export function getCameraPreset(index: number) {
  return CAMERA_PRESETS[index % CAMERA_PRESETS.length];
}

export function recalcSceneTimings(
  scenes: VideoScene[],
  durationsBySceneId?: Record<string, number>
): { scenes: VideoScene[]; totalDuration: number } {
  let cursor = 0;
  const updated = scenes.map((scene) => {
    const fallbackDur = Math.max(
      4.5,
      scene.endTime - scene.startTime || VIDEO_CONFIG.defaultSceneDurationSec
    );
    const audioDur = durationsBySceneId?.[scene.id];
    const duration = audioDur
      ? Math.max(VIDEO_CONFIG.minSceneDurationSec, audioDur + VIDEO_CONFIG.voicePaddingSec)
      : fallbackDur;
    const startTime = Number(cursor.toFixed(2));
    const endTime = Number((cursor + duration).toFixed(2));
    cursor = endTime;

    const capCount = scene.captions.length;
    const captions: CaptionBeat[] =
      capCount === 2
        ? [
            {
              startOffset: 0.18,
              endOffset: Number((duration * 0.5).toFixed(2)),
              text: scene.captions[0].text,
            },
            {
              startOffset: Number((duration * 0.5).toFixed(2)),
              endOffset: Number((duration - 0.15).toFixed(2)),
              text: scene.captions[1].text,
            },
          ]
        : capCount === 1
          ? [
              {
                startOffset: 0.18,
                endOffset: Number((duration - 0.15).toFixed(2)),
                text: scene.captions[0].text,
              },
            ]
          : [];

    return {
      ...scene,
      startTime,
      endTime,
      captions,
    };
  });

  return {
    scenes: updated,
    totalDuration: Number(cursor.toFixed(2)),
  };
}

// ============================================================================
// STOCK MARKET FRAUDS — Web-Grounded SEBI Advisory + Hindi Voiceover Video
// ============================================================================

export const STOCK_FRAUD_SCENES: VideoScene[] = [
  {
    id: 'fraud-hook',
    chapterLabel: 'Opening Hook',
    indexLabel: 'Investor Alert',
    startTime: 0,
    endTime: 5.5,
    imageSrc: '/src/assets/images/fraud_hook_charts_1796737387355.jpg',
    imageAlt: 'Young Indian investor looking at candlestick stock charts on a laptop at night',
    headline: '4 Stock Market Frauds Trapping Retail Investors',
    subline: 'Fake apps, WhatsApp stock tips, and guaranteed-return traps exposed.',
    metricCallout: 'Dial 1930',
    narrationScript:
      'क्या आपको भी अनजान व्हाट्सऐप या टेलीग्राम ग्रुप में फ्री स्टॉक टिप्स मिल रहे हैं? रुकिए! जानिए शेयर बाज़ार के चार सबसे बड़े फ्रॉड।',
    mediaQuery: 'stock market trading screen night investor',
    captions: [
      {
        startOffset: 0.2,
        endOffset: 2.7,
        text: 'अनजान WhatsApp या Telegram ग्रुप में स्टॉक टिप्स मिल रहे हैं?',
      },
      {
        startOffset: 2.7,
        endOffset: 5.3,
        text: 'रुकिए — जानिए शेयर बाज़ार के 4 सबसे बड़े फ्रॉड।',
      },
    ],
    camera: CAMERA_PRESETS[0],
    isHook: true,
  },
  {
    id: 'fraud-pump-dump',
    chapterLabel: 'WhatsApp & Telegram Pump-and-Dump',
    navLabel: 'Pump & Dump',
    indexLabel: '01 · Pump & Dump Trap',
    startTime: 5.5,
    endTime: 12.0,
    imageSrc: '/src/assets/images/fraud_pump_dump_1796737385954.jpg',
    imageAlt: 'Hand holding smartphone with green stock spike chart beside masala chai',
    headline: 'VIP Tip Groups Inflate Penny Stocks',
    subline: 'Scammers buy cheap shares first, hype them in closed groups, then dump on retail buyers.',
    metricCallout: 'Red Flag #1',
    narrationScript:
      'पहला फ्रॉड है पंप एंड डंप। स्कैमर्स पहले सस्ते पेनी शेयर खरीदते हैं, फिर व्हाट्सऐप ग्रुप में हाइप बनाकर ऊँचे दाम पर बेचकर गायब हो जाते हैं।',
    mediaQuery: 'smartphone stock chart cafe chai',
    captions: [
      {
        startOffset: 0.2,
        endOffset: 3.2,
        text: 'स्कैमर्स पहले सस्ते पेनी शेयर खरीदकर ग्रुप में हाइप बनाते हैं।',
      },
      {
        startOffset: 3.2,
        endOffset: 6.3,
        text: 'रिटेल निवेशक खरीदते ही वे शेयर डंप करके गायब हो जाते हैं।',
      },
    ],
    camera: CAMERA_PRESETS[1],
  },
  {
    id: 'fraud-fake-app',
    chapterLabel: 'Fake Trading Apps & IPO Scams',
    navLabel: 'Fake Apps',
    indexLabel: '02 · Fake Trading Apps',
    startTime: 12.0,
    endTime: 18.5,
    imageSrc: '/src/assets/images/fraud_fake_app_1796737388783.jpg',
    imageAlt: 'Hands on laptop and smartphone under amber lamp verifying trading apps',
    headline: 'Sideloaded APKs Show Fake Profits',
    subline: 'Cloned apps mimic big brokers, show fake green returns, then block withdrawals demanding "tax fees".',
    metricCallout: 'Fake Profit UI',
    narrationScript:
      'दूसरा फ्रॉड है नकली ट्रेडिंग ऐप। अनजान लिंक से डाउनलोड ऐप में नकली मुनाफा दिखता है, लेकिन पैसे निकालने पर टैक्स के नाम पर और पैसे माँगे जाते हैं।',
    mediaQuery: 'laptop smartphone desk finance',
    captions: [
      {
        startOffset: 0.2,
        endOffset: 3.2,
        text: 'अनजान APK लिंक वाले नकली ऐप स्क्रीन पर झूठा मुनाफा दिखाते हैं।',
      },
      {
        startOffset: 3.2,
        endOffset: 6.3,
        text: 'पैसे निकालने पर टैक्स या फीस के नाम पर अकाउंट ब्लॉक कर देते हैं।',
      },
    ],
    camera: CAMERA_PRESETS[2],
  },
  {
    id: 'fraud-guaranteed',
    chapterLabel: 'Guaranteed Return & Finfluencer Traps',
    navLabel: 'Guaranteed Returns',
    indexLabel: '03 · Guaranteed Returns',
    startTime: 18.5,
    endTime: 25.0,
    imageSrc: '/src/assets/images/fraud_guaranteed_returns_1796737389010.jpg',
    imageAlt: 'Currency bills beside a watch and glass prism on dark stone surface',
    headline: 'SEBI Bans Guaranteed Stock Returns',
    subline: 'No registered advisor can legally promise fixed monthly equity returns or ask for third-party bank transfers.',
    metricCallout: 'Illegal Claim',
    narrationScript:
      'तीसरा फ्रॉड है गारंटीड रिटर्न का लालच। सेबी के नियमों के अनुसार कोई भी रजिस्टर्ड एडवाइज़र शेयर बाज़ार में फिक्स्ड या पक्का मुनाफा नहीं दे सकता।',
    mediaQuery: 'currency cash watch dark table',
    captions: [
      {
        startOffset: 0.2,
        endOffset: 3.2,
        text: 'SEBI नियमों के अनुसार शेयर बाज़ार में गारंटीड रिटर्न गैरकानूनी है।',
      },
      {
        startOffset: 3.2,
        endOffset: 6.3,
        text: 'कभी भी किसी तीसरे व्यक्ति के बैंक अकाउंट में पैसे न भेजें।',
      },
    ],
    camera: CAMERA_PRESETS[3],
  },
  {
    id: 'fraud-verify',
    chapterLabel: 'The 60-Second SEBI Verification Rule',
    navLabel: 'SEBI Check',
    indexLabel: '04 · Verify Before Investing',
    startTime: 25.0,
    endTime: 31.5,
    imageSrc: '/src/assets/images/fraud_sebi_verify_1796737390082.jpg',
    imageAlt: 'Calm Indian professional checking SEBI verification on phone at sunlit desk',
    headline: 'Check investor.sebi.gov.in First',
    subline: 'Verify broker registration numbers, validated UPI handles, and official app store listings before transferring a rupee.',
    metricCallout: 'SEBI Verified',
    narrationScript:
      'बचने का सबसे आसान तरीका: निवेश से पहले हमेशा सेबी की ऑफिशियल वेबसाइट पर ब्रोकर या एडवाइज़र का रजिस्ट्रेशन नंबर और वेरिफाइड यूपीआई ज़रूर चेक करें।',
    mediaQuery: 'indian professional checking phone sunlit desk',
    captions: [
      {
        startOffset: 0.2,
        endOffset: 3.2,
        text: 'हमेशा investor.sebi.gov.in पर ब्रोकर रजिस्ट्रेशन चेक करें।',
      },
      {
        startOffset: 3.2,
        endOffset: 6.3,
        text: 'सिर्फ आधिकारिक ऐप स्टोर और वेरिफाइड UPI हैंडल का उपयोग करें।',
      },
    ],
    camera: CAMERA_PRESETS[4],
  },
  {
    id: 'fraud-outro',
    chapterLabel: 'Golden Hour Helpline 1930',
    indexLabel: 'Emergency Cyber Helpline',
    startTime: 31.5,
    endTime: 37.0,
    imageSrc: '/src/assets/images/fraud_outro_shield_1796737387979.jpg',
    imageAlt: 'Brass padlock resting on a closed financial ledger beside morning tea',
    headline: 'Report Within 24 Hours to Freeze Funds',
    subline: 'Dial 1930 immediately or file at cybercrime.gov.in. Share this alert with family investors today.',
    metricCallout: '1930 Helpline',
    narrationScript:
      'अगर कभी भी धोखाधड़ी हो जाए, तो पहले चौबीस घंटे में तुरंत हेल्पलाइन उन्नीस सौ तीस पर कॉल करें या साइबर क्राइम पोर्टल पर शिकायत दर्ज करें। सतर्क रहें!',
    mediaQuery: 'brass padlock financial ledger sunlight',
    captions: [
      {
        startOffset: 0.2,
        endOffset: 2.8,
        text: 'फ्रॉड होने पर पहले 24 घंटे में 1930 पर कॉल करें।',
      },
      {
        startOffset: 2.8,
        endOffset: 5.3,
        text: 'cybercrime.gov.in पर शिकायत दर्ज करें — परिवार के साथ शेयर करें।',
      },
    ],
    camera: CAMERA_PRESETS[5],
    isOutro: true,
  },
];

export const STOCK_FRAUD_MEDIA_ITEMS: MediaAssetItem[] = STOCK_FRAUD_SCENES.map(
  (s) => ({
    id: `fraud-bundled-${s.id}`,
    sceneId: s.id,
    imageUrl: s.imageSrc,
    title: s.chapterLabel,
    sourceLabel: 'Documentary Visual Pack',
    kind: 'bundled',
  })
);

export const STOCK_MARKET_FRAUDS_PROJECT: VideoProject = {
  id: 'stock-market-frauds-india',
  topic: 'Stock market frauds',
  title: '4 Stock Market Frauds Trapping Retail Investors',
  subtitle:
    'Web-grounded SEBI investor safety guide exposing WhatsApp pump-and-dump groups, cloned APK trading apps, guaranteed-return schemes, and the 1930 golden-hour helpline.',
  seriesLabel: 'Stock Market Frauds',
  headlineMetric: 'Helpline 1930',
  language: 'hindi',
  voiceName: 'Kore',
  researchSummary:
    'SEBI and India’s National Cyber Crime Reporting Portal warn of a sharp surge in retail stock market scams impersonating registered brokers via unsolicited WhatsApp/Telegram groups, sideloaded fake trading APK apps that display fabricated profits, third-party mule bank transfers, and illegal assured-return claims. Immediate reporting on helpline 1930 within the golden hour significantly improves the chance of freezing stolen funds.',
  verifiedFacts: [
    {
      label: 'Emergency Cyber Helpline',
      value: 'Dial 1930',
      detail:
        'Reporting within the first 24 hours ("golden hour") helps freeze funds in destination accounts.',
    },
    {
      label: 'Guaranteed Return Claims',
      value: '0% Legal',
      detail:
        'SEBI strictly forbids any registered advisor or broker from guaranteeing fixed equity returns.',
    },
    {
      label: 'Official Verification',
      value: 'sebi.gov.in',
      detail:
        'Always verify intermediary registration numbers, verified app badges, and official UPI handles.',
    },
    {
      label: 'SEBI Toll-Free Support',
      value: '1800-266-7575',
      detail:
        'File formal grievances against registered entities on SCORES (scores.sebi.gov.in).',
    },
  ],
  sources: [
    {
      title: 'SEBI Investor Portal — Beware of Fake Trading Apps & Advisories',
      uri: 'https://investor.sebi.gov.in',
    },
    {
      title: 'National Cyber Crime Reporting Portal (Helpline 1930)',
      uri: 'https://www.cybercrime.gov.in',
    },
    {
      title: 'SEBI SCORES — Official Grievance Redressal Platform',
      uri: 'https://scores.sebi.gov.in',
    },
    {
      title: 'SEBI Official Intermediary Verification Directory',
      uri: 'https://www.sebi.gov.in',
    },
  ],
  quiz: {
    question:
      'A WhatsApp "VIP Institutional Trading" group sends an APK link showing 40% weekly profit and asks for a 15% tax transfer to a private bank account before withdrawal. What is the safest immediate action?',
    options: [
      'Pay the 15% tax quickly to unlock the profits shown on screen',
      'Stop all transfers immediately, preserve screenshots, and report on 1930 / cybercrime.gov.in',
      'Transfer a smaller amount first to test the withdrawal button',
    ],
    correctIndex: 1,
    explanation:
      'Fake sideloaded trading apps fabricate on-screen profits and demand endless "tax" or "margin" fees. Never send extra funds—dial 1930 and file at cybercrime.gov.in immediately.',
  },
  socialCaption: `शेयर बाज़ार के 4 सबसे बड़े फ्रॉड जिनसे हर रिटेल निवेशक को सावधान रहना चाहिए 🚨

1. WhatsApp / Telegram Pump & Dump — अनजान VIP ग्रुप में सस्ते पेनी शेयर की हाइप से बचें।
2. Fake Trading APKs — Play Store / App Store के बाहर से भेजे गए नकली ऐप स्क्रीन पर झूठा मुनाफा दिखाते हैं।
3. Guaranteed Returns — SEBI नियमों के तहत कोई भी रजिस्टर्ड एडवाइज़र फिक्स्ड रिटर्न की गारंटी नहीं दे सकता।
4. Verify First — हमेशा investor.sebi.gov.in पर रजिस्ट्रेशन चेक करें और किसी तीसरे व्यक्ति के खाते में पैसे न भेजें।

⚠️ धोखाधड़ी होने पर पहले 24 घंटे में 1930 पर कॉल करें या cybercrime.gov.in पर शिकायत दर्ज करें।

#StockMarketFraud #SEBI #InvestorAwareness #CyberSafety #HindiFinance`,
  scenes: STOCK_FRAUD_SCENES,
  totalDuration: 37,
  hasVoiceover: false,
};

// ============================================================================
// MONEY-SAVING HACKS — Preserved Preset
// ============================================================================

export const DEFAULT_SCENES: VideoScene[] = [
  {
    id: 'hook',
    chapterLabel: 'Opening Hook',
    indexLabel: 'Everyday Savings',
    startTime: 0,
    endTime: 4.5,
    imageSrc: '/src/assets/images/scene_hook_receipt_1796734768933.jpg',
    imageAlt: 'Person looking over a long grocery receipt at a sunlit kitchen table',
    headline: '4 everyday habits quietly costing you $285/mo',
    subline: 'Simple weekly swaps across bills, groceries, and subscriptions.',
    metricCallout: '$285/mo',
    narrationScript:
      'क्या आप जानते हैं कि चार छोटी रोज़मर्रा की आदतें हर महीने आपके हज़ारों रुपये चुपचाप खर्च कर रही हैं?',
    mediaQuery: 'grocery receipt kitchen table coffee',
    captions: [
      { startOffset: 0.2, endOffset: 2.3, text: 'Wonder where $285 vanishes every month?' },
      { startOffset: 2.3, endOffset: 4.4, text: 'Four tiny everyday swaps—zero strict budgeting.' },
    ],
    camera: CAMERA_PRESETS[0],
    isHook: true,
  },
  {
    id: 'subscriptions',
    chapterLabel: '5-Minute Subscription Audit',
    navLabel: 'Subscriptions',
    indexLabel: '01 · Subscription Audit',
    startTime: 4.5,
    endTime: 10.5,
    imageSrc: '/src/assets/images/scene_hack_subscriptions_1796734769110.jpg',
    imageAlt: 'Hands checking phone subscriptions beside morning coffee on a wooden desk',
    headline: 'Kill ghost trials on one screen',
    subline: 'Check Phone Settings → Subscriptions on the 1st of every month and pause anything untouched for 14 days.',
    metricCallout: '+$48/mo',
    narrationScript:
      'पहला हैक: हर महीने की पहली तारीख को फोन की सब्सक्रिप्शन लिस्ट खोलें और जो ऐप चौदह दिन से नहीं चला, उसे तुरंत बंद करें।',
    mediaQuery: 'smartphone hand desk coffee notebook',
    captions: [
      { startOffset: 0.25, endOffset: 3.1, text: 'Open Settings → Subscriptions once a month.' },
      { startOffset: 3.1, endOffset: 5.85, text: 'Cancel any app you haven’t opened in 14 days.' },
    ],
    camera: CAMERA_PRESETS[1],
  },
  {
    id: 'groceries',
    chapterLabel: 'Eye-Level Grocery Rule',
    navLabel: 'Groceries',
    indexLabel: '02 · Grocery Shelf Rule',
    startTime: 10.5,
    endTime: 16.5,
    imageSrc: '/src/assets/images/scene_hack_groceries_1796734771759.jpg',
    imageAlt: 'Shopper hand reaching for lower shelf pantry staples in a sunlit grocery aisle',
    headline: 'Skip eye level. Check unit price.',
    subline: 'Major brands pay for eye-level shelves. Identical staples on the bottom row run 20–30% less per ounce.',
    metricCallout: '+$95/mo',
    narrationScript:
      'दूसरा हैक: सुपरमार्केट में आँखों के सामने वाले महंगे ब्रांड छोड़ें। नीचे की शेल्फ पर वही सामान बीस से तीस प्रतिशत सस्ता मिलता है।',
    mediaQuery: 'grocery store aisle shelf shopping',
    captions: [
      { startOffset: 0.25, endOffset: 3.0, text: 'Eye-level shelves hold the highest markups.' },
      { startOffset: 3.0, endOffset: 5.85, text: 'Reach lower and compare price per ounce—save ~25%.' },
    ],
    camera: CAMERA_PRESETS[2],
  },
  {
    id: 'bills',
    chapterLabel: '2-Degree Utility Reset',
    navLabel: 'Bills',
    indexLabel: '03 · Utility Bill Trim',
    startTime: 16.5,
    endTime: 22.0,
    imageSrc: '/src/assets/images/scene_hack_thermostat_1796734771109.jpg',
    imageAlt: 'Hand adjusting a minimalist wall thermostat in a bright living room',
    headline: 'Nudge your thermostat by 2°',
    subline: 'Two degrees back overnight plus running laundry and dishwashers off-peak trims monthly energy bills ~10%.',
    metricCallout: '+$42/mo',
    narrationScript:
      'तीसरा हैक: रात में एसी या हीटर का तापमान बस दो डिग्री एडजस्ट करें। इससे महीने का बिजली बिल लगभग दस प्रतिशत कम हो जाता है।',
    mediaQuery: 'smart thermostat wall hand adjustment',
    captions: [
      { startOffset: 0.25, endOffset: 2.8, text: 'Adjust your thermostat just two degrees at night.' },
      { startOffset: 2.8, endOffset: 5.35, text: 'Run appliances off-peak to shave ~10% off bills.' },
    ],
    camera: CAMERA_PRESETS[3],
  },
  {
    id: 'mealprep',
    chapterLabel: '4-Lunch Sunday Prep',
    navLabel: 'Meal Prep',
    indexLabel: '04 · Weekday Lunch Swap',
    startTime: 22.0,
    endTime: 27.5,
    imageSrc: '/src/assets/images/scene_hack_mealprep_1796734772032.jpg',
    imageAlt: 'Glass meal-prep containers with fresh vegetables and a coffee tumbler on a sunlit stone counter',
    headline: 'Prep 4 lunches, brew at home',
    subline: 'Replacing two $16 takeout lunches and three $6 coffee runs a week keeps $100/mo effortless.',
    metricCallout: '+$100/mo',
    narrationScript:
      'चौथा हैक: रविवार को पैंतीस मिनट निकालकर घर का लंच तैयार करें। बाहर का खाना और कॉफी कम करके हर महीने अच्छी बचत होती है।',
    mediaQuery: 'glass meal prep containers healthy food',
    captions: [
      { startOffset: 0.25, endOffset: 2.85, text: 'Swap just two takeout lunches and three coffees a week.' },
      { startOffset: 2.85, endOffset: 5.35, text: '35 minutes on Sunday saves $100 every month.' },
    ],
    camera: CAMERA_PRESETS[4],
  },
  {
    id: 'payoff',
    chapterLabel: 'Annual Savings Total',
    indexLabel: 'Total Kept Every Year',
    startTime: 27.5,
    endTime: 32.0,
    imageSrc: '/src/assets/images/scene_payoff_savings_1796734772875.jpg',
    imageAlt: 'Glass jar with folded bills and coins next to a linen notebook in golden sunlight',
    headline: '$3,420 kept every year',
    subline: 'Auto-transfer $285 into savings on payday before it disappears.',
    metricCallout: '$3,420/yr',
    narrationScript:
      'इन चार छोटे बदलावों से साल में शानदार बचत होती है। सैलरी आते ही यह पैसा अपने सेविंग्स अकाउंट में ऑटो-ट्रांसफर करें।',
    mediaQuery: 'savings glass jar coins notebook sunlight',
    captions: [
      { startOffset: 0.2, endOffset: 2.3, text: 'That’s $285 a month—or $3,420 every year.' },
      { startOffset: 2.3, endOffset: 4.4, text: 'Auto-transfer the difference on payday.' },
    ],
    camera: CAMERA_PRESETS[5],
    isOutro: true,
  },
];

export const DEFAULT_MEDIA_ITEMS: MediaAssetItem[] = DEFAULT_SCENES.map((s) => ({
  id: `bundled-${s.id}`,
  sceneId: s.id,
  imageUrl: s.imageSrc,
  title: s.chapterLabel,
  sourceLabel: 'Studio Lifestyle Pack',
  kind: 'bundled',
}));

export const DEFAULT_PROJECT: VideoProject = {
  id: 'default-money-saving-hacks',
  topic: 'Money-saving hacks',
  title: '4 Everyday Money-Saving Hacks',
  subtitle:
    'Photorealistic lifestyle short covering subscription cuts, lower-shelf grocery swaps, thermostat resets, and Sunday meal prep.',
  seriesLabel: 'Money-Saving Hacks',
  headlineMetric: '$3,420/yr',
  language: 'hindi',
  voiceName: 'Kore',
  researchSummary:
    'Recurring silent subscriptions, eye-level supermarket placement premiums, peak-hour utility usage, and mid-week convenience food account for the largest avoidable leaks in everyday household budgets.',
  verifiedFacts: [
    {
      label: 'Unused Subscriptions',
      value: '$48/mo avg',
      detail: 'Monthly settings audits eliminate forgotten trials and duplicate streaming plans.',
    },
    {
      label: 'Unit-Price Grocery Swaps',
      value: '20–30% less',
      detail: 'Store-brand and bottom-shelf pantry staples match ingredients at lower per-ounce cost.',
    },
    {
      label: '2-Degree Thermostat Rule',
      value: '~10% savings',
      detail: 'Overnight setbacks and off-peak appliance runs lower heating and cooling draw.',
    },
    {
      label: 'Sunday Batch Prep',
      value: '$100/mo kept',
      detail: 'Swapping two takeout lunches and three café drinks weekly compounds effortlessly.',
    },
  ],
  sources: [
    {
      title: 'U.S. Department of Energy — Programmable Thermostats',
      uri: 'https://www.energy.gov/energysaver/programmable-thermostats',
    },
    {
      title: 'Consumer Reports — Store Brands vs Name Brands',
      uri: 'https://www.consumerreports.org',
    },
  ],
  quiz: {
    question: 'Which single weekly habit in this video saves the largest share each month?',
    options: [
      '5-Minute Subscription Audit ($48/mo)',
      '2-Degree Thermostat Reset ($42/mo)',
      '4-Lunch Sunday Prep + Home Coffee ($100/mo)',
    ],
    correctIndex: 2,
    explanation:
      'Replacing just two takeout lunches and three café coffees per week frees up roughly $100 every month ($1,200/year).',
  },
  socialCaption: `4 everyday money-saving swaps that quietly free up $285/month ($3,420/year) without a strict budget:

1. 5-Minute Subscription Audit (+$48/mo) — Check Phone Settings → Subscriptions on the 1st of the month.
2. Eye-Level Grocery Rule (+$95/mo) — Reach lower shelves and compare unit price per ounce.
3. 2-Degree Utility Reset (+$42/mo) — Adjust your thermostat overnight and run appliances off-peak.
4. 4-Lunch Sunday Prep (+$100/mo) — Swap two takeout lunches and three coffee runs a week.

#moneysavinghacks #personalfinance #frugalliving #budgettips`,
  scenes: DEFAULT_SCENES,
  totalDuration: 32,
  hasVoiceover: false,
};
