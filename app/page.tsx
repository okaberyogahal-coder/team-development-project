import { AiNaviSection } from "./components/AiNaviSection";
import { CommunitySection } from "./components/CommunitySection";
import { FeatureGrid } from "./components/FeatureGrid";
import { FlowSection } from "./components/FlowSection";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { HeroSection } from "./components/HeroSection";
import { ScrollReveal } from "./components/ScrollReveal";
import { OpeningCurtain } from "./components/cinematic/OpeningCurtain";
import { CinematicParallax } from "./components/cinematic/CinematicParallax";
import { getCurrentAccountIdentity } from "../server/auth/server";

import "./home.css";

export default async function Home() {
  const authenticated = Boolean(await getCurrentAccountIdentity());
  return (
    <main className="home-page">
      <OpeningCurtain />
      <CinematicParallax />
      <Header authenticated={authenticated} />
      <HeroSection authenticated={authenticated} />
      <FeatureGrid />
      <FlowSection />
      <CommunitySection />
      <AiNaviSection />
      <Footer authenticated={authenticated} />
      <ScrollReveal />
    </main>
  );
}
