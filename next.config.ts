import type { NextConfig } from "next";

const isLocalWebRuntime = process.env.ASLIKAATA_LOCAL_WEB_RUNTIME === "1";

function assertProductionEndpoints() {
  if (process.env.NODE_ENV !== "production" || isLocalWebRuntime) return;

  const apiUrl = new URL(process.env.NEXT_PUBLIC_API_URL || "https://api.aslikaata.in/api/v1");
  const socketUrl = new URL(process.env.NEXT_PUBLIC_SOCKET_URL || apiUrl.origin);
  if (apiUrl.origin !== "https://api.aslikaata.in" || apiUrl.pathname.replace(/\/+$/, "") !== "/api/v1") {
    throw new Error("Production Admin builds must use https://api.aslikaata.in/api/v1.");
  }
  if (socketUrl.origin !== "https://api.aslikaata.in" || socketUrl.pathname !== "/") {
    throw new Error("Production Admin builds must use https://api.aslikaata.in for Socket.IO.");
  }
}

assertProductionEndpoints();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ['127.0.0.1'],
  ...(isLocalWebRuntime ? { distDir: ".next-local" } : {}),
};

export default nextConfig;
