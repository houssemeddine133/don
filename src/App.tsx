import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { I18nProvider } from './i18n/I18nContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { SupabaseProvider, useSupabase } from './contexts/SupabaseContext';
import { AuthProvider } from './contexts/AuthContext';
import { HadithBanner } from './components/layout/HadithBanner';
import { SiteHeader } from './components/layout/SiteHeader';
import { SiteFooter } from './components/layout/SiteFooter';
import { HomePage } from './pages/HomePage';
import { DiscoverPage } from './pages/DiscoverPage';
import { CampaignDetailPage } from './pages/CampaignDetailPage';
import { DonatePage } from './pages/DonatePage';
import { AboutPage } from './pages/AboutPage';
import { TransparencyPage } from './pages/TransparencyPage';
import { CalculatorPage } from './pages/CalculatorPage';
import { RequestAssistancePage } from './pages/RequestAssistancePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DonorDashboardPage } from './pages/DonorDashboardPage';
import { BeneficiaryDashboardPage } from './pages/BeneficiaryDashboardPage';
import { OrganizerDashboardPage } from './pages/OrganizerDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { ContactFaqPage } from './pages/ContactFaqPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { AcceptAdminInvitePage } from './pages/AcceptAdminInvitePage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { AuthCallbackPage } from './pages/AuthCallbackPage';

// Automatically sends the user to the password-reset form if they clicked a recovery email link.
function PasswordRecoveryRedirector() {
  const { isInitializing, isPasswordRecovery } = useSupabase();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isInitializing && isPasswordRecovery && location.pathname !== '/reset-password') {
      navigate('/reset-password', { replace: true });
    }
  }, [isInitializing, isPasswordRecovery, location.pathname, navigate]);

  return null;
}

// Main application shell: wraps global providers (theme, translations, Supabase, auth) and URL routes.
export default function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <SupabaseProvider>
          <AuthProvider>
            <BrowserRouter>
              <PasswordRecoveryRedirector />
              <div className="flex min-h-screen flex-col bg-[#F8FAF9] text-[#202A25] dark:bg-[#0D1411] dark:text-[#F2F6F3]">
                <HadithBanner />
                <SiteHeader />
                <main className="flex-1">
                  <Routes>
                    {/* Public humanitarian & information pages */}
                    <Route path="/" element={<HomePage />} />
                    <Route path="/discover" element={<DiscoverPage />} />
                    <Route path="/campaigns" element={<Navigate to="/discover" replace />} />
                    <Route path="/campaigns/:id" element={<CampaignDetailPage />} />
                    <Route path="/donate" element={<Navigate to="/discover" replace />} />
                    <Route path="/donate/:id" element={<DonatePage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="/transparency" element={<TransparencyPage />} />
                    <Route path="/calculator" element={<CalculatorPage />} />
                    <Route path="/request-assistance" element={<RequestAssistancePage />} />
                    <Route path="/contact" element={<ContactFaqPage />} />
                    <Route path="/feedback" element={<FeedbackPage />} />
                    <Route path="/faq" element={<ContactFaqPage />} />
                    <Route path="/privacy" element={<ContactFaqPage />} />
                    <Route path="/terms" element={<ContactFaqPage />} />
                    <Route path="/guidelines" element={<ContactFaqPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/auth/callback" element={<AuthCallbackPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                    <Route path="/accept-admin-invite" element={<AcceptAdminInvitePage />} />
                    <Route path="/dashboard/donor" element={<DonorDashboardPage />} />
                    <Route path="/dashboard/beneficiary" element={<BeneficiaryDashboardPage />} />
                    <Route path="/dashboard/organizer" element={<OrganizerDashboardPage />} />
                    <Route path="/dashboard/admin" element={<AdminDashboardPage />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </main>
                <SiteFooter />
              </div>
            </BrowserRouter>
          </AuthProvider>
        </SupabaseProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
