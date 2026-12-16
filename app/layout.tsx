import type { Metadata } from "next";
import { BIZ_UDPGothic, Zen_Maru_Gothic } from "next/font/google";
import "./globals.css";
import "./components/skeleton.css";
import "./components/cinematic/cinematic.css";
import "./components/tutorial/tutorial.css";
import { resolveJstSkyMode, SKY_STORAGE_KEY } from "../shared/sky-theme";
import { SkyProvider } from "./components/cinematic/SkyProvider";
import { AmbientSkyCanvas } from "./components/cinematic/AmbientSkyCanvas";
import { FloatingSkyDock } from "./components/cinematic/FloatingSkyDock";
import { TransitionVeil } from "./components/cinematic/TransitionVeil";
import { TutorialProvider } from "./components/tutorial/TutorialProvider";
import { TutorialGuide } from "./components/tutorial/TutorialGuide";

const zenMaru = Zen_Maru_Gothic({
  weight: ["500", "700", "900"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-display",
});

const bizUdp = BIZ_UDPGothic({
  weight: ["400", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-body",
});

export const metadata: Metadata = {
  icons: { icon: "/images/milife-favicon.png" },
  title: "ミライフ | ME LIFE",
  description:
    "何歳からでも、新しい未来へ挑戦できる人生アップデート空間。",
};

const PRE_PAINT_SKY_SCRIPT = `(function(){try{var s=localStorage.getItem(${JSON.stringify(SKY_STORAGE_KEY)});if(s==="morning"||s==="day"||s==="sunset"||s==="night"){document.documentElement.dataset.sky=s;}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialSky = resolveJstSkyMode();
  return (
    <html
      lang="ja"
      data-sky={initialSky}
      className={`${zenMaru.variable} ${bizUdp.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PRE_PAINT_SKY_SCRIPT }} />
      </head>
      <body>
        <SkyProvider initialSky={initialSky}>
          <TutorialProvider>
            <AmbientSkyCanvas />
            <TransitionVeil />
            {children}
            <FloatingSkyDock />
            <TutorialGuide />
          </TutorialProvider>
        </SkyProvider>
      </body>
    </html>
  );
}
