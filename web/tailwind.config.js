/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: '#0E1117',
          soft: '#161A22',
          muted: '#5B6472',
        },
        paper: {
          DEFAULT: '#FBFAF8',
          alt: '#F2F1ED',
          card: '#FFFFFF',
        },
        brand: {
          50: '#EEF2FF',
          100: '#E0E7FF',
          200: '#C7D2FE',
          400: '#7B92FF',
          500: '#3B5BFD',
          600: '#2C46E0',
          700: '#2138B4',
        },
        line: 'rgba(14,17,23,0.09)',
      },
      fontFamily: {
        sans: ["'Inter Variable'", 'Inter', "'Segoe UI'", 'system-ui', 'sans-serif'],
        display: ["'Plus Jakarta Sans Variable'", "'Plus Jakarta Sans'", "'Inter Variable'", 'system-ui', 'sans-serif'],
        mono: ["'JetBrains Mono Variable'", 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(14,17,23,0.04), 0 12px 32px -18px rgba(14,17,23,0.28)',
        lift: '0 24px 60px -28px rgba(14,17,23,0.35)',
      },
      borderRadius: {
        xl: '14px',
        '2xl': '18px',
        '3xl': '26px',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.32s cubic-bezier(0.2, 0.7, 0.3, 1) both',
        shimmer: 'shimmer 1.6s infinite',
      },
    },
  },
  plugins: [],
}
