import { Routes, Route, Navigate } from "react-router";
import { LanguageProvider } from "@/hooks/useLanguage";
import { useAuth } from "@/hooks/useAuth";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Products from "@/pages/Products";
import Categories from "@/pages/Categories";
import Employees from "@/pages/Employees";
import SalesPage from "@/pages/SalesPage";
import StockPage from "@/pages/StockPage";
import NewSale from "@/pages/NewSale";
import MySales from "@/pages/MySales";
import AuditLog from "@/pages/AuditLog";
import Settings from "@/pages/Settings";
import Arrivals from "@/pages/Arrivals";
import Transfers from "@/pages/Transfers";
import Movements from "@/pages/Movements";
import Locations from "@/pages/Locations";
import DailyReport from "@/pages/DailyReport";
import NotFound from "@/pages/NotFound";
import AppLayout from "@/components/AppLayout";
import { InstallPopup } from "@/components/InstallApp";

function Spinner() {
  return (
    <div className="flex items-center justify-center h-[100dvh] bg-[#0A0A0A]">
      <div className="animate-spin w-8 h-8 border-2 border-[#C8956C] border-t-transparent rounded-full" />
    </div>
  );
}

function ProtectedRoute({ children, requireAdmin = false }: { children: React.ReactNode; requireAdmin?: boolean }) {
  const { user, isLoading } = useAuth();

  if (isLoading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (requireAdmin && user.role !== "ADMIN") return <Navigate to="/new-sale" replace />;

  return <>{children}</>;
}

/** Employees only: the admin has no shop, so selling screens are not for them. */
function EmployeeRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.role === "ADMIN") return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user?.role === "ADMIN" ? "/dashboard" : "/new-sale"} replace />;
}

function LoginRoute() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <Spinner />;
  if (user) return <HomeRedirect />;
  return <Login />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Routes>
                <Route path="/" element={<HomeRedirect />} />
                <Route path="/dashboard" element={<ProtectedRoute requireAdmin><Dashboard /></ProtectedRoute>} />
                <Route path="/products" element={<ProtectedRoute requireAdmin><Products /></ProtectedRoute>} />
                <Route path="/categories" element={<ProtectedRoute requireAdmin><Categories /></ProtectedRoute>} />
                <Route path="/employees" element={<ProtectedRoute requireAdmin><Employees /></ProtectedRoute>} />
                <Route path="/sales" element={<ProtectedRoute requireAdmin><SalesPage /></ProtectedRoute>} />
                <Route path="/audit-log" element={<ProtectedRoute requireAdmin><AuditLog /></ProtectedRoute>} />
                <Route path="/stock" element={<StockPage />} />
                <Route path="/transfers" element={<Transfers />} />
                <Route path="/arrivals" element={<ProtectedRoute requireAdmin><Arrivals /></ProtectedRoute>} />
                <Route path="/movements" element={<ProtectedRoute requireAdmin><Movements /></ProtectedRoute>} />
                <Route path="/daily-report" element={<ProtectedRoute requireAdmin><DailyReport /></ProtectedRoute>} />
                <Route path="/locations" element={<ProtectedRoute requireAdmin><Locations /></ProtectedRoute>} />
                <Route path="/new-sale" element={<EmployeeRoute><NewSale /></EmployeeRoute>} />
                <Route path="/my-sales" element={<EmployeeRoute><MySales /></EmployeeRoute>} />
                <Route path="/settings" element={<Settings />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </AppLayout>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AppRoutes />
      <InstallPopup />
    </LanguageProvider>
  );
}
