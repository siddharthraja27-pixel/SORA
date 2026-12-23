const api = process.env.SORA_API ?? "http://127.0.0.1:8000";

export default {
  async rewrites() {
    // On Vercel, vercel.json sends /api to the Python service.
    if (process.env.VERCEL) return [];
    return [{ source: "/api/:path*", destination: `${api}/api/:path*` }];
  },
};
