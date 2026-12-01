import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bastion — Chess Trainer",
    short_name: "Bastion",
    description: "A calm chess coach: learn openings, train mistakes, and understand your own games.",
    start_url: "/",
    display: "standalone",
    background_color: "#0e1c15",
    theme_color: "#0e1c15",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
