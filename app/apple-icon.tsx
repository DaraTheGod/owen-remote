import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// The home-screen icon: Owen's glow on a dark tile.
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#07080c" }}>
        <div
          style={{
            width: 112,
            height: 112,
            borderRadius: 999,
            background: "radial-gradient(circle at 35% 30%, #7fe9ff 0%, #00c8ff 30%, #3c6eff 65%, #1a1f4a 100%)",
            boxShadow: "0 0 60px #00c8ff",
          }}
        />
      </div>
    ),
    size,
  );
}
