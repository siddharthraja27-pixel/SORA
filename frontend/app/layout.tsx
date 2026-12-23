import "@fontsource-variable/manrope";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import Shell from "@/components/Shell";
import { SoraProvider } from "@/lib/state";

export const metadata = { title: "SORA", description: "Air-quality records, explained." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SoraProvider><Shell>{children}</Shell></SoraProvider>
      </body>
    </html>
  );
}
