/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "rgb(var(--cn-bg-rgb) / <alpha-value>)",
        surface: "rgb(var(--cn-surface-rgb) / <alpha-value>)",
        panel: "rgb(var(--cn-panel-rgb) / <alpha-value>)",
        elevated: "rgb(var(--cn-elevated-rgb) / <alpha-value>)",
        brand: "rgb(var(--cn-brand-rgb) / <alpha-value>)",
        "brand-light": "rgb(var(--cn-brand-light-rgb) / <alpha-value>)",
        lavender: "rgb(var(--cn-lavender-rgb) / <alpha-value>)",
        ink: "rgb(var(--cn-text-rgb) / <alpha-value>)",
        muted: "rgb(var(--cn-muted-rgb) / <alpha-value>)",
        edge: "rgb(var(--cn-border-rgb) / <alpha-value>)",
        danger: "rgb(var(--cn-danger-rgb) / <alpha-value>)",
        success: "rgb(var(--cn-success-rgb) / <alpha-value>)",
        warning: "rgb(var(--cn-warning-rgb) / <alpha-value>)",
      },
      borderRadius: {
        xl: "14px",
        "2xl": "20px",
      },
      fontFamily: {
        sans: ["Segoe UI Variable", "Segoe UI", "Inter", "system-ui", "sans-serif"],
        display: ["Segoe UI Variable Display", "Segoe UI", "Inter", "system-ui", "sans-serif"],
        mono: ["Cascadia Code", "Consolas", "JetBrains Mono", "monospace"],
      },
      boxShadow: {
        glow: "0 0 40px -12px rgba(139, 92, 246, 0.45)",
        card: "0 18px 40px -24px rgba(0, 0, 0, 0.9)",
      },
      keyframes: {
        shimmer: {
          "0%": { backgroundPosition: "-400px 0" },
          "100%": { backgroundPosition: "400px 0" },
        },
      },
      animation: {
        shimmer: "shimmer 2.4s linear infinite",
      },
    },
  },
  plugins: [],
};
