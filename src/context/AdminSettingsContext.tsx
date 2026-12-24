import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  clearAdminSessionToken,
  getAdminAuthHeaders,
  getAdminAuthToken,
  setAdminSessionToken,
} from '../utils/security';
import {
  WebsiteSettings,
  EditablePortfolioItem,
  ContactLead,
  EmailLog,
  BrandingSettings,
  HomepageSettings,
  ContactSettings,
  EmailSystemSettings,
  SocialLinksSettings,
  WatermarkConfig,
  SectionVisibilityFlags,
  NavigationMenuItem,
  FooterSettings,
  PageSEOSetting,
  ChatbotSettings,
} from '../types/admin';
import {
  CONTACT_INFO,
  SERVICES,
  SERVICE_PACKAGES,
  PORTFOLIO_PROJECTS,
} from '../data/content';
import { resolvePortfolioImageUrl } from '../utils/imageResolver';

const DEFAULT_BRANDING: BrandingSettings = {
  siteName: 'Graphics Punching',
  tagline: 'Professional Screen Printing, Embroidery Digitizing & Vector Artwork Services',
  logoText: 'GRAPHICS PUNCHING',
  logoSubtext: 'VECTOR ARTWORK • EMBROIDERY DIGITIZING • SCREEN PRINTING',
  faviconUrl: '/favicon.ico',
  primaryColor: '#FFC400',
  accentColor: '#050505',
  announcementBarText: '🚀 Fast Express Turnaround (2-6 Hours) • No Hidden Fees • Free Minor Revisions',
  announcementBarEnabled: true,
  announcementBarLink: '#/contact',
};

const DEFAULT_HOMEPAGE: HomepageSettings = {
  heroBadge: 'PREMIUM VECTOR ART & EMBROIDERY DIGITIZING',
  heroHeadline: 'MASTER-CRAFTED APPAREL & VECTOR ARTWORK',
  heroHeadlineHighlight: 'READY FOR PRESS & EMBROIDERY MACHINES',
  heroSubtitle:
    'Transform any sketch, raster image, or emblem into high-precision, production-ready manual vector files and machine-calibrated embroidery digitizing in as fast as 2 to 6 hours.',
  heroCtaText: 'START CUSTOM QUOTE',
  heroSecondaryCtaText: 'EXPLORE OUR WORK',
  trustBadge1: '100% Manual Node Redraws (Zero Auto-Trace)',
  trustBadge2: 'Tajima, Brother & Barudan Machine-Calibrated',
  trustBadge3: 'Rush 2-4 Hour Express Dispatch Available',
  aboutTitle: 'WORLD-CLASS VECTOR ART & DIGITIZING MASTERY',
  aboutSubtitle: 'Built by Industry Veterans for Screen Printers, Embroiderers & Apparel Brands',
  aboutStory:
    'Founded with a passion for millimeter precision and flawless stitch pathing, Graphics Punching powers print shops, commercial embroiderers, uniform makers, and athletic apparel manufacturers worldwide. Every node is placed by hand with obsessive attention to detail.',
  ctaBannerTitle: 'READY TO TURN YOUR ARTWORK INTO PRODUCTION-READY FILES?',
  ctaBannerSubtitle:
    'Get a fast, accurate quote within minutes. Zero setup fees, free file formats, and unlimited minor adjustments included.',
  ctaBannerBtnText: 'REQUEST INSTANT QUOTE',
};

const DEFAULT_CONTACT: ContactSettings = {
  phone: CONTACT_INFO.phone,
  phoneClean: CONTACT_INFO.phoneClean,
  email: CONTACT_INFO.email,
  secondaryEmail: CONTACT_INFO.secondaryEmail || 'info@graphicspunching.com',
  location: CONTACT_INFO.location,
  website: CONTACT_INFO.website,
  workingHours: CONTACT_INFO.workingHours,
  turnaroundClaim: '2-6 Hours Express Digitizing & Vector Redraws',
};

const DEFAULT_EMAIL_SETTINGS: EmailSystemSettings = {
  connectedEmail: 'graphicspunching264@gmail.com',
  notificationEmail: 'graphicspunching264@gmail.com',
  autoResponderEnabled: true,
  autoResponderSubject: 'Thank you for contacting Graphics Punching - We have received your project details',
  autoResponderBody:
    'Hello,\n\nThank you for reaching out to Graphics Punching. We have received your inquiry / quote request and our production team is already reviewing your file specifications.\n\nWe will reply with an exact turnaround estimate and breakdown shortly.\n\nBest regards,\nGraphics Punching Team\n+1 (607) 205-0030\nwww.graphicspunching.com',
  quotePrefix: '[NEW QUOTE REQUEST]',
  replyToName: 'Graphics Punching Production Desk',
};

const DEFAULT_SOCIAL: SocialLinksSettings = {
  facebook: 'https://www.facebook.com/profile.php?id=61593649506118',
  instagram: 'https://www.instagram.com/graphicspunching/',
  pinterest: 'https://www.pinterest.com/graphicspunching/?actingBusinessId=1113444845282202777',
  website: 'https://www.graphicspunching.com',
  linkedin: '',
  youtube: '',
  tiktok: '',
  twitter: '',
  whatsapp: '+16072050030',
};

const DEFAULT_CHATBOT: ChatbotSettings = {
  enabled: true,
  botName: 'Punchy AI',
  botRole: 'Graphics Punching Virtual Assistant',
  welcomeMessage:
    'Hi there! 👋 Welcome to Graphics Punching. How can I help with your embroidery digitizing, vector redraw, custom patches, or screen printing project today?',
  placeholderText: 'Ask about pricing, turnarounds, file formats (DST/PES), or patch options...',
  quickPrompts: [
    'What are your digitizing turnaround times & rates?',
    'Which file formats do you deliver (DST, EMB, PES)?',
    'How do custom patch orders and borders work?',
    'Can you clean up a low-res image into high-res vector?',
  ],
  customKnowledge: `Graphics Punching specializes in professional vector art redraws, production-tested embroidery digitizing, screen printing color separations, and custom patch design.
- Digitizing: $15 standard left chest / cap, $25 medium emblem, $35-$50 jacket back. 12-24h standard delivery, 4-8h rush available. Deliverables include Tajima DST, Brother PES, Melco EXP, Barudan DSB, and Wilcom EMB with PDF color run worksheet.
- Vector Redraw: $10 simple, $15 medium, $25-$35 complex. AI, EPS, SVG, PDF, high-res PNG formats. Zero auto-trace; 100% precision pen-tool redraws.
- Screen Printing: Spot color separation, simulated process (4-8 colors), CMYK process, vector underbase white, registration marks.
- Custom Patches: Embroidered, woven, 3D molded PVC, leatherette, chenille, dye-sub. Merrowed overlock borders (1/8") and laser-cut / hot-cut satin borders. Heat-seal iron-on, velcro (hook & loop), and sew-on backings.
- Contact: Phone +1 (607) 205-0030, Email graphicspunching264@gmail.com, Web: www.graphicspunching.com
- Social Links: Facebook (https://www.facebook.com/profile.php?id=61593649506118), Instagram (https://www.instagram.com/graphicspunching/), Pinterest (https://www.pinterest.com/graphicspunching/?actingBusinessId=1113444845282202777).
- Revisions & Guarantees: Free unlimited minor revisions until the sewout or vector cuts cleanly on your equipment.`,
  tone: 'friendly',
  primaryColor: '#FFC400',
  showAvatar: true,
  position: 'bottom-right',
  supportEmail: 'graphicspunching264@gmail.com',
  supportPhone: '+1 (607) 205-0030',
  autoOpenDelaySeconds: 0,
  enableInstantQuoteShortcut: true,
  notifyAdminOnInquiry: true,
  adminNotificationEmail: 'graphicspunching264@gmail.com',
};

const DEFAULT_WATERMARK: WatermarkConfig = {
  enabled: true,
  text: 'GRAPHICS PUNCHING • PROOF',
  opacity: 0.22,
  size: 20,
  placement: 'diagonal',
  color: '#ffffff',
};

const DEFAULT_SECTIONS: SectionVisibilityFlags = {
  topContactBar: true,
  heroStats: true,
  beforeAfterSlider: true,
  servicesGrid: true,
  whyChooseUs: true,
  processSteps: true,
  pricingSection: true,
  portfolioShowcase: true,
  testimonials: true,
  faqSection: true,
  ctaBanner: true,
  footerDirectory: true,
  watermarkOverlay: true,
};

const DEFAULT_NAVIGATION: NavigationMenuItem[] = [
  { id: 'nav-home', label: 'HOME', page: 'home', href: '#/', enabled: true, order: 1 },
  { id: 'nav-services', label: 'SERVICES', page: 'services', href: '#/services', enabled: true, order: 2 },
  { id: 'nav-pricing', label: 'PRICING', page: 'pricing', href: '#/pricing', enabled: true, order: 3 },
  { id: 'nav-portfolio', label: 'PORTFOLIO', page: 'portfolio', href: '#/portfolio', enabled: true, isDropdown: true, order: 4 },
  { id: 'nav-about', label: 'ABOUT US', page: 'about', href: '#/about', enabled: true, order: 5 },
  { id: 'nav-how-it-works', label: 'HOW IT WORKS', page: 'how-it-works', href: '#/how-it-works', enabled: true, order: 6 },
  { id: 'nav-testimonials', label: 'TESTIMONIALS', page: 'testimonials', href: '#/testimonials', enabled: true, order: 7 },
  { id: 'nav-faq', label: 'FAQ', page: 'faq', href: '#/faq', enabled: true, order: 8 },
  { id: 'nav-contact', label: 'CONTACT US', page: 'contact', href: '#/contact', enabled: true, order: 9 },
];

const DEFAULT_FOOTER: FooterSettings = {
  description:
    'Graphics Punching is the premier global studio specializing in custom apparel screen printing, high-precision manual vector conversions, and machine-tested embroidery digitizing for brands and decorators worldwide.',
  copyrightText: `© ${new Date().getFullYear()} Graphics Punching. All rights reserved. Registered trademark.`,
  disclaimerText:
    'All company names, brand logos, and registered marks displayed in sample portfolios remain the sole property of their respective trademark holders and are showcased strictly for technique demonstration.',
  addressSnippet: 'Global Digital Dispatch • Fast Worldwide Service & High-Speed Turnaround',
  showMadeWithLove: true,
  quickLinksTitle: 'Quick Directory',
};

const DEFAULT_SEO: Record<string, PageSEOSetting> = {
  home: {
    title: 'Graphics Punching | Screen Printing, Vector Artwork & Embroidery Digitizing',
    description:
      'Premier custom screen printing, manual vector artwork redraws, and precision embroidery digitizing services with 2-6 hour turnaround.',
    keywords: 'vector redraw, embroidery digitizing, screen printing, color separation, DST files, PES files, AI vector files, apparel printing',
  },
  services: {
    title: 'Our Services | Vector Redraws, Embroidery Digitizing & Screen Print Separations',
    description: 'Explore our full range of master-grade artwork and digitizing services starting from $15 per file.',
    keywords: 'embroidery digitizing services, vector art services, color separations, custom patches, logo punch',
  },
  pricing: {
    title: 'Transparent Pricing Schedule | Graphics Punching',
    description:
      'Simple and transparent pricing: Simple Vectors at $15, Complex Vectors at $25, Left Chest & Cap Digitizing at $15, Jacket Backs at $40.',
    keywords: 'embroidery pricing, vector art prices, digitizing cost, cheap vector conversion, fast digitizing quotes',
  },
  portfolio: {
    title: 'Production Portfolio & Gallery | Graphics Punching',
    description: 'Browse 30+ real production examples of vector conversions, screen prints, and cap embroidery digitizing.',
    keywords: 'vector portfolio, embroidery samples, screen printing examples, DST stitch preview',
  },
  contact: {
    title: 'Contact Us & Custom Quote | Graphics Punching',
    description: 'Submit your raster artwork, logos, or apparel mockup for an immediate turnaround quote and review.',
    keywords: 'request quote, contact digitizer, vector redraw quote, apparel mockups',
  },
};

export interface AdminAuthStatus {
  loading: boolean;
  initialized: boolean;
  requiresSetup: boolean;
  envManaged: boolean;
}

interface AdminSettingsContextType {
  settings: WebsiteSettings;
  portfolioItems: EditablePortfolioItem[];
  leads: ContactLead[];
  emailLogs: EmailLog[];
  previewMode: boolean;
  isAdminAuthenticated: boolean;
  authStatus: AdminAuthStatus;

  // Real-Time Live Sync & Publishing
  isPublishing: boolean;
  hasUnpublishedChanges: boolean;
  lastPublishedAt: string | null;
  autoPublishLive: boolean;
  syncStatus: 'synced' | 'unsaved' | 'publishing' | 'offline' | 'error';
  publishError: string | null;
  sseStatus: 'connected' | 'connecting' | 'polling' | 'error';
  sseError: string | null;
  subscribeToRealtimeEvents: (listener: (event: any) => void) => () => void;
  publishToLive: (options?: { quiet?: boolean; note?: string }) => Promise<{ success: boolean; message: string; publishedAt?: string }>;
  toggleAutoPublishLive: () => void;
  syncFromServer: () => Promise<{ success: boolean; message: string; publishedAt?: string }>;

  // Authentication
  refreshAuthStatus: () => Promise<void>;
  setupAdminPassword: (password: string) => Promise<{ success: boolean; message?: string }>;
  loginAdmin: (password: string) => Promise<{ success: boolean; message?: string; requiresSetup?: boolean }>;
  logoutAdmin: () => Promise<void>;
  changeAdminPassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; message: string }>;

  // Settings Updaters
  updateBranding: (branding: Partial<BrandingSettings>) => void;
  updateHomepage: (homepage: Partial<HomepageSettings>) => void;
  updateContact: (contact: Partial<ContactSettings>) => void;
  updateEmailSettings: (emailSettings: Partial<EmailSystemSettings>) => void;
  updateSocial: (social: Partial<SocialLinksSettings>) => void;
  updateWatermark: (watermark: Partial<WatermarkConfig>) => void;
  updateSections: (sections: Partial<SectionVisibilityFlags>) => void;
  updateNavigation: (navigation: NavigationMenuItem[]) => void;
  updateFooter: (footer: Partial<FooterSettings>) => void;
  updateSEO: (pageKey: string, seo: Partial<PageSEOSetting>) => void;
  updateServices: (services: any[]) => void;
  updatePricingPackages: (packages: any[]) => void;
  updateChatbotSettings: (chatbot: Partial<ChatbotSettings>) => void;

  // Portfolio Management
  addPortfolioItem: (item: Omit<EditablePortfolioItem, 'id'>) => EditablePortfolioItem;
  editPortfolioItem: (id: string, item: Partial<EditablePortfolioItem>) => void;
  deletePortfolioItem: (id: string) => void;
  reorderPortfolioItems: (newItems: EditablePortfolioItem[]) => void;

  // Leads & Contact Management
  addContactLead: (lead: Omit<ContactLead, 'id' | 'date'>) => ContactLead;
  updateContactLead: (id: string, updates: Partial<ContactLead>) => Promise<void>;
  deleteContactLead: (id: string) => Promise<void>;

  // Email Logs Management
  addEmailLog: (log: Omit<EmailLog, 'id' | 'trackingId' | 'sentAt'>) => EmailLog;
  updateEmailLog: (id: string, updates: Partial<EmailLog>) => void;
  deleteEmailLog: (id: string) => Promise<void>;
  clearEmailLogs: () => Promise<void>;

  // Utility
  togglePreviewMode: () => void;
  resetToDefaults: () => Promise<void>;
  exportSettingsJSON: () => string;
  importSettingsJSON: (jsonStr: string) => boolean;

  // Live Chat & Real-Time Visitor Notifications
  totalUnreadChatCount: number;
  soundEnabled: boolean;
  toggleSound: () => void;
  playNotificationChime: () => void;
  browserNotificationsEnabled: boolean;
  browserNotificationPermission: NotificationPermission | 'unsupported';
  requestBrowserNotificationPermission: () => Promise<boolean>;
  latestVisitorChatAlert: {
    visitorName: string;
    text: string;
    conversationId: string;
    timestamp: string;
  } | null;
  clearLatestVisitorChatAlert: () => void;
  markConversationReadLocally: (convId: string) => Promise<void>;
  markConversationUnreadLocally: (convId: string) => Promise<void>;
  reconnectSse: () => void;
}

const AdminSettingsContext = createContext<AdminSettingsContextType | null>(null);

const STORAGE_KEYS = {
  SETTINGS: 'gp_website_settings_v2',
  PORTFOLIO: 'gp_portfolio_items_v2',
  LAST_PUBLISHED: 'gp_last_published_at_v2',
  AUTO_PUBLISH: 'gp_auto_publish_live_v2',
};

const DEFAULT_SETTINGS: WebsiteSettings = {
  branding: DEFAULT_BRANDING,
  homepage: DEFAULT_HOMEPAGE,
  contact: DEFAULT_CONTACT,
  emailSettings: DEFAULT_EMAIL_SETTINGS,
  social: DEFAULT_SOCIAL,
  watermark: DEFAULT_WATERMARK,
  sections: DEFAULT_SECTIONS,
  navigation: DEFAULT_NAVIGATION,
  footer: DEFAULT_FOOTER,
  seo: DEFAULT_SEO,
  services: SERVICES,
  pricingPackages: SERVICE_PACKAGES,
  chatbot: DEFAULT_CHATBOT,
};

export const sanitizeSettings = (raw: any): WebsiteSettings => {
  if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS;
  const rawSocial = raw.social || {};
  const social: SocialLinksSettings = {
    ...DEFAULT_SOCIAL,
    ...rawSocial,
    facebook: rawSocial.facebook || DEFAULT_SOCIAL.facebook,
    instagram:
      rawSocial.instagram && rawSocial.instagram !== 'https://instagram.com'
        ? rawSocial.instagram
        : DEFAULT_SOCIAL.instagram,
    pinterest:
      rawSocial.pinterest && rawSocial.pinterest !== 'https://pinterest.com'
        ? rawSocial.pinterest
        : DEFAULT_SOCIAL.pinterest,
    website: rawSocial.website || DEFAULT_SOCIAL.website,
  };

  return {
    branding: { ...DEFAULT_BRANDING, ...(raw.branding || {}) },
    homepage: { ...DEFAULT_HOMEPAGE, ...(raw.homepage || {}) },
    contact: {
      ...DEFAULT_CONTACT,
      ...(raw.contact || {}),
      email: raw.contact?.email && raw.contact.email.includes('@') ? raw.contact.email : 'graphicspunching264@gmail.com',
    },
    emailSettings: {
      ...DEFAULT_EMAIL_SETTINGS,
      ...(raw.emailSettings || {}),
      connectedEmail: raw.emailSettings?.connectedEmail || 'graphicspunching264@gmail.com',
      notificationEmail: raw.emailSettings?.notificationEmail || 'graphicspunching264@gmail.com',
    },
    social,
    watermark: { ...DEFAULT_WATERMARK, ...(raw.watermark || {}) },
    sections: { ...DEFAULT_SECTIONS, ...(raw.sections || {}) },
    navigation: Array.isArray(raw.navigation) && raw.navigation.length > 0 ? raw.navigation : DEFAULT_NAVIGATION,
    footer: { ...DEFAULT_FOOTER, ...(raw.footer || {}) },
    seo: { ...DEFAULT_SEO, ...(raw.seo || {}) },
    services: Array.isArray(raw.services) && raw.services.length > 0 ? raw.services : SERVICES,
    pricingPackages:
      Array.isArray(raw.pricingPackages) && raw.pricingPackages.length > 0 ? raw.pricingPackages : SERVICE_PACKAGES,
    chatbot: {
      ...DEFAULT_CHATBOT,
      ...(raw.chatbot || {}),
      supportEmail: raw.chatbot?.supportEmail || 'graphicspunching264@gmail.com',
      adminNotificationEmail: (() => {
        const rawEmail = raw.chatbot?.adminNotificationEmail || 'graphicspunching264@gmail.com';
        const cleaned = rawEmail
          .split(',')
          .map((s: string) => s.trim())
          .filter((s: string) => s && !s.toLowerCase().includes('hassangraphicpunch'))
          .join(', ');
        return cleaned || 'graphicspunching264@gmail.com';
      })(),
    },
  };
};

const DEFAULT_PORTFOLIO_EDITABLE: EditablePortfolioItem[] = PORTFOLIO_PROJECTS.map((item, index) => ({
  id: item.id,
  title: item.title,
  category: item.category as 'vector' | 'embroidery' | 'color-separation',
  categoryLabel: item.categoryLabel,
  image: item.image,
  originalImage: item.image,
  tag: item.tag,
  specs: item.specs,
  client: item.client,
  description: item.description,
  turnaround: item.turnaround,
  colors: item.colors,
  stitchCount: item.stitchCount,
  deliverables: item.deliverables,
  order: index + 1,
  featured: index < 6,
}));

export const AdminSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Clean up any legacy insecure storage keys left behind by earlier releases
  useEffect(() => {
    try {
      localStorage.removeItem('gp_admin_auth_hash_v2');
      localStorage.removeItem('gp_contact_leads_v2');
      localStorage.removeItem('gp_email_logs_v2');
      sessionStorage.removeItem('gp_admin_auth_hash_v2');
      sessionStorage.removeItem('gp_admin_session_auth_v2');
    } catch {}
  }, []);

  // 1. Settings State (cached public configuration only)
  const [settings, setSettings] = useState<WebsiteSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (saved) return sanitizeSettings(JSON.parse(saved));
    } catch {}
    return DEFAULT_SETTINGS;
  });

  // 2. Portfolio Items State
  const [portfolioItems, setPortfolioItems] = useState<EditablePortfolioItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.PORTFOLIO);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((item: any) => ({
            ...item,
            image: resolvePortfolioImageUrl(item.image),
            originalImage: resolvePortfolioImageUrl(item.originalImage || item.image),
          }));
        }
      }
    } catch {}
    return DEFAULT_PORTFOLIO_EDITABLE;
  });

  // 3. Leads & Email Logs (Authoritative backend data — empty until admin signs in)
  const [leads, setLeads] = useState<ContactLead[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>([]);

  // 4. Server-verified Admin Session State
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(false);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus>({
    loading: true,
    initialized: true,
    requiresSetup: false,
    envManaged: false,
  });

  const [previewMode, setPreviewMode] = useState<boolean>(false);

  // 5. Real-Time Live Sync & Publishing State
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState<boolean>(false);
  const [lastPublishedAt, setLastPublishedAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.LAST_PUBLISHED) || null;
    } catch {
      return null;
    }
  });
  const [autoPublishLive, setAutoPublishLive] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEYS.AUTO_PUBLISH);
      return stored !== null ? stored === 'true' : true;
    } catch {
      return true;
    }
  });
  const [syncStatus, setSyncStatus] = useState<'synced' | 'unsaved' | 'publishing' | 'offline' | 'error'>('synced');
  const [publishError, setPublishError] = useState<string | null>(null);
  const [sseStatus, setSseStatus] = useState<'connected' | 'connecting' | 'polling' | 'error'>('connecting');
  const [sseError, setSseError] = useState<string | null>(null);
  const [serverRealtimeMode, setServerRealtimeMode] = useState<'sse' | 'hybrid_polling'>('sse');

  const realtimeListenersRef = useRef<Set<(event: any) => void>>(new Set());

  // 6. Live Chat & Admin Notifications State
  const [totalUnreadChatCount, setTotalUnreadChatCount] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gp_chime_sound_enabled') !== 'false';
    } catch {
      return true;
    }
  });
  const [browserNotificationsEnabled, setBrowserNotificationsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gp_browser_notifications_enabled') === 'true';
    } catch {
      return false;
    }
  });
  const [browserNotificationPermission, setBrowserNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'unsupported';
  });
  const [latestVisitorChatAlert, setLatestVisitorChatAlert] = useState<{
    visitorName: string;
    text: string;
    conversationId: string;
    timestamp: string;
  } | null>(null);

  const notifiedMessageIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    try {
      const raw = localStorage.getItem('gp_notified_msg_ids');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach((id: string) => notifiedMessageIdsRef.current.add(id));
      }
    } catch {}
  }, []);

  const audioContextRef = useRef<AudioContext | null>(null);

  const playNotificationChime = useCallback(() => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioContextRef.current) audioContextRef.current = new AudioCtx();
      const ctx = audioContextRef.current;
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(587.33, now);
      osc1.frequency.exponentialRampToValueAtTime(880, now + 0.12);
      gain1.gain.setValueAtTime(0.22, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.39);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1174.66, now + 0.13);
      gain2.gain.setValueAtTime(0.18, now + 0.13);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.13);
      osc2.stop(now + 0.46);
    } catch {}
  }, [soundEnabled]);

  useEffect(() => {
    const unlockAudio = () => {
      try {
        if (!audioContextRef.current) {
          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioCtx) audioContextRef.current = new AudioCtx();
        }
        if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
          audioContextRef.current.resume();
        }
      } catch {}
      window.removeEventListener('click', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
    window.addEventListener('click', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('click', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  const requestBrowserNotificationPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserNotificationPermission('unsupported');
      return false;
    }
    try {
      const permission = await Notification.requestPermission();
      setBrowserNotificationPermission(permission);
      if (permission === 'granted') {
        setBrowserNotificationsEnabled(true);
        localStorage.setItem('gp_browser_notifications_enabled', 'true');
        try {
          new Notification('Graphics Punching • Admin Alerts Enabled', {
            body: 'You will receive real-time notifications for customer inquiries even in other tabs.',
            icon: '/favicon-192x192.png',
          });
        } catch {}
        return true;
      }
      setBrowserNotificationsEnabled(false);
      localStorage.setItem('gp_browser_notifications_enabled', 'false');
      return false;
    } catch {
      return false;
    }
  }, []);

  const triggerBrowserNotification = useCallback(
    (visitorName: string, messageText: string, conversationId: string) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted' || !browserNotificationsEnabled) return;

      try {
        const notif = new Notification(`💬 Customer Message: ${visitorName}`, {
          body: messageText.length > 90 ? messageText.slice(0, 87) + '...' : messageText,
          icon: '/favicon-192x192.png',
          tag: `gp-chat-${conversationId}`,
        });
        notif.onclick = () => {
          window.focus();
          window.location.hash = conversationId
            ? `#/admin?conv=${encodeURIComponent(conversationId)}`
            : '#/admin';
          notif.close();
        };
      } catch {}
    },
    [browserNotificationsEnabled]
  );

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('gp_chime_sound_enabled', String(next));
      if (next) playNotificationChime();
      return next;
    });
  }, [playNotificationChime]);

  const clearLatestVisitorChatAlert = useCallback(() => {
    setLatestVisitorChatAlert(null);
  }, []);

  const recordNotifiedId = useCallback((msgId: string) => {
    notifiedMessageIdsRef.current.add(msgId);
    try {
      const idsArr = Array.from(notifiedMessageIdsRef.current).slice(-500);
      localStorage.setItem('gp_notified_msg_ids', JSON.stringify(idsArr));
    } catch {}
  }, []);

  const unreadFetchInFlightRef = useRef<boolean>(false);

  const fetchUnreadChatCount = useCallback(async () => {
    if (!isAdminAuthenticated || unreadFetchInFlightRef.current) return;
    unreadFetchInFlightRef.current = true;
    try {
      const res = await fetch('/api/chatbot/conversations?_t=' + Date.now(), {
        credentials: 'include',
        cache: 'no-store',
        headers: {
          ...getAdminAuthHeaders(),
        },
      });
      if (res.status === 401) {
        clearAdminSessionToken();
        setIsAdminAuthenticated(false);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data.success && typeof data.totalUnread === 'number') {
          setTotalUnreadChatCount(data.totalUnread);
          if (Array.isArray(data.conversations)) {
            const isFirstBaseline = notifiedMessageIdsRef.current.size === 0;
            data.conversations.forEach((c: any) => {
              if (!Array.isArray(c.messages)) return;
              c.messages.forEach((m: any) => {
                if (!m.id) return;
                const alreadySeen = notifiedMessageIdsRef.current.has(m.id);
                if (!alreadySeen) {
                  recordNotifiedId(m.id);
                  if (!isFirstBaseline && m.role === 'user' && Number(c.unreadForAdmin || 0) > 0) {
                    playNotificationChime();
                    const visitorName = c.visitorName || 'Website Visitor';
                    const preview = m.content || 'Sent a new message';
                    triggerBrowserNotification(visitorName, preview, c.id || '');
                    setLatestVisitorChatAlert({
                      visitorName,
                      text: preview,
                      conversationId: c.id || '',
                      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    });
                  }
                }
              });
            });
          }
        }
      }
    } catch {} finally {
      unreadFetchInFlightRef.current = false;
    }
  }, [isAdminAuthenticated, playNotificationChime, triggerBrowserNotification, recordNotifiedId]);

  const markConversationReadLocally = useCallback(
    async (convId: string) => {
      if (!isAdminAuthenticated) return;
      try {
        const res = await fetch('/api/chatbot/mark-read', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...getAdminAuthHeaders(),
          },
          body: JSON.stringify({ conversationId: convId }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.success && typeof data.totalUnread === 'number') {
            setTotalUnreadChatCount(data.totalUnread);
          }
        }
      } catch {}
    },
    [isAdminAuthenticated]
  );

  const markConversationUnreadLocally = useCallback(
    async (convId: string) => {
      if (!isAdminAuthenticated) return;
      try {
        const res = await fetch('/api/chatbot/mark-unread', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...getAdminAuthHeaders(),
          },
          body: JSON.stringify({ conversationId: convId }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.success && typeof data.totalUnread === 'number') {
            setTotalUnreadChatCount(data.totalUnread);
          }
        }
      } catch {}
    },
    [isAdminAuthenticated]
  );

  useEffect(() => {
    const baseTitle = 'Graphics Punching | Master-Crafted Vector Art & Digitizing';
    if (isAdminAuthenticated && totalUnreadChatCount > 0) {
      document.title = `(${totalUnreadChatCount}) 💬 ${baseTitle}`;
    } else if (document.title.startsWith('(')) {
      document.title = baseTitle;
    }
  }, [totalUnreadChatCount, isAdminAuthenticated]);

  const subscribeToRealtimeEvents = useCallback((listener: (event: any) => void) => {
    realtimeListenersRef.current.add(listener);
    return () => {
      realtimeListenersRef.current.delete(listener);
    };
  }, []);

  const isInitialServerFetchDone = useRef<boolean>(false);
  const isSyncingFromServer = useRef<boolean>(false);
  const autoPublishTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncedSnapshotRef = useRef<string>('');

  const applyPublishedPayload = useCallback((published: any, publishTimestamp?: string) => {
    isSyncingFromServer.current = true;

    let loadedSettings: WebsiteSettings | null = null;
    if (published.settings) {
      const sanitized = sanitizeSettings(published.settings);
      setSettings(sanitized);
      loadedSettings = sanitized;
      try {
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(sanitized));
      } catch {}
    }

    let loadedPortfolio: EditablePortfolioItem[] | null = null;
    if (Array.isArray(published.portfolioItems) && published.portfolioItems.length > 0) {
      const resolvedItems = published.portfolioItems.map((item: any) => ({
        ...item,
        image: resolvePortfolioImageUrl(item.image),
        originalImage: resolvePortfolioImageUrl(item.originalImage || item.image),
      }));
      setPortfolioItems(resolvedItems);
      loadedPortfolio = resolvedItems;
      try {
        localStorage.setItem(STORAGE_KEYS.PORTFOLIO, JSON.stringify(resolvedItems));
      } catch {}
    }

    if (Array.isArray(published.leads)) {
      setLeads(published.leads);
    }
    if (Array.isArray(published.emailLogs)) {
      setEmailLogs(published.emailLogs);
    }

    const ts = publishTimestamp || published.publishedAt || new Date().toISOString();
    setLastPublishedAt(ts);
    try {
      localStorage.setItem(STORAGE_KEYS.LAST_PUBLISHED, ts);
    } catch {}

    if (loadedSettings) {
      lastSyncedSnapshotRef.current = JSON.stringify({
        settings: loadedSettings,
        portfolioItems: loadedPortfolio || [],
      });
    }

    setHasUnpublishedChanges(false);
    setSyncStatus('synced');
    setPublishError(null);

    setTimeout(() => {
      isSyncingFromServer.current = false;
    }, 300);
  }, []);

  const fetchAdminData = useCallback(async () => {
    if (!isAdminAuthenticated) return;
    try {
      const res = await fetch(`/api/admin/data?_t=${Date.now()}`, {
        credentials: 'include',
        cache: 'no-store',
        headers: {
          ...getAdminAuthHeaders(),
        },
      });
      if (res.status === 401) {
        clearAdminSessionToken();
        setIsAdminAuthenticated(false);
        return;
      }
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          applyPublishedPayload(json.data, json.publishedAt);
        }
      }
    } catch {}
  }, [isAdminAuthenticated, applyPublishedPayload]);

  const syncFromServer = useCallback(async (): Promise<{
    success: boolean;
    message: string;
    publishedAt?: string;
  }> => {
    const endpoint = isAdminAuthenticated ? '/api/admin/data' : '/api/site/data';
    try {
      const url = isAdminAuthenticated ? `${endpoint}?_t=${Date.now()}` : endpoint;
      const res = await fetch(
        url,
        isAdminAuthenticated
          ? {
              credentials: 'include',
              cache: 'no-store',
              headers: {
                ...getAdminAuthHeaders(),
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                Pragma: 'no-cache',
              },
            }
          : {
              // Allow browser & Vercel CDN caching for public site configuration
              credentials: 'omit',
            }
      );

      if (res.status === 401 && isAdminAuthenticated) {
        clearAdminSessionToken();
        setIsAdminAuthenticated(false);
        return { success: false, message: 'Administrator session expired. Please sign in again.' };
      }

      if (res.ok) {
        const json = await res.json();
        if (json.realtimeMode === 'hybrid_polling') {
          setServerRealtimeMode('hybrid_polling');
        }
        const published = json.data || json;
        if (published && (published.settings || published.portfolioItems || json.success)) {
          applyPublishedPayload(published, json.publishedAt || published.publishedAt);
          return {
            success: true,
            message: 'Authoritative configuration synced from server.',
            publishedAt: json.publishedAt || published.publishedAt,
          };
        }
      }

      setSyncStatus((prev) => (prev === 'publishing' ? prev : 'error'));
      return { success: false, message: `Server sync error (HTTP ${res.status})` };
    } catch (err: any) {
      const msg = err?.message || 'Network error';
      setSyncStatus((prev) => (prev === 'publishing' ? prev : 'offline'));
      return { success: false, message: `Server sync unavailable (${msg})` };
    }
  }, [isAdminAuthenticated, applyPublishedPayload]);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/auth/status?_t=${Date.now()}`, {
        credentials: 'include',
        cache: 'no-store',
        headers: {
          ...getAdminAuthHeaders(),
        },
      });
      if (res.ok) {
        const data = await res.json();
        setAuthStatus({
          loading: false,
          initialized: Boolean(data.initialized),
          requiresSetup: Boolean(data.requiresSetup),
          envManaged: Boolean(data.envManaged),
        });
        setIsAdminAuthenticated(Boolean(data.authenticated));
      } else {
        setAuthStatus((prev) => ({ ...prev, loading: false }));
      }
    } catch {
      setAuthStatus((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  const isAdminRouteActive = useCallback(() => {
    if (typeof window === 'undefined') return false;
    const rawHash = window.location.hash.replace(/^#\/?/, '').split('?')[0].replace(/^\/+|\/+$/g, '').toLowerCase();
    const rawPath = window.location.pathname.split('?')[0].replace(/^\/+|\/+$/g, '').toLowerCase();
    const aliases = ['admin', 'live-chat', 'chat', 'inbox', 'settings', 'email-chatbot', 'admin-portal', 'dashboard', 'login'];
    return aliases.includes(rawHash) || rawHash.startsWith('admin/') || aliases.includes(rawPath) || rawPath.startsWith('admin/');
  }, []);

  // Initial mount: fetch public site data (which also carries realtimeMode) and only hit auth/status when relevant
  useEffect(() => {
    const shouldCheckAuth = isAdminRouteActive() || Boolean(getAdminAuthToken());
    if (shouldCheckAuth) {
      refreshAuthStatus();
    } else {
      setAuthStatus((prev) => ({ ...prev, loading: false }));
    }

    syncFromServer().finally(() => {
      isInitialServerFetchDone.current = true;
    });
  }, [isAdminRouteActive, refreshAuthStatus, syncFromServer]);

  // If a visitor navigates to the Admin Portal later in the same session, check auth status immediately
  useEffect(() => {
    const handleRouteCheck = () => {
      if (isAdminRouteActive() && !isAdminAuthenticated) {
        refreshAuthStatus();
      }
    };
    window.addEventListener('hashchange', handleRouteCheck);
    window.addEventListener('popstate', handleRouteCheck);
    return () => {
      window.removeEventListener('hashchange', handleRouteCheck);
      window.removeEventListener('popstate', handleRouteCheck);
    };
  }, [isAdminRouteActive, isAdminAuthenticated, refreshAuthStatus]);

  // Load private CRM/email logs and unread count whenever admin authenticates
  useEffect(() => {
    if (!isAdminAuthenticated) {
      setLeads([]);
      setEmailLogs([]);
      setTotalUnreadChatCount(0);
      return;
    }
    fetchAdminData();
    fetchUnreadChatCount();
  }, [isAdminAuthenticated, fetchAdminData, fetchUnreadChatCount]);

  // Reconnection trigger
  const [reconnectCounter, setReconnectCounter] = useState(0);
  const reconnectSse = useCallback(() => {
    setReconnectCounter((prev) => prev + 1);
  }, []);

  // Admin Real-Time Pipeline: SSE with Serverless-Aware Hybrid Polling Fallback (never loops indefinitely on "Reconnecting...")
  useEffect(() => {
    if (!isAdminAuthenticated) {
      setSseStatus('polling');
      setSseError(null);
      return;
    }

    let eventSource: EventSource | null = null;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let sseProbeInterval: ReturnType<typeof setInterval> | null = null;
    let isMounted = true;
    let consecutiveDrops = 0;

    const startPollingMode = () => {
      if (!isMounted) return;
      setSseStatus('polling');
      setSseError(null);
      if (eventSource) {
        try {
          eventSource.close();
        } catch {}
        eventSource = null;
      }
      if (!pollInterval) {
        fetchUnreadChatCount();
        pollInterval = setInterval(() => {
          if (typeof document === 'undefined' || !document.hidden) {
            fetchUnreadChatCount();
          }
        }, 12000);
      }
      // Background probe every 60s on persistent servers to restore SSE if network recovers
      if (serverRealtimeMode !== 'hybrid_polling' && !sseProbeInterval) {
        sseProbeInterval = setInterval(() => {
          if (isMounted && !eventSource) {
            consecutiveDrops = 0;
            connectSse();
          }
        }, 60000);
      }
    };

    const connectSse = () => {
      if (!isMounted) return;
      if (serverRealtimeMode === 'hybrid_polling') {
        startPollingMode();
        return;
      }

      setSseStatus((prev) => (prev === 'connected' ? 'connected' : 'connecting'));

      try {
        const token = getAdminAuthToken();
        const url = token
          ? `/api/site/events?role=admin&token=${encodeURIComponent(token)}`
          : `/api/site/events?role=admin`;

        eventSource = new EventSource(url, { withCredentials: true });

        eventSource.onopen = () => {
          if (!isMounted) return;
          consecutiveDrops = 0;
          setSseStatus('connected');
          setSseError(null);
          if (sseProbeInterval) {
            clearInterval(sseProbeInterval);
            sseProbeInterval = null;
          }
          setSyncStatus((prev) => (prev === 'offline' || prev === 'error' ? 'synced' : prev));
        };

        eventSource.addEventListener('ping', () => {
          if (!isMounted) return;
          consecutiveDrops = 0;
          setSseStatus('connected');
          setSseError(null);
        });

        eventSource.onmessage = (event) => {
          if (!isMounted) return;
          try {
            const packet = JSON.parse(event.data);

            if (packet.type === 'connected') {
              consecutiveDrops = 0;
              setSseStatus('connected');
              setSseError(null);
            } else if (packet.type === 'published_update' && packet.data) {
              applyPublishedPayload(packet.data, packet.publishedAt || packet.data.publishedAt);
            } else if (packet.type === 'new_lead' && packet.lead) {
              setLeads((prev) => [packet.lead, ...prev.filter((l) => l.id !== packet.lead.id)]);
            } else if (packet.type === 'new_email_log' && packet.emailLog) {
              setEmailLogs((prev) => [
                packet.emailLog,
                ...prev.filter((e) => e.id !== packet.emailLog.id && e.trackingId !== packet.emailLog.trackingId),
              ]);
            } else if (packet.type === 'chatbot_conversation_update') {
              if (typeof packet.totalUnread === 'number') {
                setTotalUnreadChatCount(packet.totalUnread);
              }
              const newMsg = packet.newMessage;
              if (newMsg?.role === 'user') {
                const msgId = newMsg.id || `msg-${Date.now()}`;
                if (!notifiedMessageIdsRef.current.has(msgId)) {
                  recordNotifiedId(msgId);
                  playNotificationChime();
                  const visitorName = packet.conversation?.visitorName || 'Website Visitor';
                  const textPreview = newMsg.content || 'Sent a new message';
                  triggerBrowserNotification(visitorName, textPreview, packet.conversationId || packet.conversation?.id || '');
                  setLatestVisitorChatAlert({
                    visitorName,
                    text: textPreview,
                    conversationId: packet.conversationId || packet.conversation?.id || '',
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  });
                }
              }
            } else if (packet.type === 'chatbot_unread_update') {
              if (typeof packet.totalUnread === 'number') {
                setTotalUnreadChatCount(packet.totalUnread);
              }
            } else if (packet.type === 'reset_to_defaults') {
              syncFromServer();
            }

            realtimeListenersRef.current.forEach((listener) => {
              try {
                listener(packet);
              } catch {}
            });
          } catch {}
        };

        eventSource.onerror = () => {
          if (!isMounted) return;
          if (eventSource && eventSource.readyState === EventSource.CONNECTING) {
            consecutiveDrops++;
            if (consecutiveDrops >= 2) {
              startPollingMode();
            }
            return;
          }

          consecutiveDrops++;
          if (eventSource) {
            try {
              eventSource.close();
            } catch {}
            eventSource = null;
          }

          if (consecutiveDrops >= 2) {
            startPollingMode();
          } else {
            setSseStatus('connecting');
            setSseError('Real-time stream paused. Switching cleanly to polling if unavailable...');
            if (reconnectTimeout) clearTimeout(reconnectTimeout);
            reconnectTimeout = setTimeout(connectSse, 2500);
          }
        };
      } catch {
        startPollingMode();
      }
    };

    connectSse();
    // Single visibility-aware safety net (skips when polling mode already handles refresh)
    const safetySyncInterval = setInterval(() => {
      if (!pollInterval && (typeof document === 'undefined' || !document.hidden)) {
        fetchUnreadChatCount();
      }
    }, 30000);

    const handleVisibilityRefresh = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        fetchUnreadChatCount();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityRefresh);

    return () => {
      isMounted = false;
      if (eventSource) {
        try {
          eventSource.close();
        } catch {}
      }
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (pollInterval) clearInterval(pollInterval);
      if (sseProbeInterval) clearInterval(sseProbeInterval);
      clearInterval(safetySyncInterval);
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
    };
  }, [
    isAdminAuthenticated,
    serverRealtimeMode,
    reconnectCounter,
    syncFromServer,
    applyPublishedPayload,
    fetchUnreadChatCount,
    playNotificationChime,
    triggerBrowserNotification,
    recordNotifiedId,
  ]);

  // Publish to Live Website Action
  const publishToLive = async (options?: {
    quiet?: boolean;
    note?: string;
  }): Promise<{ success: boolean; message: string; publishedAt?: string }> => {
    if (!isAdminAuthenticated) {
      return {
        success: false,
        message: 'Admin authorization required to publish live changes.',
      };
    }

    setIsPublishing(true);
    setSyncStatus('publishing');

    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
      localStorage.setItem(STORAGE_KEYS.PORTFOLIO, JSON.stringify(portfolioItems));
    } catch {}

    try {
      const payload = {
        settings,
        portfolioItems,
        leads,
        emailLogs,
        note: options?.note || 'Published via Admin Portal',
      };

      const attempt = await fetch(`/api/admin/publish?_t=${Date.now()}`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });

      if (attempt.status === 401) {
        clearAdminSessionToken();
        setIsAdminAuthenticated(false);
        setIsPublishing(false);
        setSyncStatus('error');
        return {
          success: false,
          message: 'Administrator session expired. Please sign in again.',
        };
      }

      const data = await attempt.json().catch(() => ({}));
      if (attempt.ok && data.success) {
        const publishTimestamp = data.publishedAt || new Date().toISOString();
        setLastPublishedAt(publishTimestamp);
        lastSyncedSnapshotRef.current = JSON.stringify({ settings, portfolioItems });
        setHasUnpublishedChanges(false);
        setSyncStatus('synced');
        setPublishError(null);
        try {
          localStorage.setItem(STORAGE_KEYS.LAST_PUBLISHED, publishTimestamp);
        } catch {}
        setIsPublishing(false);
        return {
          success: true,
          message: 'Website published and synchronized live to all visitors.',
          publishedAt: publishTimestamp,
        };
      }

      const errMsg = data?.error || `Publish failed (HTTP ${attempt.status})`;
      setPublishError(errMsg);
      setSyncStatus('error');
      setIsPublishing(false);
      return { success: false, message: errMsg };
    } catch (error: any) {
      const errorMsg = error?.message || 'Could not connect to live publishing service';
      setPublishError(errorMsg);
      setSyncStatus('error');
      setIsPublishing(false);
      return { success: false, message: `Publish failed: ${errorMsg}` };
    }
  };

  const toggleAutoPublishLive = () => {
    setAutoPublishLive((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEYS.AUTO_PUBLISH, next ? 'true' : 'false');
      } catch {}
      if (next && hasUnpublishedChanges && isAdminAuthenticated) {
        publishToLive({ quiet: true, note: 'Auto-publish enabled sync' });
      }
      return next;
    });
  };

  // Change detection for Auto-Sync
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch {}

    if (isSyncingFromServer.current) return;
    if (!isInitialServerFetchDone.current) return;

    const currentSnapshot = JSON.stringify({ settings, portfolioItems });
    const isDifferent = Boolean(lastSyncedSnapshotRef.current && currentSnapshot !== lastSyncedSnapshotRef.current);

    if (isDifferent) {
      setHasUnpublishedChanges(true);
      if (syncStatus !== 'publishing' && syncStatus !== 'error') {
        setSyncStatus('unsaved');
      }

      if (autoPublishLive && isAdminAuthenticated) {
        if (autoPublishTimeoutRef.current) clearTimeout(autoPublishTimeoutRef.current);
        autoPublishTimeoutRef.current = setTimeout(() => {
          publishToLive({ quiet: true, note: 'Auto-published live update' });
        }, 1200);
      }
    } else if (lastSyncedSnapshotRef.current) {
      setHasUnpublishedChanges(false);
      if (syncStatus === 'unsaved') {
        setSyncStatus('synced');
      }
    }
  }, [settings, portfolioItems, autoPublishLive, isAdminAuthenticated, syncStatus]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.PORTFOLIO, JSON.stringify(portfolioItems));
    } catch {}
  }, [portfolioItems]);

  // Auth Actions (Server-Side Verified)
  const setupAdminPassword = async (password: string): Promise<{ success: boolean; message?: string }> => {
    if (!password || password.trim().length < 8) {
      return { success: false, message: 'Password must be at least 8 characters long.' };
    }
    try {
      const res = await fetch('/api/admin/auth/setup', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (data.token) setAdminSessionToken(data.token);
        setIsAdminAuthenticated(true);
        setAuthStatus({ loading: false, initialized: true, requiresSetup: false, envManaged: false });
        return { success: true, message: data.message };
      }
      return { success: false, message: data.error || 'Failed to configure administrator password.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Unable to connect to authentication server.' };
    }
  };

  const loginAdmin = async (
    passwordInput: string
  ): Promise<{ success: boolean; message?: string; requiresSetup?: boolean }> => {
    if (!passwordInput.trim()) {
      return { success: false, message: 'Please enter your administrator password.' };
    }
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (data.token) setAdminSessionToken(data.token);
        setIsAdminAuthenticated(true);
        setAuthStatus((prev) => ({
          ...prev,
          loading: false,
          initialized: true,
          requiresSetup: false,
          envManaged: Boolean(data.envManaged),
        }));
        return { success: true };
      }
      if (data.requiresSetup) {
        setAuthStatus((prev) => ({ ...prev, initialized: false, requiresSetup: true }));
      }
      return {
        success: false,
        requiresSetup: Boolean(data.requiresSetup),
        message: data.error || 'Invalid administrator credentials.',
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Unable to connect to authentication server.' };
    }
  };

  const logoutAdmin = async () => {
    try {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { ...getAdminAuthHeaders() },
      });
    } catch {}
    clearAdminSessionToken();
    setIsAdminAuthenticated(false);
    setLeads([]);
    setEmailLogs([]);
    setTotalUnreadChatCount(0);
  };

  const changeAdminPassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> => {
    if (!currentPassword || !newPassword) {
      return { success: false, message: 'All password fields are required.' };
    }
    if (newPassword.trim().length < 8) {
      return { success: false, message: 'New password must be at least 8 characters long.' };
    }

    try {
      const res = await fetch('/api/admin/auth/change-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          currentPassword: currentPassword.trim(),
          newPassword: newPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (data.token) setAdminSessionToken(data.token);
        return { success: true, message: data.message || 'Administrator password updated.' };
      }
      return { success: false, message: data.error || 'Failed to update administrator password.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Network error updating password.' };
    }
  };

  // Updaters
  const updateBranding = (branding: Partial<BrandingSettings>) => {
    setSettings((prev) => ({ ...prev, branding: { ...prev.branding, ...branding } }));
  };

  const updateHomepage = (homepage: Partial<HomepageSettings>) => {
    setSettings((prev) => ({ ...prev, homepage: { ...prev.homepage, ...homepage } }));
  };

  const updateContact = (contact: Partial<ContactSettings>) => {
    setSettings((prev) => ({ ...prev, contact: { ...prev.contact, ...contact } }));
  };

  const updateEmailSettings = (emailSettings: Partial<EmailSystemSettings>) => {
    setSettings((prev) => ({ ...prev, emailSettings: { ...prev.emailSettings, ...emailSettings } }));
  };

  const updateSocial = (social: Partial<SocialLinksSettings>) => {
    setSettings((prev) => ({ ...prev, social: { ...prev.social, ...social } }));
  };

  const updateWatermark = (watermark: Partial<WatermarkConfig>) => {
    setSettings((prev) => ({ ...prev, watermark: { ...prev.watermark, ...watermark } }));
  };

  const updateSections = (sections: Partial<SectionVisibilityFlags>) => {
    setSettings((prev) => ({ ...prev, sections: { ...prev.sections, ...sections } }));
  };

  const updateNavigation = (navigation: NavigationMenuItem[]) => {
    setSettings((prev) => ({ ...prev, navigation }));
  };

  const updateFooter = (footer: Partial<FooterSettings>) => {
    setSettings((prev) => ({ ...prev, footer: { ...prev.footer, ...footer } }));
  };

  const updateSEO = (pageKey: string, seo: Partial<PageSEOSetting>) => {
    setSettings((prev) => ({
      ...prev,
      seo: {
        ...prev.seo,
        [pageKey]: { ...(prev.seo[pageKey] || DEFAULT_SEO[pageKey] || {}), ...seo },
      },
    }));
  };

  const updateServices = (services: any[]) => {
    setSettings((prev) => ({ ...prev, services }));
  };

  const updatePricingPackages = (pricingPackages: any[]) => {
    setSettings((prev) => ({ ...prev, pricingPackages }));
  };

  const updateChatbotSettings = (chatbot: Partial<ChatbotSettings>) => {
    setSettings((prev) => ({
      ...prev,
      chatbot: { ...prev.chatbot, ...chatbot },
    }));
  };

  // Portfolio Methods
  const addPortfolioItem = (item: Omit<EditablePortfolioItem, 'id'>): EditablePortfolioItem => {
    const newItem: EditablePortfolioItem = {
      ...item,
      id: `custom-${Date.now()}`,
      order: portfolioItems.length + 1,
    };
    setPortfolioItems((prev) => [newItem, ...prev]);
    return newItem;
  };

  const editPortfolioItem = (id: string, updates: Partial<EditablePortfolioItem>) => {
    setPortfolioItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...updates } : item)));
  };

  const deletePortfolioItem = (id: string) => {
    setPortfolioItems((prev) => prev.filter((item) => item.id !== id));
  };

  const reorderPortfolioItems = (newItems: EditablePortfolioItem[]) => {
    setPortfolioItems(newItems);
  };

  // Leads Methods (Authoritative Server Sync)
  const addContactLead = (lead: Omit<ContactLead, 'id' | 'date'>): ContactLead => {
    const newLead: ContactLead = {
      ...lead,
      id: `lead-${Date.now()}`,
      date: new Date().toISOString(),
    };
    setLeads((prev) => [newLead, ...prev]);
    fetch('/api/leads/submit', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
      body: JSON.stringify(lead),
    }).catch(() => {});
    return newLead;
  };

  const updateContactLead = async (id: string, updates: Partial<ContactLead>) => {
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, ...updates } : l)));
    if (!isAdminAuthenticated) return;
    await fetch('/api/leads/update', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
      body: JSON.stringify({ id, updates }),
    }).catch(() => {});
  };

  const deleteContactLead = async (id: string) => {
    setLeads((prev) => prev.filter((l) => l.id !== id));
    if (!isAdminAuthenticated) return;
    await fetch(`/api/leads/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { ...getAdminAuthHeaders() },
    }).catch(() => {});
  };

  // Email Logs Methods (Authoritative Server Sync)
  const addEmailLog = (log: Omit<EmailLog, 'id' | 'trackingId' | 'sentAt'>): EmailLog => {
    const trackingId = `GP-MSG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const newLog: EmailLog = {
      ...log,
      id: `log-${Date.now()}`,
      trackingId,
      sentAt: new Date().toISOString(),
    };
    setEmailLogs((prev) => [newLog, ...prev]);
    return newLog;
  };

  const updateEmailLog = (id: string, updates: Partial<EmailLog>) => {
    setEmailLogs((prev) => prev.map((l) => (l.id === id ? { ...l, ...updates } : l)));
  };

  const deleteEmailLog = async (id: string) => {
    setEmailLogs((prev) => prev.filter((l) => l.id !== id));
    if (!isAdminAuthenticated) return;
    await fetch(`/api/email/logs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { ...getAdminAuthHeaders() },
    }).catch(() => {});
  };

  const clearEmailLogs = async () => {
    setEmailLogs([]);
    if (!isAdminAuthenticated) return;
    await fetch('/api/email/logs/clear', {
      method: 'POST',
      credentials: 'include',
      headers: { ...getAdminAuthHeaders() },
    }).catch(() => {});
  };

  const togglePreviewMode = () => {
    setPreviewMode((prev) => !prev);
  };

  const resetToDefaults = async () => {
    if (isAdminAuthenticated) {
      const res = await fetch('/api/admin/reset', {
        method: 'POST',
        credentials: 'include',
        headers: { ...getAdminAuthHeaders() },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Failed to reset database to defaults.');
      }
    }
    setSettings(DEFAULT_SETTINGS);
    setPortfolioItems(DEFAULT_PORTFOLIO_EDITABLE);
    setLeads([]);
    setEmailLogs([]);
  };

  const exportSettingsJSON = (): string => {
    return JSON.stringify(
      {
        version: '2.0',
        exportedAt: new Date().toISOString(),
        settings,
        portfolioItems,
        leads,
        emailLogs,
      },
      null,
      2
    );
  };

  const importSettingsJSON = (jsonStr: string): boolean => {
    try {
      const data = JSON.parse(jsonStr);
      if (data.settings) {
        const sanitized = sanitizeSettings(data.settings);
        setSettings(sanitized);
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(sanitized));
      }
      if (Array.isArray(data.portfolioItems)) {
        setPortfolioItems(data.portfolioItems);
        localStorage.setItem(STORAGE_KEYS.PORTFOLIO, JSON.stringify(data.portfolioItems));
      }
      if (Array.isArray(data.leads)) setLeads(data.leads);
      if (Array.isArray(data.emailLogs)) setEmailLogs(data.emailLogs);
      return true;
    } catch {
      return false;
    }
  };

  const value = useMemo(
    () => ({
      settings,
      portfolioItems,
      leads,
      emailLogs,
      previewMode,
      isAdminAuthenticated,
      authStatus,
      isPublishing,
      hasUnpublishedChanges,
      lastPublishedAt,
      autoPublishLive,
      syncStatus,
      publishError,
      sseStatus,
      sseError,
      subscribeToRealtimeEvents,
      publishToLive,
      toggleAutoPublishLive,
      syncFromServer,
      refreshAuthStatus,
      setupAdminPassword,
      loginAdmin,
      logoutAdmin,
      changeAdminPassword,
      updateBranding,
      updateHomepage,
      updateContact,
      updateEmailSettings,
      updateSocial,
      updateWatermark,
      updateSections,
      updateNavigation,
      updateFooter,
      updateSEO,
      updateServices,
      updatePricingPackages,
      updateChatbotSettings,
      addPortfolioItem,
      editPortfolioItem,
      deletePortfolioItem,
      reorderPortfolioItems,
      addContactLead,
      updateContactLead,
      deleteContactLead,
      addEmailLog,
      updateEmailLog,
      deleteEmailLog,
      clearEmailLogs,
      togglePreviewMode,
      resetToDefaults,
      exportSettingsJSON,
      importSettingsJSON,
      totalUnreadChatCount,
      soundEnabled,
      toggleSound,
      playNotificationChime,
      browserNotificationsEnabled,
      browserNotificationPermission,
      requestBrowserNotificationPermission,
      latestVisitorChatAlert,
      clearLatestVisitorChatAlert,
      markConversationReadLocally,
      markConversationUnreadLocally,
      reconnectSse,
    }),
    [
      settings,
      portfolioItems,
      leads,
      emailLogs,
      previewMode,
      isAdminAuthenticated,
      authStatus,
      isPublishing,
      hasUnpublishedChanges,
      lastPublishedAt,
      autoPublishLive,
      syncStatus,
      publishError,
      sseStatus,
      sseError,
      subscribeToRealtimeEvents,
      syncFromServer,
      refreshAuthStatus,
      totalUnreadChatCount,
      soundEnabled,
      toggleSound,
      playNotificationChime,
      browserNotificationsEnabled,
      browserNotificationPermission,
      requestBrowserNotificationPermission,
      latestVisitorChatAlert,
      clearLatestVisitorChatAlert,
      markConversationReadLocally,
      markConversationUnreadLocally,
      reconnectSse,
    ]
  );

  return <AdminSettingsContext.Provider value={value}>{children}</AdminSettingsContext.Provider>;
};

export const useWebsiteSettings = () => {
  const context = useContext(AdminSettingsContext);
  if (!context) {
    throw new Error('useWebsiteSettings must be used within an AdminSettingsProvider');
  }
  return context;
};

export const useAdminSettings = useWebsiteSettings;
