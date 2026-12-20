/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        night: '#060b16',
        asphalt: '#0e1626',
        tarmac: '#161f31',
        kerb: '#27324a',
        ink: '#eaf0f9',
        haze: '#9fb0c9',
        lamp: '#e8a838',
        milestone: '#e9c13a',
        gold: '#f4d58a',
        fogblue: '#8aa3c4',
        fog: {
          clear: '#6ea8e6',
          shallow: '#d8d27a',
          moderate: '#f2b441',
          dense: '#ee7b3e',
          very: '#e5484d',
          unknown: '#7c8aa5',
        },
        mode: { live: '#4cc3a4', cached: '#8fb4ff', sim: '#b79cff', off: '#e5484d' },
      },
      fontFamily: {
        display: ['"Barlow Condensed"', '"Arial Narrow"', 'sans-serif'],
        sans: ['"Public Sans"', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: { panel: '4px' },
    },
  },
  plugins: [],
}
