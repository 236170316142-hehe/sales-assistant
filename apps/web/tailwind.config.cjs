module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx}',
    './components/**/*.{js,ts,jsx,tsx}',
    './pages/**/*.{js,ts,jsx,tsx}'
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f6fffb',
          100: '#ecfff6',
          200: '#c8fff0',
          300: '#90f4d9',
          400: '#3bd8b6',
          500: '#10b981',
          600: '#059669',
          700: '#047857',
          800: '#065f46',
          900: '#064e3b'
        }
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui']
      }
      ,
      fontSize: {
        'display-sm': ['22px', { lineHeight: '30px' }],
        'display-md': ['28px', { lineHeight: '36px' }],
        'lead': ['15px', { lineHeight: '22px' }],
        'muted': ['13px', { lineHeight: '20px' }]
      },
      spacing: {
        '18': '4.5rem',
        '22': '5.5rem'
      },
      container: {
        center: true,
        padding: {
          DEFAULT: '1rem',
          lg: '2rem'
        }
      },
      gridTemplateColumns: {
        'dashboard': 'repeat(12, minmax(0, 1fr))'
      }
    },
  },
  plugins: [],
};
