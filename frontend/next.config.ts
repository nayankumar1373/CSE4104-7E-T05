import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [
      { source: "/flashcard", destination: "/flashcards", permanent: false },
      { source: "/flashcard/:path*", destination: "/flashcards/:path*", permanent: false },
      { source: "/document", destination: "/documents", permanent: false },
      { source: "/note", destination: "/notes", permanent: false },
      { source: "/quiz", destination: "/quizzes", permanent: false },
      { source: "/quiz/:path*", destination: "/quizzes/:path*", permanent: false },
      { source: "/plan", destination: "/plans", permanent: false },
    ];
  },
  experimental: {
    // Tree-shake Mantine and Tabler icon barrels for faster builds.
    optimizePackageImports: [
      "@mantine/core",
      "@mantine/hooks",
      "@mantine/charts",
      "@tabler/icons-react",
    ],
  },
};

export default nextConfig;
