import { createBrowserRouter, RouterProvider, Outlet, Navigate } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.js';
import RootLayout from './components/RootLayout.js';
import App from './App.js';
import AppPage from './pages/AppPage.js';
import LandingPage from './pages/LandingPage.js';
import GuidePage from './pages/GuidePage.js';
import PrivacyPage from './pages/PrivacyPage.js';
import TermsPage from './pages/TermsPage.js';
import CookiesPage from './pages/CookiesPage.js';
import CopyrightPage from './pages/CopyrightPage.js';
import DataRightsPage from './pages/DataRightsPage.js';
import SecurityPage from './pages/SecurityPage.js';

function AuthLayout() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/" replace />;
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
        element: <GuestOnlyRoute element={<LandingPage />} />,
      },
      {
        path: '/new',
        element: <App />,
      },
      {
        path: '/guide',
        element: <GuidePage />,
      },
      {
        path: '/privacy',
        element: <PrivacyPage />,
      },
      {
        path: '/terms',
        element: <TermsPage />,
      },
      {
        path: '/cookies',
        element: <CookiesPage />,
      },
      {
        path: '/copyright',
        element: <CopyrightPage />,
      },
      {
        path: '/data-rights',
        element: <DataRightsPage />,
      },
      {
        path: '/security',
        element: <SecurityPage />,
      },
      {
        path: '/projects/:projectId',
        element: <App />,
      },
      {
        element: <AuthLayout />,
        children: [
          {
            path: '/app',
            element: <AppPage />,
          },
        ],
      },
    ],
  },
]);

export default function Router() {
  return <RouterProvider router={router} />;
}
