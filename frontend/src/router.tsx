import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider, Outlet, Navigate } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.js';
import RootLayout from './components/RootLayout.js';
import Loader from './components/Loader.js';
import { useT } from './i18n/index.js';

const App = lazy(() => import('./App.js'));
const AppPage = lazy(() => import('./pages/AppPage.js'));
const AdminPage = lazy(() => import('./pages/AdminPage.js'));
const LandingPage = lazy(() => import('./pages/LandingPage.js'));
const GuidePage = lazy(() => import('./pages/GuidePage.js'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage.js'));
const TermsPage = lazy(() => import('./pages/TermsPage.js'));
const CookiesPage = lazy(() => import('./pages/CookiesPage.js'));
const CopyrightPage = lazy(() => import('./pages/CopyrightPage.js'));
const DataRightsPage = lazy(() => import('./pages/DataRightsPage.js'));
const SecurityPage = lazy(() => import('./pages/SecurityPage.js'));
const DemoProjectsPage = lazy(() => import('./pages/DemoProjectsPage.js'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage.js'));

function withSuspense(element: React.ReactNode) {
  return (
    <Suspense fallback={<SuspenseFallback />}>
      {element}
    </Suspense>
  );
}

function SuspenseFallback() {
  const { t } = useT();
  return (
    <div className="dashboard-empty">
      <Loader label={t('loading')} />
    </div>
  );
}

function AuthLayout() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/" replace />;
  return <Outlet />;
}

function AdminLayout() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/" replace />;
  if (user.emailVerified === false && user.role !== 'admin') return <Navigate to="/app?tab=profile" replace />;
  if (user.role !== 'admin') return <Navigate to="/app" replace />;
  return <Outlet />;
}

function GuestOnlyRoute({ element }: { element: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/app" replace />;
  return <>{element}</>;
}

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      {
        path: '/',
        element: <GuestOnlyRoute element={withSuspense(<LandingPage />)} />,
      },
      {
        path: '/projects/new',
        element: withSuspense(<App />),
      },
      {
        path: '/projects/new/quick',
        element: withSuspense(<App />),
      },
      {
        path: '/guide',
        element: withSuspense(<GuidePage />),
      },
      {
        path: '/privacy',
        element: withSuspense(<PrivacyPage />),
      },
      {
        path: '/terms',
        element: withSuspense(<TermsPage />),
      },
      {
        path: '/cookies',
        element: withSuspense(<CookiesPage />),
      },
      {
        path: '/copyright',
        element: withSuspense(<CopyrightPage />),
      },
      {
        path: '/data-rights',
        element: withSuspense(<DataRightsPage />),
      },
      {
        path: '/security',
        element: withSuspense(<SecurityPage />),
      },
      {
        path: '/projects/:projectId',
        element: withSuspense(<App />),
      },
      {
        path: '/projects/:projectId/quick',
        element: withSuspense(<App />),
      },
      {
        path: '/demo-projects',
        element: withSuspense(<DemoProjectsPage />),
      },
      {
        path: '/demo-projects/:demoProjectId',
        element: withSuspense(<App />),
      },
      {
        element: <AuthLayout />,
        children: [
          {
            path: '/app',
            element: withSuspense(<AppPage />),
          },
        ],
      },
      {
        element: <AdminLayout />,
        children: [
          {
            path: '/admin',
            element: withSuspense(<AdminPage />),
          },
        ],
      },
      {
        path: '*',
        element: withSuspense(<NotFoundPage />),
      },
    ],
  },
]);

export default function Router() {
  return <RouterProvider router={router} />;
}
