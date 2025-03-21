/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './popup.html',
    './options.html',
    './popup-local.html',
    './options-local.html',
    './src/**/*.{js,ts,jsx,tsx}'
  ],
  theme: {
    extend: {
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        }
      },
      animation: {
        fadeIn: 'fadeIn 0.3s ease-in-out'
      }
    },
  },
  plugins: [],
};
