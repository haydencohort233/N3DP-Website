import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import LoadingSpinner from "./components/LoadingSpinner";
import NavBar from "./components/NavBar";
import Footer from "./components/Footer";
import Layout from "./components/Layout";
import ScrollToTop from "./components/ScrollToTop";
import NotFound from "./pages/NotFound";
import HeroSection from "./components/HeroSection";
import CartDrawer from "./components/CartDrawer";
import { ShopProvider } from "./context/ShopContext";
import { CartProvider } from "./context/CartContext";
import useGaPageViews from "./hooks/useGAPageViews";

const Home = lazy(() => import("./pages/Home"));
const About = lazy(() => import("./pages/About"));
const Gallery = lazy(() => import("./pages/Gallery"));
const FAQ = lazy(() => import("./pages/FAQ"));
const Contact = lazy(() => import("./pages/Contact"));
const Shop = lazy(() => import("./pages/Shop"));
const CheckoutSuccess = lazy(() => import("./pages/CheckoutSuccess"));
const Admin = lazy(() => import("./pages/admin/Admin"));

const page = (el) => <Layout>{el}</Layout>;

function AppRoutes() {
  useGaPageViews();

  return (
    <>
      <ScrollToTop />
      <NavBar />
      <Suspense fallback={<LoadingSpinner />}>
        <Routes>
          <Route
            path="/"
            element={
              <>
                <HeroSection />
                <Layout>
                  <Home />
                </Layout>
              </>
            }
          />
          <Route path="/shop" element={page(<Shop />)} />
          <Route path="/shop/:productId" element={page(<Shop />)} />
          <Route path="/checkout/success" element={page(<CheckoutSuccess />)} />
          <Route path="/order" element={page(<Contact />)} />
          <Route path="/quote" element={<Navigate to="/order" replace />} />
          <Route path="/gallery" element={page(<Gallery />)} />
          <Route path="/gallery/:itemId" element={page(<Gallery />)} />
          <Route path="/faq" element={page(<FAQ />)} />
          <Route path="/about" element={page(<About />)} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="*" element={page(<NotFound />)} />
        </Routes>
      </Suspense>
      <Footer />
      <CartDrawer />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ShopProvider>
        <CartProvider>
          <AppRoutes />
        </CartProvider>
      </ShopProvider>
    </BrowserRouter>
  );
}
