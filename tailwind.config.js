import animate from "tailwindcss-animate";
/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: { center: true, padding: "2rem" },
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', "Inter", "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono Variable"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      // Type scale (size / line-height): see docs/design/design-system.md
      fontSize: {
        display: ["40px", { lineHeight: "48px", letterSpacing: "-0.025em", fontWeight: "600" }],
        title: ["24px", { lineHeight: "32px", letterSpacing: "-0.02em", fontWeight: "600" }],
        section: ["16px", { lineHeight: "24px", letterSpacing: "-0.01em", fontWeight: "600" }],
        body: ["14px", { lineHeight: "20px" }],
        table: ["13px", { lineHeight: "18px" }],
        caption: ["12px", { lineHeight: "16px" }],
        micro: ["11px", { lineHeight: "14px" }],
        metric: ["28px", { lineHeight: "34px", letterSpacing: "-0.02em", fontWeight: "600" }],
      },
      colors: {
        border: { DEFAULT: "hsl(var(--border))", strong: "hsl(var(--border-strong))" },
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        sidebar: "hsl(var(--sidebar))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        subtle: "hsl(var(--subtle-foreground))",
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        success: "hsl(var(--success) / <alpha-value>)",
        warning: "hsl(var(--warning) / <alpha-value>)",
        danger: "hsl(var(--danger) / <alpha-value>)",
        info: "hsl(var(--info) / <alpha-value>)",
        chart: {
          1: "hsl(var(--chart-1))",
          2: "hsl(var(--chart-2))",
          3: "hsl(var(--chart-3))",
          4: "hsl(var(--chart-4))",
          5: "hsl(var(--chart-5))",
        },
        persona: {
          robin: "hsl(var(--persona-robin) / <alpha-value>)",
          keshav: "hsl(var(--persona-keshav) / <alpha-value>)",
          pabitra: "hsl(var(--persona-pabitra) / <alpha-value>)",
        },
      },
      borderRadius: {
        xl: "var(--radius)",
        lg: "10px",
        md: "var(--radius-control)",
        sm: "6px",
      },
      opacity: { 8: "0.08", 12: "0.12", 15: "0.15", 35: "0.35" },
      spacing: { 4.5: "18px", 13: "52px", 15: "60px", 18: "72px" },
      keyframes: {
        shimmer: { "100%": { transform: "translateX(100%)" } },
        pulseRing: { "0%": { boxShadow: "0 0 0 0 hsl(var(--primary) / .55)" }, "100%": { boxShadow: "0 0 0 14px hsl(var(--primary) / 0)" } },
        tick: { "0%": { strokeDashoffset: "24" }, "100%": { strokeDashoffset: "0" } },
      },
      animation: { shimmer: "shimmer 1.6s infinite", "pulse-ring": "pulseRing 1.4s ease-out infinite", tick: "tick .35s ease-out forwards" },
    },
  },
  plugins: [animate],
};
