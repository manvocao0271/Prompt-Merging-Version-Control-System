import type { Config } from 'tailwindcss';

export default {
  content: [
    './app/**/*.{ts,tsx,js,jsx}',
    './components/**/*.{ts,tsx,js,jsx}',
    './pages/**/*.{ts,tsx,js,jsx}',
    './src/**/*.{ts,tsx,js,jsx}',
  ],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        brass: '#C9A44B',
        'brass-ink': '#3E2E12',
        bronze: '#8C6B32',
        'teal-sky': '#A9D3D9',
        'deep-teal': '#0F4C5A',
        steam: '#D9E4E6',
        ember: '#E9743C',
        slate: {
          900: '#141A20',
          700: '#27323B',
          100: '#E7EEF2',
        },
        smoke: '#b6c6c9',
      },
      fontFamily: {
        display: [
          'Cinzel Decorative',
          'UnifrakturCook',
          'Georgia',
          'Times New Roman',
          'serif'
        ],
        sans: [
          'Inter',
          'Source Sans 3',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'Noto Sans',
          'sans-serif'
        ],
      },
      borderRadius: {
        steam: 'var(--radius)',
        xl: 'calc(var(--radius) - 4px)',
        '2xl': 'var(--radius)'
      },
      boxShadow: {
        brass: 'var(--shadow-brass)',
        'inner-brass': 'inset 0 1px 0 #DABE72, inset 0 -1px 0 rgba(0,0,0,0.25)'
      },
      spacing: {
        13: '3.25rem',
        15: '3.75rem'
      },
      transitionTimingFunction: {
        brass: 'cubic-bezier(.2,.65,.3,1)'
      },
      keyframes: {
        'gear-spin': {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(180deg)' }
        },
        tick: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' }
        },
        lift: {
          '0%': { transform: 'translateY(0)', boxShadow: 'var(--shadow-brass)' },
          '100%': { transform: 'translateY(-2px)', boxShadow: '0 2px 10px rgba(20,26,32,.35)' }
        }
      },
      animation: {
        'gear-hover': 'gear-spin 200ms ease-out',
        'watch-tick': 'tick 60s linear infinite',
        lift: 'lift 150ms ease-out forwards'
      }
    }
  },
  plugins: []
} satisfies Config;
