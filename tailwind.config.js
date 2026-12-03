/** @type {import('tailwindcss').Config} */

// "Warm retail" palette (chosen Dec 2026): charcoal/stone neutrals + burnt orange.
// Tailwind's stone and orange scales.
const STONE = {
  50: "#fafaf9", 100: "#f5f5f4", 200: "#e7e5e4", 300: "#d6d3d1", 400: "#a8a29e",
  500: "#78716c", 600: "#57534e", 700: "#44403c", 800: "#292524", 900: "#1c1917", 950: "#0c0a09",
};
const ORANGE = {
  50: "#fff7ed", 100: "#ffedd5", 200: "#fed7aa", 300: "#fdba74", 400: "#fb923c",
  500: "#f97316", 600: "#ea580c", 700: "#c2410c", 800: "#9a3412", 900: "#7c2d12", 950: "#431407",
};

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '"Plus Jakarta Sans"', '"Noto Nastaliq Urdu"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      colors: {
        // ── Brand — warm charcoal ("Warm retail"; was slate) ─────────────
        brand: {
          ...STONE,
          accent: ORANGE[300], // active nav highlight on charcoal (was emerald)
        },

        // ── Primary — burnt orange (was emerald) ──────────────────────────
        primary: {
          ...ORANGE,
          accent: ORANGE[300],
          // Semantic token (design system)
          DEFAULT: "rgb(var(--primary) / <alpha-value>)",
          foreground: "rgb(var(--primary-foreground) / <alpha-value>)",
        },

        // ── Success ───────────────────────────────────────────────────────
        success: {
          50:  "#f0fdf4",
          100: "#dcfce7",
          200: "#bbf7d0",
          300: "#86efac",
          400: "#4ade80",
          500: "#22c55e",
          600: "#16a34a",
          700: "#15803d",
          800: "#166534",
          900: "#14532d",
          DEFAULT: "rgb(var(--success) / <alpha-value>)",
        },

        // ── Warning ───────────────────────────────────────────────────────
        warning: {
          50:  "#fffbeb",
          100: "#fef3c7",
          200: "#fde68a",
          300: "#fcd34d",
          400: "#fbbf24",
          500: "#f59e0b",
          600: "#d97706",
          700: "#b45309",
          800: "#92400e",
          900: "#78350f",
          DEFAULT: "rgb(var(--warning) / <alpha-value>)",
        },

        // ── Danger ────────────────────────────────────────────────────────
        danger: {
          50:  "#fef2f2",
          100: "#fee2e2",
          200: "#fecaca",
          300: "#fca5a5",
          400: "#f87171",
          500: "#ef4444",
          600: "#dc2626",
          700: "#b91c1c",
          800: "#991b1b",
          900: "#7f1d1d",
          DEFAULT: "rgb(var(--danger) / <alpha-value>)",
          foreground: "rgb(var(--danger-foreground) / <alpha-value>)",
        },

        // ── Neutral — warm stone greys (was cool grey) ────────────────────
        neutral: { ...STONE, DEFAULT: STONE[500] },
        // Raw Tailwind greys used directly in older pages follow the same warm tone
        slate: STONE,
        gray: STONE,

        // ── Design-system semantic tokens (src/design-system/tokens.css) ──
        surface: {
          DEFAULT: "rgb(var(--surface) / <alpha-value>)",
          raised: "rgb(var(--surface-raised) / <alpha-value>)",
        },
        border: "rgb(var(--border) / <alpha-value>)",
        fg: "rgb(var(--text) / <alpha-value>)",
        muted: "rgb(var(--text-muted) / <alpha-value>)",
        info: "rgb(var(--info) / <alpha-value>)",
        ring: "rgb(var(--ring) / <alpha-value>)",
        sidebar: {
          DEFAULT: "rgb(var(--sidebar) / <alpha-value>)",
          border: "rgb(var(--sidebar-border) / <alpha-value>)",
          hover: "rgb(var(--sidebar-hover) / <alpha-value>)",
          active: "rgb(var(--sidebar-active) / <alpha-value>)",
          fg: "rgb(var(--sidebar-fg) / <alpha-value>)",
          muted: "rgb(var(--sidebar-muted) / <alpha-value>)",
          accent: "rgb(var(--sidebar-accent) / <alpha-value>)",
        },
        branch: {
          1: "rgb(var(--branch-1) / <alpha-value>)",
          2: "rgb(var(--branch-2) / <alpha-value>)",
          3: "rgb(var(--branch-3) / <alpha-value>)",
          4: "rgb(var(--branch-4) / <alpha-value>)",
          5: "rgb(var(--branch-5) / <alpha-value>)",
          6: "rgb(var(--branch-6) / <alpha-value>)",
          7: "rgb(var(--branch-7) / <alpha-value>)",
          8: "rgb(var(--branch-8) / <alpha-value>)",
        },

        // ── Dark mode surfaces ────────────────────────────────────────────
        dark: {
          900: STONE[950],
          800: STONE[900],
          700: STONE[800],
          600: STONE[700],
          400: STONE[400],
        },
      },

      // Design-system type scale: 12 / 14 / 16 / 20 / 24 / 32
      fontSize: {
        caption: ["12px", { lineHeight: "16px" }],
        "body-sm": ["14px", { lineHeight: "20px" }],
        body: ["16px", { lineHeight: "24px" }],
        "title-sm": ["20px", { lineHeight: "28px" }],
        title: ["24px", { lineHeight: "32px" }],
        display: ["32px", { lineHeight: "40px" }],
      },

      minHeight: { touch: "44px" },
      minWidth: { touch: "44px" },

      borderRadius: {
        card: "8px",
        xl:   "0.75rem",
        "2xl":"1rem",
      },

      boxShadow: {
        card:      "0 1px 3px 0 rgb(15 23 42 / 0.06), 0 1px 2px -1px rgb(15 23 42 / 0.04)",
        "card-md": "0 4px 6px -1px rgb(15 23 42 / 0.08), 0 2px 4px -2px rgb(15 23 42 / 0.04)",
        "card-lg": "0 10px 15px -3px rgb(15 23 42 / 0.10), 0 4px 6px -4px rgb(15 23 42 / 0.06)",
        "dark-card": "0 1px 3px 0 rgb(0 0 0 / 0.3), 0 1px 2px -1px rgb(0 0 0 / 0.2)",
      },
    },
  },
  plugins: [require("@tailwindcss/forms")],
};
