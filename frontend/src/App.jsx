import { lazy, Suspense, useEffect, useState } from "react";
import { useLanguage } from "./context/LanguageContext";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import Header from "./components/Header";
import Footer from "./components/Footer";
import SuspendedScreen from "./components/SuspendedScreen";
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
    