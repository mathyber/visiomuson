import { createBrowserRouter, RouterProvider, Outlet, Navigate } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.js';
import RootLayout from './components/RootLayout.js';
import App from './App.js';
import AppPage from './pages/AppPage.js';
import LandingPage from './pages/LandingPage.js';
import GuidePage from './pages/GuidePage.js';
import PrivacyPage from './pages/PrivacyPage.js';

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
