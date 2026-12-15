/** @type {import('next').NextConfig} */
const nextConfig = {
  // the shared avatar engine is plain JavaScript source inside this repo
  transpilePackages: ['@anime/avatar-engine'],
  reactStrictMode: true
};
export default nextConfig;
