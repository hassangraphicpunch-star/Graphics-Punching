import React, { useState, useEffect, lazy, Suspense } from 'react';
import { TopContactBar } from './components/TopContactBar';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { SEOHead } from './components/SEOHead';
import { AdminSettingsProvider, useWebsiteSettings } from './context/AdminSettingsContext';
import { Eye, ArrowLeft } from 'lucide-react';

// Eagerly load Home page for instant initial render
import { HomePage } from './pages/HomePage';

// Lazy-load secondary pages, admin portal, quote modal, and chatbot to slash initial bundle size
const QuoteModal = lazy(() => import('./components/QuoteModal').then((m) => ({ default: m.QuoteModal })));
const AIChatbot = lazy(() => import('./components/AIChatbot').then((m) => ({ default: m.AIChatbot })));
const AdminPortal = lazy(() => import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal })));
const ServicesPage = lazy(() => import('./pages/ServicesPage').then((m) => ({ default: m.ServicesPage })));
const PricingPage = lazy(() => import('./pages/PricingPage').then((m) => ({ default: m.PricingPage })));
const PortfolioPage = lazy(() => import('./pages/PortfolioPage').then((m) => ({ default: m.PortfolioPage })));
const VectorFilesPage = lazy(() => import('./pages/VectorFilesPage').then((m) => ({ default: m.VectorFilesPage })));
const EmbroideryFilesPage = lazy(() => import('./pages/EmbroideryFilesPage').then((m) => ({ default: m.EmbroideryFilesPage })));
const ScreenPrintingFilesPage = lazy(() => import('./pages/ScreenPrintingFilesPage').then((m) => ({ default: m.ScreenPrintingFilesPage })));
const PatchDesignPage = lazy(() => import('./pages/PatchDesignPage').then((m) => ({ default: m.PatchDesignPage })));
const PatchFilesPage = lazy(() => import('./pages/PatchFilesPage').then((m) => ({ default: m.PatchFilesPage })));
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const HowItWorksPage = lazy(() => import('./pages/HowItWorksPage').then((m) => ({ default: m.HowItWorksPage })));
const TestimonialsPage = lazy(() => import('./pages/TestimonialsPage').then((m) => ({ default: m.TestimonialsPage })));
const FAQPage = lazy(() => import('./pages/FAQPage').then((m) => ({ default: m.FAQPage })));
const ContactPage = lazy(() => import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })));

function resolveRouteFromUrl(): string {
  if (typeof window === 'undefined') return 'home';

  // Strip query parameters when resolving the top-level route so deep links like
  // /admin/#/live-chat?conv=... or #/admin?conv=... resolve reliably.
  const rawHash = window.location.hash
    .replace(/^#\/?/, '')
    .split('?')[0]
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()
    .trim();
  const rawPath = window.location.pathname
    .split('?')[0]
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()
    .trim();

  const adminAliases = [
    'admin',
    'live-chat',
    'chat',
    'inbox',
    'settings',
    'email-chatbot',
    'admin-portal',
    'dashboard',
    'login',
  ];

  if (
    adminAliases.includes(rawHash) ||
    rawHash.startsWith('admin/') ||
    adminAliases.includes(rawPath) ||
    rawPath.startsWith('admin/')
  ) {
    return 'admin';
  }

  const candidate = rawHash || rawPath;

  if (!candidate || candidate === 'home') {
    return 'home';
  }

  const validPages = [
    'services',
    'pricing',
    'portfolio',
    'vector-files',
    'embroidery-files',
    'screen-printing-files',
    'patch-files',
    'patch-design',
    'about',
    'how-it-works',
    'testimonials',
    'faq',
    'contact',
    'admin',
  ];

  if (validPages.includes(candidate)) {
    return candidate;
  }

  // Common aliases
  if (candidate === 'pricing-schedule') return 'pricing';
  if (['portfolio-vector', 'vector', 'vectors', 'vector-art', 'vector-artwork'].includes(candidate)) return 'vector-files';
  if (['portfolio-embroidery', 'embroidery', 'embroidery-digitizing', 'digitizing'].includes(candidate)) return 'embroidery-files';
  if (['portfolio-screen-printing', 'screen-printing', 'screen-print', 'color-separations'].includes(candidate)) return 'screen-printing-files';
  if (['portfolio-patch', 'patch-files', 'patch-portfolio', 'patches-only', 'patch-files-only', 'patch-file'].includes(candidate)) return 'patch-files';
  if (['patch', 'patches', 'custom-patches', 'custom-patch'].includes(candidate)) return 'patch-files';

  return 'home';
}

function MainAppContent() {
  const { previewMode, togglePreviewMode, isAdminAuthenticated, settings } = useWebsiteSettings();
  const [currentPage, setCurrentPage] = useState<string>(resolveRouteFromUrl());

  // Global Quote Modal State
  const [isQuoteModalOpen, setIsQuoteModalOpen] = useState(false);
  const [modalService, setModalService] = useState('vector-artwork');
  const [modalTier, setModalTier] = useState('simple-vector');
  const [modalItem, setModalItem] = useState('');

  // Sync state with URL hash and pathname (supports direct URL access & browser back/forward)
  useEffect(() => {
    const syncRoute = () => {
      const page = resolveRouteFromUrl();
      setCurrentPage(page);
      window.scrollTo({ top: 0, behavior: 'instant' });
    };

    syncRoute();
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  const navigateTo = (page: string) => {
    const targetHash = page === 'home' ? '#/' : `#/${page}`;
    const targetPath = page === 'home' ? '/' : `/${page}`;

    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    try {
      window.history.pushState(null, '', targetPath);
    } catch {}

    const resolved = [
      'services',
      'pricing',
      'portfolio',
      'vector-files',
      'embroidery-files',
      'screen-printing-files',
      'patch-files',
      'patch-design',
      'about',
      'how-it-works',
      'testimonials',
      'faq',
      'contact',
      'admin',
    ].includes(page)
      ? page
      : resolveRouteFromUrl();

    setCurrentPage(resolved);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openQuoteModal = (serviceId: string = 'vector-artwork', tierId: string = '', itemTitle: string = '') => {
    setModalService(serviceId);
    setModalTier(tierId);
    setModalItem(itemTitle);
    setIsQuoteModalOpen(true);
  };

  const closeQuoteModal = () => {
    setIsQuoteModalOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#050505] text-slate-900 flex flex-col font-sans selection:bg-[#FFC400] selection:text-black">
      {/* Dynamic SEO Meta Tag & Canonical URL Handler */}
      <SEOHead page={currentPage} />

      {/* Admin Preview Mode Floating Banner */}
      {isAdminAuthenticated && previewMode && currentPage !== 'admin' && (
        <div className="bg-[#FFC400] text-black px-4 py-2 text-xs font-black uppercase tracking-wider flex items-center justify-between sticky top-0 z-50 shadow-md">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4" />
            <span>Website Changes Live Preview Mode Active</span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="#/admin"
              className="bg-black text-[#FFC400] px-3 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 hover:bg-zinc-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Admin Portal</span>
            </a>
            <button
              type="button"
              onClick={togglePreviewMode}
              className="bg-black/10 hover:bg-black/20 text-black px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* ADMIN PORTAL VIEW */}
      {currentPage === 'admin' ? (
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#050505] flex items-center justify-center text-zinc-400 text-sm font-semibold">
              Loading Admin Portal...
            </div>
          }
        >
          <AdminPortal />
        </Suspense>
      ) : (
        <>
          {/* 1. TOP CONTACT BAR */}
          <TopContactBar />

          {/* 2. MAIN HEADER & MULTI-PAGE NAVIGATION */}
          <Navbar
            currentPage={currentPage}
            onNavigate={navigateTo}
            onOpenQuoteModal={() => openQuoteModal('vector-artwork', 'simple-vector')}
          />

          {/* 3. DEDICATED INDEPENDENT PAGE VIEW */}
          <main className="flex-1">
            <Suspense
              fallback={
                <div className="min-h-[60vh] bg-[#050505] flex items-center justify-center text-zinc-400 text-sm">
                  Loading...
                </div>
              }
            >
            {currentPage === 'home' && (
              <HomePage
                onNavigate={navigateTo}
                onOpenQuoteModal={openQuoteModal}
              />
            )}

            {currentPage === 'services' && (
              <ServicesPage
                onOpenQuoteModal={openQuoteModal}
                onSelectServiceForQuote={openQuoteModal}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'pricing' && (
              <PricingPage
                onOpenQuoteModal={openQuoteModal}
                onSelectTierForQuote={(tierName) => openQuoteModal('vector-artwork', '', tierName)}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'portfolio' && (
              <PortfolioPage
                onOpenQuoteModalWithItem={(itemTitle) => openQuoteModal('screen-printing', '', itemTitle)}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'vector-files' && (
              <VectorFilesPage
                onOpenQuoteModal={openQuoteModal}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'embroidery-files' && (
              <EmbroideryFilesPage
                onOpenQuoteModal={openQuoteModal}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'screen-printing-files' && (
              <ScreenPrintingFilesPage
                onOpenQuoteModal={openQuoteModal}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'patch-files' && (
              <PatchFilesPage
                onOpenQuoteModal={openQuoteModal}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'patch-design' && (
              <PatchDesignPage
                onOpenQuoteModal={openQuoteModal}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'about' && (
              <AboutPage
                onOpenQuoteModal={() => openQuoteModal('vector-artwork', 'simple-vector')}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'how-it-works' && (
              <HowItWorksPage
                onOpenQuoteModal={() => openQuoteModal('vector-artwork', 'simple-vector')}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'testimonials' && (
              <TestimonialsPage
                onOpenQuoteModal={() => openQuoteModal('vector-artwork', 'simple-vector')}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'faq' && (
              <FAQPage
                onOpenQuoteModal={() => openQuoteModal('vector-artwork', 'simple-vector')}
                onNavigate={navigateTo}
              />
            )}

            {currentPage === 'contact' && (
              <ContactPage />
            )}
            </Suspense>
          </main>

          {/* 4. FOOTER WITH COMPLETE PAGE DIRECTORY */}
          <Footer onNavigate={navigateTo} />
        </>
      )}

      {/* 5. GLOBAL CUSTOM QUOTE & UPLOAD MODAL */}
      {isQuoteModalOpen && (
        <Suspense fallback={null}>
          <QuoteModal
            isOpen={isQuoteModalOpen}
            onClose={closeQuoteModal}
            initialService={modalService}
            initialTier={modalTier}
            initialItem={modalItem}
          />
        </Suspense>
      )}

      {/* 6. REAL-TIME AI & LIVE VISITOR CHATBOT */}
      {settings.chatbot?.enabled && (
        <Suspense fallback={null}>
          <AIChatbot onOpenQuoteModal={openQuoteModal} onNavigate={navigateTo} />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AdminSettingsProvider>
      <MainAppContent />
    </AdminSettingsProvider>
  );
}
