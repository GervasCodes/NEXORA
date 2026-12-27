import { lazy, Suspense, useEffect, useState } from "react";
import { useLanguage } from "./context/LanguageContext";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import Header from "./components/Header";
import Footer from "./components/Footer";
import SuspendedScreen from "./components/SuspendedScreen";
import AgeGate from "./components/AgeGate";
import RouteFallback from "./components/RouteFallback";
import PageTransition from "./components/PageTransition";
import RouteProgressBar from "./components/RouteProgressBar";
import ScrollToTop from "./components/ScrollToTop";
import HolidayMount from "./components/HolidayMount";
import { isThreadRoute as isThreadPath, shouldHideFooter } from "./utils/footerRoutes";
import CelebrationMount from "./components/CelebrationMount";
import UpdateAvailableBanner from "./components/UpdateAvailableBanner";
import NetworkStatusNotice from "./components/NetworkStatusNotice";
import UploadProgressHost from "./components/UploadProgressHost";
import SocketStatusBar from "./components/SocketStatusBar";
import InstallPrompt from "./components/InstallPrompt";
import CookieConsentBanner from "./components/CookieConsentBanner";
import AnalyticsTracker from "./components/AnalyticsTracker";
import SupportWidget from "./components/SupportWidget";
import FloatingActions from "./components/FloatingActions";
import { COOKIE_NOTICE_KEY } from "./components/CookieConsentBanner";
import OnboardingTour from "./components/OnboardingTour";
import AffiliateClickTracker from "./components/AffiliateClickTracker";
import DepartmentMaintenanceListener from "./components/DepartmentMaintenanceListener";
import LocationSharingListener from "./components/LocationSharingListener";
import NexoraAIButton from "./components/ai/NexoraAIButton";
import NexoraAIDrawer from "./components/ai/NexoraAIDrawer";
import { useAuth } from "./context/AuthContext";
import { useToast } from "./context/ToastContext";
import RequireBuyer from "./components/RequireBuyer";
import RequireSeller from "./components/RequireSeller";
import BusinessToolsLayout from "./components/BusinessToolsLayout";
import RequireAuth from "./components/RequireAuth";
import RequireDeliveryAgent from "./components/RequireDeliveryAgent";
import RequireAdmin from "./components/RequireAdmin";
import SellerLayout from "./components/SellerLayout";
import DeliveryLayout from "./components/DeliveryLayout";
import AdminLayout from "./components/AdminLayout";


const Home = lazy(() => import("./pages/Home"));
const SearchResults = lazy(() => import("./pages/SearchResults"));
const SellOnNexora = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.SellOnNexora })));
const HowItWorks = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.HowItWorks })));
const About = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.About })));
const Contact = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.Contact })));
const DepartmentPage = lazy(() => import("./pages/DepartmentPage"));
const BrowseProducts = lazy(() => import("./pages/BrowseProducts"));
const ProductFeed = lazy(() => import("./pages/ProductFeed"));
const ProductDetail = lazy(() => import("./pages/ProductDetail"));
const ServicesBrowse = lazy(() => import("./pages/ServicesBrowse"));
const ServiceCategoryPage = lazy(() => import("./pages/ServiceCategoryPage"));
const ServiceDetail = lazy(() => import("./pages/ServiceDetail"));
const StorePage = lazy(() => import("./pages/StorePage"));
const Login = lazy(() => import("./pages/Login"));
const Settings = lazy(() => import("./pages/Settings"));
const Register = lazy(() => import("./pages/Register"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const Cart = lazy(() => import("./pages/Cart"));
const Checkout = lazy(() => import("./pages/Checkout"));
const Orders = lazy(() => import("./pages/Orders"));
const OrderDetail = lazy(() => import("./pages/OrderDetail"));
const OrderConfirmed = lazy(() => import("./pages/OrderConfirmed"));
const OrderTrackingPage = lazy(() => import("./pages/OrderTrackingPage"));
const Bookings = lazy(() => import("./pages/Bookings"));
const BookingDetail = lazy(() => import("./pages/BookingDetail"));
const Messages = lazy(() => import("./pages/Messages"));
const AssistantPage = lazy(() => import("./pages/AssistantPage"));
const ConversationThread = lazy(() => import("./pages/ConversationThread"));
const Account = lazy(() => import("./pages/Account"));
const Saved = lazy(() => import("./pages/Saved"));
const Disputes = lazy(() => import("./pages/Disputes"));
const NewDispute = lazy(() => import("./pages/NewDispute"));
const DisputeDetail = lazy(() => import("./pages/DisputeDetail"));
const Returns = lazy(() => import("./pages/Returns"));
const NewReturn = lazy(() => import("./pages/NewReturn"));
const ReturnDetail = lazy(() => import("./pages/ReturnDetail"));
const KycStatus = lazy(() => import("./pages/KycStatus"));
const WalletPage = lazy(() => import("./pages/WalletPage"));
const Guides = lazy(() => import("./pages/Guides"));
const GuideDetail = lazy(() => import("./pages/GuideDetail"));
const Loyalty = lazy(() => import("./pages/Loyalty"));
const GroupBuys = lazy(() => import("./pages/GroupBuys"));
const GroupBuyDetail = lazy(() => import("./pages/GroupBuyDetail"));
const Affiliate = lazy(() => import("./pages/Affiliate"));
const LiveSelling = lazy(() => import("./pages/LiveSelling"));
const LegalPage = lazy(() => import("./pages/legal/LegalPage"));
const TermsPage = lazy(() => import("./pages/legal/TermsPage"));
const StatusPage = lazy(() => import("./pages/StatusPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const SellerSetup = lazy(() => import("./pages/seller/SellerSetup"));
const SellerOverview = lazy(() => import("./pages/seller/SellerOverview"));
const SellerProducts = lazy(() => import("./pages/seller/SellerProducts"));
const SellerProductEntry = lazy(() => import("./pages/seller/SellerProductEntry"));
const SellerPortfolio = lazy(() => import("./pages/seller/SellerPortfolio"));
const SellerServices = lazy(() => import("./pages/seller/SellerServices"));
const SellerServiceForm = lazy(() => import("./pages/seller/SellerServiceForm"));
const SellerAvailability = lazy(() => import("./pages/seller/SellerAvailability"));
const SellerPricing = lazy(() => import("./pages/seller/SellerPricing"));
const BusinessToolsPricing = lazy(() => import("./pages/BusinessToolsPricing"));
const BusinessToolsUpgrade = lazy(() => import("./pages/BusinessToolsUpgrade"));
const SellerBookings = lazy(() => import("./pages/seller/SellerBookings"));
const SellerCollections = lazy(() => import("./pages/seller/SellerCollections"));
const SellerOrders = lazy(() => import("./pages/seller/SellerOrders"));
const SellerReviews = lazy(() => import("./pages/seller/SellerReviews"));
const SellerServiceReviews = lazy(() => import("./pages/seller/SellerServiceReviews"));
const SellerDeliveryTeam = lazy(() => import("./pages/seller/SellerDeliveryTeam"));
const SellerStore = lazy(() => import("./pages/seller/SellerStore"));
const SellerAnalytics = lazy(() => import("./pages/seller/SellerAnalytics"));
const SellerBusinessTools = lazy(() => import("./pages/seller/SellerBusinessTools"));
const StockLayout = lazy(() => import("./pages/seller/stock/StockLayout"));
const StockItems = lazy(() => import("./pages/seller/stock/StockItems"));
const StockItemForm = lazy(() => import("./pages/seller/stock/StockItemForm"));
const StockMovements = lazy(() => import("./pages/seller/stock/StockMovements"));
const StockExpenses = lazy(() => import("./pages/seller/stock/StockExpenses"));
const StockReports = lazy(() => import("./pages/seller/stock/StockReports"));
const StockImportExport = lazy(() => import("./pages/seller/stock/StockImportExport"));
const QuickSale = lazy(() => import("./pages/seller/stock/QuickSale"));
const SalesList = lazy(() => import("./pages/seller/stock/SalesList"));
const SaleDetail = lazy(() => import("./pages/seller/stock/SaleDetail"));
const PurchasesList = lazy(() => import("./pages/seller/stock/PurchasesList"));
const PurchaseNew = lazy(() => import("./pages/seller/stock/PurchaseNew"));
const PurchaseDetail = lazy(() => import("./pages/seller/stock/PurchaseDetail"));
const StockCustomers = lazy(() => import("./pages/seller/stock/StockCustomers"));
const StockSuppliers = lazy(() => import("./pages/seller/stock/StockSuppliers"));
const SellerWallet = lazy(() => import("./pages/seller/SellerWallet"));
const SellerSubscription = lazy(() => import("./pages/seller/SellerSubscription"));
const SellerPromote = lazy(() => import("./pages/seller/SellerPromote"));
const SellerDisputes = lazy(() => import("./pages/seller/SellerDisputes"));
const SellerReturns = lazy(() => import("./pages/seller/SellerReturns"));
const SellerTaxInfo = lazy(() => import("./pages/seller/SellerTaxInfo"));
const SellerVerification = lazy(() => import("./pages/seller/SellerVerification"));
const SellerGroupBuys = lazy(() => import("./pages/seller/SellerGroupBuys"));
const SellerLiveSelling = lazy(() => import("./pages/seller/SellerLiveSelling"));

const DeliveryAvailable = lazy(() => import("./pages/delivery/DeliveryAvailable"));
const DeliveryMine = lazy(() => import("./pages/delivery/DeliveryMine"));
const DeliveryEarnings = lazy(() => import("./pages/delivery/DeliveryEarnings"));
const DeliveryRatings = lazy(() => import("./pages/delivery/DeliveryRatings"));
const DeliveryBusiness = lazy(() => import("./pages/delivery/DeliveryBusiness"));

const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminDispatch = lazy(() => import("./pages/admin/AdminDispatch"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminUserMap = lazy(() => import("./pages/admin/AdminUserMap"));
const AdminDeletedAccounts = lazy(() => import("./pages/admin/AdminDeletedAccounts"));
const AdminSellers = lazy(() => import("./pages/admin/AdminSellers"));
const AdminDeliveryAgents = lazy(() => import("./pages/admin/AdminDeliveryAgents"));
const AdminProducts = lazy(() => import("./pages/admin/AdminProducts"));
const AdminCategories = lazy(() => import("./pages/admin/AdminCategories"));
const AdminMaintenance = lazy(() => import("./pages/admin/AdminMaintenance"));
const AdminStatusIncidents = lazy(() => import("./pages/admin/AdminStatusIncidents"));
const AdminServiceCategories = lazy(() => import("./pages/admin/AdminServiceCategories"));
const AdminServices = lazy(() => import("./pages/admin/AdminServices"));
const AdminStoreTypes = lazy(() => import("./pages/admin/AdminStoreTypes"));
const AdminOrders = lazy(() => import("./pages/admin/AdminOrders"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const AdminWithdrawals = lazy(() => import("./pages/admin/AdminWithdrawals"));
const AdminSponsorship = lazy(() => import("./pages/admin/AdminSponsorship"));
const AdminSubscriptions = lazy(() => import("./pages/admin/AdminSubscriptions"));
const AdminFeaturedStores = lazy(() => import("./pages/admin/AdminFeaturedStores"));
const AdminAccountVerifications = lazy(() => import("./pages/admin/AdminAccountVerifications"));
const AdminManageAdmins = lazy(() => import("./pages/admin/AdminManageAdmins"));
const AdminFraud = lazy(() => import("./pages/admin/AdminFraud"));
const AdminFraudDashboard = lazy(() => import("./pages/admin/AdminFraudDashboard"));
const AdminDisputes = lazy(() => import("./pages/admin/AdminDisputes"));
const AdminReturns = lazy(() => import("./pages/admin/AdminReturns"));
const AdminSupport = lazy(() => import("./pages/admin/AdminSupport"));
const AdminEfd = lazy(() => import("./pages/admin/AdminEfd"));
const AdminPickupPoints = lazy(() => import("./pages/admin/AdminPickupPoints"));
const AdminContent = lazy(() => import("./pages/admin/AdminContent"));
const AdminAuditLogs = lazy(() => import("./pages/admin/AdminAuditLogs"));
const AdminDataReset = lazy(() => import("./pages/admin/AdminDataReset"));
const AdminBroadcast = lazy(() => import("./pages/admin/AdminBroadcast"));
const AdminDeliveryRates = lazy(() => import("./pages/admin/AdminDeliveryRates"));

export default function App() {
    const { t } = useLanguage();
    const { suspension, clearSuspension, user, sessionExpired, clearSessionExpired, csrfExpired } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const toast = useToast();

    // Phase 1 (Admin chrome fix): the Control room is its own shell
    // (AdminLayout.jsx) with its own nav, back-to-home link, and now its
    // own notification bell - it never needs the consumer storefront's
    // Header (search box, Home/Browse icons, cart) or Footer (payment
    // badges, install-app prompt, social links, legal index). Rendering
    // both unconditionally used to mean every admin page carried that
    // chrome underneath/around the Control room UI, and - since Header
    // also renders its own mobile hamburger drawer - an admin on a phone
    // saw two stacked drawers (Header's plus AdminLayout's own). Gating
    // on the route rather than on role keeps this working correctly if
    // an admin account ever browses the public storefront directly
    // (e.g. "Back to Home" from AdminLayout) - only /admin/* itself
    // drops the storefront chrome.
    const isAdminRoute = location.pathname.startsWith("/admin");
    const isFeedRoute = location.pathname === "/feed";
    // An open conversation is a full-screen view with its own top bar:
    // no storefront header, footer or floating buttons.
    const isThreadRoute = isThreadPath(location.pathname);
    // Where the footer is hidden (focused task screens, chat, dashboards)
    // is decided in one place: utils/footerRoutes.js.
    const hideFooter = shouldHideFooter(location.pathname);


    // Banner queue: cookie notice first, then install and update banners.
    const [updateVisible, setUpdateVisible] = useState(false);
    const [cookieAcknowledged, setCookieAcknowledged] = useState(() => {
        try { return localStorage.getItem(COOKIE_NOTICE_KEY) === "1"; } catch { return false; }
    });

    // Phase 3 (splash/cookie-banner/install-banner placement): these two
    // used to render globally on every route. The brief asked for them to
    // only show on "the login/landing screen" - which route that actually
    // meant was ambiguous (the dedicated /login form, vs. the public "/"
    // homepage a guest lands on first). Per the phase brief's own
    // fallback, this defaults to the unauthenticated landing/home view
    // (`/` while signed out) rather than guessing /login specifically -
    // see PHASE_3_NOTES.md for that assumption and how to repoint it if
    // /login was actually meant.
    const isGuestLandingRoute = !user && location.pathname === "/";

    // Session expiry. Fires for either an idle-timeout (see
    // AuthContext.jsx's isIdleExpired check on load) or a session that
    // died server-side mid-use (401 caught in api/client.js). Either way
    // the person gets an explicit reason instead of a silent bounce, then
    // lands on /login instead of wherever the dead session left them.
    useEffect(() => {
        if (!sessionExpired) return;
        toast.info("Your session expired - please sign in again.");
        clearSessionExpired();
        navigate("/login");
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sessionExpired]);

    // Nexora AI is buyer-facing/advisory only - a guest
    // (user is null, not yet logged in) or a signed-in buyer gets it;
    // seller/delivery_agent/admin roles get their own AI entry points
    // in later phases (B2/B3), not this one.
    // Visible to every role. The AI routes gate their own features by role
    // (for example seller analytics), so the general chat is open to all.
    const showNexoraAI = true;

    // when a push notification is clicked and it focuses an
    // already-open tab (see sw.js#notificationclick), that only brings the
    // browser window forward - it doesn't change the SPA's route, since
    // this is a client-rendered app and the service worker has no access
    // to React Router. sw.js posts the intended path back to us instead.
    useEffect(() => {
        if (!("serviceWorker" in navigator)) return undefined;
        const handleMessage = (event) => {
            if (event.data?.type === "notification-click" && event.data.url) {
                navigate(event.data.url);
            }
        };
        navigator.serviceWorker.addEventListener("message", handleMessage);
        return () => navigator.serviceWorker.removeEventListener("message", handleMessage);
    }, [navigate]);


    // CSRF cookie expired while the session cookie was still alive. The
    // only recovery is a page reload which causes the browser to re-issue
    // a fresh CSRF cookie alongside the still-valid session cookie. We
    // show a non-dismissible full-screen prompt rather than a toast,
    // because without the reload no further mutating requests will work.
    if (csrfExpired) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-paper p-6">
                <div className="max-w-sm w-full text-center glass-strong rounded-xl p-8 space-y-4">
                    <div className="w-14 h-14 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center mx-auto">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-7 h-7 text-amber-600 dark:text-amber-400">
                            <path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                        </svg>
                    </div>
                    <h2 className="font-display text-xl">Session refresh needed</h2>
                    <p className="text-ash text-sm leading-relaxed">
                        Your security token has expired. Refresh the page to continue — your session is still active.
                    </p>
                    <button
                        onClick={() => window.location.reload()}
                        className="w-full bg-ink text-paper rounded-lg px-4 py-2.5 text-sm font-medium hover:opacity-90 transition-opacity"
                    >
                        Refresh page
                    </button>
                </div>
            </div>
        );
    }

    // Takes over the entire app, regardless of route - a suspension can be
    // discovered while sitting on any page, not just at login (see
    // AuthContext.jsx / api/client.js).
    if (suspension) {
        return <SuspendedScreen reason={suspension.reason} onBack={clearSuspension} />;
    }

    // Age of consent applies to accounts, not to opening the app: visitors browse freely,
    // and buying or interacting needs an account. New accounts give a date of birth when
    // they register; older ones are asked once after login. The legal pages stay readable.
    const isLegalRoute = location.pathname === "/terms" || location.pathname.startsWith("/legal/");
    if (!isLegalRoute && user && user.age_verified_at === null) {
        return <AgeGate restricted={Boolean(user.age_restricted_at)} />;
    }

    return (
        <div className="min-h-screen flex flex-col">
            {cookieAcknowledged && <UpdateAvailableBanner onVisibilityChange={setUpdateVisible} />}
            <NetworkStatusNotice />
            <UploadProgressHost />
            <SocketStatusBar />
            {cookieAcknowledged && !updateVisible && <InstallPrompt guestLanding={isGuestLandingRoute} />}
            <AnalyticsTracker />
            {!isAdminRoute && <CookieConsentBanner onAcknowledged={() => setCookieAcknowledged(true)} />}
            <DepartmentMaintenanceListener />
            <LocationSharingListener />

            <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--z-modal)] focus:bg-paper focus:text-ink focus:px-4 focus:py-2 focus:rounded-md focus:shadow-md focus-ring">
                {t("a11y.skipToContent")}
            </a>
            {!isAdminRoute && !isThreadRoute && <Header />}
            <OnboardingTour />
            <AffiliateClickTracker />

            <RouteProgressBar />
            <ScrollToTop />
            <HolidayMount />
            <CelebrationMount />

            <main id="main-content" tabIndex={-1} className="flex-1">
                <Suspense fallback={<RouteFallback />}>
                    <PageTransition>
<Routes>
                        <Route path="/" element={<Home />} />
                        <Route path="/departments/:slug" element={<DepartmentPage />} />
                        <Route path="/products" element={<BrowseProducts />} />
                        <Route path="/products/:slug" element={<ProductDetail />} />
                        <Route path="/feed" element={<ProductFeed />} />
                        <Route path="/services" element={<ServicesBrowse />} />
                        <Route path="/services/category/:slug" element={<ServiceCategoryPage />} />
                        <Route path="/services/:slug" element={<ServiceDetail />} />
                        <Route path="/stores/:slug" element={<StorePage />} />
                        <Route path="/login" element={<Login />} />
                        <Route path="/settings" element={<Settings />} />
                        <Route path="/register" element={<Register />} />
                        <Route path="/forgot-password" element={<ForgotPassword />} />

                        <Route path="/cart" element={<RequireBuyer><Cart /></RequireBuyer>} />
                        <Route path="/checkout" element={<RequireBuyer><Checkout /></RequireBuyer>} />
                        <Route path="/orders" element={<RequireBuyer><Orders /></RequireBuyer>} />
                        <Route path="/order-confirmed/:id" element={<RequireBuyer><OrderConfirmed /></RequireBuyer>} />
                        <Route path="/orders/:id" element={<RequireBuyer><OrderDetail /></RequireBuyer>} />
                        <Route path="/orders/:id/tracking" element={<RequireBuyer><OrderTrackingPage /></RequireBuyer>} />
                        <Route path="/bookings" element={<RequireBuyer><Bookings /></RequireBuyer>} />
                        {/* Shared: buyer or provider - booking.service.js#getBookingById enforces per-booking access */}
                        <Route path="/bookings/:id" element={<RequireAuth><BookingDetail /></RequireAuth>} />
                        <Route path="/terms" element={<TermsPage />} />
                        <Route path="/legal/:slug" element={<LegalPage />} />
                        <Route path="/status" element={<StatusPage />} />
                        <Route path="/saved" element={<RequireBuyer><Saved /></RequireBuyer>} />
                        <Route path="/disputes" element={<RequireBuyer><Disputes /></RequireBuyer>} />
                        <Route path="/disputes/new" element={<RequireBuyer><NewDispute /></RequireBuyer>} />
                        {/* Shared: buyer, seller, or admin - dispute.service.js enforces per-dispute access */}
                        <Route path="/disputes/:id" element={<RequireAuth><DisputeDetail /></RequireAuth>} />

                        <Route path="/returns" element={<RequireBuyer><Returns /></RequireBuyer>} />
                        <Route path="/returns/new" element={<RequireBuyer><NewReturn /></RequireBuyer>} />
                        {/* Shared: buyer, seller, or admin - return.service.js enforces per-return access */}
                        <Route path="/returns/:id" element={<RequireAuth><ReturnDetail /></RequireAuth>} />

                        <Route path="/account/kyc" element={<RequireBuyer><KycStatus /></RequireBuyer>} />
                        <Route path="/account/wallet" element={<RequireBuyer><WalletPage /></RequireBuyer>} />
                        <Route path="/search" element={<SearchResults />} />
                        <Route path="/sell" element={<SellOnNexora />} />
                        <Route path="/how-it-works" element={<HowItWorks />} />
                        <Route path="/about" element={<About />} />
                        <Route path="/contact" element={<Contact />} />
                        <Route path="/guides" element={<Guides />} />
                        <Route path="/guides/:slug" element={<GuideDetail />} />
                        <Route path="/loyalty" element={<RequireAuth><Loyalty /></RequireAuth>} />
                        <Route path="/group-buys" element={<GroupBuys />} />
                        <Route path="/group-buys/:id" element={<GroupBuyDetail />} />
                        <Route path="/affiliate" element={<RequireBuyer><Affiliate /></RequireBuyer>} />
                        <Route path="/live-selling" element={<LiveSelling />} />

                        <Route path="/assistant" element={<AssistantPage />} />
                        <Route path="/messages" element={<RequireAuth><Messages /></RequireAuth>} />
                        <Route path="/messages/:id" element={<RequireAuth><ConversationThread /></RequireAuth>} />
                        <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />

                        <Route path="/business-tools" element={<BusinessToolsPricing />} />

                        <Route path="/business" element={<RequireSeller><BusinessToolsLayout /></RequireSeller>}>
                            <Route index element={<Navigate to="/business/stock" replace />} />
                            <Route path="stock" element={<StockLayout />}>
                                <Route index element={<StockItems />} />
                                <Route path="items/new" element={<StockItemForm />} />
                                <Route path="items/:id" element={<StockItemForm />} />
                                <Route path="movements" element={<StockMovements />} />
                                <Route path="expenses" element={<StockExpenses />} />
                                <Route path="reports" element={<StockReports />} />
                                <Route path="import-export" element={<StockImportExport />} />
                                <Route path="sell" element={<QuickSale />} />
                                <Route path="sales" element={<SalesList />} />
                                <Route path="sales/:id" element={<SaleDetail />} />
                                <Route path="purchases" element={<PurchasesList />} />
                                <Route path="purchases/new" element={<PurchaseNew />} />
                                <Route path="purchases/:id" element={<PurchaseDetail />} />
                                <Route path="customers" element={<StockCustomers />} />
                                <Route path="suppliers" element={<StockSuppliers />} />
                            </Route>
                            <Route path="classic" element={<SellerBusinessTools />} />
                            <Route path="plan" element={<SellerSubscription />} />
                            <Route path="upgrade" element={<BusinessToolsUpgrade />} />
                        </Route>

                        <Route path="/seller" element={<RequireSeller><SellerLayout /></RequireSeller>}>
                            <Route path="setup" element={<SellerSetup />} />
                            <Route index element={<SellerOverview />} />
                            <Route path="products" element={<SellerProducts />} />
                            <Route path="products/new" element={<SellerProductEntry />} />
                            <Route path="products/:id/edit" element={<SellerProductEntry />} />
                            <Route path="services" element={<SellerServices />} />
                            <Route path="services/new" element={<SellerServiceForm />} />
                            <Route path="services/:id/edit" element={<SellerServiceForm />} />
                            <Route path="portfolio" element={<SellerPortfolio />} />
                            <Route path="availability" element={<SellerAvailability />} />
                            <Route path="pricing" element={<SellerPricing />} />
                            <Route path="bookings" element={<SellerBookings />} />
                            <Route path="collections" element={<SellerCollections />} />
                            <Route path="orders" element={<SellerOrders />} />
                            <Route path="reviews" element={<SellerReviews />} />
                            <Route path="service-reviews" element={<SellerServiceReviews />} />
                            <Route path="delivery-team" element={<SellerDeliveryTeam />} />
                            <Route path="store" element={<SellerStore />} />
                            <Route path="analytics" element={<SellerAnalytics />} />
                            <Route path="stock" element={<StockLayout />}>
                                <Route index element={<StockItems />} />
                                <Route path="items/new" element={<StockItemForm />} />
                                <Route path="items/:id" element={<StockItemForm />} />
                                <Route path="movements" element={<StockMovements />} />
                                <Route path="expenses" element={<StockExpenses />} />
                                <Route path="reports" element={<StockReports />} />
                                <Route path="import-export" element={<StockImportExport />} />
                                <Route path="sell" element={<QuickSale />} />
                                <Route path="sales" element={<SalesList />} />
                                <Route path="sales/:id" element={<SaleDetail />} />
                                <Route path="purchases" element={<PurchasesList />} />
                                <Route path="purchases/new" element={<PurchaseNew />} />
                                <Route path="purchases/:id" element={<PurchaseDetail />} />
                                <Route path="customers" element={<StockCustomers />} />
                                <Route path="suppliers" element={<StockSuppliers />} />
                            </Route>
                            <Route path="pos" element={<SellerBusinessTools />} />
                            <Route path="wallet" element={<SellerWallet />} />
                            <Route path="promote" element={<SellerPromote />} />
                            {/* sponsorship/featured-store are now tabs on the "Promote" hub
                                above - these keep the old URLs working (bookmarks, old links)
                                by redirecting into the matching tab instead of rendering
                                their own separate page. department-sponsorship was retired as
                                a product; its old URL lands on the hub's first tab. */}
                            <Route path="sponsorship" element={<Navigate to="/seller/promote?tab=sponsorship" replace />} />
                            <Route path="featured-store" element={<Navigate to="/seller/promote?tab=featured-store" replace />} />
                            <Route path="department-sponsorship" element={<Navigate to="/seller/promote" replace />} />
                            <Route path="subscription" element={<SellerSubscription />} />
                            <Route path="verification" element={<SellerVerification />} />
                            <Route path="disputes" element={<SellerDisputes />} />
                            <Route path="returns" element={<SellerReturns />} />
                            <Route path="tax-info" element={<SellerTaxInfo />} />
                            <Route path="group-buys" element={<SellerGroupBuys />} />
                            <Route path="live-selling" element={<SellerLiveSelling />} />
                        </Route>

                        <Route path="/delivery" element={<RequireDeliveryAgent><DeliveryLayout /></RequireDeliveryAgent>}>
                            <Route index element={<DeliveryAvailable />} />
                            <Route path="mine" element={<DeliveryMine />} />
                            <Route path="earnings" element={<DeliveryEarnings />} />
                            <Route path="ratings" element={<DeliveryRatings />} />
                            <Route path="business" element={<DeliveryBusiness />} />
                        </Route>

                        <Route path="/admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
                            <Route index element={<AdminDashboard />} />
                            <Route path="dispatch" element={<AdminDispatch />} />
                            <Route path="users" element={<AdminUsers />} />
                            <Route path="users/map" element={<AdminUserMap />} />
                            <Route path="deleted-accounts" element={<AdminDeletedAccounts />} />
                            <Route path="sellers" element={<AdminSellers />} />
                            <Route path="delivery-agents" element={<AdminDeliveryAgents />} />
                            <Route path="products" element={<AdminProducts />} />
                            <Route path="categories" element={<AdminCategories />} />
                            <Route path="maintenance" element={<AdminMaintenance />} />
                            <Route path="status-incidents" element={<AdminStatusIncidents />} />
                            <Route path="service-categories" element={<AdminServiceCategories />} />
                            <Route path="services" element={<AdminServices />} />
                            <Route path="store-types" element={<AdminStoreTypes />} />
                            <Route path="orders" element={<AdminOrders />} />
                            <Route path="settings" element={<AdminSettings />} />
                            <Route path="withdrawals" element={<AdminWithdrawals />} />
                            <Route path="sponsorship" element={<AdminSponsorship />} />
                            <Route path="subscriptions" element={<AdminSubscriptions />} />
                            <Route path="featured-stores" element={<AdminFeaturedStores />} />
                            <Route path="department-sponsorship" element={<Navigate to="/admin/sponsorship" replace />} />
                            <Route path="account-verifications" element={<AdminAccountVerifications />} />
                            <Route path="admins" element={<AdminManageAdmins />} />
                            <Route path="fraud" element={<AdminFraud />} />
                            <Route path="fraud-dashboard" element={<AdminFraudDashboard />} />
                            <Route path="disputes" element={<AdminDisputes />} />
                            <Route path="returns" element={<AdminReturns />} />
                            <Route path="support" element={<AdminSupport />} />
                            <Route path="efd" element={<AdminEfd />} />
                            <Route path="pickup-points" element={<AdminPickupPoints />} />
                            <Route path="content" element={<AdminContent />} />
                            <Route path="audit-logs" element={<AdminAuditLogs />} />
                            <Route path="data-reset" element={<AdminDataReset />} />
                            <Route path="broadcast" element={<AdminBroadcast />} />
                            <Route path="delivery-rates" element={<AdminDeliveryRates />} />
                        </Route>

                        <Route path="*" element={<NotFound />} />
                        </Routes>
                    </PageTransition>
                </Suspense>
            </main>

            {!hideFooter && <Footer />}

            {showNexoraAI && <NexoraAIDrawer />}
            {!isAdminRoute && !isFeedRoute && !isThreadRoute && (
                <FloatingActions>
                    {showNexoraAI && <NexoraAIButton />}
                    <SupportWidget />
                </FloatingActions>
            )}
        </div>
    );
}

    
   