import { Outlet } from "react-router-dom";

import { Footer } from "@/components/Footer";
import { HiringBanner } from "@/components/home/hiring-banner";
import { Navbar } from "@/components/Navbar";
import { SocialBar } from "@/components/SocialBar";

export function AppLayout() {
  return (
    <div className="min-h-screen bg-background">
      {/* Homepage only (it checks the route itself); see lib/hiring-banner.ts
          to switch it off. */}
      <HiringBanner />
      <SocialBar />
      <Navbar />
      <main id="main-content">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
