import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Owen",
    short_name: "Owen",
    description: "Talk to Owen on your laptop.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#07080c",
    theme_color: "#07080c",
    icons: [{ src: "/apple-icon", sizes: "180x180", type: "image/png" }],
  };
}
