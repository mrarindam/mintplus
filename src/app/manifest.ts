import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MintPulse — NFT Mint Reminder Bot",
    short_name: "MintPulse",
    description:
      "100% Free Personal NFT Mint Countdown, WhatsApp & Google Calendar Reminder Bot",
    start_url: "/",
    display: "standalone",
    background_color: "#06080E",
    theme_color: "#10B981",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
