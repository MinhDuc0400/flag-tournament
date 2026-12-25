/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        turf: '#14603a',
        ink: '#0c1712',
        // Needs a look.
        pick: '#ffe14d',
        soft: '#e4eae6',
        // An error, or deleting. Nothing else is this red.
        danger: '#b22a12',
        // Text about something missing, on white.
        caution: '#8a5a00',
        focus: '#ffb000',
      },
      fontFamily: {
        sans: ['Barlow', 'system-ui', 'sans-serif'],
        display: ['"Barlow Condensed"', 'Barlow', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
