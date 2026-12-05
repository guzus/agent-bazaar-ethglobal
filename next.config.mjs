/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  serverExternalPackages: ["@hashgraph/sdk"],
};
export default nextConfig;
