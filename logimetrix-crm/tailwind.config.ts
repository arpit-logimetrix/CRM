import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
      colors: {
        surface: {
          DEFAULT: "#FFFFFF",
          subtle: "#F7F7F8",
          muted: "#F3F3F4",
          hover: "#ECECEE",
        },
        ink: {
          DEFAULT: "#171717",
          secondary: "#4B4B50",
          muted: "#6E6E77",
          faint: "#9B9BA3",
        },
        outline: {
          DEFAULT: "#E8E8EC",
          strong: "#D4D4D8",
        },
      },
    },
  },
  plugins: [],
};

export default config;
