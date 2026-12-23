import type { MetadataRoute } from "next";
import { brand } from "../lib/brand";
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "E-Tecton",
    short_name: "E-Tecton",
    description:
      "Connected construction site operations, including offline field drafts.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    lang: "en-NG",
    categories: ["business", "productivity"],
    prefer_related_applications: false,
    shortcuts: [
      {
        name: "Daily work",
        url: "/daily-reports",
        description: "Record today’s work",
      },
      {
        name: "Record expenses",
        url: "/expenses",
        description: "Daily spending",
      },
      {
        name: "Attendance",
        url: "/attendance",
        description: "Field attendance",
      },
    ],
    background_color: "#f6f7f8",
    theme_color: "#292c32",
    icons: [
      {
        src: brand.app192,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: brand.app512,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: brand.maskable,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
