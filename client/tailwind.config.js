/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        festive: {
          green: '#0f6b3c',
          'green-dark': '#0a4d2a',
          red: '#c0392b',
          'red-dark': '#942b1f',
          gold: '#d4af37',
          'gold-dark': '#b8951f',
          dark: '#0b121a',
          card: '#121a24',
        },
      },
      borderRadius: {
        'xl': '1rem',
        '2xl': '1.5rem',
      },
    },
  },
  plugins: [],
}
