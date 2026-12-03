/** @type {import('tailwindcss').Config} */

// "Clean light" palette (chosen Dec 2026): slate neutrals + indigo.
// Tailwind's slate and indigo scales.
const SLATE = {
  50: "#f8fafc", 100: "#f1f5f9", 200: "#e2e8f0", 300: "#cbd5e1", 400: "#94a3b8",
  500: "#64748b", 600: "#475569", 700: "#334155", 800: "#1e293b", 900: "#0f172a", 950: "#020617",
};
const INDIGO = {
  50: "#eef2ff", 100: "#e0e7ff", 200: "#c7d2fe", 300: "#a5b4fc", 400: "#818cf8",
  500: "#6366f1", 600: "#4f46e5", 700: "#4338ca", 800: "#3730a3", 900: "#312e81", 950: "#1e1b4b",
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
        // ── Brand — slate (headings, dark buttons, old sidebar) ───────────
        brand: {
          ...SLATE,
          accent: INDIGO[300], // active nav highlight
        },

        // ── Primary — indigo ─────────────────────────────────────────────
        primary: {
          ...INDIGO,
          accent: INDIGO[300],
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

        // ── Neutral — slate greys ────────────────────────────────────────
        neutral: { ...SLATE, DEFAULT: SLATE[500] },
        // Raw Tailwind greys used directly in older pages follow the same tone
        slate: SLATE,
        gray: SLATE,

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
          rail: "rgb(var(--sidebar-rail) / <alpha-value>)",
          border: "rgb(var(--sidebar-border) / <alpha-value>)",
          hover: "rgb(var(--sidebar-hover) / <alpha-value>)",
          active: "rgb(var(--sidebar-active) / <alpha-value>)",
          fg: "rgb(var(--sidebar-fg) / <alpha-value>)",
          muted: "rgb(var(--sidebar-muted) / <alpha-value>)",
          accent: "rgb(var(--sidebar-accent) / <alpha-value>)",
          strong: "rgb(var(--sidebar-strong) / <alpha-value>)",
        },
        hero: {
          DEFAULT: "rgb(var(--hero) / <alpha-value>)",
          fg: "rgb(var(--hero-fg) / <alpha-value>)",
          muted: "rgb(var(--hero-muted) / <alpha-value>)",
          accent: "rgb(var(--hero-accent) / <alpha-value>)",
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
          900: SLATE[950],
          800: SLATE[900],
          700: SLATE[800],
          600: SLATE[700],
          400: SLATE[400],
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
