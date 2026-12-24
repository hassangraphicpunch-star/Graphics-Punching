import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import cors from 'cors';
import { GoogleGenAI } from '@google/genai';
import nodemailer from 'nodemailer';

const app = express();
const PORT = 3000;

app.set('trust proxy', 1);

// Body parsing with generous limit for attachments and portfolio image uploads
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Graceful JSON parse error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof SyntaxError && 'body' in err) {
    console.warn('JSON parsing syntax error on request to', req.path);
    return res.status(400).json({ success: false, error: 'Malformed JSON payload' });
  }
  next();
});

// Trailing-slash normalization for all API routes
app.use((req, res, next) => {
  if (req.path.length > 1 && req.path.endsWith('/') && req.path.startsWith('/api')) {
    const query = req.url.slice(req.path.length);
    req.url = req.path.slice(0, -1) + query;
  }
  next();
});

// ============================================================
// CORS & ORIGIN VALIDATION (PRODUCTION-HARDENED)
// ============================================================

function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.NETLIFY);
}

function getConfiguredAllowedOrigins(): string[] {
  const defaults = [
    'https://www.graphicspunching.com',
    'https://graphicspunching.com',
  ];
  const envOrigins = [
    process.env.APP_URL,
    process.env.VITE_SITE_URL,
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
    process.env.DEPLOY_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined,
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
  ]
    .map((v) => (v || '').trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return Array.from(new Set([...defaults, ...envOrigins]));
}

function isAllowedOrigin(origin?: string | null): boolean {
  if (!origin) return true; // Same-origin server calls, curl, non-browser clients
  const normalized = origin.trim().replace(/\/+$/, '');
  const exactAllowlist = getConfiguredAllowedOrigins();
  if (exactAllowlist.includes(normalized)) {
    return true;
  }
  // Subdomains of production brand
  if (/^https:\/\/([a-z0-9-]+\.)?graphicspunching\.com$/i.test(normalized)) {
    return true;
  }
  // Local development & test hosts
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized)) {
    return true;
  }
  // Cloud preview environments (AI Studio / Cloud Run / project Vercel previews)
  if (
    /^https:\/\/[a-z0-9.-]+\.(run\.app|aistudio\.google\.com|usercontent\.goog)$/i.test(normalized) ||
    /^https:\/\/graphics-punching[a-z0-9-]*\.vercel\.app$/i.test(normalized)
  ) {
    return true;
  }
  return false;
}

const corsOptions: cors.CorsOptions = {
  origin: (requestOrigin, callback) => {
    if (isAllowedOrigin(requestOrigin)) {
      return callback(null, requestOrigin || true);
    }
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH', 'HEAD'],
  allowedHeaders: [
    'Origin',
    'X-Requested-With',
    'Content-Type',
    'Accept',
    'Authorization',
    'Cache-Control',
    'Pragma',
    'X-Accel-Buffering',
    'If-Modified-Since',
    'Range',
    'X-Admin-Auth',
  ],
  exposedHeaders: ['Content-Length', 'Content-Type', 'X-Accel-Buffering'],
  maxAge: 86400,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// Reject untrusted cross-origin API requests explicitly
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Cross-origin request from unapproved origin.',
    });
  }
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// ============================================================
// PERSISTENT STORAGE: SUPABASE / POSTGRESQL (PRODUCTION & SERVERLESS)
// ============================================================
function getSupabaseConfig() {
  return {
    url: (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, ''),
    key: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  };
}

export function isSupabaseConfigured(): boolean {
  const { url, key } = getSupabaseConfig();
  return Boolean(url && key);
}

function isProductionDeployment(): boolean {
  return process.env.NODE_ENV === 'production' || isServerlessRuntime();
}

export class DatabaseUnavailableError extends Error {
  statusCode: number;
  code: string;
  constructor(message: string, code = 'DB_UNAVAILABLE', statusCode = 503) {
    super(message);
    this.name = 'DatabaseUnavailableError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

// Local-dev / test in-memory store (NOT used when Supabase is configured or in production)
let inMemoryPublishedData: any = null;
let inMemoryChatConversations: any[] = [];
export interface TestStorageOverrides {
  forceLocalInMemory?: boolean;
  supabaseFetchOverride?: typeof fetch;
}
let testStorageOverrides: TestStorageOverrides = {};

export function configureStorageForTests(overrides: TestStorageOverrides) {
  testStorageOverrides = overrides || {};
}

export function resetInMemoryStateForTests() {
  inMemoryPublishedData = null;
  inMemoryChatConversations = [];
  sentChatEmailMessageIds.clear();
  revokedSessionIds.clear();
  usedResetTokenIds.clear();
  loginAttemptTracker.clear();
  resetAttemptTracker.clear();
  pendingBackgroundTasks.clear();
}

async function supabaseRequest(
  table: string,
  options: {
    method?: string;
    body?: any;
    query?: string;
    prefer?: string;
  } = {}
) {
  const { url: supabaseUrl, key: supabaseKey } = getSupabaseConfig();
  if (!supabaseUrl || !supabaseKey) {
    throw new DatabaseUnavailableError(
      'Persistent Supabase database is not configured (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY).',
      'DB_NOT_CONFIGURED',
      503
    );
  }

  const url =
    `${supabaseUrl}/rest/v1/${table}` +
    (options.query ? `?${options.query}` : '');

  const fetchImpl = testStorageOverrides.supabaseFetchOverride || fetch;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: options.method || 'GET',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
        Prefer: options.prefer || 'return=representation',
      },
      body:
        options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
    });
  } catch (networkErr: any) {
    throw new DatabaseUnavailableError(
      `Supabase connection error: ${networkErr?.message || 'Network failure'}`,
      'DB_CONNECTION_ERROR',
      503
    );
  }

  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    throw new DatabaseUnavailableError(
      `Supabase HTTP ${response.status}: ${
        typeof data === 'string'
          ? data
          : JSON.stringify(data)
      }`,
      'DB_QUERY_ERROR',
      503
    );
  }

  return data;
}

// Deep merge utility for settings objects
function deepMerge(target: any, source: any): any {
  if (!source || typeof source !== 'object') return target;
  if (!target || typeof target !== 'object') return source;
  const result = { ...target };
  for (const key of Object.keys(source)) {
    if (
      source[key] !== null &&
      typeof source[key] === 'object' &&
      !Array.isArray(source[key]) &&
      target[key] &&
      typeof target[key] === 'object' &&
      !Array.isArray(target[key])
    ) {
      result[key] = deepMerge(target[key], source[key]);
    } else if (source[key] !== undefined) {
      result[key] = source[key];
    }
  }
  return result;
}

const BASELINE_SETTINGS = {
  branding: {
    siteName: 'Graphics Punching',
    tagline: 'Master Vector Art & Embroidery Digitizing',
    logoText: 'GRAPHICS PUNCHING',
    primaryColor: '#FFC400',
    accentColor: '#18181b',
    fontDisplay: 'Montserrat, sans-serif',
    fontBody: 'Inter, sans-serif',
    darkThemeByDefault: true,
  },
  homepage: {
    heroBadge: 'PREMIUM VECTOR ART & EMBROIDERY DIGITIZING',
    heroHeadline: 'MASTER-CRAFTED APPAREL & VECTOR ARTWORK',
    heroHeadlineHighlight: 'READY FOR PRESS & EMBROIDERY MACHINES',
    heroSubtitle: 'Transform any sketch, raster image, or emblem into high-precision, production-ready manual vector files and machine-calibrated embroidery digitizing in as fast as 2 to 6 hours.',
    heroCtaText: 'START CUSTOM QUOTE',
    heroSecondaryCtaText: 'EXPLORE OUR WORK',
    trustBadge1: 'PREMIUM',
    trustBadge2: 'FAST',
    trustBadge3: 'NO SETUP',
  },
  contact: {
    email: 'graphicspunching264@gmail.com',
    phone: '+1 (607) 205-0030',
    whatsapp: '+1 (607) 205-0030',
    workingHours: '24/7 Production Desk (Mon-Sat)',
    address: 'Global High-Speed Production Studio & Digital Dispatch',
    rushTurnaroundClaim: '2-6 Hours Available',
    standardTurnaroundClaim: '12-24 Hours',
  },
  emailSettings: {
    provider: 'gmail_workspace',
    connectedEmail: 'graphicspunching264@gmail.com',
    notificationEmail: 'graphicspunching264@gmail.com',
    senderDisplayName: 'Graphics Punching Studio Desk',
    enableAutoResponder: true,
    autoResponderSubject: 'Thank you for choosing Graphics Punching - Order Evaluation Started',
    autoResponderBody: 'Hello,\n\nWe have received your artwork and project request. Our production specialists are inspecting your design to ensure flawless machine calibration and razor-sharp output.\n\nWe will deliver your quote and production roadmap shortly.\n\nBest regards,\nGraphics Punching Support Team\nPhone: +1 (607) 205-0030',
    quotePrefix: 'GP-QTE',
    replyToName: 'Graphics Punching Dispatch',
  },
  social: {
    facebook: 'https://www.facebook.com/profile.php?id=61593649506118',
    instagram: 'https://www.instagram.com/graphicspunching/',
    pinterest: 'https://www.pinterest.com/graphicspunching/?actingBusinessId=1113444845282202777',
    linkedin: '',
    youtube: '',
    tiktok: '',
    twitter: '',
    whatsapp: '+16072050030',
    website: 'https://www.graphicspunching.com',
  },
  watermark: {
    enabled: true,
    text: 'GRAPHICS PUNCHING • PROOF',
    opacity: 0.22,
    size: 20,
    placement: 'diagonal',
    color: '#ffffff',
  },
  sections: {
    topContactBar: true,
    hero: true,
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
  },
  footer: {
    description: 'Graphics Punching is the premier global studio specializing in custom apparel screen printing, high-precision manual vector conversions, and machine-tested embroidery digitizing for brands and decorators worldwide.',
    copyrightText: `© ${new Date().getFullYear()} Graphics Punching. All rights reserved. Registered trademark.`,
    disclaimerText: 'All company names, brand logos, and registered marks displayed in sample portfolios remain the sole property of their respective trademark holders and are showcased strictly for technique demonstration.',
    addressSnippet: 'Global Digital Dispatch • Fast Worldwide Service & High-Speed Turnaround',
    showMadeWithLove: true,
    quickLinksTitle: 'Quick Directory',
  },
  chatbot: {
    enabled: true,
    botName: 'Punchy AI',
    botRole: 'Graphics Punching Virtual Assistant',
    welcomeMessage: 'Hello! I am Punchy AI, your 24/7 artwork and digitizing specialist. How can we elevate your apparel decoration today?',
    quickPrompts: [
      'What are your digitizing turnaround times & rates?',
      'Which file formats do you deliver (DST, EMB, PES)?',
      'How do custom patch orders and borders work?',
      'Can you clean up a low-res image into high-res vector?',
    ],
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
  },
};

// ============================================================
// DATABASE-BACKED STORAGE HELPERS (PERSISTENT & SERVERLESS-READY)
// ============================================================

const DATA_DIR = path.join(process.cwd(), 'data');
const PUBLISHED_DATA_FILE = path.join(DATA_DIR, 'published_site_data.json');
const CHAT_CONVERSATIONS_FILE = path.join(DATA_DIR, 'chat_conversations.json');

// Initialize local disk cache ONLY when running local non-production without Supabase
function initStorageFromDisk() {
  if (isSupabaseConfigured() || (isProductionDeployment() && !testStorageOverrides.forceLocalInMemory)) {
    return;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(PUBLISHED_DATA_FILE)) {
      const raw = fs.readFileSync(PUBLISHED_DATA_FILE, 'utf-8');
      if (raw && raw.trim()) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          inMemoryPublishedData = {
            id: 'production',
            settings: parsed.settings || BASELINE_SETTINGS,
            portfolioItems: parsed.portfolioItems || parsed.portfolio_items || [],
            leads: parsed.leads || [],
            emailLogs: parsed.emailLogs || parsed.email_logs || [],
            version: parsed.version || 1,
            publishedAt: parsed.publishedAt || parsed.published_at || new Date().toISOString(),
            publishNote: parsed.publishNote || parsed.publish_note || '',
          };
        }
      }
    }
    if (fs.existsSync(CHAT_CONVERSATIONS_FILE)) {
      const raw = fs.readFileSync(CHAT_CONVERSATIONS_FILE, 'utf-8');
      if (raw && raw.trim()) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          inMemoryChatConversations = parsed;
        }
      }
    }
  } catch (err: any) {
    console.warn('[STORAGE] Initial local disk read warning:', err?.message);
  }
}

if (process.env.NODE_ENV !== 'test') {
  initStorageFromDisk();
}

function assertLocalDevFallbackAllowed() {
  if (testStorageOverrides.forceLocalInMemory) return;
  if (isSupabaseConfigured()) return;
  if (isProductionDeployment()) {
    throw new DatabaseUnavailableError(
      'Production database unavailable: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured.',
      'DB_NOT_CONFIGURED',
      503
    );
  }
}

async function getPublishedData() {
  if (isSupabaseConfigured() && !testStorageOverrides.forceLocalInMemory) {
    const rows = await supabaseRequest('site_state', {
      query: 'id=eq.production&select=*',
    });

    if (!rows?.length) {
      const initial = {
        id: 'production',
        settings: BASELINE_SETTINGS,
        portfolio_items: [],
        leads: [],
        email_logs: [],
        version: 1,
        published_at: new Date().toISOString(),
        publish_note: 'Initial production baseline',
        updated_at: new Date().toISOString(),
      };

      const created = await supabaseRequest('site_state', {
        method: 'POST',
        query: 'on_conflict=id',
        body: initial,
        prefer: 'resolution=merge-duplicates,return=representation',
      });

      const resRow = created?.[0] || initial;
      inMemoryPublishedData = {
        settings: resRow.settings,
        portfolioItems: resRow.portfolio_items || [],
        leads: resRow.leads || [],
        emailLogs: resRow.email_logs || [],
        version: resRow.version || 1,
        publishedAt: resRow.published_at,
        publishNote: resRow.publish_note,
      };
      return resRow;
    }

    const row = rows[0];
    inMemoryPublishedData = {
      settings: row.settings,
      portfolioItems: row.portfolio_items || [],
      leads: row.leads || [],
      emailLogs: row.email_logs || [],
      version: row.version || 1,
      publishedAt: row.published_at,
      publishNote: row.publish_note,
    };
    return row;
  }

  assertLocalDevFallbackAllowed();

  if (!inMemoryPublishedData && process.env.NODE_ENV !== 'test') {
    initStorageFromDisk();
  }

  if (!inMemoryPublishedData) {
    inMemoryPublishedData = {
      id: 'production',
      settings: BASELINE_SETTINGS,
      portfolioItems: [],
      leads: [],
      emailLogs: [],
      version: 1,
      publishedAt: new Date().toISOString(),
      publishNote: 'Initial baseline state',
    };
  }

  return {
    id: 'production',
    settings: inMemoryPublishedData.settings || BASELINE_SETTINGS,
    portfolio_items: inMemoryPublishedData.portfolioItems || [],
    leads: inMemoryPublishedData.leads || [],
    email_logs: inMemoryPublishedData.emailLogs || [],
    version: inMemoryPublishedData.version || 1,
    published_at: inMemoryPublishedData.publishedAt || new Date().toISOString(),
    publish_note: inMemoryPublishedData.publishNote || '',
  };
}

// Short-TTL in-memory cache for public read-only site payload (invalidated immediately on publish/reset)
const PUBLIC_SITE_CACHE_TTL_MS = 30000;
let publicSiteCache: { expiresAt: number; payload: any } | null = null;
const publicReadRateTracker = new Map<string, number[]>();

function isPublicReadRateLimited(ip: string, limit = 120, windowMs = 60000): boolean {
  if (process.env.NODE_ENV === 'test') return false;
  const now = Date.now();
  const hits = (publicReadRateTracker.get(ip) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    publicReadRateTracker.set(ip, hits);
    return true;
  }
  hits.push(now);
  publicReadRateTracker.set(ip, hits);
  if (publicReadRateTracker.size > 2000) {
    for (const [key, timestamps] of publicReadRateTracker.entries()) {
      if (timestamps.every((t) => now - t >= windowMs)) {
        publicReadRateTracker.delete(key);
      }
    }
  }
  return false;
}

function invalidatePublicSiteCache() {
  publicSiteCache = null;
}

async function savePublishedData(data: any) {
  invalidatePublicSiteCache();
  const normalized = {
    settings: data.settings,
    portfolioItems: data.portfolioItems || data.portfolio_items || [],
    leads: data.leads || [],
    emailLogs: data.emailLogs || data.email_logs || [],
    version: data.version,
    publishedAt: data.publishedAt || data.published_at || new Date().toISOString(),
    publishNote: data.publishNote || data.publish_note || '',
  };

  if (isSupabaseConfigured() && !testStorageOverrides.forceLocalInMemory) {
    const rows = await supabaseRequest('site_state', {
      method: 'POST',
      query: 'on_conflict=id',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: {
        id: 'production',
        settings: normalized.settings,
        portfolio_items: normalized.portfolioItems,
        leads: normalized.leads,
        email_logs: normalized.emailLogs,
        version: normalized.version,
        published_at: normalized.publishedAt,
        publish_note: normalized.publishNote,
        updated_at: new Date().toISOString(),
      },
    });
    inMemoryPublishedData = normalized;
    return rows?.[0] || normalized;
  }

  assertLocalDevFallbackAllowed();
  inMemoryPublishedData = normalized;

  if (process.env.NODE_ENV !== 'test') {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(PUBLISHED_DATA_FILE, JSON.stringify(inMemoryPublishedData, null, 2), 'utf-8');
    } catch (diskErr: any) {
      console.warn('[STORAGE] Local disk save warning:', diskErr?.message);
    }
  }

  return inMemoryPublishedData;
}

function mapSupabaseConversationRow(row: any) {
  return {
    id: row.id,
    visitorId: row.visitor_id,
    visitorName: row.visitor_name,
    visitorEmail: row.visitor_email,
    visitorPhone: row.visitor_phone,
    status: row.status === 'active' ? 'open' : row.status || 'open',
    unreadForAdmin: Number(row.unread_for_admin || 0),
    unreadForVisitor: Number(row.unread_for_visitor || 0),
    lastMessage: row.last_message || '',
    lastEventType: row.last_event_type || '',
    needsAdminFollowUp: Boolean(row.needs_admin_follow_up),
    sessionInfo: row.session_info || {},
    messages: Array.isArray(row.messages) ? row.messages : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastUpdatedAt: row.updated_at,
  };
}

// Conversation persistence helpers
async function getConversation(id: string) {
  if (isSupabaseConfigured() && !testStorageOverrides.forceLocalInMemory) {
    const rows = await supabaseRequest('chat_conversations', {
      query: `id=eq.${encodeURIComponent(id)}&select=*`,
    });
    return rows?.[0] ? mapSupabaseConversationRow(rows[0]) : null;
  }

  assertLocalDevFallbackAllowed();

  if (process.env.NODE_ENV !== 'test') {
    try {
      if (fs.existsSync(CHAT_CONVERSATIONS_FILE)) {
        const raw = fs.readFileSync(CHAT_CONVERSATIONS_FILE, 'utf-8');
        if (raw && raw.trim()) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            inMemoryChatConversations = parsed;
          }
        }
      }
    } catch {}
  }

  return inMemoryChatConversations.find((c: any) => c.id === id) || null;
}

async function saveConversation(conversation: any) {
  const normalizedStatus = conversation.status === 'active' ? 'open' : conversation.status || 'open';
  const normalizedConv = {
    ...conversation,
    status: normalizedStatus,
    unreadForAdmin: Number(conversation.unreadForAdmin || 0),
    unreadForVisitor: Number(conversation.unreadForVisitor || 0),
    lastUpdatedAt: conversation.lastUpdatedAt || new Date().toISOString(),
  };

  if (isSupabaseConfigured() && !testStorageOverrides.forceLocalInMemory) {
    const payload = {
      id: normalizedConv.id,
      visitor_id: normalizedConv.visitorId || null,
      visitor_name: normalizedConv.visitorName || '',
      visitor_email: normalizedConv.visitorEmail || '',
      visitor_phone: normalizedConv.visitorPhone || '',
      status: normalizedStatus,
      unread_for_admin: normalizedConv.unreadForAdmin,
      unread_for_visitor: normalizedConv.unreadForVisitor,
      last_message: normalizedConv.lastMessage || '',
      last_event_type: normalizedConv.lastEventType || '',
      needs_admin_follow_up: Boolean(normalizedConv.needsAdminFollowUp),
      session_info: normalizedConv.sessionInfo || {},
      messages: normalizedConv.messages || [],
      updated_at: normalizedConv.lastUpdatedAt,
    };

    const rows = await supabaseRequest('chat_conversations', {
      method: 'POST',
      query: 'on_conflict=id',
      body: payload,
      prefer: 'resolution=merge-duplicates,return=representation',
    });
    return rows?.[0] ? mapSupabaseConversationRow(rows[0]) : normalizedConv;
  }

  assertLocalDevFallbackAllowed();

  if (process.env.NODE_ENV !== 'test') {
    try {
      if (fs.existsSync(CHAT_CONVERSATIONS_FILE)) {
        const raw = fs.readFileSync(CHAT_CONVERSATIONS_FILE, 'utf-8');
        if (raw && raw.trim()) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            inMemoryChatConversations = parsed;
          }
        }
      }
    } catch {}
  }

  const idx = inMemoryChatConversations.findIndex((c: any) => c.id === normalizedConv.id);
  if (idx >= 0) {
    inMemoryChatConversations[idx] = normalizedConv;
  } else {
    inMemoryChatConversations.unshift(normalizedConv);
  }

  if (process.env.NODE_ENV !== 'test') {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(CHAT_CONVERSATIONS_FILE, JSON.stringify(inMemoryChatConversations, null, 2), 'utf-8');
    } catch (diskErr: any) {
      console.warn('[STORAGE] Local disk save chat error:', diskErr?.message);
    }
  }

  return normalizedConv;
}

async function getAllConversations() {
  if (isSupabaseConfigured() && !testStorageOverrides.forceLocalInMemory) {
    const rows = await supabaseRequest('chat_conversations', {
      query: 'select=*&order=updated_at.desc',
    });
    return Array.isArray(rows) ? rows.map(mapSupabaseConversationRow) : [];
  }

  assertLocalDevFallbackAllowed();

  if (process.env.NODE_ENV !== 'test') {
    try {
      if (fs.existsSync(CHAT_CONVERSATIONS_FILE)) {
        const raw = fs.readFileSync(CHAT_CONVERSATIONS_FILE, 'utf-8');
        if (raw && raw.trim()) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            inMemoryChatConversations = parsed;
          }
        }
      }
    } catch (diskErr: any) {
      console.warn('[STORAGE] getAllConversations disk load error:', diskErr?.message);
    }

    if (!inMemoryChatConversations || inMemoryChatConversations.length === 0) {
      initStorageFromDisk();
    }
  }

  inMemoryChatConversations.sort(
    (a: any, b: any) =>
      new Date(b.lastUpdatedAt || b.updatedAt || 0).getTime() -
      new Date(a.lastUpdatedAt || a.updatedAt || 0).getTime()
  );
  return inMemoryChatConversations;
}

async function markConversationAsRead(id: string): Promise<boolean> {
  if (isSupabaseConfigured() && !testStorageOverrides.forceLocalInMemory) {
    const rows = await supabaseRequest('chat_conversations', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(id)}`,
      body: {
        unread_for_admin: 0,
        updated_at: new Date().toISOString(),
      },
    });
    return Array.isArray(rows) && rows.length > 0;
  }

  assertLocalDevFallbackAllowed();
  const conv = inMemoryChatConversations.find((c) => c.id === id);
  if (!conv) return false;
  conv.unreadForAdmin = 0;
  conv.lastUpdatedAt = new Date().toISOString();

  if (process.env.NODE_ENV !== 'test') {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(CHAT_CONVERSATIONS_FILE, JSON.stringify(inMemoryChatConversations, null, 2), 'utf-8');
    } catch {}
  }

  return true;
}

async function markConversationAsUnread(id: string): Promise<boolean> {
  if (isSupabaseConfigured() && !testStorageOverrides.forceLocalInMemory) {
    const rows = await supabaseRequest('chat_conversations', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(id)}`,
      body: {
        unread_for_admin: 1,
        updated_at: new Date().toISOString(),
      },
    });
    return Array.isArray(rows) && rows.length > 0;
  }

  assertLocalDevFallbackAllowed();
  const conv = inMemoryChatConversations.find((c) => c.id === id);
  if (!conv) return false;
  conv.unreadForAdmin = Math.max(1, Number(conv.unreadForAdmin || 0) + 1);
  conv.lastUpdatedAt = new Date().toISOString();

  if (process.env.NODE_ENV !== 'test') {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(CHAT_CONVERSATIONS_FILE, JSON.stringify(inMemoryChatConversations, null, 2), 'utf-8');
    } catch {}
  }

  return true;
}

async function archiveOrDeleteConversation(id: string, action: 'archive' | 'delete') {
  if (isSupabaseConfigured() && !testStorageOverrides.forceLocalInMemory) {
    if (action === 'delete') {
      await supabaseRequest('chat_conversations', {
        method: 'DELETE',
        query: `id=eq.${encodeURIComponent(id)}`,
      });
    } else {
      await supabaseRequest('chat_conversations', {
        method: 'PATCH',
        query: `id=eq.${encodeURIComponent(id)}`,
        body: {
          status: 'archived',
          updated_at: new Date().toISOString(),
        },
      });
    }
    return;
  }

  assertLocalDevFallbackAllowed();

  if (action === 'delete') {
    inMemoryChatConversations = inMemoryChatConversations.filter((c) => c.id !== id);
  } else {
    const conv = inMemoryChatConversations.find((c) => c.id === id);
    if (conv) {
      conv.status = 'archived';
      conv.lastUpdatedAt = new Date().toISOString();
    }
  }
  if (process.env.NODE_ENV !== 'test') {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(CHAT_CONVERSATIONS_FILE, JSON.stringify(inMemoryChatConversations, null, 2), 'utf-8');
    } catch {}
  }
}

async function updateConversationStatus(id: string, status: 'open' | 'in_progress' | 'resolved' | 'archived') {
  if (isSupabaseConfigured() && !testStorageOverrides.forceLocalInMemory) {
    const rows = await supabaseRequest('chat_conversations', {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(id)}`,
      body: {
        status,
        updated_at: new Date().toISOString(),
      },
    });
    return rows?.[0] ? mapSupabaseConversationRow(rows[0]) : null;
  }

  assertLocalDevFallbackAllowed();
  const conv = inMemoryChatConversations.find((c) => c.id === id);
  if (!conv) return null;
  conv.status = status;
  conv.lastUpdatedAt = new Date().toISOString();
  if (process.env.NODE_ENV !== 'test') {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(CHAT_CONVERSATIONS_FILE, JSON.stringify(inMemoryChatConversations, null, 2), 'utf-8');
    } catch {}
  }
  return conv;
}

// ============================================================
// REAL EMAIL DISPATCH ENGINE (NODEMAILER / SMTP / GMAIL)
// ============================================================

const pendingBackgroundTasks = new Set<Promise<void>>();

function runBackgroundTask(task: Promise<void>): void {
  const tracked = task
    .catch((err) => {
      console.error('[BACKGROUND TASK ERROR]', err?.message || err);
    })
    .finally(() => {
      pendingBackgroundTasks.delete(tracked);
    });
  pendingBackgroundTasks.add(tracked);

  try {
    const reqCtx = (globalThis as any)[Symbol.for('@vercel/request-context')]?.get?.();
    if (typeof reqCtx?.waitUntil === 'function') {
      reqCtx.waitUntil(tracked);
    }
  } catch {
    // Ignore when Vercel request context symbol is absent
  }
}

export async function flushBackgroundTasks(): Promise<void> {
  while (pendingBackgroundTasks.size > 0) {
    await Promise.allSettled(Array.from(pendingBackgroundTasks));
  }
}

export async function flushBackgroundTasksForTests(): Promise<void> {
  return flushBackgroundTasks();
}

function getDefaultEmailFrom(): string {
  return (
    process.env.EMAIL_FROM ||
    process.env.SMTP_USER ||
    process.env.GMAIL_USER ||
    'graphicspunching264@gmail.com'
  ).trim();
}

function getDefaultEmailTo(published?: any): string {
  const envTo = (process.env.EMAIL_TO || '').trim();
  const settingsEmail = (
    published?.settings?.chatbot?.adminNotificationEmail ||
    published?.settings?.emailSettings?.notificationEmail ||
    ''
  )
    .split(/[,;]+/)
    .map((e: string) => e.trim())
    .filter((e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !e.toLowerCase().includes('hassangraphicpunch'))
    .join(', ');
  return envTo || settingsEmail || 'graphicspunching264@gmail.com';
}

function getMailTransporter() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = (process.env.SMTP_USER || process.env.GMAIL_USER || '').trim();
  const pass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').trim();

  if (user && pass) {
    if (host) {
      return nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
      });
    }
    return nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });
  }
  return null;
}

function isPermanentMailError(err: any): boolean {
  const code = String(err?.code || '').toUpperCase();
  const responseCode = Number(err?.responseCode || 0);
  const message = String(err?.message || '').toLowerCase();
  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534 || responseCode === 550) {
    return true;
  }
  if (message.includes('invalid login') || message.includes('username and password not accepted') || message.includes('badcredentials')) {
    return true;
  }
  return false;
}

export function normalizeEmailAttachment(att: any) {
  const filename = att?.name || att?.filename || 'attachment';
  const raw = att?.data || att?.content;
  if (typeof raw === 'string') {
    const dataUrlMatch = raw.match(/^data:([^;]+);base64,(.+)$/i);
    if (dataUrlMatch) {
      return {
        filename,
        content: Buffer.from(dataUrlMatch[2], 'base64'),
        contentType: att?.type || dataUrlMatch[1],
      };
    }
    if (/^[A-Za-z0-9+/=\s]+$/.test(raw) && raw.length >= 16) {
      return {
        filename,
        content: Buffer.from(raw.replace(/\s+/g, ''), 'base64'),
        contentType: att?.type,
      };
    }
  }
  return {
    filename,
    content: raw,
    contentType: att?.type,
  };
}

let customMailTransporterForTests: { sendMail: (mail: any) => Promise<{ messageId: string }> } | null = null;
export function setMailTransporterForTests(
  transporter: { sendMail: (mail: any) => Promise<{ messageId: string }> } | null
) {
  customMailTransporterForTests = transporter;
}

async function dispatchRealEmail(options: {
  to: string;
  from?: string;
  replyTo?: string;
  subject: string;
  body: string;
  html?: string;
  attachments?: any[];
  cc?: string;
  bcc?: string;
}): Promise<{ sent: boolean; messageId?: string; error?: string; notConfigured?: boolean; attempts?: number }> {
  const transporter = customMailTransporterForTests || getMailTransporter();
  if (!transporter) {
    return {
      sent: false,
      notConfigured: true,
      attempts: 0,
      error: 'SMTP credentials not configured. Set SMTP_USER and SMTP_PASS or GMAIL_APP_PASSWORD to send live emails.',
    };
  }

  const fromAddress = (options.from || getDefaultEmailFrom()).trim();
  const mailPayload = {
    from: fromAddress,
    to: options.to,
    replyTo: options.replyTo || fromAddress,
    subject: options.subject,
    text: options.body,
    html: options.html,
    cc: options.cc,
    bcc: options.bcc,
    attachments: Array.isArray(options.attachments)
      ? options.attachments.map(normalizeEmailAttachment)
      : undefined,
  };

  const maxAttempts = 3;
  let lastError: any = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const info = await transporter.sendMail(mailPayload);
      console.log(`[REAL MAIL DELIVERED] attempt=${attempt} messageId=${info.messageId} to=${options.to}`);
      return {
        sent: true,
        messageId: info.messageId,
        attempts: attempt,
      };
    } catch (err: any) {
      lastError = err;
      const permanent = isPermanentMailError(err);
      console.error(`[REAL MAIL FAILED] attempt=${attempt}/${maxAttempts} permanent=${permanent}`, err?.message || err);
      if (permanent || attempt === maxAttempts) {
        break;
      }
      const backoffMs = process.env.NODE_ENV === 'test' ? 20 * attempt : 250 * attempt;
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }

  return {
    sent: false,
    attempts: maxAttempts,
    error: lastError?.message || 'Failed to dispatch email via mail transport',
  };
}

// Authoritative Dispatched Email Logger
async function recordDispatchedEmailLog(logInput: {
  to: string;
  recipientName?: string;
  from?: string;
  replyTo?: string;
  subject: string;
  body: string;
  attachments?: any[];
  status?: 'sent' | 'delivered' | 'draft' | 'failed' | 'queued';
  thread?: any[];
  trackingId?: string;
  providerMessageId?: string | null;
  error?: string | null;
}) {
  try {
    const trackingId =
      logInput.trackingId ||
      `GP-MSG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    const newLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      trackingId,
      to: logInput.to || 'graphicspunching264@gmail.com',
      recipientName: logInput.recipientName || '',
      from: logInput.from || 'graphicspunching264@gmail.com',
      replyTo: logInput.replyTo || 'graphicspunching264@gmail.com',
      subject: logInput.subject || 'Graphics Punching Notification',
      body: logInput.body || '',
      attachments: logInput.attachments || [],
      status: logInput.status || 'queued',
      sentAt: new Date().toISOString(),
      providerMessageId: logInput.providerMessageId || null,
      error: logInput.error || null,
      thread: logInput.thread || [],
    };

    const published = await getPublishedData();
    const currentLogs = Array.isArray(published.email_logs || published.emailLogs)
      ? [...(published.email_logs || published.emailLogs)]
      : [];

    currentLogs.unshift(newLog);
    if (currentLogs.length > 200) {
      currentLogs.length = 200;
    }

    await savePublishedData({
      settings: published.settings || BASELINE_SETTINGS,
      portfolioItems: published.portfolio_items || published.portfolioItems || [],
      leads: published.leads || [],
      emailLogs: currentLogs,
      version: published.version || 1,
      publishedAt: published.published_at || published.publishedAt || new Date().toISOString(),
    });

    // Broadcast email log update to all admin sessions
    broadcastLiveSiteUpdate({
      type: 'new_email_log',
      emailLog: newLog,
      totalEmailLogs: currentLogs.length,
    });

    console.log(`[EMAIL LOGGED] ${newLog.status.toUpperCase()}: ${trackingId} -> ${newLog.to} ("${newLog.subject}")`);
    return newLog;
  } catch (err) {
    console.error('Error in recordDispatchedEmailLog:', err);
    return null;
  }
}

// Synchronize incoming chatbot conversations with contact leads store
async function syncConversationToLead(conversation: any) {
  try {
    const published = await getPublishedData();
    const leads = Array.isArray(published.leads) ? [...published.leads] : [];

    const visitorEmail = conversation.visitorEmail?.trim();
    const visitorPhone = conversation.visitorPhone?.trim();
    const visitorName = conversation.visitorName?.trim() || 'Website Visitor';

    let existingLead = leads.find(
      (l: any) =>
        (visitorEmail && l.email && l.email.toLowerCase() === visitorEmail.toLowerCase()) ||
        l.id === `lead-chat-${conversation.id}` ||
        (conversation.visitorId && l.source?.includes(conversation.visitorId))
    );

    if (existingLead) {
      if (visitorEmail) existingLead.email = visitorEmail;
      if (visitorPhone) existingLead.phone = visitorPhone;
      if (visitorName && visitorName !== 'Website Visitor') existingLead.name = visitorName;
      existingLead.projectDetails = `Chatbot Conversation (${conversation.messages?.length || 0} msgs). Latest: "${conversation.lastMessage || ''}"`;
    } else {
      const newLead = {
        id: `lead-chat-${conversation.id || Date.now()}`,
        name: visitorName,
        email: visitorEmail || '',
        phone: visitorPhone || '',
        company: '',
        serviceInterested: 'Embroidery Digitizing / Vector Art',
        projectDetails: `Inquiry via 24/7 AI Chatbot: "${conversation.lastMessage || 'New inquiry'}"`,
        date: new Date().toISOString(),
        status: 'new',
        source: `AI Chatbot (${conversation.visitorId || 'visitor'})`,
        estimateTotal: null,
      };
      leads.unshift(newLead);
      broadcastLiveSiteUpdate({
        type: 'new_lead',
        lead: newLead,
      });
    }

    await savePublishedData({
      settings: published.settings || BASELINE_SETTINGS,
      portfolioItems: published.portfolio_items || published.portfolioItems || [],
      leads,
      emailLogs: published.email_logs || published.emailLogs || [],
      version: published.version || 1,
      publishedAt: published.published_at || published.publishedAt || new Date().toISOString(),
    });
  } catch (err) {
    console.error('Error in syncConversationToLead:', err);
  }
}

// Lazy initialize Gemini AI client (refreshes cleanly if API key env changes)
let aiClient: GoogleGenAI | null = null;
let aiClientKeyUsed = '';
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!aiClient || aiClientKeyUsed !== apiKey) {
    aiClientKeyUsed = apiKey;
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

let geminiOverrideForTests: {
  models: { generateContent: (args: any) => Promise<{ text?: string }> };
} | null = null;
export function setGeminiClientForTests(
  client: { models: { generateContent: (args: any) => Promise<{ text?: string }> } } | null
) {
  geminiOverrideForTests = client;
}

function getActiveGeminiClient(): { models: { generateContent: (args: any) => Promise<{ text?: string }> } } | null {
  if (geminiOverrideForTests) return geminiOverrideForTests;
  return getGeminiClient();
}

// ============================================================
// CRYPTOGRAPHIC ADMIN AUTHENTICATION & SESSION ENGINE
// ============================================================

const ADMIN_SESSION_COOKIE = 'gp_admin_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
const revokedSessionIds = new Set<string>();
const usedResetTokenIds = new Set<string>();
const loginAttemptTracker = new Map<string, number[]>();
const resetAttemptTracker = new Map<string, number[]>();
let ephemeralSigningKey: string | null = null;

function extractClientIp(req: express.Request): string {
  const xff = req.headers['x-forwarded-for'];
  const firstIp = Array.isArray(xff)
    ? xff[0]
    : typeof xff === 'string'
    ? xff.split(',')[0]
    : '';
  return (firstIp || req.socket.remoteAddress || 'unknown').trim();
}

function getSessionSigningSecret(): string {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret) return envSecret;

  // Derive deterministic cross-lambda signing secret from provisioned backend secrets when running serverless
  const seedMaterial = [
    process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    process.env.ADMIN_PASSWORD || '',
    process.env.GEMINI_API_KEY || '',
  ].filter(Boolean).join('|');

  if (seedMaterial) {
    return crypto.createHmac('sha256', 'gp-session-key-derivation-v1').update(seedMaterial).digest('hex');
  }

  if (!ephemeralSigningKey) {
    ephemeralSigningKey = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralSigningKey;
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function safeTimingEqualHex(actualHex: string, expectedHex: string): boolean {
  try {
    const a = Buffer.from(actualHex.toLowerCase(), 'hex');
    const b = Buffer.from(expectedHex.toLowerCase(), 'hex');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexDigest] = parts;
  try {
    const expected = Buffer.from(hexDigest, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length === 0 || expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function verifyAdminPasswordHash(
  password: string,
  storedHash: string
): { valid: boolean; needsUpgrade: boolean } {
  const normalized = String(storedHash || '').trim();
  if (!normalized || !password) return { valid: false, needsUpgrade: false };

  // 1. Canonical scrypt format: scrypt$<salt>$<64-byte hex>
  if (normalized.startsWith('scrypt$')) {
    return { valid: verifyPasswordScrypt(password, normalized), needsUpgrade: false };
  }

  // 2. PBKDF2 legacy format: pbkdf2$<iterations>$<salt>$<hex>
  if (normalized.startsWith('pbkdf2$')) {
    const parts = normalized.split('$');
    if (parts.length === 4) {
      const iterations = Math.max(1000, Math.min(500000, Number(parts[1]) || 100000));
      const salt = parts[2];
      const expectedHex = parts[3];
      try {
        const keylen = Buffer.from(expectedHex, 'hex').length || 32;
        const actualHex = crypto.pbkdf2Sync(password, salt, iterations, keylen, 'sha256').toString('hex');
        if (safeTimingEqualHex(actualHex, expectedHex)) {
          return { valid: true, needsUpgrade: true };
        }
      } catch {}
    }
    return { valid: false, needsUpgrade: false };
  }

  // 3. Salted SHA-256 / SHA-512 formats: sha256$salt$hex, sha256:salt:hex, salt:hex
  if (/^(sha256|sha512)[$:]/i.test(normalized)) {
    const sep = normalized.includes('$') ? '$' : ':';
    const parts = normalized.split(sep);
    if (parts.length === 3) {
      const alg = parts[0].toLowerCase();
      const salt = parts[1];
      const expectedHex = parts[2];
      const candidateA = crypto.createHash(alg).update(`${salt}${password}`).digest('hex');
      const candidateB = crypto.createHash(alg).update(`${password}${salt}`).digest('hex');
      const candidateC = crypto.createHash(alg).update(`${salt}:${password}`).digest('hex');
      if (
        safeTimingEqualHex(candidateA, expectedHex) ||
        safeTimingEqualHex(candidateB, expectedHex) ||
        safeTimingEqualHex(candidateC, expectedHex)
      ) {
        return { valid: true, needsUpgrade: true };
      }
    }
    return { valid: false, needsUpgrade: false };
  }

  if (normalized.includes(':')) {
    const colonParts = normalized.split(':');
    if (colonParts.length === 2 && /^[a-f0-9]{64}$/i.test(colonParts[1])) {
      const [salt, expectedHex] = colonParts;
      const candidateA = crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');
      const candidateB = crypto.createHash('sha256').update(`${salt}${password}`).digest('hex');
      if (safeTimingEqualHex(candidateA, expectedHex) || safeTimingEqualHex(candidateB, expectedHex)) {
        return { valid: true, needsUpgrade: true };
      }
      return { valid: false, needsUpgrade: false };
    }
  }

  // 4. Legacy raw unsalted SHA-256 (64 hex chars) or SHA-512 (128 hex chars)
  if (/^[a-f0-9]{64}$/i.test(normalized)) {
    const digest = crypto.createHash('sha256').update(password, 'utf8').digest('hex');
    if (safeTimingEqualHex(digest, normalized)) {
      return { valid: true, needsUpgrade: true };
    }
    return { valid: false, needsUpgrade: false };
  }

  if (/^[a-f0-9]{128}$/i.test(normalized)) {
    const digest = crypto.createHash('sha512').update(password, 'utf8').digest('hex');
    if (safeTimingEqualHex(digest, normalized)) {
      return { valid: true, needsUpgrade: true };
    }
    return { valid: false, needsUpgrade: false };
  }

  return { valid: false, needsUpgrade: false };
}

function verifyEnvAdminPassword(passwordInput: string, envPassword: string): boolean {
  const a = Buffer.from(passwordInput, 'utf8');
  const b = Buffer.from(envPassword, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

interface PasswordResetPayload {
  purpose: 'admin_pwd_reset';
  codeHash: string;
  iat: number;
  exp: number;
  jti: string;
}

function issuePasswordResetChallenge(): { resetToken: string; code: string; expiresAt: number } {
  const code = crypto.randomBytes(4).toString('hex').toUpperCase();
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const now = Date.now();
  const payload: PasswordResetPayload = {
    purpose: 'admin_pwd_reset',
    codeHash,
    iat: now,
    exp: now + PASSWORD_RESET_TTL_MS,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(`reset:${encoded}`)
    .digest('base64url');
  return {
    resetToken: `${encoded}.${sig}`,
    code,
    expiresAt: payload.exp,
  };
}

function verifyPasswordResetChallenge(resetToken: string, code: string): PasswordResetPayload | null {
  if (!resetToken || !code) return null;
  const parts = String(resetToken).split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSigningSecret())
      .update(`reset:${encoded}`)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as PasswordResetPayload;
    if (!decoded || decoded.purpose !== 'admin_pwd_reset' || Date.now() > decoded.exp || !decoded.jti) {
      return null;
    }
    if (usedResetTokenIds.has(decoded.jti)) {
      return null;
    }
    const submittedHash = crypto.createHash('sha256').update(String(code).trim().toUpperCase()).digest('hex');
    if (!safeTimingEqualHex(submittedHash, decoded.codeHash)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

interface AdminSessionPayload {
  role: 'admin';
  iat: number;
  exp: number;
  jti: string;
}

function issueAdminSessionToken(): { token: string; expiresAt: number; payload: AdminSessionPayload } {
  const now = Date.now();
  const payload: AdminSessionPayload = {
    role: 'admin',
    iat: now,
    exp: now + SESSION_TTL_MS,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(encoded)
    .digest('base64url');
  return {
    token: `${encoded}.${signature}`,
    expiresAt: payload.exp,
    payload,
  };
}

function verifySessionToken(token: string): AdminSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSigningSecret())
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminSessionPayload;
    if (!decoded || decoded.role !== 'admin' || typeof decoded.exp !== 'number' || !decoded.jti) {
      return null;
    }
    if (Date.now() > decoded.exp) {
      return null;
    }
    if (revokedSessionIds.has(decoded.jti)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function extractAdminTokenFromRequest(req: express.Request): string {
  const authHeader = req.headers['authorization'];
  if (typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  const legacyHeader = req.headers['x-admin-auth'];
  if (typeof legacyHeader === 'string' && legacyHeader.trim()) {
    return legacyHeader.trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[ADMIN_SESSION_COOKIE]) {
    return cookies[ADMIN_SESSION_COOKIE];
  }
  // EventSource cannot attach custom Authorization headers across origins; allow token query ONLY on SSE stream routes
  if (req.path.includes('/events')) {
    const qToken = typeof req.query.token === 'string'
      ? req.query.token.trim()
      : typeof req.query.adminToken === 'string'
      ? req.query.adminToken.trim()
      : '';
    if (qToken) return qToken;
  }
  return '';
}

function verifyAdminRequest(req: express.Request): boolean {
  const token = extractAdminTokenFromRequest(req);
  return Boolean(verifySessionToken(token));
}

function setAdminSessionCookie(req: express.Request, res: express.Response, token: string) {
  const isSecure =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    isProductionDeployment();
  const attrs = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    isSecure ? 'SameSite=None' : 'SameSite=Lax',
    ...(isSecure ? ['Secure', 'Partitioned'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearAdminSessionCookie(req: express.Request, res: express.Response) {
  const isSecure =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    isProductionDeployment();
  const attrs = [
    `${ADMIN_SESSION_COOKIE}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
    isSecure ? 'SameSite=None' : 'SameSite=Lax',
    ...(isSecure ? ['Secure', 'Partitioned'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!verifyAdminRequest(req)) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Valid administrator session required.',
    });
  }
  next();
}

function sanitizePublicSettings(settings: any) {
  if (!settings || typeof settings !== 'object') return BASELINE_SETTINGS;
  const copy = { ...settings };
  delete copy.adminAuthHash;
  delete copy.adminAuthUpdatedAt;
  delete copy.revokedJtis;
  return copy;
}

function sanitizePublicSitePayload(row: any) {
  return {
    settings: deepMerge(BASELINE_SETTINGS, sanitizePublicSettings(row.settings || {})),
    portfolioItems: row.portfolio_items || row.portfolioItems || [],
    publishedAt: row.published_at || row.publishedAt,
    version: row.version || 1,
  };
}

// ============================================================
// SERVER-SENT EVENTS (SSE) - CONSOLIDATED LIVE BROADCAST POOL
// ============================================================

interface SseClientConnection {
  res: express.Response;
  role: 'admin' | 'visitor';
  conversationId?: string;
  visitorId?: string;
}

const sseClientConnections = new Set<SseClientConnection>();

function broadcastLiveSiteUpdate(updatePayload: any) {
  // Sanitize any published settings broadcast before transmitting to public SSE clients
  let wirePayload = updatePayload;
  if (updatePayload?.type === 'published_update' && updatePayload.data) {
    wirePayload = {
      ...updatePayload,
      data: sanitizePublicSitePayload(updatePayload.data),
    };
  }

  const sseData = `data: ${JSON.stringify(wirePayload)}\n\n`;
  const deadClients: SseClientConnection[] = [];
  let deliveredCount = 0;

  for (const client of sseClientConnections) {
    // Visitor access isolation: do not broadcast one visitor's chat to another
    if (wirePayload.type === 'chatbot_conversation_update' || wirePayload.type === 'chatbot_admin_reply') {
      const convId = wirePayload.conversation?.id || wirePayload.conversationId;
      const visId = wirePayload.conversation?.visitorId || wirePayload.visitorId;
      if (client.role === 'visitor') {
        const matchesConv = Boolean(client.conversationId && convId && client.conversationId === convId);
        const matchesVisitor = Boolean(client.visitorId && visId && client.visitorId === visId);
        if (!matchesConv && !matchesVisitor) {
          continue;
        }
      }
    } else if (
      wirePayload.type === 'chatbot_unread_update' ||
      wirePayload.type === 'chatbot_status_update' ||
      wirePayload.type === 'new_lead' ||
      wirePayload.type === 'new_email_log' ||
      wirePayload.type === 'chatbot_conversations_refresh'
    ) {
      if (client.role === 'visitor') {
        continue; // Internal admin events only
      }
    }

    try {
      client.res.write(sseData);
      if (typeof (client.res as any).flush === 'function') {
        (client.res as any).flush();
      }
      deliveredCount++;
    } catch {
      deadClients.push(client);
    }
  }

  for (const dead of deadClients) {
    sseClientConnections.delete(dead);
  }

  const targetConvId = wirePayload.conversation?.id || wirePayload.conversationId;
  const targetMsgId = wirePayload.newMessage?.id || wirePayload.adminMessage?.id;
  console.log(
    `[SSE BROADCAST] Event=${wirePayload.type} DeliveredTo=${deliveredCount}/${sseClientConnections.size} ConvID=${targetConvId || 'n/a'} MsgID=${targetMsgId || 'n/a'}`
  );
}

const handleSseStream = async (req: express.Request, res: express.Response) => {
  try {
    const origin = req.headers.origin;
    if (origin && !isAllowedOrigin(origin)) {
      return res.status(403).json({ success: false, error: 'Origin not allowed' });
    }

    const role = (req.query.role as string) === 'admin' ? 'admin' : 'visitor';
    const conversationId = typeof req.query.conversationId === 'string' ? req.query.conversationId.trim() : undefined;
    const visitorId = typeof req.query.visitorId === 'string' ? req.query.visitorId.trim() : undefined;

    if (role === 'admin' && !verifyAdminRequest(req)) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Valid administrator session required for admin event stream.',
      });
    }

    if (role === 'visitor' && !visitorId) {
      return res.status(400).json({
        success: false,
        error: 'visitorId query parameter is required for visitor event stream.',
      });
    }

    if (role === 'visitor' && conversationId) {
      const conv = await getConversation(conversationId);
      if (conv && conv.visitorId && conv.visitorId !== visitorId) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Conversation does not belong to visitorId.',
        });
      }
    }

    const published = await getPublishedData();

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform, no-store, must-revalidate');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }

    res.writeHead(200);

    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    // Reconnect hint + buffer punch padding
    res.write(`retry: 3000\n: ${' '.repeat(2048)}\n\n`);
    if (typeof (res as any).flush === 'function') {
      (res as any).flush();
    }

    const clientInfo: SseClientConnection = {
      res,
      role,
      conversationId,
      visitorId,
    };

    sseClientConnections.add(clientInfo);
    console.log(`[SSE CONNECT] Role=${role} ConvID=${conversationId || 'none'} ActiveClients=${sseClientConnections.size}`);

    const connectPacket = {
      type: 'connected',
      role,
      mode: isServerlessRuntime() ? 'serverless' : 'persistent',
      conversationId,
      publishedAt: published?.published_at || published?.publishedAt || null,
      version: published?.version || 1,
      activeAdminClients: Array.from(sseClientConnections).filter((c) => c.role === 'admin').length,
      activeVisitorClients: Array.from(sseClientConnections).filter((c) => c.role === 'visitor').length,
      timestamp: new Date().toISOString(),
    };

    res.write(`data: ${JSON.stringify(connectPacket)}\n\n`);
    if (typeof (res as any).flush === 'function') {
      (res as any).flush();
    }

    const heartbeatInterval = setInterval(() => {
      try {
        res.write(`: heartbeat\n\nevent: ping\ndata: {"time":"${new Date().toISOString()}"}\n\n`);
        if (typeof (res as any).flush === 'function') {
          (res as any).flush();
        }
      } catch {
        clearInterval(heartbeatInterval);
        sseClientConnections.delete(clientInfo);
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeatInterval);
      sseClientConnections.delete(clientInfo);
      console.log(`[SSE DISCONNECT] Role=${role} RemainingClients=${sseClientConnections.size}`);
    });
  } catch (err: any) {
    console.error('[SSE INIT ERROR]', err);
    if (!res.headersSent) {
      const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
      return res.status(status).json({
        success: false,
        error: err?.message || 'Unable to establish event stream.',
      });
    }
  }
};

const handleSsePost = (req: express.Request, res: express.Response) => {
  if (!verifyAdminRequest(req)) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Administrator authorization required to broadcast events.',
    });
  }
  const eventPayload = req.body || {};
  broadcastLiveSiteUpdate(eventPayload);
  return res.json({
    success: true,
    message: 'Event received and broadcasted to active live SSE clients',
    activeClients: sseClientConnections.size,
    timestamp: new Date().toISOString(),
  });
};

// Single, canonical registration for SSE endpoints
app.get(['/api/events', '/api/site/events'], handleSseStream);
app.post(['/api/events', '/api/site/events'], handleSsePost);
app.options(['/api/events', '/api/site/events'], (req, res) => res.sendStatus(204));

// ============================================================
// ADMIN AUTHENTICATION ENDPOINTS
// ============================================================

app.get('/api/admin/auth/status', async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    const published = await getPublishedData();
    const storedHash = published?.settings?.adminAuthHash || '';
    const initialized = Boolean(envPassword || storedHash);
    const authenticated = verifyAdminRequest(req);

    return res.json({
      success: true,
      initialized,
      requiresSetup: !initialized,
      envManaged: Boolean(envPassword),
      authenticated,
    });
  } catch (err: any) {
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Unable to verify authentication status.',
    });
  }
});

app.post('/api/admin/auth/setup', async (req, res) => {
  try {
    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    if (envPassword) {
      return res.status(409).json({
        success: false,
        error: 'Administrator password is managed via environment configuration.',
      });
    }

    const password = String(req.body?.password || '').trim();
    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        error: 'Administrator password must be at least 8 characters long.',
      });
    }

    const current = await getPublishedData();
    if (current?.settings?.adminAuthHash) {
      return res.status(409).json({
        success: false,
        error: 'Administrator credentials are already configured. Please sign in.',
      });
    }

    const adminAuthHash = hashPasswordScrypt(password);
    const nextSettings = {
      ...(current.settings || BASELINE_SETTINGS),
      adminAuthHash,
      adminAuthUpdatedAt: new Date().toISOString(),
    };

    await savePublishedData({
      settings: nextSettings,
      portfolioItems: current.portfolio_items || current.portfolioItems || [],
      leads: current.leads || [],
      emailLogs: current.email_logs || current.emailLogs || [],
      version: current.version || 1,
      publishedAt: current.published_at || current.publishedAt || new Date().toISOString(),
      publishNote: current.publish_note || current.publishNote || 'Administrator credentials initialized',
    });

    const session = issueAdminSessionToken();
    setAdminSessionCookie(req, res, session.token);

    return res.json({
      success: true,
      token: session.token,
      expiresAt: session.expiresAt,
      message: 'Administrator password configured and session started.',
    });
  } catch (err: any) {
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Failed to configure administrator password.',
    });
  }
});

app.post('/api/admin/auth/login', async (req, res) => {
  try {
    const clientIp = extractClientIp(req);
    const now = Date.now();
    const recentFailures = (loginAttemptTracker.get(clientIp) || []).filter((ts) => now - ts < 15 * 60 * 1000);
    if (recentFailures.length >= 10) {
      return res.status(429).json({
        success: false,
        error: 'Too many failed sign-in attempts. Please wait 15 minutes before trying again.',
      });
    }

    const password = String(req.body?.password || '').trim();
    if (!password) {
      return res.status(400).json({
        success: false,
        error: 'Password is required.',
      });
    }

    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    const published = await getPublishedData();
    const storedHash = published?.settings?.adminAuthHash || '';

    if (!envPassword && !storedHash) {
      return res.status(409).json({
        success: false,
        requiresSetup: true,
        error: 'Administrator password has not been set up yet.',
      });
    }

    let valid = false;
    let needsHashUpgrade = false;

    if (envPassword) {
      valid = verifyEnvAdminPassword(password, envPassword);
    } else {
      const check = verifyAdminPasswordHash(password, storedHash);
      valid = check.valid;
      needsHashUpgrade = check.needsUpgrade;
    }

    if (!valid) {
      recentFailures.push(now);
      loginAttemptTracker.set(clientIp, recentFailures);
      return res.status(401).json({
        success: false,
        error: 'Invalid administrator password.',
      });
    }

    // Non-destructively upgrade verified legacy hash (e.g. SHA-256) to salted scrypt
    if (!envPassword && needsHashUpgrade) {
      try {
        const nextSettings = {
          ...(published.settings || BASELINE_SETTINGS),
          adminAuthHash: hashPasswordScrypt(password),
          adminAuthUpdatedAt: new Date().toISOString(),
        };
        await savePublishedData({
          settings: nextSettings,
          portfolioItems: published.portfolio_items || published.portfolioItems || [],
          leads: published.leads || [],
          emailLogs: published.email_logs || published.emailLogs || [],
          version: published.version || 1,
          publishedAt: published.published_at || published.publishedAt || new Date().toISOString(),
          publishNote: published.publish_note || published.publishNote || 'Upgraded admin credential hash to scrypt',
        });
      } catch (upgradeErr: any) {
        console.warn('[ADMIN AUTH] Legacy hash upgrade skipped:', upgradeErr?.message || upgradeErr);
      }
    }

    loginAttemptTracker.delete(clientIp);
    const session = issueAdminSessionToken();
    setAdminSessionCookie(req, res, session.token);

    return res.json({
      success: true,
      token: session.token,
      expiresAt: session.expiresAt,
      envManaged: Boolean(envPassword),
    });
  } catch (err: any) {
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Authentication service error.',
    });
  }
});

app.post('/api/admin/auth/logout', (req, res) => {
  const token = extractAdminTokenFromRequest(req);
  const payload = verifySessionToken(token);
  if (payload?.jti) {
    revokedSessionIds.add(payload.jti);
    if (revokedSessionIds.size > 1000) {
      const oldest = revokedSessionIds.values().next().value;
      if (oldest) revokedSessionIds.delete(oldest);
    }
  }
  clearAdminSessionCookie(req, res);
  return res.json({ success: true, message: 'Logged out successfully.' });
});

app.post('/api/admin/auth/change-password', requireAdmin, async (req, res) => {
  try {
    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    if (envPassword) {
      return res.status(400).json({
        success: false,
        error: 'Password is managed by the ADMIN_PASSWORD environment variable in deployment settings.',
      });
    }

    const currentPassword = String(req.body?.currentPassword || '').trim();
    const newPassword = String(req.body?.newPassword || '').trim();

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, error: 'Current and new passwords are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, error: 'New password must be at least 8 characters long.' });
    }

    const current = await getPublishedData();
    const storedHash = current?.settings?.adminAuthHash || '';
    if (!verifyAdminPasswordHash(currentPassword, storedHash).valid) {
      return res.status(401).json({ success: false, error: 'Current password is incorrect.' });
    }

    const oldToken = verifySessionToken(extractAdminTokenFromRequest(req));
    if (oldToken?.jti) revokedSessionIds.add(oldToken.jti);

    const nextSettings = {
      ...(current.settings || BASELINE_SETTINGS),
      adminAuthHash: hashPasswordScrypt(newPassword),
      adminAuthUpdatedAt: new Date().toISOString(),
    };

    await savePublishedData({
      settings: nextSettings,
      portfolioItems: current.portfolio_items || current.portfolioItems || [],
      leads: current.leads || [],
      emailLogs: current.email_logs || current.emailLogs || [],
      version: current.version || 1,
      publishedAt: current.published_at || current.publishedAt || new Date().toISOString(),
      publishNote: current.publish_note || current.publishNote || 'Administrator password updated',
    });

    const freshSession = issueAdminSessionToken();
    setAdminSessionCookie(req, res, freshSession.token);

    return res.json({
      success: true,
      token: freshSession.token,
      expiresAt: freshSession.expiresAt,
      message: 'Administrator password updated successfully.',
    });
  } catch (err: any) {
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Failed to update administrator password.',
    });
  }
});

app.post('/api/admin/auth/request-reset', async (req, res) => {
  try {
    const clientIp = extractClientIp(req);
    const now = Date.now();
    const attempts = (resetAttemptTracker.get(clientIp) || []).filter((ts) => now - ts < 15 * 60 * 1000);
    if (attempts.length >= 4) {
      return res.status(429).json({
        success: false,
        error: 'Too many recovery code requests. Please wait 15 minutes and try again.',
      });
    }

    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    if (envPassword) {
      return res.status(400).json({
        success: false,
        error: 'Administrator password is managed by ADMIN_PASSWORD in your hosting environment variables.',
      });
    }

    attempts.push(now);
    resetAttemptTracker.set(clientIp, attempts);

    const published = await getPublishedData();
    const destination = getDefaultEmailTo(published);
    const challenge = issuePasswordResetChallenge();

    const dispatchResult = await dispatchRealEmail({
      to: destination,
      from: getDefaultEmailFrom(),
      subject: 'Graphics Punching Admin Portal — Password Recovery Code',
      body: `A password recovery code was requested for the Graphics Punching Admin Portal.\n\nRECOVERY CODE: ${challenge.code}\nEXPIRES AT: ${new Date(challenge.expiresAt).toISOString()}\n\nIf you did not request this reset, you can safely ignore this email.`,
    });

    if (dispatchResult.notConfigured) {
      return res.status(503).json({
        success: false,
        error: 'SMTP email transport is not configured. To reset access without SMTP, set ADMIN_PASSWORD in your deployment environment variables.',
      });
    }

    if (!dispatchResult.sent) {
      return res.status(502).json({
        success: false,
        error: dispatchResult.error || 'Failed to deliver recovery email via SMTP.',
      });
    }

    const [localPart, domainPart] = destination.split('@');
    const maskedEmail = localPart && domainPart
      ? `${localPart.slice(0, 2)}***@${domainPart}`
      : 'configured admin email';

    return res.json({
      success: true,
      resetToken: challenge.resetToken,
      expiresAt: challenge.expiresAt,
      maskedRecipient: maskedEmail,
      message: `A temporary 15-minute recovery code was emailed to ${maskedEmail}.`,
    });
  } catch (err: any) {
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Unable to initiate password recovery.',
    });
  }
});

app.post('/api/admin/auth/confirm-reset', async (req, res) => {
  try {
    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    if (envPassword) {
      return res.status(400).json({
        success: false,
        error: 'Password is managed by ADMIN_PASSWORD in deployment environment settings.',
      });
    }

    const resetToken = String(req.body?.resetToken || '').trim();
    const code = String(req.body?.code || '').trim();
    const newPassword = String(req.body?.newPassword || '').trim();

    if (!resetToken || !code || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        error: 'Valid recovery code, challenge token, and new password (min 8 chars) are required.',
      });
    }

    const verified = verifyPasswordResetChallenge(resetToken, code);
    if (!verified) {
      return res.status(401).json({
        success: false,
        error: 'Invalid or expired recovery code.',
      });
    }

    usedResetTokenIds.add(verified.jti);
    const current = await getPublishedData();
    const nextSettings = {
      ...(current.settings || BASELINE_SETTINGS),
      adminAuthHash: hashPasswordScrypt(newPassword),
      adminAuthUpdatedAt: new Date().toISOString(),
    };

    await savePublishedData({
      settings: nextSettings,
      portfolioItems: current.portfolio_items || current.portfolioItems || [],
      leads: current.leads || [],
      emailLogs: current.email_logs || current.emailLogs || [],
      version: current.version || 1,
      publishedAt: current.published_at || current.publishedAt || new Date().toISOString(),
      publishNote: current.publish_note || current.publishNote || 'Administrator password reset via email verification',
    });

    const freshSession = issueAdminSessionToken();
    setAdminSessionCookie(req, res, freshSession.token);

    return res.json({
      success: true,
      token: freshSession.token,
      expiresAt: freshSession.expiresAt,
      message: 'Administrator password reset successfully.',
    });
  } catch (err: any) {
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Failed to confirm password reset.',
    });
  }
});

// 1. Health & Server Status check endpoint (with real DB validation)
app.get('/api/health', async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60');
  try {
    const published = await getPublishedData();
    return res.json({
      status: 'ok',
      dbConnected: true,
      timestamp: new Date().toISOString(),
      service: 'Graphics Punching Portal API',
      storageMode: isSupabaseConfigured() && !testStorageOverrides.forceLocalInMemory
        ? 'supabase_postgres'
        : 'local_dev_disk',
      serverless: isServerlessRuntime(),
      realtimeMode: isServerlessRuntime() ? 'hybrid_polling' : 'sse',
      lastPublishedAt: published?.published_at || published?.publishedAt || null,
      version: published?.version || 1,
      activeLiveClients: sseClientConnections.size,
      activeAdminClients: Array.from(sseClientConnections).filter((c) => c.role === 'admin').length,
      activeVisitorClients: Array.from(sseClientConnections).filter((c) => c.role === 'visitor').length,
    });
  } catch (err: any) {
    res.setHeader('Cache-Control', 'no-store');
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 503;
    return res.status(status).json({
      status: 'error',
      dbConnected: false,
      storageMode: isSupabaseConfigured() ? 'supabase_postgres_error' : 'unconfigured',
      error: err?.message || 'Database health check failed.',
      timestamp: new Date().toISOString(),
    });
  }
});

// 2. Fetch Live Published Website Data (Public - NO leads, emailLogs, or credentials)
app.get('/api/site/data', async (req, res) => {
  const clientIp =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : req.ip) || 'unknown';
  if (isPublicReadRateLimited(clientIp)) {
    return res.status(429).json({
      success: false,
      error: 'Too many requests. Please slow down and try again shortly.',
    });
  }

  try {
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=300');

    const now = Date.now();
    if (
      process.env.NODE_ENV !== 'test' &&
      publicSiteCache &&
      publicSiteCache.expiresAt > now
    ) {
      return res.json(publicSiteCache.payload);
    }

    const row = await getPublishedData();
    const data = sanitizePublicSitePayload(row);
    const payload = {
      success: true,
      hasCustomData: true,
      realtimeMode: isServerlessRuntime() ? 'hybrid_polling' : 'sse',
      publishedAt: data.publishedAt,
      version: data.version,
      data,
    };

    if (process.env.NODE_ENV !== 'test') {
      publicSiteCache = { expiresAt: now + PUBLIC_SITE_CACHE_TTL_MS, payload };
    }

    return res.json(payload);
  } catch (error: any) {
    res.setHeader('Cache-Control', 'no-store');
    console.error('[SITE DATA ERROR]', error);
    const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: error?.message || 'Unable to load published website data.',
    });
  }
});

// 2b. Fetch Full Admin Data (Protected - includes leads & email logs)
app.get('/api/admin/data', requireAdmin, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    const row = await getPublishedData();
    const publicPart = sanitizePublicSitePayload(row);

    return res.json({
      success: true,
      publishedAt: publicPart.publishedAt,
      version: publicPart.version,
      data: {
        ...publicPart,
        leads: row.leads || [],
        emailLogs: row.email_logs || row.emailLogs || [],
      },
    });
  } catch (error: any) {
    const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: error?.message || 'Unable to load admin data.',
    });
  }
});

app.get('/api/site/version', async (req, res) => {
  const clientIp =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : req.ip) || 'unknown';
  if (isPublicReadRateLimited(clientIp)) {
    return res.status(429).json({
      success: false,
      error: 'Too many requests. Please slow down and try again shortly.',
    });
  }

  try {
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=300');
    if (
      process.env.NODE_ENV !== 'test' &&
      publicSiteCache &&
      publicSiteCache.expiresAt > Date.now()
    ) {
      return res.json({
        success: true,
        version: publicSiteCache.payload.version || 1,
        publishedAt: publicSiteCache.payload.publishedAt || null,
      });
    }
    const row = await getPublishedData();
    return res.json({
      success: true,
      version: row.version || 1,
      publishedAt: row.published_at || row.publishedAt || null,
    });
  } catch (error: any) {
    res.setHeader('Cache-Control', 'no-store');
    const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
    return res.status(status).json({ success: false, error: error?.message });
  }
});

// 3. Reusable Canonical Publish Handler (Protected)
async function handlePublishRequest(req: express.Request, res: express.Response) {
  try {
    if (req.method === 'GET') {
      const current = await getPublishedData();
      return res.json({
        success: true,
        status: 'ready',
        version: current.version,
        publishedAt: current.published_at || current.publishedAt,
        activeClients: verifyAdminRequest(req) ? sseClientConnections.size : undefined,
      });
    }

    if (!verifyAdminRequest(req)) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Administrator session required to publish changes.',
      });
    }

    const payload = req.body || {};
    const current = await getPublishedData();

    const incomingSettings = sanitizePublicSettings(payload.settings || payload.data?.settings || {});
    const mergedSettings = deepMerge(
      BASELINE_SETTINGS,
      deepMerge(current.settings || {}, incomingSettings)
    );

    // Preserve server-only adminAuthHash regardless of client payload
    if (current.settings?.adminAuthHash) {
      mergedSettings.adminAuthHash = current.settings.adminAuthHash;
      mergedSettings.adminAuthUpdatedAt = current.settings.adminAuthUpdatedAt;
    }

    const newVersion = Number(current.version || 0) + 1;
    const publishedAt = new Date().toISOString();

    const published = {
      settings: mergedSettings,
      portfolioItems: Array.isArray(payload.portfolioItems || payload.data?.portfolioItems)
        ? (payload.portfolioItems || payload.data?.portfolioItems)
        : current.portfolio_items || current.portfolioItems || [],
      leads: Array.isArray(payload.leads || payload.data?.leads)
        ? (payload.leads || payload.data?.leads)
        : current.leads || [],
      emailLogs: Array.isArray(payload.emailLogs || payload.data?.emailLogs)
        ? (payload.emailLogs || payload.data?.emailLogs)
        : current.email_logs || current.emailLogs || [],
      publishedAt,
      version: newVersion,
      publishNote: payload.note || payload.data?.note || 'Admin published website changes',
    };

    await savePublishedData(published);

    const publicSnapshot = sanitizePublicSitePayload(published);
    broadcastLiveSiteUpdate({
      type: 'published_update',
      version: newVersion,
      publishedAt,
      data: publicSnapshot,
    });

    console.log(`[CMS PUBLISH] Synchronized production version ${newVersion} at ${publishedAt}`);

    return res.json({
      success: true,
      message: 'Website published successfully.',
      version: newVersion,
      publishedAt,
      data: {
        ...publicSnapshot,
        leads: published.leads,
        emailLogs: published.emailLogs,
      },
    });
  } catch (error: any) {
    console.error('[CMS PUBLISH ERROR]', error);
    const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: error?.message || 'Failed to publish website.',
    });
  }
}

app.get(['/api/publish', '/api/site/publish'], handlePublishRequest);
app.get('/api/admin/publish', requireAdmin, handlePublishRequest);
app.post(['/api/publish', '/api/site/publish', '/api/admin/publish', '/api/site/data'], requireAdmin, handlePublishRequest);
app.options(['/api/publish', '/api/site/publish', '/api/admin/publish', '/api/site/data'], (req, res) => res.sendStatus(204));

// 4. Submit Customer Quote Request / Contact Lead
const handleLeadSubmit = async (req: express.Request, res: express.Response) => {
  try {
    const leadData = req.body || {};
    const name = String(leadData.name || leadData.fullName || '').trim();
    if (!name) {
      return res.status(400).json({ success: false, error: 'Name is required' });
    }

    const newLead = {
      id: `lead-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name,
      email: String(leadData.email || '').trim(),
      phone: String(leadData.phone || '').trim(),
      company: String(leadData.company || leadData.businessName || '').trim(),
      serviceInterested: String(leadData.serviceInterested || leadData.service || 'Vector Art / Digitizing').trim(),
      projectDetails: String(leadData.projectDetails || leadData.message || '').trim(),
      date: new Date().toISOString(),
      status: 'new',
      source: String(leadData.source || 'Website Quote Form').trim(),
      estimateTotal: leadData.estimateTotal ?? null,
    };

    const published = await getPublishedData();
    const updatedLeads = [newLead, ...(published.leads || [])];
    await savePublishedData({
      settings: published.settings || BASELINE_SETTINGS,
      portfolioItems: published.portfolio_items || published.portfolioItems || [],
      leads: updatedLeads,
      emailLogs: published.email_logs || published.emailLogs || [],
      version: published.version || 1,
      publishedAt: published.published_at || published.publishedAt || new Date().toISOString(),
    });

    broadcastLiveSiteUpdate({
      type: 'new_lead',
      lead: newLead,
    });

    const recipientEmail =
      published.settings?.emailSettings?.notificationEmail ||
      published.settings?.contact?.email ||
      'graphicspunching264@gmail.com';
    const subject = `[New Lead] ${newLead.name} - ${newLead.serviceInterested}`;
    const body = `======================================================================
GRAPHICS PUNCHING • NEW CUSTOMER INQUIRY / LEAD RECEIVED
======================================================================

CUSTOMER NAME: ${newLead.name}
EMAIL: ${newLead.email || 'None provided'}
PHONE: ${newLead.phone || 'None provided'}
COMPANY: ${newLead.company || 'Not specified'}
SERVICE INTERESTED: ${newLead.serviceInterested}
SOURCE: ${newLead.source}
DATE/TIME: ${newLead.date}

PROJECT DETAILS:
"${newLead.projectDetails}"

${newLead.estimateTotal ? `ESTIMATED TOTAL: $${newLead.estimateTotal}` : ''}

Graphics Punching Production Desk — 24/7 Intake
Phone: +1 (607) 205-0030 | graphicspunching264@gmail.com
======================================================================`;

    const dispatchResult = await dispatchRealEmail({
      to: recipientEmail,
      replyTo: newLead.email || 'graphicspunching264@gmail.com',
      subject,
      body,
    });

    const emailStatus: 'sent' | 'queued' | 'failed' = dispatchResult.sent
      ? 'sent'
      : dispatchResult.notConfigured
      ? 'queued'
      : 'failed';

    await recordDispatchedEmailLog({
      to: recipientEmail,
      recipientName: 'Administrator',
      from: 'Website Lead Engine <graphicspunching264@gmail.com>',
      replyTo: newLead.email || 'graphicspunching264@gmail.com',
      subject,
      body,
      status: emailStatus,
      providerMessageId: dispatchResult.messageId || null,
      error: dispatchResult.error || null,
    });

    return res.json({
      success: true,
      lead: newLead,
      emailDeliveryStatus: emailStatus,
      emailError: dispatchResult.error || undefined,
      message: dispatchResult.sent
        ? 'Quote request persisted and notification email delivered.'
        : 'Quote request saved to our production desk.',
    });
  } catch (err: any) {
    console.error('Error recording lead:', err);
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Failed to record quote request.',
    });
  }
};

app.post(['/api/leads/submit', '/api/leads', '/api/contact'], handleLeadSubmit);

// Admin Lead Management Routes
app.post('/api/leads/update', requireAdmin, async (req, res) => {
  try {
    const { id, updates } = req.body || {};
    if (!id || !updates) {
      return res.status(400).json({ success: false, error: 'Lead id and updates are required.' });
    }
    const published = await getPublishedData();
    const leads = Array.isArray(published.leads) ? [...published.leads] : [];
    const idx = leads.findIndex((l: any) => l.id === id);
    if (idx === -1) {
      return res.status(404).json({ success: false, error: 'Lead not found.' });
    }
    leads[idx] = { ...leads[idx], ...updates };
    await savePublishedData({
      settings: published.settings || BASELINE_SETTINGS,
      portfolioItems: published.portfolio_items || published.portfolioItems || [],
      leads,
      emailLogs: published.email_logs || published.emailLogs || [],
      version: Number(published.version || 1) + 1,
      publishedAt: new Date().toISOString(),
    });
    return res.json({ success: true, lead: leads[idx] });
  } catch (err: any) {
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({ success: false, error: err?.message || 'Failed to update lead.' });
  }
});

app.delete('/api/leads/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const published = await getPublishedData();
    const leads = (published.leads || []).filter((l: any) => l.id !== id);
    await savePublishedData({
      settings: published.settings || BASELINE_SETTINGS,
      portfolioItems: published.portfolio_items || published.portfolioItems || [],
      leads,
      emailLogs: published.email_logs || published.emailLogs || [],
      version: Number(published.version || 1) + 1,
      publishedAt: new Date().toISOString(),
    });
    return res.json({ success: true, id });
  } catch (err: any) {
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({ success: false, error: err?.message || 'Failed to delete lead.' });
  }
});

// 5. Reset Published Data to Default Factory State (Strictly Protected POST Only)
const handleReset = async (req: express.Request, res: express.Response) => {
  try {
    const current = await getPublishedData();
    const resetSettings: any = { ...BASELINE_SETTINGS };
    if (current?.settings?.adminAuthHash) {
      resetSettings.adminAuthHash = current.settings.adminAuthHash;
      resetSettings.adminAuthUpdatedAt = current.settings.adminAuthUpdatedAt;
    }

    const initialData = {
      settings: resetSettings,
      portfolioItems: [],
      leads: [],
      emailLogs: [],
      version: Number(current?.version || 0) + 1,
      publishedAt: new Date().toISOString(),
      publishNote: 'Reset to factory baseline defaults',
    };
    await savePublishedData(initialData);

    broadcastLiveSiteUpdate({
      type: 'reset_to_defaults',
      publishedAt: initialData.publishedAt,
    });

    return res.json({
      success: true,
      message: 'Published database reset to default baseline configuration.',
    });
  } catch (err: any) {
    console.error('Error resetting published database:', err);
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Failed to reset published database',
    });
  }
};

app.post(['/api/admin/reset', '/api/reset'], requireAdmin, handleReset);

// 7. AI Email Assistant Endpoint (Protected + Real Gemini 4 Hydrogen)
app.post('/api/gemini/email-assistant', requireAdmin, async (req, res) => {
  try {
    const {
      action = 'draft',
      instruction = '',
      currentDraft = '',
      recipient = '',
      recipientName = '',
      subject = '',
      tone = 'professional',
      context = {},
    } = req.body || {};

    if (!instruction && !currentDraft && action !== 'suggest_subjects') {
      return res.status(400).json({ success: false, error: 'Instruction or current draft is required' });
    }

    const ai = getActiveGeminiClient();
    if (!ai) {
      return res.status(503).json({
        success: false,
        code: 'AI_UNAVAILABLE',
        error: 'Gemini AI is not configured on this server (missing GEMINI_API_KEY).',
      });
    }

    const systemInstruction = `You are a master email communications specialist and customer success expert for "Graphics Punching" (a world-class vector artwork redraw, screen printing color separation, and embroidery digitizing studio).
Your goal is to write clear, polite, high-converting, and precise professional emails to customers, apparel decorators, embroidery shops, and businesses.
Always format email output cleanly with:
-- A compelling, concise Subject line (labeled as Subject: ...)
-- Professional Greeting
-- Clear, helpful, structured body text with bullet points if applicable
-- Clear Call to Action / Next Steps
-- Professional Sign-off:
  Best regards,
  Production & Support Team
  Graphics Punching
  Phone: +1 (607) 205-0030
  Email: graphicspunching264@gmail.com
  Web: www.graphicspunching.com`;

    let userPrompt = '';

    if (action === 'draft') {
      userPrompt = `Please write a professional email based on the following instruction and details:
- Tone: ${tone}
- Recipient: ${recipientName ? `${recipientName} (${recipient})` : recipient || 'Valued Client'}
- User Instruction: "${instruction}"
- Extra Context: ${JSON.stringify(context || {})}

Provide the response in JSON format with two keys:
1. "subject": the generated email subject line
2. "body": the complete formatted email body (plain text with clean line breaks)`;
    } else if (action === 'rewrite' || action === 'improve') {
      userPrompt = `Please rewrite and polish the following email draft according to this specific request:
- Target Tone / Goal: ${tone}
- Modification Request: "${instruction || 'Make it more professional, polished, and clear'}"
- Recipient: ${recipientName || recipient || 'Client'}
- Current Subject: "${subject}"
- Current Body:
"""
${currentDraft}
"""

Provide the response in JSON format with two keys:
1. "subject": revised subject line (or keep existing if optimal)
2. "body": the revised, improved email body`;
    } else if (action === 'suggest_subjects') {
      userPrompt = `Generate 5 alternative high-performing, clear, and professional subject lines for an email with this content/purpose:
- Email Context / Body summary: "${instruction || currentDraft || subject}"
- Tone: ${tone}

Provide the response in JSON format with a key "subjects" containing an array of 5 string suggestions.`;
    } else {
      userPrompt = `Help assist with this email request:
Instruction: "${instruction}"
Draft: "${currentDraft}"
Tone: ${tone}`;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: userPrompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
      },
    });

    const responseText = response.text || '';
    if (!responseText.trim()) {
      return res.status(502).json({
        success: false,
        code: 'AI_EMPTY_RESPONSE',
        error: 'Gemini returned an empty response. Please try again.',
      });
    }

    let parsedResult;
    try {
      parsedResult = JSON.parse(responseText);
    } catch {
      parsedResult = {
        subject: subject || 'Graphics Punching Project Update',
        body: responseText,
      };
    }

    return res.json({
      success: true,
      data: parsedResult,
      modelUsed: 'gemini-4-hydrogen',
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Error in /api/gemini/email-assistant:', error);
    return res.status(502).json({
      success: false,
      code: 'AI_UPSTREAM_ERROR',
      error: error?.message || 'Failed to process AI email request',
    });
  }
});

// 7b. AI Chatbot Assistant Endpoint (Gemini 4 Hydrogen — authentic responses only)
app.post(['/api/gemini/chat', '/api/chatbot/ask', '/api/chatbot/generate'], async (req, res) => {
  try {
    const { settings = {}, conversationId, visitorId } = req.body || {};
    let messages = req.body?.messages;

    if (!Array.isArray(messages) || messages.length === 0) {
      if (typeof req.body?.message === 'string' && req.body.message.trim()) {
        messages = [{ role: 'user', content: req.body.message.trim() }];
      } else {
        return res.status(400).json({ success: false, error: 'Messages array or message string is required.' });
      }
    }

    const lastMessage = messages[messages.length - 1];
    const userQuery = (lastMessage?.content || lastMessage?.text || '').trim();

    if (!userQuery) {
      return res.status(400).json({ success: false, error: 'User message cannot be empty.' });
    }

    const botName = settings.botName || 'Punchy AI';
    const botRole = settings.botRole || 'Graphics Punching Virtual Assistant';
    const tone = settings.tone || 'friendly';
    const customKnowledge = settings.customKnowledge || '';
    const supportEmail = settings.supportEmail || 'graphicspunching264@gmail.com';
    const supportPhone = settings.supportPhone || '+1 (607) 205-0030';

    const ai = getActiveGeminiClient();
    if (!ai) {
      return res.status(503).json({
        success: false,
        code: 'AI_UNAVAILABLE',
        error: `Punchy AI is currently offline (AI API key not configured). Leave your message in this chat or reach us at ${supportEmail} / ${supportPhone}.`,
      });
    }

    const systemInstruction = `You are "${botName}", the ${botRole} for "Graphics Punching" (www.graphicspunching.com).
Your mission is to provide accurate, welcoming, helpful, and concise assistance to apparel decorators, screen printers, embroidery shops, businesses, and designers.

Company Core Capabilities:
1. Embroidery Digitizing:
   - Formats: Tajima (.DST), Brother (.PES), Melco (.EXP), Barudan (.DSB), Wilcom (.EMB), plus PDF Color Run Sheets.
   - Pricing: Flat $15 for Left Chest / Cap / Beanie; $25 for mid-sized emblems; $35-$50 for full jacket back.
   - Quality: Production-tested, precise pull/push compensation, stable underlays, center-out cap digitizing, 3D foam puff expertise.
   - Free minor revisions on all digitizing until customer is 100% satisfied.

2. Vector Art Redraw:
   - 100% manual redraws with Adobe Illustrator Pen tool (NEVER automatic live-tracing).
   - Formats: AI, EPS, SVG, PDF, high-res 300 DPI PNG.
   - Pricing: Simple $10, Medium $15, Complex $25-$35.
   - Ready for vinyl cutters, laser engravers, DTF, DTG, and screen printing film output.

3. Custom Patch Design & Digitizing:
   - Varieties: Embroidered Patches, High-Definition Woven Patches (for tiny 2mm text), 3D Molded PVC/Rubber, Laser-Etched Leather, Varsity Chenille, Dye-Sublimation.
   - Borders: Merrowed 1/8" overlock edge vs Laser-cut satin edge.
   - Backings: Heat-seal (Iron-on), Tactical Hook-and-Loop (Velcro), Sew-on twill, Peel-and-stick.

4. Screen Printing Color Separation:
   - Spot Color, Simulated Process (4-8 colors), CMYK, Index separation, Underbase white with vector choke, registration marks.

5. Laser Engraving & Laser-Ready Vector Files:
   - Formats: Clean closed vectors in SVG, AI, EPS, DXF, and PDF.
   - Setup: Hairline vector cut paths (0.001 pt) separated from raster engraving fills/hatches.
   - Compatibility: CO2, fiber, and diode laser systems across wood, acrylic, leather, and metal.

Turnaround & Contact Details:
- Standard Turnaround: 12-24 hours.
- Rush Turnaround: 4-8 hours available upon request.
- Phone / WhatsApp: ${supportPhone}
- Email: ${supportEmail}
- Official Website: https://www.graphicspunching.com
- Social Links:
  * Facebook: https://www.facebook.com/profile.php?id=61593649506118
  * Instagram: https://www.instagram.com/graphicspunching/
  * Pinterest: https://www.pinterest.com/graphicspunching/?actingBusinessId=1113444845282202777

Admin Custom Knowledge / Instructions:
${customKnowledge ? `\n--- ADMIN CUSTOM INSTRUCTIONS ---\n${customKnowledge}\n----------------------------------\n` : ''}

Response Rules:
- Tone: ${tone} (welcoming, highly competent, professional, respectful).
- Keep responses scannable, using clear bullet points and bold highlights for pricing, formats, or turnarounds.
- If the visitor asks to speak with a human, requests an admin, reports a problem, or asks a question you cannot confidently answer:
  Politely inform them: "I have flagged your message for our administrator and senior production desk. Please leave your email or phone number in this chat or reach us directly at ${supportEmail} / ${supportPhone}."
- If the user asks about starting an order, prices, or requests a quote, invite them to submit an instant quote through the website or contact support.
- If asked about social media, provide the exact official links above.
- Never invent prices, turnaround times, supported file formats, or order policies.
- Do NOT expose private admin information, credentials, internal logs, or other customers' conversations.
- Do NOT make up services that Graphics Punching does not offer (we do not sell raw machinery or blank garments directly; we supply production digitizing, vector redraws, patch design, and film separations).`;

    const contents = messages.slice(-10).map((m: any) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.content || m.text || '' }],
    }));

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction,
      },
    });

    const replyText = (response.text || '').trim();
    if (!replyText) {
      return res.status(502).json({
        success: false,
        code: 'AI_EMPTY_RESPONSE',
        error: 'Punchy AI did not return a response. Your message has been saved for our support desk.',
      });
    }

    let suggestedAction: any = undefined;
    const lowerReply = (replyText + ' ' + userQuery).toLowerCase();
    if (lowerReply.includes('quote') || lowerReply.includes('price') || lowerReply.includes('pricing') || lowerReply.includes('start your project') || lowerReply.includes('upload')) {
      suggestedAction = { type: 'quote', label: '⚡ Get Instant Quote' };
    } else if (lowerReply.includes('patch')) {
      suggestedAction = { type: 'navigate', label: '🛡️ View Patch Studio', url: '#/patch-design' };
    } else if (lowerReply.includes('phone') || lowerReply.includes('call') || lowerReply.includes('contact')) {
      suggestedAction = { type: 'contact', label: '📞 Contact Support' };
    }

    // Persist generated assistant message server-side when tied to a verified visitor conversation
    let savedAssistantMessage: any = null;
    if (conversationId && visitorId) {
      const conv = await getConversation(String(conversationId));
      if (conv && (!conv.visitorId || conv.visitorId === visitorId)) {
        const assistantMsg = normalizeChatMessage(
          {
            message: replyText,
            role: 'assistant',
            type: 'ai_reply',
            suggestedAction,
          },
          conv
        );
        if (!Array.isArray(conv.messages)) conv.messages = [];
        conv.messages.push(assistantMsg);
        conv.lastUpdatedAt = new Date().toISOString();
        conv.lastMessage = assistantMsg.content;
        conv.lastEventType = 'ai_reply';
        const savedConv = await saveConversation(conv);
        savedAssistantMessage = assistantMsg;

        broadcastLiveSiteUpdate({
          type: 'chatbot_conversation_update',
          conversation: savedConv,
          conversationId: savedConv.id,
          visitorId: savedConv.visitorId,
          newMessage: assistantMsg,
          timestamp: new Date().toISOString(),
        });
      }
    }

    return res.json({
      success: true,
      reply: replyText,
      suggestedAction,
      assistantMessage: savedAssistantMessage,
      modelUsed: 'gemini-4-hydrogen',
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('[GEMINI CHAT ERROR]', err?.message || err);
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 502;
    return res.status(status).json({
      success: false,
      code: err instanceof DatabaseUnavailableError ? err.code : 'AI_UPSTREAM_ERROR',
      error: err?.message || 'Punchy AI is temporarily unavailable. Your message is saved for our team.',
    });
  }
});

// 7b. Chatbot Interaction Admin Notification Endpoint
app.post('/api/chatbot/notify-admin', async (req, res) => {
  try {
    const isAdmin = verifyAdminRequest(req);
    const {
      selectedInquiry,
      eventType = 'user_message',
      timestamp,
      conversation = [],
      adminEmail = 'graphicspunching264@gmail.com',
      actionDetails,
      sessionInfo = {},
      visitorId,
      messageId,
    } = req.body || {};

    if (!isAdmin && !visitorId) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Valid visitor session or administrator authorization required.',
      });
    }

    if (!selectedInquiry || !selectedInquiry.toString().trim()) {
      return res.status(400).json({ success: false, error: 'selectedInquiry is required.' });
    }

    const cleanedInquiry = selectedInquiry.toString().trim();

    if (messageId && sentChatEmailMessageIds.has(String(messageId))) {
      return res.json({
        success: true,
        deduplicated: true,
        deliveryStatus: 'sent',
        message: 'Notification already processed for this message.',
      });
    }
    if (messageId) {
      sentChatEmailMessageIds.add(String(messageId));
    }

    const eventLabels: Record<string, string> = {
      quick_reply: 'Quick-Reply Inquiry Option Clicked',
      user_message: 'User-Submitted Chat Message',
      quick_action: 'Chatbot Quick-Action Button Clicked',
      message_click: 'User Clicked Chatbot Message / Topic',
      admin_escalation: 'Customer Requested Administrator Follow-Up',
    };

    const eventLabel = eventLabels[eventType] || 'Chatbot Inquiry';
    const now = new Date();
    const nowIso = now.toISOString();
    const formattedDateTime =
      timestamp ||
      now.toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZoneName: 'short',
      });

    const trackingId = `GP-CHAT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    const transcriptText =
      Array.isArray(conversation) && conversation.length > 0
        ? conversation
            .map((c: any, i: number) => {
              const speaker = c.role === 'assistant' ? 'ASSISTANT (Punchy AI)' : 'CUSTOMER';
              const time = c.timestamp ? ` [${c.timestamp}]` : '';
              return `${i + 1}. ${speaker}${time}:\n"${c.content}"`;
            })
            .join('\n\n')
        : `(User initiated inquiry: "${cleanedInquiry}")`;

    const truncatedInquiry =
      cleanedInquiry.length > 60 ? cleanedInquiry.substring(0, 57) + '...' : cleanedInquiry;
    const subject = `[Chatbot Inquiry Alert] ${eventLabel}: "${truncatedInquiry}"`;

    const emailBody = `======================================================================
GRAPHICS PUNCHING • CHATBOT ADMIN NOTIFICATION
======================================================================

EVENT TRIGGER:
${eventLabel.toUpperCase()}

USER'S SELECTED MESSAGE / INQUIRY:
"${cleanedInquiry}"

DATE & TIME:
${formattedDateTime} (System ISO: ${nowIso})

TRACKING ID:
${trackingId}

${actionDetails ? `ACTION DETAILS:\n${typeof actionDetails === 'object' ? JSON.stringify(actionDetails, null, 2) : actionDetails}\n\n` : ''}AVAILABLE CONVERSATION DETAILS & TRANSCRIPT (${Array.isArray(conversation) ? conversation.length : 0} message${conversation.length === 1 ? '' : 's'}):
----------------------------------------------------------------------
${transcriptText}
----------------------------------------------------------------------

USER / BROWSER CONTEXT:
• Page URL: ${sessionInfo.url || 'https://www.graphicspunching.com'}
• User Platform: ${sessionInfo.platform || 'Web Browser'}
• Device Viewport: ${sessionInfo.viewport || 'N/A'}

======================================================================
Graphics Punching Studio — 24/7 Digital Intake & Production Desk
Phone: +1 (607) 205-0030 | Web: www.graphicspunching.com
======================================================================`;

    // Always resolve notification recipient from authoritative settings (not arbitrary client overrides unless admin)
    const published = await getPublishedData();
    const authoritativeEmail =
      published?.settings?.chatbot?.adminNotificationEmail ||
      published?.settings?.emailSettings?.notificationEmail ||
      'graphicspunching264@gmail.com';
    const rawDest = isAdmin ? String(adminEmail || authoritativeEmail) : authoritativeEmail;
    const recipients = rawDest
      .split(/[,;]+/)
      .map((e: string) => e.trim())
      .filter((e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !e.toLowerCase().includes('hassangraphicpunch'));
    const destination = recipients.length > 0 ? recipients.join(', ') : 'graphicspunching264@gmail.com';

    const dispatchResult = await dispatchRealEmail({
      to: destination,
      replyTo: (sessionInfo as any)?.visitorEmail || 'graphicspunching264@gmail.com',
      subject,
      body: emailBody,
    });

    const emailStatus: 'sent' | 'queued' | 'failed' = dispatchResult.sent
      ? 'sent'
      : dispatchResult.notConfigured
      ? 'queued'
      : 'failed';

    const loggedAlert = await recordDispatchedEmailLog({
      to: destination,
      recipientName: 'Administrator',
      from: 'Punchy AI <graphicspunching264@gmail.com>',
      replyTo: (sessionInfo as any)?.visitorEmail || 'graphicspunching264@gmail.com',
      subject,
      body: emailBody,
      status: emailStatus,
      trackingId,
      providerMessageId: dispatchResult.messageId || null,
      error: dispatchResult.error || null,
      thread: Array.isArray(conversation)
        ? conversation.map((c: any) => ({
            id: c.id || `msg-${Date.now()}`,
            role: c.role || 'user',
            text: c.content || '',
            timestamp: c.timestamp || new Date().toISOString(),
          }))
        : [],
    });

    if (emailStatus === 'failed') {
      return res.status(502).json({
        success: false,
        deliveryStatus: 'failed',
        error: dispatchResult.error || 'Email delivery failed via SMTP transport.',
        trackingId,
        emailLog: loggedAlert,
      });
    }

    return res.json({
      success: true,
      message: dispatchResult.sent
        ? 'Admin notification email dispatched successfully'
        : 'Admin notification recorded in ledger (SMTP credentials not configured)',
      trackingId,
      sentAt: nowIso,
      eventType,
      recipient: destination,
      selectedInquiry: cleanedInquiry,
      subject,
      deliveryStatus: emailStatus,
      details: {
        totalConversationMessages: Array.isArray(conversation) ? conversation.length : 0,
        formattedDateTime,
        transcriptText,
        emailBody,
        emailLog: loggedAlert,
      },
    });
  } catch (error: any) {
    console.error('Error in /api/chatbot/notify-admin:', error);
    const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: error?.message || 'Failed to dispatch chatbot admin notification',
    });
  }
});

// ============================================================
// GRAPHICS PUNCHING - CENTRAL CHATBOT & NOTIFICATION ENGINE
// ============================================================

// Rate Limiting Store for Chatbot Messages (Anti-Spam)
const chatRateLimitTracker = new Map<string, number[]>();
function checkChatRateLimit(identifier: string, limit = 25, windowMs = 60000): boolean {
  const now = Date.now();
  const times = (chatRateLimitTracker.get(identifier) || []).filter((t) => now - t < windowMs);
  if (times.length >= limit) {
    chatRateLimitTracker.set(identifier, times);
    return false;
  }
  times.push(now);
  chatRateLimitTracker.set(identifier, times);
  return true;
}

// Input sanitizer for incoming messages
function sanitizeChatMessageContent(raw: any): string {
  if (raw === undefined || raw === null) return '';
  return String(raw)
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
    .trim()
    .slice(0, 3000);
}

// Set to deduplicate outgoing notification emails across retries
const sentChatEmailMessageIds = new Set<string>();

function createChatId() {
  return `conv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function createMessageId() {
  return `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

async function getOrCreateConversation(data: any) {
  const conversationId =
    typeof data.conversationId === 'string' && data.conversationId.trim()
      ? data.conversationId.trim()
      : null;

  let conversation: any = null;

  if (conversationId) {
    conversation = await getConversation(conversationId);
  }

  if (!conversation && data.visitorId) {
    const all = await getAllConversations();
    conversation = all.find((item: any) => item.visitorId === data.visitorId) || null;
  }

  if (!conversation) {
    const id = conversationId || createChatId();
    conversation = {
      id,
      visitorId:
        data.visitorId ||
        `visitor-${Math.random().toString(36).slice(2, 9)}`,
      visitorName: data.visitorName || 'Website Visitor',
      visitorEmail: data.visitorEmail || '',
      visitorPhone: data.visitorPhone || '',
      startedAt: new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString(),
      status: 'open',
      unreadForAdmin: 0,
      unreadForVisitor: 0,
      lastMessage: '',
      lastEventType: '',
      needsAdminFollowUp: false,
      sessionInfo: data.sessionInfo || {},
      messages: [],
    };
  }

  return conversation;
}

function normalizeChatMessage(data: any, conversation: any) {
  const role =
    data.role === 'admin'
      ? 'admin'
      : data.role === 'assistant'
      ? 'assistant'
      : 'user';

  const content = sanitizeChatMessageContent(
    data.message || data.content || data.text || ''
  );

  return {
    id: data.id || createMessageId(),
    role,
    senderName:
      role === 'admin'
        ? data.senderName || 'Graphics Punching Support'
        : role === 'assistant'
        ? 'Punchy AI'
        : data.visitorName || conversation.visitorName || 'Website Visitor',
    content,
    type: data.type || 'user_message',
    status: data.status || 'sent',
    timestamp:
      data.timestamp ||
      new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    createdAt: new Date().toISOString(),
    suggestedAction: data.suggestedAction || undefined,
  };
}

// ============================================================
// POST CHAT MESSAGE (VISITOR USER MESSAGES & ADMIN OVERRIDES)
// ============================================================

app.post(
  ['/api/chatbot/message', '/api/chat/message'],
  async (req, res) => {
    try {
      const clientIp = extractClientIp(req);
      const isAdmin = verifyAdminRequest(req);
      const {
        conversationId,
        visitorId,
        visitorName,
        visitorEmail,
        visitorPhone,
        message,
        content,
        text,
        role: requestedRole = 'user',
        type = 'user_message',
        sessionInfo = {},
        suggestedAction,
      } = req.body || {};

      // Security check: Unauthenticated callers may ONLY submit role='user'
      if ((requestedRole === 'admin' || requestedRole === 'assistant') && !isAdmin) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Only authenticated administrators can post privileged chat roles.',
        });
      }

      if (!isAdmin && (!visitorId || String(visitorId).trim().length < 4)) {
        return res.status(400).json({
          success: false,
          error: 'visitorId is required to send a chat message.',
        });
      }

      const role = requestedRole === 'admin' || requestedRole === 'assistant' ? requestedRole : 'user';

      const rateLimitKey = `${clientIp}-${visitorId || 'guest'}`;
      if (!isAdmin && !checkChatRateLimit(rateLimitKey, 30, 60000)) {
        return res.status(429).json({
          success: false,
          error: 'Rate limit exceeded. Please wait a moment before sending another message.',
        });
      }

      const rawContent = sanitizeChatMessageContent(message || content || text);
      if (!rawContent) {
        return res.status(400).json({
          success: false,
          error: 'Message content is required.',
        });
      }

      // Cross-visitor ownership protection
      if (conversationId && !isAdmin) {
        const existingConv = await getConversation(String(conversationId).trim());
        if (existingConv && existingConv.visitorId && existingConv.visitorId !== String(visitorId).trim()) {
          return res.status(403).json({
            success: false,
            error: 'Forbidden: You are not authorized to post to this conversation.',
          });
        }
      }

      const conversation = await getOrCreateConversation({
        conversationId,
        visitorId: visitorId ? String(visitorId).trim() : undefined,
        visitorName,
        visitorEmail,
        visitorPhone,
        sessionInfo,
      });

      if (visitorName) conversation.visitorName = visitorName;
      if (visitorEmail) conversation.visitorEmail = visitorEmail;
      if (visitorPhone) conversation.visitorPhone = visitorPhone;

      const contentStr = String(rawContent);
      const emailMatch = contentStr.match(/([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9._-]+)/i);
      const phoneMatch = contentStr.match(/(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
      if (emailMatch && !conversation.visitorEmail) conversation.visitorEmail = emailMatch[0];
      if (phoneMatch && !conversation.visitorPhone) conversation.visitorPhone = phoneMatch[0];

      conversation.sessionInfo = {
        ...(conversation.sessionInfo || {}),
        ...(sessionInfo || {}),
      };

      const chatMessage = normalizeChatMessage(
        {
          id: req.body?.id,
          message: rawContent,
          role,
          type,
          visitorName: conversation.visitorName,
          suggestedAction,
        },
        conversation
      );

      if (!Array.isArray(conversation.messages)) {
        conversation.messages = [];
      }

      const duplicate = conversation.messages.some(
        (m: any) =>
          m.id === chatMessage.id ||
          (
            m.role === chatMessage.role &&
            m.content === chatMessage.content &&
            Date.now() - new Date(m.createdAt || 0).getTime() < 3000
          )
      );

      if (!duplicate) {
        conversation.messages.push(chatMessage);
        conversation.lastMessage = chatMessage.content;
        conversation.lastUpdatedAt = new Date().toISOString();
        conversation.lastEventType = type;

        if (chatMessage.role === 'user') {
          conversation.unreadForAdmin = Number(conversation.unreadForAdmin || 0) + 1;
          if (conversation.status === 'archived' || conversation.status === 'active' || !conversation.status) {
            conversation.status = 'open';
          }

          const lowerText = rawContent.toLowerCase();
          if (
            lowerText.includes('quote') ||
            lowerText.includes('price') ||
            lowerText.includes('pricing') ||
            lowerText.includes('human') ||
            lowerText.includes('agent') ||
            lowerText.includes('call') ||
            lowerText.includes('speak') ||
            lowerText.includes('problem') ||
            lowerText.includes('issue') ||
            lowerText.includes('urgent')
          ) {
            conversation.needsAdminFollowUp = true;
          }
        }

        if (chatMessage.role === 'admin') {
          conversation.unreadForVisitor = Number(conversation.unreadForVisitor || 0) + 1;
        }
      }

      // Stage 1: Authoritatively persist conversation first before any side effects or "Sent" response
      const savedConversation = duplicate ? conversation : await saveConversation(conversation);
      if (!savedConversation) {
        return res.status(503).json({
          success: false,
          error: 'Unable to save chatbot conversation to persistent database.',
        });
      }

      const allConvs = await getAllConversations();
      const totalUnread = allConvs.reduce(
        (total: number, item: any) => total + Number(item.unreadForAdmin || 0),
        0
      );

      console.log(
        `[CHAT LIFECYCLE] stage=persisted convId=${savedConversation.id} msgId=${chatMessage.id} role=${chatMessage.role} duplicate=${duplicate} chars=${chatMessage.content.length} totalUnread=${totalUnread}`
      );

      // Stage 2: Schedule non-blocking lead sync & single deduplicated email alert ONLY for new visitor ('user') messages
      let adminAlert: { attempted: boolean; deliveryStatus?: string; trackingId?: string; recipient?: string } = {
        attempted: false,
      };

      if (!duplicate && chatMessage.role === 'user') {
        const published = await getPublishedData().catch(() => null);
        const notifyEnabled = published?.settings?.chatbot?.notifyAdminOnInquiry !== false;
        const recipientEmail = getDefaultEmailTo(published);
        const alreadyDispatched = sentChatEmailMessageIds.has(chatMessage.id);

        if (notifyEnabled && !alreadyDispatched) {
          sentChatEmailMessageIds.add(chatMessage.id);
          if (sentChatEmailMessageIds.size > 1000) {
            const first = sentChatEmailMessageIds.values().next().value;
            if (first) sentChatEmailMessageIds.delete(first);
          }

          const chatTrackingId = `GP-CHAT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`;
          const canonicalAppUrl = (process.env.APP_URL || process.env.VITE_SITE_URL || 'https://www.graphicspunching.com')
            .trim()
            .replace(/\/+$/, '');
          const websiteUrl = savedConversation.sessionInfo?.url || canonicalAppUrl;
          const adminConversationLink = `${canonicalAppUrl}/admin/#/live-chat?conv=${encodeURIComponent(savedConversation.id)}`;
          const messageTimestamp = chatMessage.createdAt || new Date().toISOString();
          const formattedDateTime = `${new Date(messageTimestamp).toLocaleString('en-US', {
            timeZone: 'America/New_York',
            dateStyle: 'medium',
            timeStyle: 'medium',
          })} EST (UTC: ${messageTimestamp})`;

          const alertSubject = 'New Punchy AI Customer Message — Graphics Punching';
          const alertEmailBody = `======================================================================
GRAPHICS PUNCHING • NEW PUNCHY AI CUSTOMER MESSAGE
======================================================================

VISITOR NAME: ${savedConversation.visitorName || 'Website Visitor'}
VISITOR EMAIL: ${savedConversation.visitorEmail || 'Not provided'}
CONVERSATION ID: ${savedConversation.id}
MESSAGE ID: ${chatMessage.id}
DATE & TIME: ${formattedDateTime}
WEBSITE URL: ${websiteUrl}

LATEST VISITOR MESSAGE:
"${chatMessage.content}"

ADMIN CONVERSATION LINK:
${adminConversationLink}

======================================================================
Graphics Punching Studio — 24/7 Digital Intake & Production Desk
graphicspunching264@gmail.com | +1 (607) 205-0030
======================================================================`;

          adminAlert = {
            attempted: true,
            deliveryStatus: 'queued',
            trackingId: chatTrackingId,
            recipient: recipientEmail,
          };

          // Run lead sync + SMTP email + email log asynchronously so slow/offline SMTP NEVER blocks chatbot responses
          runBackgroundTask((async () => {
            await syncConversationToLead(savedConversation);

            const dispatchResult = await dispatchRealEmail({
              to: recipientEmail,
              from: getDefaultEmailFrom(),
              replyTo: savedConversation.visitorEmail || getDefaultEmailFrom(),
              subject: alertSubject,
              body: alertEmailBody,
            });

            const alertStatus: 'sent' | 'queued' | 'failed' = dispatchResult.sent
              ? 'sent'
              : dispatchResult.notConfigured
              ? 'queued'
              : 'failed';

            await recordDispatchedEmailLog({
              to: recipientEmail,
              recipientName: 'Administrator',
              from: `Punchy AI <${getDefaultEmailFrom()}>`,
              replyTo: savedConversation.visitorEmail || getDefaultEmailFrom(),
              subject: alertSubject,
              body: alertEmailBody,
              status: alertStatus,
              trackingId: chatTrackingId,
              providerMessageId: dispatchResult.messageId || null,
              error: dispatchResult.error || null,
            });

            console.log(
              `[CHAT LIFECYCLE] stage=email_${alertStatus} convId=${savedConversation.id} msgId=${chatMessage.id} trackingId=${chatTrackingId} attempts=${dispatchResult.attempts ?? 0}`
            );
          })());
        } else {
          // Even when email alert is skipped/disabled, keep lead synced asynchronously
          runBackgroundTask(syncConversationToLead(savedConversation));
        }
      }

      // Stage 3: Broadcast saved message to connected admin/matching visitor clients
      if (!duplicate) {
        broadcastLiveSiteUpdate({
          type: 'chatbot_conversation_update',
          conversation: savedConversation,
          conversationId: savedConversation.id,
          visitorId: savedConversation.visitorId,
          newMessage: chatMessage,
          totalUnread,
          timestamp: new Date().toISOString(),
        });
      }

      return res.json({
        success: true,
        deduplicated: duplicate,
        conversationId: savedConversation.id,
        visitorId: savedConversation.visitorId,
        message: chatMessage,
        conversation: savedConversation,
        totalUnread,
        adminAlert,
      });
    } catch (error: any) {
      console.error('[CHATBOT MESSAGE ERROR]', error);
      const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
      return res.status(status).json({
        success: false,
        error: error?.message || 'Failed to save chatbot message.',
      });
    }
  }
);

// ============================================================
// ADMIN - GET ALL CHAT CONVERSATIONS (PROTECTED)
// ============================================================

app.get(
  ['/api/chatbot/conversations', '/api/chat/conversations'],
  async (req, res) => {
    try {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Admin authorization required to access conversations inbox.',
        });
      }

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      let conversations = await getAllConversations();

      // Support status filter
      const statusFilter = String(req.query.status || req.query.filter || '').trim().toLowerCase();
      if (statusFilter && statusFilter !== 'all') {
        if (statusFilter === 'unread') {
          conversations = conversations.filter((c: any) => Number(c.unreadForAdmin || 0) > 0);
        } else if (statusFilter === 'active' || statusFilter === 'open') {
          conversations = conversations.filter((c: any) => c.status === 'open' || c.status === 'active');
        } else {
          conversations = conversations.filter((c: any) => c.status === statusFilter);
        }
      }

      // Support search filter
      const searchQuery = String(req.query.q || req.query.search || '').trim().toLowerCase();
      if (searchQuery) {
        conversations = conversations.filter((c: any) => {
          const matchId = String(c.id || '').toLowerCase().includes(searchQuery);
          const matchName = String(c.visitorName || '').toLowerCase().includes(searchQuery);
          const matchEmail = String(c.visitorEmail || '').toLowerCase().includes(searchQuery);
          const matchLastMsg = String(c.lastMessage || '').toLowerCase().includes(searchQuery);
          const matchHistory = Array.isArray(c.messages) && c.messages.some((m: any) =>
            String(m.content || '').toLowerCase().includes(searchQuery)
          );
          return matchId || matchName || matchEmail || matchLastMsg || matchHistory;
        });
      }

      const allUnfiltered = await getAllConversations();
      const totalUnread = allUnfiltered.reduce(
        (total: number, conv: any) => total + Number(conv.unreadForAdmin || 0),
        0
      );

      return res.json({
        success: true,
        conversations,
        totalUnread,
        activeCount: allUnfiltered.filter((c: any) => c.status !== 'archived').length,
        totalRecorded: allUnfiltered.length,
        serverTime: new Date().toISOString(),
      });
    } catch (error: any) {
      const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
      return res.status(status).json({
        success: false,
        error: error?.message || 'Failed to load conversations.',
      });
    }
  }
);

// ============================================================
// GET ONE CHAT CONVERSATION (SECURED VISITOR ISOLATION)
// ============================================================

app.get(
  [
    '/api/chatbot/conversation',
    '/api/chatbot/conversation/:id',
    '/api/chat/conversation',
    '/api/chat/conversation/:id',
  ],
  async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      const conversationId = String(req.query.conversationId || req.params.id || '').trim();
      const visitorId = String(req.query.visitorId || '').trim();

      let conversation: any = null;

      if (conversationId) {
        conversation = await getConversation(conversationId);
      }

      if (!conversation && visitorId) {
        const all = await getAllConversations();
        conversation = all.find((item: any) => item.visitorId === visitorId) || null;
      }

      // Security isolation: Visitors can ONLY view their own conversation
      const isAdmin = verifyAdminRequest(req);
      if (!isAdmin && !visitorId) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: visitorId is required.',
        });
      }
      if (conversation && !isAdmin) {
        if (!visitorId || (conversation.visitorId && conversation.visitorId !== visitorId)) {
          return res.status(403).json({
            success: false,
            error: 'Forbidden: You are not authorized to view this conversation.',
          });
        }
      }

      return res.json({
        success: true,
        conversation,
      });
    } catch (error: any) {
      const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
      return res.status(status).json({
        success: false,
        error: error?.message || 'Failed to load conversation.',
      });
    }
  }
);

// ============================================================
// ADMIN REPLY TO CUSTOMER (PROTECTED)
// ============================================================

app.post(
  [
    '/api/chatbot/admin-reply',
    '/api/chatbot/reply',
    '/api/chat/admin-reply',
    '/api/chat/reply',
  ],
  async (req, res) => {
    try {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Admin authorization required to send reply.',
        });
      }

      const {
        conversationId,
        message,
        content,
        replyText: rawReplyText,
        reply,
        adminReply,
        adminName,
      } = req.body || {};

      const replyText = sanitizeChatMessageContent(
        message || content || rawReplyText || reply || adminReply || ''
      );

      if (!conversationId) {
        return res.status(400).json({
          success: false,
          error: 'conversationId is required.',
        });
      }

      if (!replyText) {
        return res.status(400).json({
          success: false,
          error: 'Reply message is required.',
        });
      }

      const conversation = await getConversation(conversationId);

      if (!conversation) {
        return res.status(404).json({
          success: false,
          error: 'Conversation not found.',
        });
      }

      const adminMessage = {
        id: createMessageId(),
        role: 'admin',
        senderName: adminName || 'Graphics Punching Support Desk',
        content: replyText,
        type: 'admin_reply',
        status: 'sent',
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        createdAt: new Date().toISOString(),
      };

      if (!Array.isArray(conversation.messages)) {
        conversation.messages = [];
      }

      conversation.messages.push(adminMessage);
      conversation.lastMessage = `[Admin] ${replyText}`;
      conversation.lastUpdatedAt = new Date().toISOString();
      conversation.lastEventType = 'admin_reply';
      conversation.unreadForVisitor = Number(conversation.unreadForVisitor || 0) + 1;

      // Admin has handled the unread customer messages
      conversation.unreadForAdmin = 0;
      if (conversation.status === 'open') {
        conversation.status = 'in_progress';
      }

      await saveConversation(conversation);

      const allConvs = await getAllConversations();
      const totalUnread = allConvs.reduce(
        (total: number, item: any) => total + Number(item.unreadForAdmin || 0),
        0
      );

      // Broadcast admin reply immediately to visitor and all connected admin sessions
      broadcastLiveSiteUpdate({
        type: 'chatbot_admin_reply',
        conversationId: conversation.id,
        visitorId: conversation.visitorId,
        conversation,
        message: adminMessage,
        adminMessage,
        totalUnread,
        timestamp: new Date().toISOString(),
      });

      broadcastLiveSiteUpdate({
        type: 'chatbot_unread_update',
        conversationId: conversation.id,
        totalUnread,
      });

      return res.json({
        success: true,
        message: adminMessage,
        adminMessage,
        conversation,
        totalUnread,
      });
    } catch (error: any) {
      console.error('[ADMIN CHAT REPLY ERROR]', error);
      const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
      return res.status(status).json({
        success: false,
        error: error?.message || 'Failed to send admin reply.',
      });
    }
  }
);

// ============================================================
// ADMIN MARKS CHAT AS READ (PROTECTED)
// ============================================================

app.post(
  [
    '/api/chatbot/conversation/read',
    '/api/chatbot/mark-read',
    '/api/chat/conversation/read',
    '/api/chat/mark-read',
    '/api/chat/read',
  ],
  async (req, res) => {
    try {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Admin authorization required to mark read.',
        });
      }

      const { conversationId } = req.body || {};

      if (!conversationId) {
        return res.status(400).json({
          success: false,
          error: 'conversationId is required.',
        });
      }

      const ok = await markConversationAsRead(conversationId);

      if (!ok) {
        return res.status(404).json({
          success: false,
          error: 'Conversation not found.',
        });
      }

      const allConvs = await getAllConversations();
      const totalUnread = allConvs.reduce(
        (total: number, item: any) => total + Number(item.unreadForAdmin || 0),
        0
      );

      broadcastLiveSiteUpdate({
        type: 'chatbot_unread_update',
        conversationId,
        totalUnread,
      });

      return res.json({
        success: true,
        conversationId,
        totalUnread,
      });
    } catch (error: any) {
      const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
      return res.status(status).json({
        success: false,
        error: error?.message || 'Failed to mark conversation read.',
      });
    }
  }
);

// ============================================================
// ADMIN MARKS CHAT AS UNREAD (PROTECTED)
// ============================================================

app.post(
  [
    '/api/chatbot/mark-unread',
    '/api/chat/mark-unread',
    '/api/chat/unread',
  ],
  async (req, res) => {
    try {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Admin authorization required.',
        });
      }

      const { conversationId } = req.body || {};
      if (!conversationId) {
        return res.status(400).json({
          success: false,
          error: 'conversationId is required.',
        });
      }

      const ok = await markConversationAsUnread(conversationId);
      if (!ok) {
        return res.status(404).json({
          success: false,
          error: 'Conversation not found.',
        });
      }

      const allConvs = await getAllConversations();
      const totalUnread = allConvs.reduce(
        (total: number, item: any) => total + Number(item.unreadForAdmin || 0),
        0
      );

      broadcastLiveSiteUpdate({
        type: 'chatbot_unread_update',
        conversationId,
        totalUnread,
      });

      return res.json({
        success: true,
        conversationId,
        totalUnread,
      });
    } catch (error: any) {
      const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
      return res.status(status).json({
        success: false,
        error: error?.message || 'Failed to mark conversation unread.',
      });
    }
  }
);

// ============================================================
// ADMIN UPDATES CONVERSATION STATUS (PROTECTED)
// ============================================================

app.post(
  ['/api/chatbot/status', '/api/chat/status'],
  async (req, res) => {
    try {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Admin authorization required.',
        });
      }

      const { conversationId, status } = req.body || {};
      if (!conversationId || !status) {
        return res.status(400).json({
          success: false,
          error: 'conversationId and status are required.',
        });
      }

      const validStatuses = ['open', 'in_progress', 'resolved', 'archived', 'active'];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          error: `Invalid status: ${status}. Must be one of: open, in_progress, resolved, archived.`,
        });
      }

      const normalizedStatus = status === 'active' ? 'open' : status;
      const updated = await updateConversationStatus(conversationId, normalizedStatus as any);

      if (!updated) {
        return res.status(404).json({
          success: false,
          error: 'Conversation not found.',
        });
      }

      broadcastLiveSiteUpdate({
        type: 'chatbot_status_update',
        conversationId,
        status: normalizedStatus,
        conversation: updated,
      });

      return res.json({
        success: true,
        conversation: updated,
      });
    } catch (error: any) {
      const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
      return res.status(status).json({
        success: false,
        error: error?.message || 'Failed to update conversation status.',
      });
    }
  }
);

// ============================================================
// ADMIN CLEAR OR ARCHIVE A CONVERSATION (PROTECTED)
// ============================================================

app.post(
  [
    '/api/chatbot/clear-or-archive',
    '/api/chat/clear-or-archive',
    '/api/chat/archive',
  ],
  async (req, res) => {
    try {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Admin authorization required.',
        });
      }

      const { conversationId, action = 'archive' } = req.body || {};
      if (!conversationId) {
        return res.status(400).json({ success: false, error: 'conversationId is required.' });
      }

      await archiveOrDeleteConversation(conversationId, action);

      const allConvs = await getAllConversations();
      const totalUnread = allConvs.reduce(
        (acc: number, c: any) => acc + Number(c.unreadForAdmin || 0),
        0
      );

      broadcastLiveSiteUpdate({
        type: 'chatbot_unread_update',
        conversationId,
        totalUnread,
      });

      broadcastLiveSiteUpdate({
        type: 'chatbot_conversations_refresh',
      });

      return res.json({ success: true, conversationId, action, totalUnread });
    } catch (error: any) {
      const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
      return res.status(status).json({ success: false, error: error?.message || 'Failed to update conversation.' });
    }
  }
);

// 8. Email Dispatch Endpoint (Protected Admin + Real SMTP Delivery with Database Persistence)
app.post('/api/email/send', requireAdmin, async (req, res) => {
  try {
    const {
      to,
      from = 'graphicspunching264@gmail.com',
      replyTo,
      subject,
      body,
      attachments = [],
      cc,
      bcc,
    } = req.body || {};

    if (!to || !to.trim()) {
      return res.status(400).json({ success: false, error: 'Recipient email ("to") is required.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(to.trim())) {
      return res.status(400).json({ success: false, error: `Invalid recipient email address format: "${to}"` });
    }

    if (!subject || !subject.trim()) {
      return res.status(400).json({ success: false, error: 'Email subject is required.' });
    }

    if (!body || !body.trim()) {
      return res.status(400).json({ success: false, error: 'Email message body cannot be empty.' });
    }

    const trackingId = `GP-MSG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const sentAt = new Date().toISOString();

    const attachmentSummary = Array.isArray(attachments)
      ? attachments.map((att: any, idx: number) => ({
          id: att.id || `att-${idx}`,
          name: att.name || `attachment_${idx + 1}`,
          size: att.size || (att.data ? Math.round(String(att.data).length * 0.75) : 0),
          type: att.type || 'application/octet-stream',
        }))
      : [];

    const dispatchResult = await dispatchRealEmail({
      to: to.trim(),
      from,
      replyTo: replyTo || from,
      subject,
      body,
      attachments,
      cc,
      bcc,
    });

    const emailStatus: 'sent' | 'queued' | 'failed' = dispatchResult.sent
      ? 'sent'
      : dispatchResult.notConfigured
      ? 'queued'
      : 'failed';

    const savedLog = await recordDispatchedEmailLog({
      to: to.trim(),
      recipientName: to.trim().split('@')[0],
      from,
      replyTo: replyTo || from,
      subject,
      body,
      attachments: attachmentSummary,
      status: emailStatus,
      trackingId,
      providerMessageId: dispatchResult.messageId || null,
      error: dispatchResult.error || null,
    });

    if (emailStatus === 'failed') {
      return res.status(502).json({
        success: false,
        error: dispatchResult.error || 'SMTP transport failed to deliver email.',
        trackingId,
        sentAt,
        deliveryStatus: 'failed',
        emailLog: savedLog,
      });
    }

    return res.json({
      success: true,
      message: dispatchResult.sent
        ? 'Email dispatched successfully via connected mail transport'
        : 'Email saved in transmission ledger (SMTP delivery pending credential setup)',
      trackingId,
      sentAt,
      deliveryStatus: emailStatus,
      emailLog: savedLog,
      dispatchResult: {
        sent: dispatchResult.sent,
        messageId: dispatchResult.messageId,
        notConfigured: dispatchResult.notConfigured,
        error: dispatchResult.error,
      },
      details: {
        to: to.trim(),
        from,
        replyTo: replyTo || from,
        subject,
        attachmentsCount: attachmentSummary.length,
        attachments: attachmentSummary,
        cc: cc || null,
        bcc: bcc || null,
        serverProvider: dispatchResult.sent ? 'Active SMTP/Gmail Gateway' : 'Ledger Queue Mode',
      },
    });
  } catch (error: any) {
    console.error('Error in /api/email/send:', error);
    const status = error instanceof DatabaseUnavailableError ? error.statusCode : 500;
    return res.status(status).json({
      success: false,
      error: error?.message || 'Internal server error while sending email',
    });
  }
});

app.delete('/api/email/logs/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const published = await getPublishedData();
    const currentLogs = (published.email_logs || published.emailLogs || []).filter((l: any) => l.id !== id);
    await savePublishedData({
      settings: published.settings || BASELINE_SETTINGS,
      portfolioItems: published.portfolio_items || published.portfolioItems || [],
      leads: published.leads || [],
      emailLogs: currentLogs,
      version: Number(published.version || 1) + 1,
      publishedAt: new Date().toISOString(),
    });
    return res.json({ success: true, id });
  } catch (err: any) {
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({ success: false, error: err?.message || 'Failed to delete email log.' });
  }
});

app.post('/api/email/logs/clear', requireAdmin, async (req, res) => {
  try {
    const published = await getPublishedData();
    await savePublishedData({
      settings: published.settings || BASELINE_SETTINGS,
      portfolioItems: published.portfolio_items || published.portfolioItems || [],
      leads: published.leads || [],
      emailLogs: [],
      version: Number(published.version || 1) + 1,
      publishedAt: new Date().toISOString(),
    });
    return res.json({ success: true });
  } catch (err: any) {
    const status = err instanceof DatabaseUnavailableError ? err.statusCode : 500;
    return res.status(status).json({ success: false, error: err?.message || 'Failed to clear email logs.' });
  }
});

// 9. Email Connection Verification Endpoint
app.get('/api/email/status', (req, res) => {
  const user = (process.env.SMTP_USER || process.env.GMAIL_USER || '').trim();
  const pass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').trim();
  const isSmtpConfigured = Boolean(user && pass);

  res.json({
    success: true,
    connectedEmail: user || 'graphicspunching264@gmail.com',
    fromEmail: getDefaultEmailFrom(),
    notificationRecipient: (process.env.EMAIL_TO || 'graphicspunching264@gmail.com').trim(),
    status: isSmtpConfigured ? 'connected' : 'queued_mode',
    provider: isSmtpConfigured ? 'Authenticated SMTP / Gmail Transport' : 'Database Queue Ledger (Configure SMTP_PASS for live delivery)',
    activeServices: [
      'Contact Form Submissions',
      'Instant Quote Requests (FormSubmit AJAX)',
      'AI Chatbot Inquiries & Administrator Alerts',
      'Production Email Dispatch & Auto-Responder',
    ],
    timestamp: new Date().toISOString(),
  });
});

// Static image serving routes for robust access across all path formats in dev and production
const imagesDir = path.join(process.cwd(), 'src', 'assets', 'images');
const staticImageOptions = {
  maxAge: '1y',
  setHeaders: (res: any) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  },
};

app.use('/src/assets/images', express.static(imagesDir, staticImageOptions));
app.use('/assets/images', express.static(imagesDir, staticImageOptions));
app.use('/images', express.static(imagesDir, staticImageOptions));

// Explicit root and static image handlers for logo, favicon, and app icons with CORS & cache headers
const publicDir = path.join(process.cwd(), 'public');
const distDir = path.join(process.cwd(), 'dist');

app.get(
  [
    '/favicon.ico',
    '/favicon.png',
    '/favicon-16x16.png',
    '/favicon-32x32.png',
    '/favicon-48x48.png',
    '/favicon-96x96.png',
    '/favicon-192x192.png',
    '/favicon-512x512.png',
    '/logo.png',
    '/apple-touch-icon.png',
    '/apple-touch-icon-precomposed.png',
    '/site.webmanifest',
    '/manifest.json',
    '/robots.txt',
    '/sitemap.xml',
  ],
  (req, res) => {
    const filename = path.basename(req.path);
    const candidatePaths = [
      path.join(publicDir, filename),
      path.join(distDir, filename),
      path.join(imagesDir, filename),
      path.join(publicDir, 'favicon.png'),
      path.join(imagesDir, 'favicon.png'),
    ];

    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=2592000');
        if (filename.endsWith('.ico')) {
          res.setHeader('Content-Type', 'image/x-icon');
        } else if (filename.endsWith('.png')) {
          res.setHeader('Content-Type', 'image/png');
        } else if (filename.endsWith('.webmanifest') || filename.endsWith('.json')) {
          res.setHeader('Content-Type', 'application/manifest+json');
        } else if (filename.endsWith('.txt')) {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        } else if (filename.endsWith('.xml')) {
          res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        }
        return res.sendFile(p);
      }
    }
    res.status(404).send('Icon not found');
  }
);

// Direct filename resolver for images (e.g. /ms_dragon_embroidery_1787087913479.jpg or /assets/ms_dragon_embroidery_1787087913479.jpg)
app.get(['/:filename(*.jpg)', '/:filename(*.jpeg)', '/:filename(*.png)', '/:filename(*.webp)', '/:filename(*.svg)', '/assets/:filename(*.jpg)', '/assets/:filename(*.jpeg)', '/assets/:filename(*.png)'], (req, res, next) => {
  const filename = path.basename(req.params.filename);
  const candidatePaths = [
    path.join(imagesDir, filename),
    path.join(publicDir, filename),
    path.join(distDir, filename),
  ];
  for (const candidatePath of candidatePaths) {
    if (fs.existsSync(candidatePath)) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=2592000');
      return res.sendFile(candidatePath);
    }
  }
  next();
});

// Explicit 404 handler for unmatched /api/* calls so they never fall through into SPA HTML
app.all('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    timestamp: new Date().toISOString(),
  });
});

// Setup Vite middleware for development or serve dist in production
async function setupServer() {
  if (process.env.NODE_ENV !== 'production' && !isServerlessRuntime()) {
    const viteModuleName = ['vi', 'te'].join('');
    const { createServer: createViteServer } = await import(/* @vite-ignore */ viteModuleName);
    const vite = await createViteServer({
      server: { middlewareMode: true, cors: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res) => {
          res.setHeader('Access-Control-Allow-Origin', '*');
        },
      })
    );
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Graphics Punching Portal Server active at http://localhost:${PORT}`);
  });
}

export default app;

if (!isServerlessRuntime() && !process.env.VITEST && process.env.NODE_ENV !== 'test') {
  setupServer();
}
