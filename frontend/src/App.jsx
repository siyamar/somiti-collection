import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import MainLayout from './layouts/MainLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import CollectionSheet from './pages/CollectionSheet';
import DraftsPage from './pages/DraftsPage';
import CollectionsOld from './pages/CollectionsOld';
import MembersPage from './pages/MembersPage';
import MemberDetailPage from './pages/MemberDetailPage';
import ReportsPage from './pages/ReportsPage';
import UsersPage from './pages/UsersPage';
import SettingsPage from './pages/SettingsPage';
import SmsPage from './pages/SmsPage';
import DuesListPage from './pages/DuesListPage';
// import SavingsPage from './pages/SavingsPage'; // সঞ্চয় হিসাব চালু করলে আবার খুলুন
import { RefreshCw } from 'lucide-react';

const queryClient = new QueryClient();

// Route protection component
function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading, isAdmin } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-paper flex flex-col items-center justify-center p-4">
        <RefreshCw className="w-8 h-8 text-forest animate-spin mb-3" />
        <p className="text-sm text-ink-light font-medium">লোড হচ্ছে...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (adminOnly && !isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}

// Redirect already logged in user away from /login
function PublicRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-paper flex flex-col items-center justify-center p-4">
        <RefreshCw className="w-8 h-8 text-forest animate-spin mb-3" />
        <p className="text-sm text-ink-light font-medium">লোড হচ্ছে...</p>
      </div>
    );
  }

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Login Route */}
            <Route
              path="/login"
              element={
                <PublicRoute>
                  <LoginPage />
                </PublicRoute>
              }
            />

            {/* Protected App Routes with MainLayout */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <MainLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="collections" element={<CollectionSheet />} />
              <Route path="drafts" element={<DraftsPage />} />
              <Route path="collections-old" element={<CollectionsOld />} />
              <Route path="members" element={<MembersPage />} />
              <Route path="members/:id" element={<MemberDetailPage />} />
              <Route path="dues" element={<DuesListPage />} />
              {/* Disabled until ready — restore: <Route path="savings" element={<SavingsPage />} /> */}
              <Route path="savings" element={<Navigate to="/dashboard" replace />} />
              {/* Disabled until ready — restore: <Route path="reports" element={<ReportsPage />} /> */}
              <Route path="reports" element={<Navigate to="/dashboard" replace />} />
              <Route
                path="users"
                element={
                  <ProtectedRoute adminOnly>
                    <UsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="sms-queue"
                element={
                  <ProtectedRoute adminOnly>
                    <SmsPage mode="pending" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="failed-sms"
                element={
                  <ProtectedRoute adminOnly>
                    <SmsPage mode="failed" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="settings"
                element={
                  <ProtectedRoute adminOnly>
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
