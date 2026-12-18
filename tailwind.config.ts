import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#0f766e",
          soft: "#f0fdfa",
          dark: "#0f172a",
        },
        telegram: "#229ed9",
      },
    },
  },
  plugins: [],
};

export default config;
